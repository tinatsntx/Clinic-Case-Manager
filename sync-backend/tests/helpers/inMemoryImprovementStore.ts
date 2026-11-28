// Test-only stateful improvement store mirroring the Postgres rules the analysis flow depends on:
// event-ID dedupe, per-run snapshot counting, explicit builtin.v1 baseline, candidate evidence
// verified by a canary assignment inside the release's active window, receipt-gated candidates, analysis-only open-candidate reuse, rollback of a
// blocked analysis write, synthetic stage never served, 14-day + 100-sample gate for percent_10,
// canary buckets, and per-account serialized analysis runs (withExclusiveAnalysisRun).
// Synthetic data only. The real SQL is covered by postgresImprovementStore tests and the local proof script.
import { createHash } from "node:crypto";
import {
  improvementAnalysisBaselineConfigVersion,
  improvementAnalysisServedReleaseStages,
  improvementAnalysisWindowDays,
  improvementStatusesReleasable,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisStoredCandidate,
  type ImprovementAnalysisWriteResult,
  type ImprovementConfigurationSnapshotRow,
  type ImprovementOpportunitySnapshot
} from "../../src/platform/improvementAnalysisRun";
import { improvementRuntimeProposalVersions } from "../../src/platform/improvementCandidateAnalysis";
import {
  builtinImprovementConfig,
  improvementSchemaVersion,
  partitionImprovementEventsByCaptureAge,
  type ImprovementCandidateInput,
  type ImprovementConfigResponse,
  type ImprovementEventInput,
  type ImprovementFrictionDigest,
  type ImprovementFrictionDigestWindow,
  type ImprovementReleaseInput,
  type ImprovementRollbackInput,
  type ImprovementSummary
} from "../../src/platform/improvementContracts";
import type {
  ImprovementAccountScope,
  ImprovementAdminWriteResult,
  ImprovementAnalysisSession,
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
  status: "active" | "superseded" | "rolled_back";
  stageStartedAt: number;
  /** When the release stopped being active (supersede or rollback); null while active. */
  endedAt: number | null;
  expiresAt: number;
  revision: number;
}

interface StoredCandidate extends ImprovementCandidateInput {
  revision: number;
  status: "evaluated" | "released" | "rejected";
  createdAt: number;
}

export class InMemoryImprovementStore implements ImprovementStore {
  clockOffsetMs = 0;
  readonly events = new Map<
    string,
    {
      fingerprint: string;
      event: ImprovementEventInput;
      receivedAt: number;
      /**
       * occurredAt on the store clock. Tests advance `clockOffsetMs` to simulate days passing while
       * the route still validates occurredAt against the real clock, so the client clock is modeled
       * as in sync with the store clock at receipt: occurredAt + the offset when received.
       */
      occurredAtStoreMs: number;
      /** Mirrors migration 041: GREATEST(occurred_at, received_at) + 90 days on the store clock. */
      expiresAt: number;
      contributorHash: string;
    }
  >();
  /**
   * Mirrors migration 042: `${accountId}:${eventId}` -> replay key that outlives the raw row until
   * both the raw expiry and the occurred-day aggregate expiry (UTC day + 13 months) have passed.
   */
  readonly replayKeys = new Map<string, { fingerprint: string; rawExpiresAt: number; aggregateExpiresAt: number }>();
  /** `${releaseId}\0${contributorHash}` -> assigned_at, written only when getConfig serves a release. */
  readonly assignments = new Map<string, number>();
  readonly datasets = new Map<string, ImprovementAnalysisCandidateRecord["dataset"] & { status: "frozen" | "retired" }>();
  readonly receipts = new Map<string, { datasetId: string; candidate: ImprovementCandidateInput }>();
  readonly candidates = new Map<string, StoredCandidate>();
  /** Candidate ids written by recordAnalysisCandidate (the only ones eligible for reuse). */
  readonly analysisCandidateIds = new Set<string>();
  readonly releases: StoredRelease[] = [];
  analysisWrites = 0;
  /** Tail of the per-account analysis-run queue (stands in for the Postgres account advisory lock). */
  private readonly analysisRunTails = new Map<string, Promise<void>>();

  now(): number {
    return Date.now() + this.clockOffsetMs;
  }

  async appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult> {
    // Mirrors the PostgreSQL store: one capture-age decision per call, on the clock read once here
    // (the receipt time). The client clock is modeled as in sync with the store clock at receipt (see
    // occurredAtStoreMs), so capture age is the real clock minus occurredAt. Age-rejected events get
    // no replay key and no row, and count in `duplicates` only. Retention still runs for an
    // all-too-old batch.
    const receiptRealNowMs = this.now() - this.clockOffsetMs;
    this.runReplayKeyRetention();
    const { withinCap } = partitionImprovementEventsByCaptureAge(events, receiptRealNowMs);
    let accepted = 0;
    for (const event of withinCap) {
      const key = `${scope.accountId}:${event.eventId}`;
      const fingerprint = createHash("sha256").update(JSON.stringify(event)).digest("hex");
      const existingKey = this.replayKeys.get(key);
      if (existingKey) {
        if (existingKey.fingerprint !== fingerprint) throw new ImprovementEventReplayConflictError();
        continue;
      }
      const receivedAt = this.now();
      const occurredAtStoreMs = Date.parse(event.occurredAt) + this.clockOffsetMs;
      const expiresAt = Math.max(occurredAtStoreMs, receivedAt) + improvementAnalysisWindowDays * dayMs;
      const occurredDay = new Date(occurredAtStoreMs);
      const aggregateExpiresAt = Date.UTC(occurredDay.getUTCFullYear(), occurredDay.getUTCMonth() + 13, occurredDay.getUTCDate());
      this.replayKeys.set(key, { fingerprint, rawExpiresAt: expiresAt, aggregateExpiresAt });
      this.events.set(key, {
        fingerprint,
        event: { ...event },
        receivedAt,
        occurredAtStoreMs,
        expiresAt,
        contributorHash
      });
      accepted += 1;
    }
    return { accepted, duplicates: events.length - accepted, expiredPruned: 0 };
  }

  /** Mirrors runMaintenance's event retention: DELETE FROM improvement_events WHERE expires_at <= now. */
  runEventRetention(): number {
    let deleted = 0;
    for (const [key, record] of this.events) {
      if (record.expiresAt <= this.now()) {
        this.events.delete(key);
        deleted += 1;
      }
    }
    return deleted;
  }

  /** Mirrors migration 042's key retention: delete only once both the raw and aggregate expiry passed. */
  runReplayKeyRetention(): number {
    let deleted = 0;
    for (const [key, replayKey] of this.replayKeys) {
      if (replayKey.rawExpiresAt <= this.now() && replayKey.aggregateExpiresAt <= this.now()) {
        this.replayKeys.delete(key);
        deleted += 1;
      }
    }
    return deleted;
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

  async getConfig(_scope: ImprovementAccountScope, contributorHash: string, readOnly = false): Promise<ImprovementConfigResponse> {
    const bucket = Number.parseInt(contributorHash.slice(0, 8), 16) % 100;
    // Mirrors the Postgres join: an active release is never served once its candidate is 'rejected'
    // (an 'expired' candidate's still-unexpired release stays served).
    const active = this.releases
      .filter((release) => {
        const candidate = this.candidates.get(release.candidateId);
        return (
          release.status === "active" &&
          release.expiresAt > this.now() &&
          candidate !== undefined &&
          candidate.status !== "rejected"
        );
      })
      .find((release) =>
        release.stage === "percent_100" ||
        (release.stage === "percent_25" && bucket < 25) ||
        (release.stage === "percent_10" && bucket < 10)
      );
    if (!active) return builtinImprovementConfig;
    const assignmentKey = `${active.releaseId}\0${contributorHash}`;
    if (!readOnly && !this.assignments.has(assignmentKey)) this.assignments.set(assignmentKey, this.now());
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

  async getFrictionDigest(
    _scope: ImprovementAccountScope,
    _window: ImprovementFrictionDigestWindow
  ): Promise<ImprovementFrictionDigest> {
    throw new Error("getFrictionDigest is not implemented in InMemoryImprovementStore; use PostgresImprovementStore.");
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
      !(candidate.status === "evaluated" || candidate.status === "released") ||
      !improvementStatusesReleasable(candidate) ||
      Date.parse(candidate.expiresAt) <= this.now() ||
      Date.parse(release.expiresAt) <= this.now() ||
      // Mirrors PostgresImprovementStore: a release may not outlive its candidate.
      Date.parse(release.expiresAt) > Date.parse(candidate.expiresAt)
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
      prior.endedAt = this.now();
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
      endedAt: null,
      expiresAt: Date.parse(release.expiresAt),
      revision: 1
    });
    candidate.status = "released";
    return { status: "created", revision: 1 };
  }

  async createRollback(_scope: ImprovementAccountScope, rollback: ImprovementRollbackInput): Promise<ImprovementAdminWriteResult> {
    const target = this.releases.find(
      (release) =>
        release.releaseId === rollback.releaseId &&
        release.status === "active" &&
        release.revision === rollback.expectedReleaseRevision
    );
    if (!target) return { status: "blocked", revision: null };
    target.status = "rolled_back";
    target.endedAt = this.now();
    target.revision += 1;
    return { status: "created", revision: target.revision };
  }

  async recordSafetySignal(): Promise<ImprovementAdminWriteResult> {
    return { status: "blocked", revision: null };
  }

  async getOpportunitySnapshot(scope: ImprovementAccountScope): Promise<ImprovementOpportunitySnapshot> {
    const analysisVersions = [improvementAnalysisBaselineConfigVersion, ...improvementRuntimeProposalVersions];
    const servedSince = (version: string): number | null => {
      const starts = this.releases
        .filter((release) => release.configVersion === version && improvementAnalysisServedReleaseStages.includes(release.stage))
        .map((release) => release.stageStartedAt);
      return starts.length === 0 ? null : Math.min(...starts);
    };
    // Mirrors the SQL: a candidate run counts only for a single assigned contributor whose run both
    // OCCURRED and was RECEIVED inside one served release's active window, after the assignment.
    const verifiedByAssignment = (run: {
      version: string;
      contributors: Set<string>;
      firstOccurred: number;
      lastOccurred: number;
      firstReceived: number;
      lastReceived: number;
    }) => {
      if (run.contributors.size !== 1) return false;
      const [contributor] = [...run.contributors];
      return this.releases.some((release) => {
        if (release.configVersion !== run.version || !improvementAnalysisServedReleaseStages.includes(release.stage)) return false;
        const assignedAt = this.assignments.get(`${release.releaseId}\0${contributor}`);
        if (assignedAt === undefined) return false;
        const windowEnd = release.endedAt === null ? release.expiresAt : Math.min(release.expiresAt, release.endedAt);
        const windowStart = Math.max(release.stageStartedAt, assignedAt);
        return (
          run.firstOccurred >= windowStart &&
          run.firstReceived >= windowStart &&
          run.lastOccurred < windowEnd &&
          run.lastReceived < windowEnd
        );
      });
    };
    const runs = new Map<
      string,
      {
        version: string;
        types: Set<string>;
        ok: number;
        failed: number;
        last: number;
        firstOccurred: number;
        lastOccurred: number;
        firstReceived: number;
        lastReceived: number;
        contributors: Set<string>;
      }
    >();
    // Mirrors the SQL window: the retention predicate (expires_at > now), receipt-anchored.
    for (const { event, receivedAt, occurredAtStoreMs, expiresAt, contributorHash } of this.accountEventRecords(scope)) {
      if (!analysisVersions.includes(event.configurationVersion)) continue;
      if (expiresAt <= this.now()) continue;
      const occurred = Date.parse(event.occurredAt);
      const key = `${event.configurationVersion}\0${event.workflowRunId}`;
      const run = runs.get(key) ?? {
        version: event.configurationVersion,
        types: new Set(),
        ok: 0,
        failed: 0,
        last: 0,
        firstOccurred: Number.POSITIVE_INFINITY,
        lastOccurred: Number.NEGATIVE_INFINITY,
        firstReceived: Number.POSITIVE_INFINITY,
        lastReceived: 0,
        contributors: new Set<string>()
      };
      run.types.add(event.eventType);
      if (["ai_succeeded", "sync_succeeded", "parser_completed"].includes(event.eventType)) run.ok += event.count ?? 1;
      if (["ai_failed", "sync_failed"].includes(event.eventType)) run.failed += event.count ?? 1;
      run.last = Math.max(run.last, occurred);
      run.firstOccurred = Math.min(run.firstOccurred, occurredAtStoreMs);
      run.lastOccurred = Math.max(run.lastOccurred, occurredAtStoreMs);
      run.firstReceived = Math.min(run.firstReceived, receivedAt);
      run.lastReceived = Math.max(run.lastReceived, receivedAt);
      run.contributors.add(contributorHash);
      runs.set(key, run);
    }
    const rows = new Map<string, ImprovementConfigurationSnapshotRow>();
    for (const run of runs.values()) {
      const served = run.version === improvementAnalysisBaselineConfigVersion ? null : servedSince(run.version);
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
        lastEventAt: null,
        servedReleaseStartedAt: served === null ? null : new Date(served).toISOString(),
        excludedUnverifiedWorkflows: 0
      };
      rows.set(run.version, row);
      const counted = run.version === improvementAnalysisBaselineConfigVersion || verifiedByAssignment(run);
      if (!counted) {
        row.excludedUnverifiedWorkflows += 1;
        continue;
      }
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
    }
    return {
      windowDays: improvementAnalysisWindowDays,
      eventColumnsRead: improvementOpportunitySnapshotEventColumns,
      rows: [...rows.values()].sort((left, right) => left.configurationVersion.localeCompare(right.configurationVersion)),
      safetySignalConfigVersions: []
    };
  }

  /**
   * TEST-ONLY bootstrap: stands in for a trusted synthetic fixture evaluation, which no code path in
   * the repo produces today. Writes a receipt + candidate directly, never through the analysis.
   */
  seedSyntheticEvaluationCandidate(candidate: ImprovementCandidateInput): void {
    this.receipts.set(candidate.evaluationReceiptId, { datasetId: "synthetic-evaluation-fixture", candidate: { ...candidate } });
    this.candidates.set(candidate.candidateId, { ...candidate, revision: 1, status: "evaluated", createdAt: this.now() });
  }

  async recordAnalysisCandidate(
    scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult> {
    const { candidate, dataset } = record;
    if (scope.synthetic !== (dataset.dataPosture === "synthetic")) {
      throw new Error("Improvement analysis dataset posture does not match the account scope.");
    }
    // Mirrors improvementAnalysisOpenCandidatesSql: open, unexpired analysis candidates whose
    // receipt dataset is still frozen, for the exact versions.
    const openAnalysis = [...this.candidates.values()].filter(
      (stored) =>
        this.analysisCandidateIds.has(stored.candidateId) &&
        (stored.status === "evaluated" || stored.status === "released") &&
        this.datasets.get(this.receipts.get(stored.evaluationReceiptId)?.datasetId ?? "")?.status === "frozen" &&
        stored.changeKind === "runtime_configuration" &&
        stored.riskClass === "nonclinical_runtime" &&
        stored.candidateConfigVersion === candidate.candidateConfigVersion &&
        stored.baselineConfigVersion === candidate.baselineConfigVersion &&
        Date.parse(stored.expiresAt) > this.now()
    );
    // Mirrors the Postgres supersede: adverse evaluated evidence rejects older passing analysis
    // candidates and rolls back their active releases (like createRollback: status, end, revision).
    // Applied only when this write is not blocked (Postgres rolls a blocked write back).
    const superseded =
      candidate.hardGateStatus !== "not_evaluated" && !improvementStatusesReleasable(candidate)
        ? openAnalysis.filter((stored) => stored.candidateId !== candidate.candidateId && improvementStatusesReleasable(stored))
        : [];
    const supersede = () => {
      for (const stored of superseded) {
        stored.status = "rejected";
        stored.revision += 1;
        for (const release of this.releases) {
          if (release.candidateId !== stored.candidateId || release.status !== "active") continue;
          release.status = "rolled_back";
          release.endedAt = this.now();
          release.revision += 1;
        }
      }
    };
    const open = openAnalysis
      .filter(
        (stored) =>
          stored.changeKind === "runtime_configuration" &&
          stored.riskClass === "nonclinical_runtime" &&
          stored.candidateConfigVersion === candidate.candidateConfigVersion &&
          stored.baselineConfigVersion === candidate.baselineConfigVersion &&
          stored.observedProblemCode === candidate.observedProblemCode &&
          stored.hypothesisCode === candidate.hypothesisCode &&
          stored.targetMetric === candidate.targetMetric &&
          stored.rollbackConfigVersion === candidate.rollbackConfigVersion &&
          JSON.stringify(stored.proposedConfig) === JSON.stringify(candidate.proposedConfig) &&
          Date.parse(stored.expiresAt) > this.now()
      )
      .sort((left, right) => right.createdAt - left.createdAt)
      .find((stored) => JSON.stringify(statusTuple(stored)) === JSON.stringify(statusTuple(candidate)));
    if (open) {
      // Mirrors the Postgres fast-path replay check: the same dataset id must hold the same tuple.
      const openDatasetId = this.receipts.get(open.evaluationReceiptId)?.datasetId;
      const openDataset = openDatasetId ? this.datasets.get(openDatasetId) : undefined;
      if (
        openDatasetId === dataset.datasetId &&
        (!openDataset ||
          openDataset.status !== "frozen" ||
          openDataset.datasetVersion !== dataset.datasetVersion ||
          openDataset.dataPosture !== dataset.dataPosture ||
          openDataset.fixtureCount !== dataset.fixtureCount)
      ) {
        return { status: "blocked" };
      }
      supersede();
      return { status: "existing_open_candidate", candidate: storedView(open) };
    }

    this.analysisWrites += 1;
    const existingDataset = this.datasets.get(dataset.datasetId);
    if (
      existingDataset &&
      (existingDataset.status !== "frozen" ||
        existingDataset.datasetVersion !== dataset.datasetVersion ||
        existingDataset.dataPosture !== dataset.dataPosture ||
        existingDataset.fixtureCount !== dataset.fixtureCount)
    ) {
      return { status: "blocked" };
    }
    const existingReceipt = this.receipts.get(candidate.evaluationReceiptId);
    if (existingReceipt && existingReceipt.datasetId !== dataset.datasetId) return { status: "blocked" };
    const stagedDataset = !existingDataset;
    const stagedReceipt = !existingReceipt;
    if (stagedDataset) this.datasets.set(dataset.datasetId, { ...dataset, status: "frozen" });
    if (stagedReceipt) {
      this.receipts.set(candidate.evaluationReceiptId, { datasetId: dataset.datasetId, candidate: { ...candidate } });
    }
    const written = await this.createCandidate(scope, candidate);
    if (written.status === "blocked" || written.revision === null) {
      // Mirror the Postgres rollback: nothing staged by this write survives.
      if (stagedDataset) this.datasets.delete(dataset.datasetId);
      if (stagedReceipt) this.receipts.delete(candidate.evaluationReceiptId);
      return { status: "blocked" };
    }
    this.analysisCandidateIds.add(candidate.candidateId);
    supersede();
    return { status: written.status, candidate: storedView(this.candidates.get(candidate.candidateId)!) };
  }

  /**
   * Mirrors the Postgres account analysis-run lock: runs for one account execute one at a time, in
   * arrival order, and each run's snapshot and write go through the instance methods (so tests can
   * wrap getOpportunitySnapshot to pause a run after its snapshot).
   */
  async withExclusiveAnalysisRun<T>(
    scope: ImprovementAccountScope,
    operation: (session: ImprovementAnalysisSession) => Promise<T>
  ): Promise<T> {
    const previous = this.analysisRunTails.get(scope.accountId) ?? Promise.resolve();
    let releaseLock!: () => void;
    const held = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const tail = previous.then(() => held);
    this.analysisRunTails.set(scope.accountId, tail);
    await previous;
    try {
      return await operation({
        getOpportunitySnapshot: () => this.getOpportunitySnapshot(scope),
        recordAnalysisCandidate: (record) => this.recordAnalysisCandidate(scope, record)
      });
    } finally {
      releaseLock();
      if (this.analysisRunTails.get(scope.accountId) === tail) this.analysisRunTails.delete(scope.accountId);
    }
  }

  private accountEventRecords(scope: ImprovementAccountScope) {
    return [...this.events.entries()]
      .filter(([key]) => key.startsWith(`${scope.accountId}:`))
      .map(([, value]) => value);
  }

  private accountEvents(scope: ImprovementAccountScope): ImprovementEventInput[] {
    return [...this.events.entries()]
      .filter(([key]) => key.startsWith(`${scope.accountId}:`))
      .map(([, value]) => value.event);
  }
}

function storedView(stored: StoredCandidate): ImprovementAnalysisStoredCandidate {
  return {
    candidateId: stored.candidateId,
    revision: stored.revision,
    status: stored.status,
    changeKind: stored.changeKind,
    riskClass: stored.riskClass,
    baselineConfigVersion: stored.baselineConfigVersion,
    candidateConfigVersion: stored.candidateConfigVersion,
    rollbackConfigVersion: stored.rollbackConfigVersion,
    sampleCount: stored.sampleCount,
    baselineMetricBasisPoints: stored.baselineMetricBasisPoints,
    candidateMetricBasisPoints: stored.candidateMetricBasisPoints,
    hardGateStatus: stored.hardGateStatus,
    dataQualityStatus: stored.dataQualityStatus,
    correctionRegressionStatus: stored.correctionRegressionStatus,
    reworkRegressionStatus: stored.reworkRegressionStatus,
    errorRegressionStatus: stored.errorRegressionStatus,
    abandonmentRegressionStatus: stored.abandonmentRegressionStatus,
    expiresAt: stored.expiresAt
  };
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
