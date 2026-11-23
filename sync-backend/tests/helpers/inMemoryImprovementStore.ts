// Test-only stateful improvement store mirroring the Postgres rules the analysis flow depends on:
// event-ID dedupe, per-run snapshot counting, receipt-gated candidates, open-candidate reuse,
// synthetic stage never served, 14-day + 100-sample gate for percent_10, and canary buckets.
// Synthetic data only. The real SQL is covered by postgresImprovementStore tests and the local proof script.
import { createHash } from "node:crypto";
import {
  improvementAnalysisWindowDays,
  improvementStatusesReleasable,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisWriteResult,
  type ImprovementConfigurationSnapshotRow,
  type ImprovementOpportunitySnapshot
} from "../../src/platform/improvementAnalysisRun";
import {
  builtinImprovementConfig,
  improvementSchemaVersion,
  type ImprovementCandidateInput,
  type ImprovementConfigResponse,
  type ImprovementEventInput,
  type ImprovementReleaseInput,
  type ImprovementRollbackInput,
  type ImprovementSummary
} from "../../src/platform/improvementContracts";
import type {
  ImprovementAccountScope,
  ImprovementAdminWriteResult,
  ImprovementEventWriteResult,
  ImprovementStore
} from "../../src/platform/improvementStore";
import { ImprovementEventReplayConflictError } from "../../src/platform/improvementStore";
import { improvementOpportunitySnapshotEventColumns } from "../../src/platform/postgresImprovementStore";

const dayMs = 24 * 60 * 60 * 1_000;

interface StoredRelease {
  releaseId: string;
  candidateId: string;
  configVersion: string;
  stage: ImprovementReleaseInput["stage"];
  status: "active" | "superseded";
  stageStartedAt: number;
  expiresAt: number;
  revision: number;
}

interface StoredCandidate extends ImprovementCandidateInput {
  revision: number;
  status: "evaluated" | "released";
  createdAt: number;
}

export class InMemoryImprovementStore implements ImprovementStore {
  clockOffsetMs = 0;
  readonly events = new Map<string, { fingerprint: string; event: ImprovementEventInput }>();
  readonly datasets = new Map<string, ImprovementAnalysisCandidateRecord["dataset"]>();
  readonly receipts = new Map<string, { datasetId: string; candidate: ImprovementCandidateInput }>();
  readonly candidates = new Map<string, StoredCandidate>();
  readonly releases: StoredRelease[] = [];
  analysisWrites = 0;

  now(): number {
    return Date.now() + this.clockOffsetMs;
  }

  async appendEvents(
    scope: ImprovementAccountScope,
    _contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult> {
    let accepted = 0;
    for (const event of events) {
      const key = `${scope.accountId}:${event.eventId}`;
      const fingerprint = createHash("sha256").update(JSON.stringify(event)).digest("hex");
      const existing = this.events.get(key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw new ImprovementEventReplayConflictError();
        continue;
      }
      this.events.set(key, { fingerprint, event: { ...event } });
      accepted += 1;
    }
    return { accepted, duplicates: events.length - accepted, expiredPruned: 0 };
  }

  async getSummary(scope: ImprovementAccountScope): Promise<ImprovementSummary> {
    const events = this.accountEvents(scope);
    return {
      schemaVersion: improvementSchemaVersion,
      windowDays: 90,
      totalEventCount: events.reduce((total, event) => total + (event.count ?? 1), 0),
      lastEventAt: null,
      eventsByType: [],
      contributorCount: 0,
      roleBreakdownSuppressed: true,
      eventsByRole: null
    };
  }

  async getConfig(_scope: ImprovementAccountScope, contributorHash: string): Promise<ImprovementConfigResponse> {
    const bucket = Number.parseInt(contributorHash.slice(0, 8), 16) % 100;
    const active = this.releases
      .filter((release) => release.status === "active" && release.expiresAt > this.now())
      .find((release) =>
        release.stage === "percent_100" ||
        (release.stage === "percent_25" && bucket < 25) ||
        (release.stage === "percent_10" && bucket < 10)
      );
    if (!active) return builtinImprovementConfig;
    const candidate = this.candidates.get(active.candidateId)!;
    return {
      schemaVersion: improvementSchemaVersion,
      configVersion: active.configVersion,
      source: "release",
      activeReleaseId: active.releaseId,
      rollbackAvailable: true,
      ...candidate.proposedConfig
    };
  }

  async createCandidate(
    _scope: ImprovementAccountScope,
    candidate: ImprovementCandidateInput
  ): Promise<ImprovementAdminWriteResult> {
    const receipt = this.receipts.get(candidate.evaluationReceiptId);
    if (!receipt || JSON.stringify(receiptView(receipt.candidate)) !== JSON.stringify(receiptView(candidate))) {
      return { status: "blocked", revision: null };
    }
    const existingConfig = [...this.candidates.values()].find(
      (stored) => stored.candidateConfigVersion === candidate.candidateConfigVersion
    );
    if (existingConfig && JSON.stringify(existingConfig.proposedConfig) !== JSON.stringify(candidate.proposedConfig)) {
      return { status: "blocked", revision: null };
    }
    const existing = this.candidates.get(candidate.candidateId);
    if (existing) {
      const { revision, status: _status, createdAt: _createdAt, ...rest } = existing;
      return JSON.stringify(rest) === JSON.stringify(candidate)
        ? { status: "idempotent_existing", revision }
        : { status: "blocked", revision: null };
    }
    this.candidates.set(candidate.candidateId, { ...candidate, revision: 1, status: "evaluated", createdAt: this.now() });
    return { status: "created", revision: 1 };
  }

  async createRelease(
    _scope: ImprovementAccountScope,
    release: ImprovementReleaseInput
  ): Promise<ImprovementAdminWriteResult> {
    const candidate = this.candidates.get(release.candidateId);
    if (
      !candidate ||
      candidate.revision !== release.expectedCandidateRevision ||
      !improvementStatusesReleasable(candidate) ||
      Date.parse(candidate.expiresAt) <= this.now() ||
      Date.parse(release.expiresAt) <= this.now()
    ) {
      return { status: "blocked", revision: null };
    }
    const history = this.releases.filter((entry) => entry.candidateId === release.candidateId);
    if (release.stage === "synthetic") {
      if (history.length !== 0) return { status: "blocked", revision: null };
    } else if (release.stage === "percent_10") {
      const prior = history.find((entry) => entry.stage === "synthetic" && entry.status === "active");
      if (
        history.length !== 1 ||
        !prior ||
        prior.stageStartedAt > this.now() - 14 * dayMs ||
        candidate.sampleCount < 100
      ) {
        return { status: "blocked", revision: null };
      }
      prior.status = "superseded";
    } else {
      return { status: "blocked", revision: null };
    }
    this.releases.push({
      releaseId: release.releaseId,
      candidateId: release.candidateId,
      configVersion: candidate.candidateConfigVersion,
      stage: release.stage,
      status: "active",
      stageStartedAt: this.now(),
      expiresAt: Date.parse(release.expiresAt),
      revision: 1
    });
    candidate.status = "released";
    return { status: "created", revision: 1 };
  }

  async createRollback(_scope: ImprovementAccountScope, _rollback: ImprovementRollbackInput): Promise<ImprovementAdminWriteResult> {
    return { status: "blocked", revision: null };
  }

  async recordSafetySignal(): Promise<ImprovementAdminWriteResult> {
    return { status: "blocked", revision: null };
  }

  async getOpportunitySnapshot(scope: ImprovementAccountScope): Promise<ImprovementOpportunitySnapshot> {
    const runs = new Map<string, { version: string; types: Set<string>; ok: number; failed: number; last: number }>();
    const windowStart = this.now() - improvementAnalysisWindowDays * dayMs;
    for (const event of this.accountEvents(scope)) {
      const occurred = Date.parse(event.occurredAt);
      if (occurred < windowStart) continue;
      const key = `${event.configurationVersion}\0${event.workflowRunId}`;
      const run = runs.get(key) ?? { version: event.configurationVersion, types: new Set(), ok: 0, failed: 0, last: 0 };
      run.types.add(event.eventType);
      if (["ai_succeeded", "sync_succeeded", "parser_completed"].includes(event.eventType)) run.ok += event.count ?? 1;
      if (["ai_failed", "sync_failed"].includes(event.eventType)) run.failed += event.count ?? 1;
      run.last = Math.max(run.last, occurred);
      runs.set(key, run);
    }
    const rows = new Map<string, ImprovementConfigurationSnapshotRow>();
    for (const run of runs.values()) {
      const row = rows.get(run.version) ?? {
        configurationVersion: run.version,
        startedWorkflows: 0,
        completedWorkflows: 0,
        abandonedWorkflows: 0,
        correctedWorkflows: 0,
        reworkedWorkflows: 0,
        successfulOperations: 0,
        failedOperations: 0,
        inconsistentWorkflows: 0,
        lastEventAt: null
      };
      const started = run.types.has("workflow_started");
      const completed = run.types.has("workflow_completed");
      const abandoned = run.types.has("workflow_abandoned");
      if (started) row.startedWorkflows += 1;
      if (started && completed) row.completedWorkflows += 1;
      if (started && abandoned && !completed) row.abandonedWorkflows += 1;
      if (started && completed && run.types.has("field_corrected")) row.correctedWorkflows += 1;
      if (started && completed && run.types.has("case_rework_recorded")) row.reworkedWorkflows += 1;
      if (((completed || abandoned) && !started) || (completed && abandoned)) row.inconsistentWorkflows += 1;
      row.successfulOperations += run.ok;
      row.failedOperations += run.failed;
      const last = row.lastEventAt ? Date.parse(row.lastEventAt) : 0;
      row.lastEventAt = new Date(Math.max(last, run.last)).toISOString();
      rows.set(run.version, row);
    }
    return {
      windowDays: improvementAnalysisWindowDays,
      eventColumnsRead: improvementOpportunitySnapshotEventColumns,
      rows: [...rows.values()].sort((left, right) => left.configurationVersion.localeCompare(right.configurationVersion)),
      safetySignalConfigVersions: []
    };
  }

  async recordAnalysisCandidate(
    scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult> {
    const { candidate, dataset } = record;
    const open = [...this.candidates.values()]
      .filter(
        (stored) =>
          stored.candidateConfigVersion === candidate.candidateConfigVersion &&
          stored.baselineConfigVersion === candidate.baselineConfigVersion &&
          Date.parse(stored.expiresAt) > this.now()
      )
      .find((stored) => JSON.stringify(statusTuple(stored)) === JSON.stringify(statusTuple(candidate)));
    if (open) {
      return { status: "existing_open_candidate", candidateId: open.candidateId, revision: open.revision, candidateStatus: open.status };
    }
    this.analysisWrites += 1;
    if (!this.datasets.has(dataset.datasetId)) this.datasets.set(dataset.datasetId, { ...dataset });
    if (!this.receipts.has(candidate.evaluationReceiptId)) {
      this.receipts.set(candidate.evaluationReceiptId, { datasetId: dataset.datasetId, candidate: { ...candidate } });
    }
    const written = await this.createCandidate(scope, candidate);
    if (written.status === "blocked" || written.revision === null) {
      return { status: "blocked", candidateId: null, revision: null, candidateStatus: null };
    }
    return {
      status: written.status,
      candidateId: candidate.candidateId,
      revision: written.revision,
      candidateStatus: this.candidates.get(candidate.candidateId)?.status ?? null
    };
  }

  private accountEvents(scope: ImprovementAccountScope): ImprovementEventInput[] {
    return [...this.events.entries()]
      .filter(([key]) => key.startsWith(`${scope.accountId}:`))
      .map(([, value]) => value.event);
  }
}

function statusTuple(candidate: ImprovementCandidateInput) {
  return [
    candidate.hardGateStatus,
    candidate.dataQualityStatus,
    candidate.correctionRegressionStatus,
    candidate.reworkRegressionStatus,
    candidate.errorRegressionStatus,
    candidate.abandonmentRegressionStatus
  ];
}

function receiptView(candidate: ImprovementCandidateInput) {
  return [
    candidate.baselineConfigVersion,
    candidate.candidateConfigVersion,
    candidate.targetMetric,
    candidate.baselineMetricBasisPoints,
    candidate.candidateMetricBasisPoints,
    candidate.sampleCount,
    ...statusTuple(candidate)
  ];
}
