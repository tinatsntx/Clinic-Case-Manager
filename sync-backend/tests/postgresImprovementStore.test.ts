import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import type { CaseProofAccountMembershipRecord, CaseProofAccountStore } from "../src/platform/caseProofAccountStoreContract";
import {
  improvementAnalysisReadableEventColumns,
  planImprovementAnalysis,
  runImprovementAnalysis,
  type ImprovementAnalysisCandidateRecord
} from "../src/platform/improvementAnalysisRun";
import {
  builtinImprovementConfig,
  improvementEventBatchSchemaVersion,
  improvementEventSchemaVersion,
  improvementMaxCaptureAgeMs,
  improvementSchemaVersion,
  type ImprovementCandidateInput,
  type ImprovementEventInput,
  type ImprovementReleaseInput
} from "../src/platform/improvementContracts";
import {
  ImprovementEventReplayConflictError,
  type ImprovementAccountScope,
  type ImprovementAnalysisSession
} from "../src/platform/improvementStore";
import {
  improvementAnalysisOpenCandidatesSql,
  improvementAnalysisFinalSafetyCheckSql,
  improvementAnalysisRollbackSupersededReleasesSql,
  improvementAnalysisRunLockKey,
  improvementAnalysisStoredDatasetSql,
  improvementAnalysisSupersedeCandidateSql,
  improvementEventReplayKeyFingerprintSql,
  improvementEventReplayKeyInsertSql,
  improvementEventReplayKeyRetentionAccountSql,
  improvementEventRetentionAccountSql,
  improvementEventRetentionGlobalSql,
  improvementOpportunitySnapshotEventColumns,
  improvementOpportunitySnapshotEventsSql,
  improvementOpportunitySnapshotSafetySql,
  PostgresImprovementStore,
  type ImprovementConnectionProvider,
  type ImprovementTransactionClient
} from "../src/platform/postgresImprovementStore";
import { improvementRuntimeProposalVersions } from "../src/platform/improvementCandidateAnalysis";
import {
  improvedCandidate,
  lowCompletionBaseline,
  regressedCandidate,
  snapshot as analysisSnapshot,
  syntheticAdminScope,
  syntheticAnalysisNow,
  unverifiedCandidate
} from "./helpers/improvementAnalysisFixtures";
import { InMemoryImprovementStore } from "./helpers/inMemoryImprovementStore";

const accountId = "10000000-0000-4000-8000-000000000001";
const scope: ImprovementAccountScope = {
  accountId,
  accountKind: "demo",
  userId: "synthetic-user",
  membershipRole: "operator",
  synthetic: true
};

function event(): ImprovementEventInput {
  return {
    schemaVersion: improvementEventSchemaVersion,
    eventId: "20000000-0000-4000-8000-000000000002",
    workflowRunId: "30000000-0000-4000-8000-000000000003",
    occurredAt: "2026-08-20T12:00:00.000Z",
    appSurface: "iphone",
    workflow: "case_import",
    stage: "ai_review",
    eventType: "ai_succeeded",
    appVersion: "2.4.0",
    buildVersion: "20400",
    configurationVersion: "bounded.v1",
    promptVersion: "prompt.v1",
    modelLabel: "safe-model.v1",
    evaluatorVersion: "eval.v1"
  };
}

class EventTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  /** Raw improvement_events rows (event_id -> fingerprint); tests clear it to simulate raw expiry. */
  readonly eventFingerprints = new Map<string, string>();
  /** improvement_event_replay_keys rows (event_id -> fingerprint), retained past raw expiry. */
  readonly replayKeys = new Map<string, string>();
  releaseCount = 0;

  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/DELETE FROM improvement_events/iu.test(text) && /COUNT\(\*\) AS expired_pruned FROM expired/u.test(text)) {
      return { rows: [{ expired_pruned: "1" }] };
    }
    if (text === improvementEventReplayKeyInsertSql) {
      const eventId = String(values?.[3]);
      if (this.replayKeys.has(eventId)) return { rows: [] };
      this.replayKeys.set(eventId, String(values?.[4]));
      return { rows: [{ event_id: eventId }] };
    }
    if (text === improvementEventReplayKeyFingerprintSql) {
      const fingerprint = this.replayKeys.get(String(values?.[1]));
      return { rows: fingerprint ? [{ event_fingerprint: fingerprint }] : [] };
    }
    if (/INSERT INTO improvement_events/iu.test(text)) {
      const eventId = String(values?.[3]);
      if (this.eventFingerprints.has(eventId)) return { rows: [] };
      this.eventFingerprints.set(eventId, String(values?.[27]));
      return { rows: [{ event_id: eventId }] };
    }
    if (/SELECT event_fingerprint FROM improvement_events/iu.test(text)) {
      const fingerprint = this.eventFingerprints.get(String(values?.[1]));
      return { rows: fingerprint ? [{ event_fingerprint: fingerprint }] : [] };
    }
    return { rows: [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class EventPool implements ImprovementConnectionProvider {
  readonly transaction = new EventTransaction();
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

class SummaryPool implements ImprovementConnectionProvider {
  readonly queries: string[] = [];
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("not used");
  }
  async query(text: string) {
    this.queries.push(text);
    if (/COUNT\(DISTINCT contributor_hash\)/iu.test(text)) {
      return { rows: [{ contributor_count: "4" }] };
    }
    if (/GROUP BY event_type/iu.test(text)) {
      return { rows: [{ event_type: "ai_succeeded", event_count: "8" }] };
    }
    if (/GROUP BY role_class/iu.test(text)) {
      return { rows: [{ role_class: "operator", event_count: "8", contributor_count: "4" }] };
    }
    return { rows: [{ event_count: "8", last_event_at: "2026-08-20T12:00:00.000Z" }] };
  }
}

class MaintenancePool implements ImprovementConnectionProvider {
  readonly queries: string[] = [];
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("not used");
  }
  async query(text: string) {
    this.queries.push(text);
    return { rows: [] };
  }
}

class SparseRoleSummaryPool implements ImprovementConnectionProvider {
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("not used");
  }
  async query(text: string) {
    if (/COUNT\(DISTINCT contributor_hash\).*FROM improvement_events/isu.test(text) && !/GROUP BY role_class/iu.test(text)) {
      return { rows: [{ contributor_count: "6" }] };
    }
    if (/GROUP BY event_type/iu.test(text)) return { rows: [] };
    if (/GROUP BY role_class/iu.test(text)) {
      return {
        rows: [
          { role_class: "operator", event_count: "10", contributor_count: "5" },
          { role_class: "owner", event_count: "1", contributor_count: "1" }
        ]
      };
    }
    return { rows: [{ event_count: "11", last_event_at: "2026-08-20T12:00:00.000Z" }] };
  }
}

class SyntheticConfigPool implements ImprovementConnectionProvider {
  readonly queries: string[] = [];
  constructor(private readonly releases: Record<string, unknown>[] = [{
    release_id: "70000000-0000-4000-8000-000000000007",
    stage: "synthetic",
    config_version: "candidate.v1",
    layout_density: "compact",
    default_tab: "cases",
    default_sort: "updated_desc",
    optional_shortcuts: ["new_case"],
    workflow_presentation: "guided"
  }]) {}
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("not used");
  }
  async query(text: string) {
    this.queries.push(text);
    if (/FROM improvement_releases release/iu.test(text)) {
      return { rows: this.releases };
    }
    return { rows: [] };
  }
}

class CandidateConflictTransaction implements ImprovementTransactionClient {
  readonly queries: string[] = [];
  releaseCount = 0;
  constructor(private readonly receiptRows: Record<string, unknown>[] = [{
    baseline_version: "builtin.v1",
    candidate_version: "candidate.v1",
    target_metric: "completion_rate",
    baseline_metric_basis_points: 8000,
    candidate_metric_basis_points: 8500,
    sample_count: 100,
    hard_gate_status: "passed",
    data_quality_status: "clear",
    correction_regression_status: "clear",
    rework_regression_status: "clear",
    error_regression_status: "clear",
    abandonment_regression_status: "clear"
  }]) {}
  async query(text: string) {
    this.queries.push(text);
    if (/FROM improvement_evaluation_receipts/iu.test(text)) {
      return { rows: this.receiptRows };
    }
    if (/SELECT layout_density/iu.test(text)) {
      return {
        rows: [{
          layout_density: "comfortable",
          default_tab: "overview",
          default_sort: "updated_desc",
          optional_shortcuts: [],
          workflow_presentation: "standard"
        }]
      };
    }
    return { rows: [] };
  }
  release(): void {
    this.releaseCount += 1;
  }
}

class CandidateConflictPool implements ImprovementConnectionProvider {
  readonly transaction: CandidateConflictTransaction;
  constructor(receiptRows?: Record<string, unknown>[]) {
    this.transaction = new CandidateConflictTransaction(receiptRows);
  }
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

class ReleaseTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  releaseCount = 0;

  constructor(
    private readonly candidateRow: Record<string, unknown>,
    private readonly history: Record<string, unknown>[],
    private readonly workflowCount: number,
    private readonly safetyRows: Record<string, unknown>[] = []
  ) {}

  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/SELECT revision, candidate_id, stage, expires_at/iu.test(text)) return { rows: [] };
    if (/SELECT revision, change_kind, risk_class/iu.test(text)) return { rows: [this.candidateRow] };
    if (/SELECT release_id, stage, status, stage_started_at/iu.test(text)) return { rows: this.history };
    if (/COUNT\(DISTINCT (?:event\.)?workflow_run_id\)/iu.test(text)) {
      return {
        rows: [{
          workflow_count: String(this.workflowCount),
          window_started_at: "2026-08-01T00:00:00.000Z",
          window_ended_at: "2026-08-20T00:00:00.000Z"
        }]
      };
    }
    if (/SELECT signal_type\s+FROM improvement_safety_signals/iu.test(text)) return { rows: this.safetyRows };
    if (/INSERT INTO improvement_releases/iu.test(text)) return { rows: [{ revision: 1 }] };
    if (/UPDATE improvement_releases\s+SET status = 'rolled_back'/iu.test(text)) {
      return { rows: [{ release_id: this.history[0]?.release_id }] };
    }
    return { rows: [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class ReleasePool implements ImprovementConnectionProvider {
  readonly transaction: ReleaseTransaction;
  constructor(
    candidateRow: Record<string, unknown>,
    history: Record<string, unknown>[],
    workflowCount: number,
    safetyRows: Record<string, unknown>[] = []
  ) {
    this.transaction = new ReleaseTransaction(candidateRow, history, workflowCount, safetyRows);
  }
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

class SafetySignalTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  releaseCount = 0;
  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/INSERT INTO improvement_safety_signals/iu.test(text)) {
      return { rows: [{ signal_id: values?.[3] }] };
    }
    if (/UPDATE improvement_releases release/iu.test(text)) {
      return {
        rows: [{
          release_id: "70000000-0000-4000-8000-000000000007",
          rollback_config_version: "builtin.v1"
        }]
      };
    }
    return { rows: [] };
  }
  release(): void {
    this.releaseCount += 1;
  }
}

class SafetySignalPool implements ImprovementConnectionProvider {
  readonly transaction = new SafetySignalTransaction();
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

class RollbackTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  releaseCount = 0;
  constructor(
    private readonly existingRows: Record<string, unknown>[],
    private readonly insertSucceeds = true
  ) {}
  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/SELECT release_id, target_config_version, reason_code/iu.test(text)) {
      return { rows: this.existingRows };
    }
    if (/UPDATE improvement_releases release/iu.test(text)) return { rows: [{ revision: 2 }] };
    if (/INSERT INTO improvement_rollbacks/iu.test(text)) {
      return { rows: this.insertSucceeds ? [{ rollback_id: values?.[3] }] : [] };
    }
    return { rows: [] };
  }
  release(): void {
    this.releaseCount += 1;
  }
}

class RollbackPool implements ImprovementConnectionProvider {
  readonly transaction: RollbackTransaction;
  constructor(existingRows: Record<string, unknown>[] = [], insertSucceeds = true) {
    this.transaction = new RollbackTransaction(existingRows, insertSucceeds);
  }
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

function candidate(): ImprovementCandidateInput {
  return {
    schemaVersion: improvementSchemaVersion,
    candidateId: "40000000-0000-4000-8000-000000000004",
    evaluationReceiptId: "41000000-0000-4000-8000-000000000004",
    observedProblemCode: "low_completion",
    hypothesisCode: "simplify_layout",
    changeKind: "runtime_configuration",
    targetMetric: "completion_rate",
    riskClass: "nonclinical_runtime",
    baselineConfigVersion: "builtin.v1",
    candidateConfigVersion: "candidate.v1",
    rollbackConfigVersion: "builtin.v1",
    proposedConfig: {
      layoutDensity: "compact",
      defaultTab: "cases",
      defaultSort: "updated_desc",
      optionalShortcuts: ["new_case"],
      workflowPresentation: "guided"
    },
    baselineMetricBasisPoints: 8000,
    candidateMetricBasisPoints: 8500,
    sampleCount: 100,
    hardGateStatus: "passed",
    dataQualityStatus: "clear",
    correctionRegressionStatus: "clear",
    reworkRegressionStatus: "clear",
    errorRegressionStatus: "clear",
    abandonmentRegressionStatus: "clear",
    expiresAt: "2026-09-20T00:00:00.000Z"
  };
}

/**
 * Expires 60 days out, past releaseInput()'s 30 days: both read Date.now() when called, so equal
 * offsets would let a release built a few ms later outlive the candidate and be blocked.
 */
function releasableCandidateRow(overrides: Record<string, unknown> = {}) {
  return {
    revision: 1,
    change_kind: "runtime_configuration",
    risk_class: "nonclinical_runtime",
    hard_gate_status: "passed",
    data_quality_status: "clear",
    correction_regression_status: "clear",
    rework_regression_status: "clear",
    error_regression_status: "clear",
    abandonment_regression_status: "clear",
    candidate_config_version: "candidate.v1",
    rollback_config_version: "builtin.v1",
    sample_count: 100,
    expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1_000).toISOString(),
    status: "evaluated",
    ...overrides
  };
}

function releaseInput(stage: "synthetic" | "percent_10" | "percent_25" | "percent_100") {
  return {
    schemaVersion: improvementSchemaVersion,
    releaseId: "60000000-0000-4000-8000-000000000006",
    candidateId: candidate().candidateId,
    stage,
    expectedCandidateRevision: 1,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString()
  } as const;
}

function rollbackInput() {
  return {
    schemaVersion: improvementSchemaVersion,
    rollbackId: "90000000-0000-4000-8000-000000000009",
    releaseId: "70000000-0000-4000-8000-000000000007",
    expectedReleaseRevision: 1,
    targetConfigVersion: "builtin.v1",
    reasonCode: "owner_stop"
  } as const;
}

function priorRelease(stage: string, daysAgo: number) {
  return {
    release_id: "50000000-0000-4000-8000-000000000005",
    stage,
    status: "active",
    stage_started_at: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1_000).toISOString(),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString()
  };
}

function releaseHistoryThrough(stage: "synthetic" | "percent_10" | "percent_25", lastStageDaysAgo: number) {
  const stages = ["synthetic", "percent_10", "percent_25"] as const;
  const included = stages.slice(0, stages.indexOf(stage) + 1);
  return included.map((entry, index) => ({
    release_id: `${index + 5}0000000-0000-4000-8000-00000000000${index + 5}`,
    stage: entry,
    status: index === included.length - 1 ? "active" : "superseded",
    stage_started_at: new Date(
      Date.now() - (lastStageDaysAgo + (included.length - index - 1) * 15) * 24 * 60 * 60 * 1_000
    ).toISOString(),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString()
  }));
}

const proposalVersionsForTest = [...improvementRuntimeProposalVersions];

/**
 * Read-only snapshot fake that interprets the two snapshot queries: safety signals (honouring
 * `= ANY($2)` and any LIMIT, so a capped query would visibly miss signals) and the per-version
 * events aggregate (whose assignment/window verification runs inside the database).
 */
class SnapshotPool implements ImprovementConnectionProvider {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  constructor(
    private readonly safetyVersions: string[] = ["runtime.rework-guided.v1"],
    private readonly eventRows: Record<string, unknown>[] = [
      {
        configuration_version: "builtin.v1",
        started_workflows: "150",
        completed_workflows: "110",
        abandoned_workflows: "4",
        corrected_workflows: "3",
        reworked_workflows: "2",
        successful_operations: "20",
        failed_operations: "1",
        inconsistent_workflows: "0",
        excluded_unverified_workflows: "0",
        served_release_started_at: null,
        last_event_at: new Date("2026-11-23T17:30:00.000Z")
      }
    ]
  ) {}
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("snapshot must not open a write transaction");
  }
  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/FROM improvement_safety_signals/iu.test(text)) {
      let versions = [...new Set(this.safetyVersions)].sort();
      if (/configuration_version = ANY\(\$2::text\[\]\)/u.test(text)) {
        const allowed = values?.[1] as string[];
        versions = versions.filter((version) => allowed.includes(version));
      }
      const limit = text.match(/LIMIT (\d+)/u);
      if (limit) versions = versions.slice(0, Number(limit[1]));
      return { rows: versions.map((configuration_version) => ({ configuration_version })) };
    }
    if (text === improvementOpportunitySnapshotEventsSql) return { rows: this.eventRows };
    throw new Error(`unexpected snapshot query: ${text}`);
  }
}

function analysisRecord(rows = [lowCompletionBaseline, improvedCandidate]): ImprovementAnalysisCandidateRecord {
  const plan = planImprovementAnalysis(syntheticAdminScope, analysisSnapshot(rows), syntheticAnalysisNow);
  if (plan.kind !== "record") throw new Error("fixture must produce a record");
  return plan.record;
}

/** Full candidate row as improvementAnalysisOpenCandidatesSql returns it, for an analysis-generated candidate. */
function openCandidateRow(record: ImprovementAnalysisCandidateRecord, overrides: Record<string, unknown> = {}) {
  const { candidate, dataset } = record;
  return {
    candidate_id: candidate.candidateId,
    revision: 1,
    status: "evaluated",
    evaluation_receipt_id: candidate.evaluationReceiptId,
    observed_problem_code: candidate.observedProblemCode,
    hypothesis_code: candidate.hypothesisCode,
    change_kind: candidate.changeKind,
    target_metric: candidate.targetMetric,
    risk_class: candidate.riskClass,
    baseline_config_version: candidate.baselineConfigVersion,
    candidate_config_version: candidate.candidateConfigVersion,
    rollback_config_version: candidate.rollbackConfigVersion,
    baseline_metric_basis_points: candidate.baselineMetricBasisPoints,
    candidate_metric_basis_points: candidate.candidateMetricBasisPoints,
    sample_count: candidate.sampleCount,
    hard_gate_status: candidate.hardGateStatus,
    data_quality_status: candidate.dataQualityStatus,
    correction_regression_status: candidate.correctionRegressionStatus,
    rework_regression_status: candidate.reworkRegressionStatus,
    error_regression_status: candidate.errorRegressionStatus,
    abandonment_regression_status: candidate.abandonmentRegressionStatus,
    expires_at: new Date(candidate.expiresAt),
    dataset_id: dataset.datasetId,
    dataset_version: dataset.datasetVersion,
    data_posture: dataset.dataPosture,
    fixture_count: dataset.fixtureCount,
    dataset_status: "frozen",
    ...overrides
  };
}

function proposedConfigRow(record: ImprovementAnalysisCandidateRecord): Record<string, unknown> {
  const config = record.candidate.proposedConfig;
  return {
    layout_density: config.layoutDensity,
    default_tab: config.defaultTab,
    default_sort: config.defaultSort,
    optional_shortcuts: [...config.optionalShortcuts],
    workflow_presentation: config.workflowPresentation
  };
}

type FakeTables = {
  datasets: Map<string, Record<string, unknown>>;
  receipts: Map<string, Record<string, unknown>>;
  configs: Map<string, Record<string, unknown>>;
  candidates: Map<string, Record<string, unknown>>;
  events: Array<{ account_id: string; event_id: string; expires_at: Date }>;
  /** improvement_releases rows by release_id. */
  releases: Map<string, Record<string, unknown>>;
  /** improvement_rollbacks rows, in insert order. */
  rollbacks: Array<Record<string, unknown>>;
};

/** Migration 035 improvement_rollbacks.reason_code CHECK list. */
const migrationRollbackReasonCodes = [
  "safety_gate_failed",
  "data_ambiguity",
  "correction_regression",
  "rework_regression",
  "error_regression",
  "abandonment_regression",
  "owner_stop"
];

/**
 * Scripted transaction that stores datasets, receipts, configs, candidates, releases, and rollbacks
 * in memory with real BEGIN/COMMIT/ROLLBACK semantics, plus a tiny improvement_events table so any
 * retention DELETE would visibly remove another account's expired rows.
 */
class AnalysisTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  tables: FakeTables = {
    datasets: new Map(),
    receipts: new Map(),
    configs: new Map(),
    candidates: new Map(),
    events: [],
    releases: new Map(),
    rollbacks: []
  };
  private savepoint: FakeTables | null = null;
  /** BEGIN-time copies of openRows (mutated in place by supersede) and superseded's length. */
  private openRowsSavepoint: Record<string, unknown>[] | null = null;
  private supersededSavepoint = 0;
  releaseCount = 0;
  /** Candidate ids the supersede UPDATE rejected; ROLLBACK truncates it to its BEGIN length. */
  readonly superseded: string[] = [];

  constructor(
    private readonly openRows: Record<string, unknown>[] = [],
    preexistingConfig?: { version: string; row: Record<string, unknown> }
  ) {
    if (preexistingConfig) this.tables.configs.set(preexistingConfig.version, preexistingConfig.row);
  }

  get receipts() {
    return this.tables.receipts;
  }
  get datasets() {
    return this.tables.datasets;
  }
  get candidates() {
    return this.tables.candidates;
  }

  private copyTables(tables: FakeTables): FakeTables {
    return {
      datasets: new Map(tables.datasets),
      receipts: new Map(tables.receipts),
      configs: new Map(tables.configs),
      candidates: new Map(tables.candidates),
      events: [...tables.events],
      releases: new Map([...tables.releases].map(([releaseId, row]) => [releaseId, { ...row }])),
      rollbacks: tables.rollbacks.map((row) => ({ ...row }))
    };
  }

  /** Status of a candidate as stored: an open-candidate row (mutated by supersede) or an inserted one. */
  private candidateStatus(candidateId: string): unknown {
    return (this.openRows.find((row) => row.candidate_id === candidateId) ?? this.tables.candidates.get(candidateId))?.status;
  }

  /**
   * getConfig's served-release read (a pool query against committed state). Models the SQL: active,
   * unexpired, account-scoped releases joined to their config, and to an existing, non-rejected
   * candidate only when the SQL joins improvement_candidates with candidate.status <> 'rejected'.
   */
  activeReleaseConfigRows(text: string, values: unknown[] = []): Record<string, unknown>[] {
    const excludesRejectedCandidate =
      /INNER JOIN improvement_candidates candidate[\s\S]*candidate\.status <> 'rejected'/u.test(text);
    return [...this.tables.releases.values()]
      .filter((release) => {
        const status = this.candidateStatus(String(release.candidate_id));
        return (
          release.account_id === values[0] &&
          release.status === "active" &&
          new Date(String(release.expires_at)).getTime() > Date.now() &&
          (!excludesRejectedCandidate || (status !== undefined && status !== "rejected"))
        );
      })
      .flatMap((release) => {
        const config = this.tables.configs.get(String(release.config_version));
        return config
          ? [{ release_id: release.release_id, stage: release.stage, config_version: release.config_version, ...config }]
          : [];
      });
  }

  async query(text: string, values: unknown[] = []) {
    this.queries.push({ text, values });
    if (text === "BEGIN") {
      this.savepoint = this.copyTables(this.tables);
      this.openRowsSavepoint = this.openRows.map((row) => ({ ...row }));
      this.supersededSavepoint = this.superseded.length;
      return { rows: [] };
    }
    if (text === "COMMIT") {
      this.savepoint = null;
      this.openRowsSavepoint = null;
      return { rows: [] };
    }
    if (text === "ROLLBACK") {
      if (this.savepoint) this.tables = this.savepoint;
      this.savepoint = null;
      if (this.openRowsSavepoint) {
        // Restore in place: tests hold references to the seeded row objects.
        this.openRows.forEach((row, index) => {
          for (const key of Object.keys(row)) delete row[key];
          Object.assign(row, this.openRowsSavepoint![index]);
        });
        this.superseded.length = this.supersededSavepoint;
      }
      this.openRowsSavepoint = null;
      return { rows: [] };
    }
    if (/DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP/u.test(text)) {
      const before = this.tables.events.length;
      this.tables.events = this.tables.events.filter((row) => row.expires_at.getTime() > Date.now());
      return { rows: [{ expired_pruned: String(before - this.tables.events.length) }] };
    }
    if (text === improvementAnalysisOpenCandidatesSql) return { rows: this.openRows };
    if (text === improvementAnalysisSupersedeCandidateSql) {
      const row = this.openRows.find(
        (entry) =>
          entry.candidate_id === values[1] &&
          entry.revision === values[2] &&
          (entry.status === "evaluated" || entry.status === "released")
      );
      if (!row) return { rows: [] };
      row.status = "rejected";
      row.revision = Number(row.revision) + 1;
      this.superseded.push(String(row.candidate_id));
      return { rows: [{ revision: row.revision }] };
    }
    if (text === improvementAnalysisRollbackSupersededReleasesSql) {
      const rolledBack: Array<{ release_id: unknown; revision: number }> = [];
      for (const [releaseId, release] of this.tables.releases) {
        if (release.account_id !== values[0] || release.candidate_id !== values[1] || release.status !== "active") continue;
        const revision = Number(release.revision) + 1;
        this.tables.releases.set(releaseId, { ...release, status: "rolled_back", revision });
        rolledBack.push({ release_id: release.release_id, revision });
      }
      return { rows: rolledBack };
    }
    if (/INSERT INTO improvement_rollbacks/iu.test(text)) {
      // Migration 035: improvement_rollbacks_release_fk, improvement_rollbacks_config_fk, reason_code CHECK.
      if (!this.tables.releases.has(String(values[4]))) {
        throw Object.assign(new Error("violates foreign key constraint \"improvement_rollbacks_release_fk\""), { code: "23503" });
      }
      if (!this.tables.configs.has(String(values[5]))) {
        throw Object.assign(new Error("violates foreign key constraint \"improvement_rollbacks_config_fk\""), { code: "23503" });
      }
      if (!migrationRollbackReasonCodes.includes(String(values[6]))) {
        throw Object.assign(new Error("violates check constraint on improvement_rollbacks.reason_code"), { code: "23514" });
      }
      this.tables.rollbacks.push({
        account_id: values[0],
        rollback_id: values[3],
        release_id: values[4],
        target_config_version: values[5],
        reason_code: values[6],
        automatic: /\bautomatic\b/u.test(text) && /\bTRUE\b/u.test(text),
        trigger_event_id: values.length > 7 ? values[7] : null
      });
      return { rows: [{ rollback_id: values[3] }] };
    }
    if (text === improvementAnalysisStoredDatasetSql) {
      const row = this.tables.datasets.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    if (/INSERT INTO improvement_workflow_configs/iu.test(text)) {
      const version = /'builtin\.v1'/u.test(text) ? "builtin.v1" : String(values[3]);
      if (!this.tables.configs.has(version)) {
        this.tables.configs.set(
          version,
          version === "builtin.v1"
            ? { layout_density: "comfortable", default_tab: "overview", default_sort: "updated_desc", optional_shortcuts: [], workflow_presentation: "standard" }
            : { layout_density: values[5], default_tab: values[6], default_sort: values[7], optional_shortcuts: values[8], workflow_presentation: values[9] }
        );
      }
      return { rows: [] };
    }
    if (/INSERT INTO improvement_evaluation_datasets/iu.test(text)) {
      const datasetId = String(values[3]);
      if (!this.tables.datasets.has(datasetId)) {
        this.tables.datasets.set(datasetId, {
          dataset_version: values[4],
          data_posture: values[5],
          fixture_count: values[6],
          status: "frozen"
        });
      }
      return { rows: [] };
    }
    if (/INSERT INTO improvement_evaluation_receipts/iu.test(text)) {
      const receiptId = String(values[3]);
      if (!this.tables.receipts.has(receiptId)) {
        this.tables.receipts.set(receiptId, {
          dataset_id: values[4],
          baseline_version: values[5],
          candidate_version: values[6],
          target_metric: values[7],
          baseline_metric_basis_points: values[8],
          candidate_metric_basis_points: values[9],
          sample_count: values[10],
          hard_gate_status: values[11],
          data_quality_status: values[12],
          correction_regression_status: values[13],
          rework_regression_status: values[14],
          error_regression_status: values[15],
          abandonment_regression_status: values[16]
        });
      }
      return { rows: [] };
    }
    if (/FROM improvement_evaluation_receipts/iu.test(text)) {
      const row = this.tables.receipts.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    if (/SELECT layout_density/iu.test(text)) {
      const row = this.tables.configs.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    if (/SELECT 1 FROM improvement_workflow_configs/iu.test(text)) {
      return { rows: this.tables.configs.has(String(values[1])) ? [{ "?column?": 1 }] : [] };
    }
    if (/INSERT INTO improvement_candidates/iu.test(text)) {
      const candidateId = String(values[3]);
      if (this.tables.candidates.has(candidateId)) return { rows: [] };
      this.tables.candidates.set(candidateId, {
        candidate_id: candidateId,
        revision: 1,
        status: "evaluated",
        evaluation_receipt_id: values[4],
        observed_problem_code: values[6],
        hypothesis_code: values[7],
        change_kind: values[8],
        target_metric: values[9],
        risk_class: values[10],
        baseline_config_version: values[11],
        candidate_config_version: values[12],
        rollback_config_version: values[13],
        baseline_metric_basis_points: values[14],
        candidate_metric_basis_points: values[15],
        sample_count: values[16],
        hard_gate_status: values[17],
        data_quality_status: values[18],
        correction_regression_status: values[19],
        rework_regression_status: values[20],
        error_regression_status: values[21],
        abandonment_regression_status: values[22],
        expires_at: values[23]
      });
      return { rows: [{ revision: 1 }] };
    }
    if (/SELECT revision, evaluation_receipt_id/iu.test(text) || /SELECT candidate_id, revision, status, change_kind/iu.test(text)) {
      const row = this.tables.candidates.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    return { rows: [] };
  }

  release(): void {
    this.releaseCount += 1;
  }

  inserts(table: string): number {
    return this.queries.filter((query) => new RegExp(`INSERT INTO ${table}\\b`, "iu").test(query.text)).length;
  }
}

class AnalysisPool implements ImprovementConnectionProvider {
  constructor(readonly transaction: AnalysisTransaction) {}
  async connect() {
    return this.transaction;
  }
  async query(_text: string, _values?: unknown[]) {
    return { rows: [] };
  }
}

/**
 * AnalysisPool whose direct (non-transaction) queries read the transaction's committed tables, so
 * getConfig sees what the analysis write committed. Logs its own queries.
 */
class AnalysisConfigPool implements ImprovementConnectionProvider {
  readonly directQueries: Array<{ text: string; values?: unknown[] }> = [];
  constructor(readonly transaction: AnalysisTransaction) {}
  async connect() {
    return this.transaction;
  }
  async query(text: string, values: unknown[] = []): Promise<{ rows: Record<string, unknown>[] }> {
    this.directQueries.push({ text, values });
    if (/FROM improvement_releases release/iu.test(text)) {
      return { rows: this.transaction.activeReleaseConfigRows(text, values) };
    }
    return { rows: [] };
  }
}

/** Puts an active improvement_releases row (revision 1) for a candidate into the fake tables. */
function seedActiveRelease(
  transaction: AnalysisTransaction,
  record: ImprovementAnalysisCandidateRecord,
  releaseId: string,
  stage: ImprovementReleaseInput["stage"] = "percent_10"
): void {
  transaction.tables.configs.set(record.candidate.candidateConfigVersion, proposedConfigRow(record));
  transaction.tables.releases.set(releaseId, {
    account_id: syntheticAdminScope.accountId,
    release_id: releaseId,
    candidate_id: record.candidate.candidateId,
    config_version: record.candidate.candidateConfigVersion,
    stage,
    status: "active",
    revision: 1,
    expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1_000)
  });
}

/** A contributor hash in canary bucket 0, so every served stage (percent_10 and up) includes it. */
const canaryBucketZeroContributor = "0".repeat(64);
const releasedPassingReleaseId = "90000000-0000-4000-8000-0000000000f7";

/**
 * Interleaving harness: one shared safety-signal table read by both the snapshot (pool.query) and
 * the analysis transaction's final in-lock safety check. A test can "commit" a signal between the
 * snapshot and the write by pushing into `signals`.
 */
class InterleavingTransaction extends AnalysisTransaction {
  /** Snapshot reads inside the analysis session; set by InterleavingPool. */
  snapshotSource: SnapshotPool | null = null;
  /** Runs right after the session's snapshot reads (simulates a commit by another writer). */
  afterSnapshot: (() => void) | null = null;
  constructor(
    private readonly signals: string[],
    openRows: Record<string, unknown>[] = [],
    preexistingConfig?: { version: string; row: Record<string, unknown> }
  ) {
    super(openRows, preexistingConfig);
  }
  override async query(text: string, values: unknown[] = []) {
    if (text === improvementAnalysisFinalSafetyCheckSql) {
      this.queries.push({ text, values });
      return { rows: this.signals.includes(String(values[1])) ? [{ "?column?": 1 }] : [] };
    }
    if (this.snapshotSource && (text === improvementOpportunitySnapshotEventsSql || text === improvementOpportunitySnapshotSafetySql)) {
      this.queries.push({ text, values });
      const result = await this.snapshotSource.query(text, values);
      if (text === improvementOpportunitySnapshotSafetySql) this.afterSnapshot?.();
      return result;
    }
    return super.query(text, values);
  }
}

class InterleavingPool implements ImprovementConnectionProvider {
  readonly snapshotPool: SnapshotPool;
  constructor(readonly transaction: InterleavingTransaction, signals: string[], eventRows: Record<string, unknown>[]) {
    this.snapshotPool = new SnapshotPool(signals, eventRows);
    transaction.snapshotSource = this.snapshotPool;
  }
  /** Queries sent outside any transaction (the analysis run must send none). */
  readonly directQueries: string[] = [];
  async connect() {
    return this.transaction;
  }
  async query(text: string, values?: unknown[]) {
    this.directQueries.push(text);
    return this.snapshotPool.query(text, values);
  }
}

const verifiedSnapshotRows = (): Record<string, unknown>[] => [
  {
    configuration_version: "builtin.v1",
    started_workflows: "150",
    completed_workflows: "110",
    abandoned_workflows: "0",
    corrected_workflows: "0",
    reworked_workflows: "0",
    successful_operations: "20",
    failed_operations: "0",
    inconsistent_workflows: "0",
    excluded_unverified_workflows: "0",
    served_release_started_at: null,
    last_event_at: new Date("2026-11-23T17:30:00.000Z")
  },
  {
    configuration_version: "runtime.completion-guided.v1",
    started_workflows: "110",
    completed_workflows: "105",
    abandoned_workflows: "0",
    corrected_workflows: "0",
    reworked_workflows: "0",
    successful_operations: "20",
    failed_operations: "0",
    inconsistent_workflows: "0",
    excluded_unverified_workflows: "0",
    served_release_started_at: new Date("2026-11-20T12:00:00.000Z"),
    last_event_at: new Date("2026-11-23T17:30:00.000Z")
  }
];

function migrationEventColumns(): string[] {
  const sql = readFileSync(resolve(__dirname, "../src/db/migrations/035_bounded_improvement_system.sql"), "utf8");
  const start = sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_events (");
  const end = sql.indexOf("\n);", start);
  return sql
    .slice(start, end)
    .split("\n")
    .slice(1)
    .map((line) => line.trim().match(/^([a-z_]+)\s+(?:uuid|text|boolean|char|timestamptz|integer)\b/u)?.[1])
    .filter((column): column is string => Boolean(column));
}

describe("Postgres improvement store", () => {
  it("provides global scheduled retention and stale release cleanup", async () => {
    const pool = new MaintenancePool();
    const store = new PostgresImprovementStore(pool);
    await store.runMaintenance();
    expect(pool.queries).toEqual(expect.arrayContaining([
      expect.stringContaining("DELETE FROM improvement_events"),
      expect.stringContaining("DELETE FROM improvement_daily_aggregates"),
      expect.stringContaining("UPDATE improvement_releases"),
      expect.stringContaining("UPDATE improvement_candidates")
    ]));
  });

  it("inserts events idempotently, updates daily aggregates once, and runs retention", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const result = await store.appendEvents(scope, "a".repeat(64), [event(), event()]);

    expect(result).toEqual({ accepted: 1, duplicates: 1, expiredPruned: 1 });
    // The in-batch duplicate stops at its replay key: one raw insert, one aggregate insert.
    expect(pool.transaction.queries.filter((query) => query.text === improvementEventReplayKeyInsertSql)).toHaveLength(2);
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_events/iu.test(query.text))).toHaveLength(1);
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_daily_aggregates/iu.test(query.text))).toHaveLength(1);
    const insert = pool.transaction.queries.find((query) => /INSERT INTO improvement_events/iu.test(query.text));
    expect(insert?.values).toContain("ccm.improvementEvent.v1");
    expect(insert?.values).toContain("20400");
    expect(insert?.values).toContain("safe-model.v1");
    expect(insert?.values).not.toContain(scope.userId);
    expect(insert?.text).toContain("GREATEST($7::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days'");
    expect(insert?.text).not.toContain("$7::timestamptz + INTERVAL '90 days'");
    expect(pool.transaction.queries.some((query) => /expires_on <= CURRENT_DATE/iu.test(query.text))).toBe(true);
    // The request-path prune removes only rows already past their expiry, BEFORE this batch's inserts.
    const texts = pool.transaction.queries.map((query) => query.text);
    const prune = texts.findIndex((text) => /DELETE FROM improvement_events WHERE account_id = \$1 AND expires_at <= CURRENT_TIMESTAMP/u.test(text));
    expect(prune).toBeGreaterThanOrEqual(0);
    expect(prune).toBeLessThan(texts.findIndex((text) => /INSERT INTO improvement_events/u.test(text)));
    expect(pool.transaction.releaseCount).toBe(1);
  });

  it("acknowledges a retry after the raw row expired as a duplicate and never re-adds it to the daily aggregate", async () => {
    // Scenario: the server committed the batch, the device missed the 202, and retried 91+ days later,
    // after raw retention removed the event row (and its raw (account_id, event_id) key). The replay
    // key (migration 042) is still retained because the occurred-day aggregate still is.
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const aggregateInserts = () =>
      pool.transaction.queries.filter((query) => /INSERT INTO improvement_daily_aggregates/iu.test(query.text)).length;
    expect(await store.appendEvents(scope, "a".repeat(64), [event()])).toMatchObject({ accepted: 1, duplicates: 0 });
    expect(aggregateInserts()).toBe(1);

    pool.transaction.eventFingerprints.clear(); // raw retention ran: the raw row is gone
    const rawInsertsBefore = pool.transaction.queries.filter((query) => /INSERT INTO improvement_events/iu.test(query.text)).length;
    expect(await store.appendEvents(scope, "a".repeat(64), [event()])).toMatchObject({ accepted: 0, duplicates: 1 });
    expect(aggregateInserts()).toBe(1);
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_events/iu.test(query.text))).toHaveLength(rawInsertsBefore);

    // A different payload under the same event id after raw expiry is still a replay conflict.
    await expect(store.appendEvents(scope, "a".repeat(64), [{ ...event(), eventType: "ai_failed" }])).rejects.toBeInstanceOf(
      ImprovementEventReplayConflictError
    );
    expect(aggregateInserts()).toBe(1);
  });

  it("keeps replay keys until both raw and aggregate retention passed, and carries legacy rows' keys over on prune", () => {
    // Key expiry uses exactly the raw row's and the aggregate row's expiry expressions.
    expect(improvementEventReplayKeyInsertSql).toContain("GREATEST($6::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days'");
    expect(improvementEventReplayKeyInsertSql).toContain("($6::timestamptz::date + INTERVAL '13 months')::date");
    expect(improvementEventReplayKeyInsertSql).toMatch(/ON CONFLICT \(account_id, event_id\) DO NOTHING\s+RETURNING event_id$/u);
    expect(improvementEventReplayKeyRetentionAccountSql).toBe(
      "DELETE FROM improvement_event_replay_keys WHERE account_id = $1 AND raw_expires_at <= CURRENT_TIMESTAMP AND aggregate_expires_on <= CURRENT_DATE"
    );
    for (const retention of [improvementEventRetentionGlobalSql, improvementEventRetentionAccountSql]) {
      expect(retention).toMatch(/^WITH expired AS \(\s+DELETE FROM improvement_events WHERE /u);
      expect(retention).toContain("INSERT INTO improvement_event_replay_keys");
      expect(retention).toContain("WHERE (occurred_at::date + INTERVAL '13 months')::date > CURRENT_DATE");
      expect(retention).toContain("ON CONFLICT (account_id, event_id) DO NOTHING");
    }
    expect(improvementEventRetentionAccountSql).toContain("DELETE FROM improvement_events WHERE account_id = $1 AND expires_at <= CURRENT_TIMESTAMP");
    expect(improvementEventRetentionGlobalSql).toContain("DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP");
  });

  it("returns one COUNT(*) scalar from raw retention, never the deleted event ids (carry-over in the same statement)", async () => {
    for (const retention of [improvementEventRetentionGlobalSql, improvementEventRetentionAccountSql]) {
      // The statement's only output is a single aggregate row; the deleted ids stay inside PostgreSQL.
      expect(retention).toMatch(/\)\nSELECT COUNT\(\*\) AS expired_pruned FROM expired$/u);
      expect(retention).not.toMatch(/SELECT event_id FROM expired/u);
      // Exactly one RETURNING (the CTE feeding the count and the carry-over), no ids returned to Node.
      expect(retention.match(/\bRETURNING\b/gu)).toHaveLength(1);
      expect(retention.indexOf("INSERT INTO improvement_event_replay_keys")).toBeLessThan(retention.indexOf("SELECT COUNT(*)"));
    }
    // The ingest receipt's expiredPruned is that scalar, not a row count.
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const original = pool.transaction.query.bind(pool.transaction);
    pool.transaction.query = async (text: string, values?: unknown[]) =>
      text === improvementEventRetentionAccountSql ? (pool.transaction.queries.push({ text, values }), { rows: [{ expired_pruned: "4321" }] }) : original(text, values);
    // COUNT(*) is bigint, which pg returns as a decimal string; the receipt carries it as a number.
    expect(await store.appendEvents(scope, "a".repeat(64), [event()])).toEqual({ accepted: 1, duplicates: 0, expiredPruned: 4_321 });
    // A malformed result (e.g. an id list from an older statement shape) fails closed and rolls back.
    pool.transaction.query = async (text: string, values?: unknown[]) =>
      text === improvementEventRetentionAccountSql ? { rows: [{ event_id: "x" }, { event_id: "y" }] } : original(text, values);
    await expect(store.appendEvents(scope, "a".repeat(64), [event()])).rejects.toThrow("exactly one count row");
  });

  it("stores a batch mixing a 120-day-old queued event with fresh events, with receipt-anchored expiry", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const dayMs = 24 * 60 * 60 * 1_000;
    const events = [
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000c1", occurredAt: new Date(Date.now() - 124 * dayMs).toISOString() },
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000c2", occurredAt: new Date(Date.now() - 95 * dayMs).toISOString() },
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000c3", occurredAt: new Date(Date.now() - 60_000).toISOString() }
    ];
    const result = await store.appendEvents(scope, "a".repeat(64), events);

    // expiredPruned counts the fake's one pre-existing expired row, never an event of this batch.
    expect(result).toEqual({ accepted: 3, duplicates: 0, expiredPruned: 1 });
    const inserts = pool.transaction.queries.filter((query) => /INSERT INTO improvement_events/iu.test(query.text));
    expect(inserts.map((query) => query.values?.[6])).toEqual(events.map((sent) => sent.occurredAt));
    for (const insert of inserts) {
      // Expiry is 90 days after the later of occurredAt and server receipt, never occurredAt alone,
      // so an old event is not stored already expired; received_at is the same transaction time.
      expect(insert.text).toMatch(/occurred_at, received_at, expires_at,/u);
      expect(insert.text).toContain("$7, CURRENT_TIMESTAMP,");
      expect(insert.text).toContain("GREATEST($7::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days'");
    }
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_daily_aggregates/iu.test(query.text))).toHaveLength(3);
    const texts = pool.transaction.queries.map((query) => query.text);
    const lastDelete = texts.reduce((last, text, index) => (/^\s*DELETE\b/iu.test(text) ? index : last), -1);
    expect(lastDelete).toBeLessThan(texts.findIndex((text) => /INSERT INTO improvement_events/u.test(text)));
    expect(pool.transaction.queries.some((query) => query.text === "COMMIT")).toBe(true);
  });

  it("rolls back a conflicting replay instead of treating it as an idempotent duplicate", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);

    await expect(
      store.appendEvents(scope, "a".repeat(64), [event(), { ...event(), eventType: "ai_failed" }])
    ).rejects.toBeInstanceOf(ImprovementEventReplayConflictError);
    expect(pool.transaction.queries.some((query) => query.text === "ROLLBACK")).toBe(true);
    expect(pool.transaction.releaseCount).toBe(1);
  });

  it("does not double count a retried 100-event batch", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const batch = Array.from({ length: 100 }, (_, index) => ({
      ...event(),
      eventId: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`
    }));
    expect(await store.appendEvents(scope, "a".repeat(64), batch)).toMatchObject({ accepted: 100, duplicates: 0 });
    const aggregateInserts = () =>
      pool.transaction.queries.filter((query) => /INSERT INTO improvement_daily_aggregates/iu.test(query.text)).length;
    expect(aggregateInserts()).toBe(100);
    expect(await store.appendEvents(scope, "a".repeat(64), batch)).toMatchObject({ accepted: 0, duplicates: 100 });
    expect(aggregateInserts()).toBe(100);
  });

  it("reads the opportunity snapshot with account scope only, explicit versions, and served-release verification", async () => {
    const pool = new SnapshotPool(["runtime.rework-guided.v1"]);
    const store = new PostgresImprovementStore(pool);
    const result = await store.getOpportunitySnapshot(syntheticAdminScope);

    expect(pool.queries).toHaveLength(2);
    for (const query of pool.queries) {
      expect(query.values?.[0]).toBe(syntheticAdminScope.accountId);
      expect(query.values).not.toContain(syntheticAdminScope.userId);
      expect(query.text).toMatch(/WHERE account_id = \$1/u);
      expect(query.text).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/u);
    }
    const [safety, events] = [
      pool.queries.find((query) => /improvement_safety_signals/u.test(query.text)),
      pool.queries.find((query) => query.text === improvementOpportunitySnapshotEventsSql)
    ];
    expect(safety?.values).toEqual([syntheticAdminScope.accountId, proposalVersionsForTest]);
    expect(safety?.text).not.toMatch(/LIMIT/u);
    expect(events?.values).toEqual([
      syntheticAdminScope.accountId,
      ["builtin.v1", ...proposalVersionsForTest],
      "builtin.v1",
      ["percent_10", "percent_25", "percent_100"],
      proposalVersionsForTest,
      65
    ]);
    expect(events?.text).toMatch(/LIMIT \$6/u);
    // Assignment + active-window verification happens inside the database, per run.
    for (const fragment of [
      "INNER JOIN improvement_canary_assignments assignment",
      "assignment.release_id = served.release_id",
      "assignment.contributor_hash = runs.run_contributor",
      "assignment.assigned = TRUE",
      "runs.contributor_count = 1",
      "MIN(occurred_at) AS first_event_at",
      // Both the workflow's own timestamps and the server receipts must sit inside the same
      // assignment + release window (a pre-assignment workflow uploaded later never counts).
      "runs.first_event_at >= GREATEST(served.window_started_at, assignment.assigned_at)",
      "runs.first_received_at >= GREATEST(served.window_started_at, assignment.assigned_at)",
      "runs.last_event_at < served.window_ended_at",
      "runs.last_received_at < served.window_ended_at",
      "CASE WHEN release.status = 'active' THEN release.expires_at",
      "FROM improvement_rollbacks rollback",
      "successor.previous_release_id = release.release_id"
    ]) {
      expect(events?.text).toContain(fragment);
    }
    // Neither the run UUID nor the contributor hash is selected out of the database.
    const outerSelect = improvementOpportunitySnapshotEventsSql.slice(improvementOpportunitySnapshotEventsSql.lastIndexOf("SELECT configuration_version,"));
    expect(outerSelect).not.toMatch(/workflow_run_id|contributor/u);
    expect(result).toEqual({
      windowDays: 90,
      eventColumnsRead: improvementOpportunitySnapshotEventColumns,
      rows: [
        {
          configurationVersion: "builtin.v1",
          startedWorkflows: 150,
          completedWorkflows: 110,
          abandonedWorkflows: 4,
          correctedWorkflows: 3,
          reworkedWorkflows: 2,
          successfulOperations: 20,
          failedOperations: 1,
          inconsistentWorkflows: 0,
          lastEventAt: "2026-11-23T17:30:00.000Z",
          servedReleaseStartedAt: null,
          excludedUnverifiedWorkflows: 0
        }
      ],
      safetySignalConfigVersions: ["runtime.rework-guided.v1"]
    });
  });

  it("finds a safety signal on the proposed version even behind more than 256 other signal versions", async () => {
    const noise = Array.from({ length: 300 }, (_, index) => `aaa.noise.v${String(index).padStart(3, "0")}`);
    const servedSince = new Date("2026-11-20T12:00:00.000Z");
    const pool = new SnapshotPool(
      [...noise, "runtime.completion-guided.v1"],
      [
        {
          configuration_version: "builtin.v1",
          started_workflows: "150",
          completed_workflows: "110",
          abandoned_workflows: "0",
          corrected_workflows: "0",
          reworked_workflows: "0",
          successful_operations: "20",
          failed_operations: "0",
          inconsistent_workflows: "0",
          excluded_unverified_workflows: "0",
          served_release_started_at: null,
          last_event_at: new Date("2026-11-23T17:30:00.000Z")
        },
        {
          configuration_version: "runtime.completion-guided.v1",
          started_workflows: "110",
          completed_workflows: "105",
          abandoned_workflows: "0",
          corrected_workflows: "0",
          reworked_workflows: "0",
          successful_operations: "20",
          failed_operations: "0",
          inconsistent_workflows: "0",
          excluded_unverified_workflows: "0",
          served_release_started_at: servedSince,
          last_event_at: new Date("2026-11-23T17:30:00.000Z")
        }
      ]
    );
    const snap = await new PostgresImprovementStore(pool).getOpportunitySnapshot(syntheticAdminScope);
    expect(snap.safetySignalConfigVersions).toEqual(["runtime.completion-guided.v1"]);
    const plan = planImprovementAnalysis(syntheticAdminScope, snap, syntheticAnalysisNow);
    expect(plan.kind).toBe("record");
    if (plan.kind !== "record") return;
    expect(plan.record.candidate.hardGateStatus).toBe("failed");
    expect(plan.result.comparison).toMatchObject({ status: "blocked", reasonCode: "hard_gate_failed" });
  });

  it("declares every improvement_events column the snapshot SQL reads, all within the enum-only allowlist", () => {
    const columns = migrationEventColumns();
    expect(columns).toEqual(expect.arrayContaining(["contributor_hash", "role_class", "field_key", "disposition", "model_label", "received_at"]));
    // improvement_events is read only by the `runs` CTE; the rest of the query reads releases,
    // rollbacks, and assignments, and joins them to the per-run aggregates.
    expect(improvementOpportunitySnapshotEventsSql.match(/improvement_events/gu)).toHaveLength(1);
    const runsCte = improvementOpportunitySnapshotEventsSql.slice(0, improvementOpportunitySnapshotEventsSql.indexOf("\n),\nserved_windows AS ("));
    expect(runsCte).toContain("FROM improvement_events");
    const referenced = columns.filter((column) => new RegExp(`\\b${column}\\b`, "u").test(runsCte));
    expect([...referenced].sort()).toEqual([...improvementOpportunitySnapshotEventColumns].sort());
    for (const column of improvementOpportunitySnapshotEventColumns) {
      expect(improvementAnalysisReadableEventColumns).toContain(column);
    }
  });

  it("records dataset, receipt, and candidate in order under the analysis advisory lock, with no retention", async () => {
    const transaction = new AnalysisTransaction();
    const otherAccountId = "10000000-0000-4000-8000-0000000000b2";
    const expiredAt = new Date(Date.now() - 24 * 60 * 60 * 1_000);
    transaction.tables.events = [
      { account_id: otherAccountId, event_id: "20000000-0000-4000-8000-0000000000e1", expires_at: expiredAt },
      { account_id: otherAccountId, event_id: "20000000-0000-4000-8000-0000000000e2", expires_at: expiredAt }
    ];
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord();
    const result = await store.recordAnalysisCandidate(syntheticAdminScope, record);

    expect(result).toMatchObject({
      status: "created",
      candidate: {
        candidateId: record.candidate.candidateId,
        revision: 1,
        status: "evaluated",
        changeKind: "runtime_configuration",
        hardGateStatus: "passed",
        sampleCount: 105
      }
    });
    const texts = transaction.queries.map((query) => query.text);
    const index = (pattern: RegExp) => texts.findIndex((text) => pattern.test(text));
    const locks = transaction.queries.filter((query) => /pg_advisory_xact_lock/u.test(query.text));
    expect(locks.map((query) => query.values)).toEqual([
      [syntheticAdminScope.accountId, improvementAnalysisRunLockKey],
      [syntheticAdminScope.accountId, `analysis:${record.candidate.candidateConfigVersion}`],
      [syntheticAdminScope.accountId, record.candidate.candidateConfigVersion]
    ]);
    expect(index(/^BEGIN$/u)).toBe(0);
    expect(index(/pg_advisory_xact_lock/u)).toBe(1);
    expect(index(/pg_advisory_xact_lock/u)).toBeLessThan(index(/INSERT INTO improvement_evaluation_datasets/u));
    expect(index(/INSERT INTO improvement_evaluation_datasets/u)).toBeLessThan(index(/INSERT INTO improvement_evaluation_receipts/u));
    expect(index(/INSERT INTO improvement_evaluation_receipts/u)).toBeLessThan(index(/INSERT INTO improvement_candidates/u));
    expect(texts.at(-1)).toBe("COMMIT");
    // No global retention: no DELETE at all, and the other account's expired rows are untouched.
    expect(texts.some((text) => /\bDELETE\b/u.test(text))).toBe(false);
    expect(transaction.tables.events.map((row) => row.event_id)).toEqual([
      "20000000-0000-4000-8000-0000000000e1",
      "20000000-0000-4000-8000-0000000000e2"
    ]);
    for (const query of transaction.queries.filter((entry) => entry.values && entry.values.length > 0)) {
      expect(query.values).not.toContain(otherAccountId);
    }
    const datasetInsert = transaction.queries.find((query) => /INSERT INTO improvement_evaluation_datasets/u.test(query.text));
    expect(datasetInsert?.text).toContain("'frozen'");
    expect(datasetInsert?.values).toEqual([
      syntheticAdminScope.accountId,
      "demo",
      true,
      record.dataset.datasetId,
      record.dataset.datasetVersion,
      "synthetic",
      record.dataset.fixtureCount
    ]);
    expect(transaction.receipts.get(record.candidate.evaluationReceiptId)?.dataset_id).toBe(record.dataset.datasetId);
    expect(texts.some((text) => /INSERT INTO improvement_releases/u.test(text))).toBe(false);
    expect(transaction.releaseCount).toBe(1);
  });

  it("writes an approved non-synthetic dataset as approved_deidentified and refuses posture/scope mismatches", async () => {
    const approvedScope: ImprovementAccountScope = {
      ...syntheticAdminScope,
      accountId: "10000000-0000-4000-8000-0000000000c1",
      accountKind: "dental_lab",
      synthetic: false
    };
    const plan = planImprovementAnalysis(
      approvedScope,
      analysisSnapshot([lowCompletionBaseline, improvedCandidate]),
      syntheticAnalysisNow,
      [{ accountId: approvedScope.accountId, datasetPolicy: "behavior_only_improvement_events.v1" }]
    );
    if (plan.kind !== "record") throw new Error("approved fixture must produce a record");
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(approvedScope, plan.record)).toMatchObject({ status: "created" });
    const datasetInsert = transaction.queries.find((query) => /INSERT INTO improvement_evaluation_datasets/u.test(query.text));
    expect(datasetInsert?.values).toEqual([
      approvedScope.accountId,
      "dental_lab",
      false,
      plan.record.dataset.datasetId,
      plan.record.dataset.datasetVersion,
      "approved_deidentified",
      plan.record.dataset.fixtureCount
    ]);
    expect(transaction.queries.some((query) => /INSERT INTO improvement_releases/u.test(query.text))).toBe(false);

    // A synthetic-posture record under a non-synthetic scope, or the reverse, never reaches the database.
    for (const [scopeArg, record] of [
      [approvedScope, analysisRecord()],
      [syntheticAdminScope, plan.record]
    ] as const) {
      const untouched = new AnalysisTransaction();
      const guarded = new PostgresImprovementStore(new AnalysisPool(untouched));
      await expect(guarded.recordAnalysisCandidate(scopeArg, record)).rejects.toThrow(/posture does not match/u);
      expect(untouched.queries).toEqual([]);
    }
  });

  it("reuses only an equivalent analysis-generated open candidate and reports the stored record", async () => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction(
      [openCandidateRow(record, { status: "released", revision: 2 })],
      { version: record.candidate.candidateConfigVersion, row: proposedConfigRow(record) }
    );
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toMatchObject({
      status: "existing_open_candidate",
      candidate: { candidateId: record.candidate.candidateId, revision: 2, status: "released", hardGateStatus: "passed" }
    });
    expect(improvementAnalysisOpenCandidatesSql).toContain("candidate.change_kind = 'runtime_configuration'");
    expect(improvementAnalysisOpenCandidatesSql).toContain("candidate.risk_class = 'nonclinical_runtime'");
    // Statement time, not transaction start: the lookup runs after the account lock wait.
    expect(improvementAnalysisOpenCandidatesSql).toContain(
      "candidate.status IN ('evaluated', 'released') AND candidate.expires_at > statement_timestamp()"
    );
    expect(improvementAnalysisOpenCandidatesSql).not.toContain("CURRENT_TIMESTAMP");
    expect(transaction.queries.some((query) => /\bINSERT\b/u.test(query.text))).toBe(false);
    expect(transaction.queries.at(-1)?.text).toBe("COMMIT");
  });

  it.each([
    ["a manual candidate sharing versions, statuses, and the analysis receipt", { candidate_id: "50000000-0000-4000-8000-0000000000d6" }],
    ["a candidate whose dataset is not an analysis dataset", { dataset_version: "manual-fixture.v1" }],
    ["a candidate with a different hypothesis", { hypothesis_code: "simplify_layout" }],
    ["a candidate with a different dataset posture", { data_posture: "approved_deidentified" }],
    ["a candidate with a different change kind", { change_kind: "prompt", risk_class: "human_promotion_required" }]
  ])("does not reuse %s; it records the analysis candidate instead", async (_label, overrides) => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction([openCandidateRow(record, overrides)]);
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const result = await store.recordAnalysisCandidate(syntheticAdminScope, record);
    expect(result).toMatchObject({ status: "created", candidate: { candidateId: record.candidate.candidateId } });
    expect(transaction.inserts("improvement_candidates")).toBe(1);
  });

  it("rolls back and blocks reuse when the stored configuration differs from the proposal", async () => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction([openCandidateRow(record)], {
      version: record.candidate.candidateConfigVersion,
      row: { ...proposedConfigRow(record), workflow_presentation: "standard" }
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    const texts = transaction.queries.map((query) => query.text);
    expect(texts).toContain("ROLLBACK");
    expect(texts).not.toContain("COMMIT");
  });

  it("returns idempotent_existing when an identical rerun hits the same candidate id", async () => {
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord();
    expect((await store.recordAnalysisCandidate(syntheticAdminScope, record)).status).toBe("created");
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toMatchObject({
      status: "idempotent_existing",
      candidate: { candidateId: record.candidate.candidateId, revision: 1, status: "evaluated" }
    });
    expect(transaction.candidates.size).toBe(1);
  });

  it("rolls back the dataset and receipt when the candidate configuration version holds different values", async () => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction([], {
      version: record.candidate.candidateConfigVersion,
      row: {
        layout_density: "compact",
        default_tab: "cases",
        default_sort: "updated_desc",
        optional_shortcuts: [],
        workflow_presentation: "standard"
      }
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    expect(transaction.inserts("improvement_evaluation_datasets")).toBe(1);
    expect(transaction.inserts("improvement_evaluation_receipts")).toBe(1);
    expect(transaction.inserts("improvement_candidates")).toBe(0);
    const texts = transaction.queries.map((query) => query.text);
    expect(texts.at(-1)).toBe("ROLLBACK");
    expect(texts).not.toContain("COMMIT");
    // Neither evidence row survives the rollback.
    expect(transaction.datasets.has(record.dataset.datasetId)).toBe(false);
    expect(transaction.receipts.has(record.candidate.evaluationReceiptId)).toBe(false);
    expect(transaction.releaseCount).toBe(1);
  });

  it.each([
    ["a fresh candidate write", false],
    ["reuse of an existing passing open candidate", true]
  ])(
    "blocks %s when a safety signal commits between the snapshot and the write",
    async (_label, reuse) => {
      const signals: string[] = [];
      const record = analysisRecord();
      const transaction = reuse
        ? new InterleavingTransaction(signals, [openCandidateRow(record)], {
            version: record.candidate.candidateConfigVersion,
            row: proposedConfigRow(record)
          })
        : new InterleavingTransaction(signals);
      const pool = new InterleavingPool(transaction, signals, verifiedSnapshotRows());
      const store = new PostgresImprovementStore(pool);
      // A concurrent recordSafetySignal commits here: after the snapshot, before the write.
      transaction.afterSnapshot = () => signals.push("runtime.completion-guided.v1");

      const result = await runImprovementAnalysis(store, syntheticAdminScope, () => syntheticAnalysisNow);
      expect(result).toEqual({ status: "blocked" });

      const texts = transaction.queries.map((query) => query.text);
      const locks = transaction.queries.filter((query) => /pg_advisory_xact_lock/u.test(query.text));
      expect(locks.map((query) => query.values)).toEqual([
        [syntheticAdminScope.accountId, improvementAnalysisRunLockKey],
        [syntheticAdminScope.accountId, "analysis:runtime.completion-guided.v1"],
        [syntheticAdminScope.accountId, "runtime.completion-guided.v1"]
      ]);
      // Order: BEGIN, account analysis-run lock, snapshot reads (same client, same transaction),
      // version analysis lock, safety-writer lock, final safety check; no candidate lookup or write
      // happens before the check.
      const safetyIndex = texts.indexOf(improvementAnalysisFinalSafetyCheckSql);
      expect(texts.slice(0, safetyIndex + 1)).toEqual([
        "BEGIN",
        locks[0].text,
        improvementOpportunitySnapshotEventsSql,
        improvementOpportunitySnapshotSafetySql,
        locks[1].text,
        locks[2].text,
        improvementAnalysisFinalSafetyCheckSql
      ]);
      expect(pool.directQueries).toEqual([]);
      expect(transaction.releaseCount).toBe(1);
      expect(texts.some((text) => /\bINSERT\b/u.test(text))).toBe(false);
      expect(texts.at(-1)).toBe("ROLLBACK");
      expect(transaction.candidates.size).toBe(0);
      expect(transaction.datasets.size).toBe(0);
      expect(transaction.receipts.size).toBe(0);

      // The second lock is exactly the key recordSafetySignal serializes on.
      const safetyWriter = new SafetySignalPool();
      await new PostgresImprovementStore(safetyWriter).recordSafetySignal(syntheticAdminScope, {
        schemaVersion: "ccm.improvementSafetySignal.v1",
        signalId: "80000000-0000-4000-8000-0000000000a9",
        occurredAt: new Date().toISOString(),
        configurationVersion: "runtime.completion-guided.v1",
        signalType: "error_regression_detected",
        evaluatorVersion: "trusted-evaluator.v1"
      });
      const writerLock = safetyWriter.transaction.queries.find((query) => /pg_advisory_xact_lock/u.test(query.text));
      expect(writerLock?.text).toBe(locks[2].text);
      expect(writerLock?.values).toEqual(locks[2].values);
    }
  );

  it("supersedes an older passing analysis candidate under the configuration lock when a rerun finds a regression", async () => {
    const passing = analysisRecord();
    const adverse = analysisRecord([lowCompletionBaseline, regressedCandidate]);
    expect(adverse.candidate).toMatchObject({ abandonmentRegressionStatus: "regression" });
    expect(adverse.candidate.candidateId).not.toBe(passing.candidate.candidateId);
    const olderPassing = openCandidateRow(passing, { status: "released" });
    const transaction = new AnalysisTransaction([olderPassing]);
    // The older passing candidate was already released: an active percent_10 release (revision 1).
    seedActiveRelease(transaction, passing, releasedPassingReleaseId);
    const pool = new AnalysisConfigPool(transaction);
    const store = new PostgresImprovementStore(pool);
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
      configVersion: passing.candidate.candidateConfigVersion,
      source: "release",
      activeReleaseId: releasedPassingReleaseId,
      workflowPresentation: passing.candidate.proposedConfig.workflowPresentation
    });
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toMatchObject({
      status: "created",
      candidate: { candidateId: adverse.candidate.candidateId, abandonmentRegressionStatus: "regression" }
    });
    expect(transaction.superseded).toEqual([passing.candidate.candidateId]);
    expect(olderPassing).toMatchObject({ status: "rejected", revision: 2 });
    // Its active release is rolled back (revision bump) with an automatic rollback receipt.
    expect(transaction.tables.releases.get(releasedPassingReleaseId)).toMatchObject({ status: "rolled_back", revision: 2 });
    expect(transaction.tables.rollbacks).toEqual([
      {
        account_id: syntheticAdminScope.accountId,
        rollback_id: expect.any(String),
        release_id: releasedPassingReleaseId,
        target_config_version: "builtin.v1",
        reason_code: "abandonment_regression",
        automatic: true,
        trigger_event_id: null
      }
    ]);
    const texts = transaction.queries.map((query) => query.text);
    // Same transaction: one BEGIN, the release rollback and its receipt after the supersede, before COMMIT.
    const rollbackUpdate = texts.indexOf(improvementAnalysisRollbackSupersededReleasesSql);
    const rollbackInsert = texts.findIndex((text) => /INSERT INTO improvement_rollbacks/u.test(text));
    expect(texts.filter((text) => text === "BEGIN")).toHaveLength(1);
    expect(transaction.queries[rollbackUpdate]?.values).toEqual([syntheticAdminScope.accountId, passing.candidate.candidateId]);
    expect(rollbackUpdate).toBeGreaterThan(texts.indexOf(improvementAnalysisSupersedeCandidateSql));
    expect(rollbackInsert).toBeGreaterThan(rollbackUpdate);
    expect(rollbackInsert).toBeLessThan(texts.indexOf("COMMIT"));
    expect(improvementAnalysisRollbackSupersededReleasesSql).toContain("status = 'rolled_back', revision = revision + 1");
    expect(improvementAnalysisRollbackSupersededReleasesSql).toContain("status = 'active'");
    // Statement time (after the lock waits), not transaction start: the served window's end
    // (release.updated_at and the rollback receipt's created_at) is never backdated before the wait.
    expect(improvementAnalysisRollbackSupersededReleasesSql).toContain("updated_at = statement_timestamp()");
    expect(improvementAnalysisRollbackSupersededReleasesSql).not.toContain("CURRENT_TIMESTAMP");
    const rollbackInsertText = texts[rollbackInsert];
    expect(rollbackInsertText).toMatch(
      /trigger_event_id, created_at\s*\)\s*VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7, TRUE, \$8, statement_timestamp\(\)\)/u
    );
    expect(rollbackInsertText).not.toContain("CURRENT_TIMESTAMP");
    // The rejected candidate's configuration is no longer served.
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(builtinImprovementConfig);
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
      configVersion: "builtin.v1",
      source: "builtin",
      activeReleaseId: null
    });
    const supersede = transaction.queries.find((query) => query.text === improvementAnalysisSupersedeCandidateSql);
    expect(supersede?.values).toEqual([syntheticAdminScope.accountId, passing.candidate.candidateId, 1]);
    // Under both locks and after the final safety check, before any write; committed with the new candidate.
    const locks = texts.flatMap((text, index) => (/pg_advisory_xact_lock/u.test(text) ? [index] : []));
    expect(locks).toHaveLength(3);
    expect(texts.indexOf(improvementAnalysisSupersedeCandidateSql)).toBeGreaterThan(texts.indexOf(improvementAnalysisFinalSafetyCheckSql));
    expect(texts.indexOf(improvementAnalysisFinalSafetyCheckSql)).toBeGreaterThan(locks[2]);
    expect(texts.indexOf(improvementAnalysisSupersedeCandidateSql)).toBeLessThan(
      texts.findIndex((text) => /INSERT INTO improvement_evaluation_datasets/u.test(text))
    );
    expect(improvementAnalysisSupersedeCandidateSql).toContain("status = 'rejected', revision = revision + 1");
    expect(texts.at(-1)).toBe("COMMIT");
  });

  it("supersedes the older passing candidate even when the adverse rerun reuses an equivalent open candidate", async () => {
    const passing = analysisRecord();
    const adverse = analysisRecord([lowCompletionBaseline, regressedCandidate]);
    const olderPassing = openCandidateRow(passing);
    const transaction = new AnalysisTransaction([openCandidateRow(adverse), olderPassing], {
      version: adverse.candidate.candidateConfigVersion,
      row: proposedConfigRow(adverse)
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toMatchObject({
      status: "existing_open_candidate",
      candidate: { candidateId: adverse.candidate.candidateId }
    });
    expect(transaction.superseded).toEqual([passing.candidate.candidateId]);
    expect(olderPassing).toMatchObject({ status: "rejected", revision: 2 });
    expect(transaction.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back the released candidate's active release on the existing_open_candidate fast path, ensuring builtin.v1 first", async () => {
    const passing = analysisRecord();
    const adverse = analysisRecord([lowCompletionBaseline, regressedCandidate]);
    const olderPassing = openCandidateRow(passing, { status: "released" });
    const transaction = new AnalysisTransaction([openCandidateRow(adverse), olderPassing], {
      version: adverse.candidate.candidateConfigVersion,
      row: proposedConfigRow(adverse)
    });
    seedActiveRelease(transaction, passing, releasedPassingReleaseId);
    // No builtin.v1 row yet: the fast path returns before the insert path's ensureBuiltinConfig, and
    // the fake enforces improvement_rollbacks_config_fk.
    expect(transaction.tables.configs.has("builtin.v1")).toBe(false);
    const store = new PostgresImprovementStore(new AnalysisConfigPool(transaction));
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
      source: "release",
      activeReleaseId: releasedPassingReleaseId
    });

    expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toMatchObject({
      status: "existing_open_candidate",
      candidate: { candidateId: adverse.candidate.candidateId }
    });
    expect(olderPassing).toMatchObject({ status: "rejected", revision: 2 });
    expect(transaction.tables.releases.get(releasedPassingReleaseId)).toMatchObject({ status: "rolled_back", revision: 2 });
    expect(transaction.tables.configs.has("builtin.v1")).toBe(true);
    expect(transaction.tables.rollbacks).toEqual([
      expect.objectContaining({
        release_id: releasedPassingReleaseId,
        target_config_version: "builtin.v1",
        reason_code: "abandonment_regression",
        automatic: true,
        trigger_event_id: null
      })
    ]);
    const texts = transaction.queries.map((query) => query.text);
    const ensureBuiltin = texts.findIndex((text) => /INSERT INTO improvement_workflow_configs/u.test(text) && /'builtin\.v1'/u.test(text));
    const rollbackInsert = texts.findIndex((text) => /INSERT INTO improvement_rollbacks/u.test(text));
    expect(ensureBuiltin).toBeGreaterThan(texts.indexOf(improvementAnalysisRollbackSupersededReleasesSql));
    expect(ensureBuiltin).toBeLessThan(rollbackInsert);
    // The fast path writes nothing else: no dataset, receipt, or candidate insert.
    expect(texts.some((text) => /INSERT INTO improvement_(?:evaluation_datasets|evaluation_receipts|candidates)\b/u.test(text))).toBe(false);
    expect(texts.at(-1)).toBe("COMMIT");
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(builtinImprovementConfig);
  });

  it("keeps a superseded candidate's release rollback inside the transaction: a blocked write rolls it back too", async () => {
    const passing = analysisRecord();
    const adverse = analysisRecord([lowCompletionBaseline, regressedCandidate]);
    const olderPassing = openCandidateRow(passing, { status: "released" });
    const transaction = new AnalysisTransaction([olderPassing]);
    seedActiveRelease(transaction, passing, releasedPassingReleaseId);
    // The adverse proposal's configuration version already holds different immutable values, so the
    // candidate write blocks after the supersede and release rollback ran.
    transaction.tables.configs.set(adverse.candidate.candidateConfigVersion, {
      ...proposedConfigRow(adverse),
      default_tab: "synthetic-different-tab"
    });
    const store = new PostgresImprovementStore(new AnalysisConfigPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toEqual({ status: "blocked" });
    const texts = transaction.queries.map((query) => query.text);
    expect(texts).toContain(improvementAnalysisSupersedeCandidateSql);
    expect(texts).toContain(improvementAnalysisRollbackSupersededReleasesSql);
    expect(texts.at(-1)).toBe("ROLLBACK");
    // Nothing the blocked write staged survives: not the candidate's supersede, nor the release
    // rollback and its receipt.
    expect(olderPassing).toMatchObject({ status: "released", revision: 1 });
    expect(transaction.superseded).toEqual([]);
    expect(transaction.tables.releases.get(releasedPassingReleaseId)).toMatchObject({ status: "active", revision: 1 });
    expect(transaction.tables.rollbacks).toEqual([]);
    // So the passing candidate's release is still served.
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
      configVersion: passing.candidate.candidateConfigVersion,
      source: "release",
      activeReleaseId: releasedPassingReleaseId
    });
  });

  it.each([
    ["a failed hard gate", { hardGateStatus: "failed" }, "safety_gate_failed"],
    ["ambiguous data quality", { dataQualityStatus: "ambiguous" }, "data_ambiguity"],
    ["a correction regression", { correctionRegressionStatus: "regression" }, "correction_regression"],
    ["a rework regression", { reworkRegressionStatus: "regression" }, "rework_regression"],
    ["an error regression", { errorRegressionStatus: "regression" }, "error_regression"],
    ["an abandonment regression", { abandonmentRegressionStatus: "regression" }, "abandonment_regression"],
    ["a failed hard gate plus an abandonment regression (hard gate first)", { hardGateStatus: "failed", abandonmentRegressionStatus: "regression" }, "safety_gate_failed"],
    ["an unevaluated data-quality gate (fallback)", { dataQualityStatus: "not_evaluated" }, "safety_gate_failed"]
  ] as const)("records the superseded release's automatic rollback with a migration-035 reason for %s", async (_label, statuses, reasonCode) => {
    const passing = analysisRecord();
    const regressed = analysisRecord([lowCompletionBaseline, regressedCandidate]);
    const adverse: ImprovementAnalysisCandidateRecord = {
      ...regressed,
      candidate: {
        ...regressed.candidate,
        hardGateStatus: "passed",
        dataQualityStatus: "clear",
        correctionRegressionStatus: "clear",
        reworkRegressionStatus: "clear",
        errorRegressionStatus: "clear",
        abandonmentRegressionStatus: "clear",
        ...statuses
      }
    };
    const transaction = new AnalysisTransaction([openCandidateRow(passing, { status: "released" })]);
    seedActiveRelease(transaction, passing, releasedPassingReleaseId);
    const store = new PostgresImprovementStore(new AnalysisConfigPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toMatchObject({ status: "created" });
    expect(transaction.tables.rollbacks).toEqual([
      expect.objectContaining({ release_id: releasedPassingReleaseId, reason_code: reasonCode, automatic: true })
    ]);
    expect(migrationRollbackReasonCodes).toContain(reasonCode);
  });

  it("serves no active release whose candidate is 'rejected' (defense in depth in getConfig)", async () => {
    const passing = analysisRecord();
    // Pre-fix state: the candidate was rejected but its release was left active.
    const transaction = new AnalysisTransaction([openCandidateRow(passing, { status: "rejected", revision: 2 })]);
    seedActiveRelease(transaction, passing, releasedPassingReleaseId);
    const pool = new AnalysisConfigPool(transaction);
    const store = new PostgresImprovementStore(pool);
    expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(builtinImprovementConfig);
    const read = pool.directQueries.find((query) => /FROM improvement_releases release/u.test(query.text));
    expect(read?.text).toMatch(
      /INNER JOIN improvement_candidates candidate\s+ON candidate\.account_id = release\.account_id AND candidate\.candidate_id = release\.candidate_id\s+AND candidate\.status <> 'rejected'/u
    );
    expect(pool.directQueries.some((query) => /INSERT INTO improvement_canary_assignments/u.test(query.text))).toBe(false);

    // Control: the same release is served while its candidate is 'released'.
    const control = new AnalysisTransaction([openCandidateRow(passing, { status: "released" })]);
    seedActiveRelease(control, passing, releasedPassingReleaseId);
    expect(await new PostgresImprovementStore(new AnalysisConfigPool(control)).getConfig(syntheticAdminScope, canaryBucketZeroContributor))
      .toMatchObject({ source: "release", activeReleaseId: releasedPassingReleaseId });
  });

  it("keeps serving an unexpired active release whose candidate maintenance marked 'expired', but not a 'rejected' one", async () => {
    const passing = analysisRecord();
    // Maintenance expires a candidate on its own expires_at, which can precede its release's
    // expires_at; the release itself is still active and unexpired, so it must stay served.
    const expired = new AnalysisTransaction([openCandidateRow(passing, { status: "expired" })]);
    seedActiveRelease(expired, passing, releasedPassingReleaseId);
    const expiredPool = new AnalysisConfigPool(expired);
    expect(await new PostgresImprovementStore(expiredPool).getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
      configVersion: passing.candidate.candidateConfigVersion,
      source: "release",
      activeReleaseId: releasedPassingReleaseId,
      workflowPresentation: passing.candidate.proposedConfig.workflowPresentation
    });
    expect(expiredPool.directQueries.some((query) => /INSERT INTO improvement_canary_assignments/u.test(query.text))).toBe(true);

    // The same release with a 'rejected' candidate falls back to builtin.v1.
    const rejected = new AnalysisTransaction([openCandidateRow(passing, { status: "rejected", revision: 2 })]);
    seedActiveRelease(rejected, passing, releasedPassingReleaseId);
    const rejectedPool = new AnalysisConfigPool(rejected);
    expect(await new PostgresImprovementStore(rejectedPool).getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(
      builtinImprovementConfig
    );
    expect(builtinImprovementConfig).toMatchObject({ configVersion: "builtin.v1", source: "builtin", activeReleaseId: null });
    expect(rejectedPool.directQueries.some((query) => /INSERT INTO improvement_canary_assignments/u.test(query.text))).toBe(false);
  });

  it("InMemoryImprovementStore parity: an adverse rerun rolls back the released passing candidate's active release", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(syntheticAnalysisNow);
    try {
      const store = new InMemoryImprovementStore();
      const passing = analysisRecord();
      const adverse = analysisRecord([lowCompletionBaseline, regressedCandidate]);
      const candidateId = passing.candidate.candidateId;
      const syntheticReleaseId = "90000000-0000-4000-8000-0000000000f8";
      const canaryReleaseId = "90000000-0000-4000-8000-0000000000f9";
      const releaseInput = (stage: ImprovementReleaseInput["stage"], releaseId: string): ImprovementReleaseInput => ({
        schemaVersion: improvementSchemaVersion,
        releaseId,
        candidateId,
        stage,
        expectedCandidateRevision: 1,
        expiresAt: new Date(syntheticAnalysisNow.getTime() + 60 * 24 * 60 * 60 * 1_000).toISOString()
      });

      expect(await store.recordAnalysisCandidate(syntheticAdminScope, passing)).toMatchObject({
        status: "created",
        candidate: { candidateId, revision: 1, hardGateStatus: "passed" }
      });
      expect(await store.createRelease(syntheticAdminScope, releaseInput("synthetic", syntheticReleaseId))).toEqual({
        status: "created",
        revision: 1
      });
      // The synthetic stage is never served; percent_10 after 14 days is.
      expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(builtinImprovementConfig);
      store.clockOffsetMs = 15 * 24 * 60 * 60 * 1_000;
      expect(await store.createRelease(syntheticAdminScope, releaseInput("percent_10", canaryReleaseId))).toEqual({
        status: "created",
        revision: 1
      });
      expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toMatchObject({
        configVersion: passing.candidate.candidateConfigVersion,
        source: "release",
        activeReleaseId: canaryReleaseId
      });

      expect(await store.recordAnalysisCandidate(syntheticAdminScope, adverse)).toMatchObject({
        status: "created",
        candidate: { candidateId: adverse.candidate.candidateId, abandonmentRegressionStatus: "regression" }
      });
      expect(store.candidates.get(candidateId)).toMatchObject({ status: "rejected", revision: 2 });
      expect(store.releases.find((release) => release.releaseId === canaryReleaseId)).toMatchObject({
        status: "rolled_back",
        revision: 2,
        endedAt: store.now()
      });
      expect(store.releases.find((release) => release.releaseId === syntheticReleaseId)).toMatchObject({
        status: "superseded",
        revision: 1
      });
      expect(await store.getConfig(syntheticAdminScope, canaryBucketZeroContributor)).toEqual(builtinImprovementConfig);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["an unverified (not_evaluated) rerun", () => analysisRecord([lowCompletionBaseline, unverifiedCandidate]), {}],
    ["an identical passing rerun", () => analysisRecord(), {}],
    [
      "a manually created passing candidate",
      () => analysisRecord([lowCompletionBaseline, regressedCandidate]),
      { candidate_id: "50000000-0000-4000-8000-0000000000d7" }
    ]
  ])("does not supersede anything for %s", async (_label, makeRecord, overrides) => {
    const passing = analysisRecord();
    const transaction = new AnalysisTransaction([openCandidateRow(passing, overrides)], {
      version: passing.candidate.candidateConfigVersion,
      row: proposedConfigRow(passing)
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    await store.recordAnalysisCandidate(syntheticAdminScope, makeRecord());
    expect(transaction.superseded).toEqual([]);
    expect(transaction.queries.some((query) => query.text === improvementAnalysisSupersedeCandidateSql)).toBe(false);
  });

  it.each([
    ["only a different fixture count", { fixture_count: 1 }],
    ["a different analysis-prefixed dataset version", { dataset_version: "analysis-v1.0000000000000000ffffffffffffffff" }]
  ])(
    "blocks (409) an identical rerun whose open equivalent candidate's same-id dataset has %s",
    async (_label, overrides) => {
      const record = analysisRecord();
      const original = openCandidateRow(record, overrides);
      const transaction = new AnalysisTransaction([original], {
        version: record.candidate.candidateConfigVersion,
        row: proposedConfigRow(record)
      });
      const store = new PostgresImprovementStore(new AnalysisPool(transaction));
      expect(original.dataset_id).toBe(record.dataset.datasetId);
      expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
      expect(improvementAnalysisOpenCandidatesSql).toContain("dataset.fixture_count");
      const texts = transaction.queries.map((query) => query.text);
      expect(texts.some((text) => /\bINSERT\b/u.test(text))).toBe(false);
      expect(texts.at(-1)).toBe("ROLLBACK");
      // The original candidate is left open (not superseded, not returned).
      expect(original).toMatchObject({ status: "evaluated", revision: 1 });
      expect(transaction.superseded).toEqual([]);
    }
  );

  it("refuses a rerun against a retired dataset and rolls back instead of returning the original candidate", async () => {
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord();
    expect((await store.recordAnalysisCandidate(syntheticAdminScope, record)).status).toBe("created");
    // The frozen dataset is later retired. The open-candidate lookup no longer sees the candidate
    // (its join requires a frozen dataset), so the rerun reaches the conflicting insert.
    transaction.datasets.set(record.dataset.datasetId, { ...transaction.datasets.get(record.dataset.datasetId), status: "retired" });
    const before = transaction.queries.length;
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    const rerun = transaction.queries.slice(before).map((query) => query.text);
    expect(rerun).toContain(improvementAnalysisStoredDatasetSql);
    expect(rerun.some((text) => /INSERT INTO improvement_evaluation_receipts/u.test(text))).toBe(false);
    expect(rerun.some((text) => /INSERT INTO improvement_candidates/u.test(text))).toBe(false);
    expect(rerun.at(-1)).toBe("ROLLBACK");
    expect(transaction.candidates.size).toBe(1);
    expect(transaction.datasets.get(record.dataset.datasetId)?.status).toBe("retired");
  });

  it.each([
    ["a different dataset version", { dataset_version: "analysis-v1.0000000000000000ffffffffffffffff" }],
    ["a different data posture", { data_posture: "approved_deidentified" }],
    ["a different fixture count", { fixture_count: 1 }],
    ["a draft dataset", { status: "draft" }]
  ])("rolls back a replay whose stored dataset has %s", async (_label, overrides) => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction();
    transaction.datasets.set(record.dataset.datasetId, {
      dataset_version: record.dataset.datasetVersion,
      data_posture: record.dataset.dataPosture,
      fixture_count: record.dataset.fixtureCount,
      status: "frozen",
      ...overrides
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    expect(transaction.inserts("improvement_candidates")).toBe(0);
    expect(transaction.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(transaction.receipts.size).toBe(0);
  });

  it("rolls back a replay whose stored receipt points at a different dataset", async () => {
    const record = analysisRecord();
    const transaction = new AnalysisTransaction();
    transaction.receipts.set(record.candidate.evaluationReceiptId, {
      dataset_id: "70000000-0000-4000-8000-0000000000e9",
      baseline_version: record.candidate.baselineConfigVersion,
      candidate_version: record.candidate.candidateConfigVersion,
      target_metric: record.candidate.targetMetric,
      baseline_metric_basis_points: record.candidate.baselineMetricBasisPoints,
      candidate_metric_basis_points: record.candidate.candidateMetricBasisPoints,
      sample_count: record.candidate.sampleCount,
      hard_gate_status: record.candidate.hardGateStatus,
      data_quality_status: record.candidate.dataQualityStatus,
      correction_regression_status: record.candidate.correctionRegressionStatus,
      rework_regression_status: record.candidate.reworkRegressionStatus,
      error_regression_status: record.candidate.errorRegressionStatus,
      abandonment_regression_status: record.candidate.abandonmentRegressionStatus
    });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    expect(transaction.inserts("improvement_candidates")).toBe(0);
    expect(transaction.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(transaction.datasets.has(record.dataset.datasetId)).toBe(false);
  });

  it("still records a failed-gate (unreleasable) candidate when the signal was already in the snapshot", async () => {
    const signals = ["runtime.completion-guided.v1"];
    const transaction = new InterleavingTransaction(signals);
    const store = new PostgresImprovementStore(new InterleavingPool(transaction, signals, verifiedSnapshotRows()));
    const result = await runImprovementAnalysis(store, syntheticAdminScope, () => syntheticAnalysisNow);
    expect(result).toMatchObject({ status: "candidate_created", candidate: { hardGateStatus: "failed", releasable: false } });
    // One transaction: the account analysis-run lock precedes the snapshot, and is held (same client)
    // through the candidate insert and the COMMIT.
    const texts = transaction.queries.map((query) => query.text);
    expect(texts.slice(0, 4)).toEqual([
      "BEGIN",
      "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))",
      improvementOpportunitySnapshotEventsSql,
      improvementOpportunitySnapshotSafetySql
    ]);
    expect(transaction.queries[1].values).toEqual([syntheticAdminScope.accountId, improvementAnalysisRunLockKey]);
    expect(texts.filter((text) => text === "BEGIN")).toHaveLength(1);
    expect(texts.findIndex((text) => /INSERT INTO improvement_candidates/u.test(text))).toBeGreaterThan(3);
    expect(transaction.queries.at(-1)?.text).toBe("COMMIT");
    expect(transaction.releaseCount).toBe(1);
  });

  it("judges snapshot window/retention and open-candidate expiry at statement time, not transaction start", () => {
    // Inside an analysis session these statements run after the account analysis-run lock wait;
    // CURRENT_TIMESTAMP would still be the (earlier) BEGIN time of a run that queued across an expiry.
    expect(improvementOpportunitySnapshotEventsSql).toContain("AND expires_at > statement_timestamp()");
    // The window IS the receipt-anchored retention predicate (migration 041): no separate occurred_at
    // lower bound, so a retained backlog event (delivered today, occurred 120 days ago) is analyzed.
    expect(improvementOpportunitySnapshotEventsSql).not.toMatch(/occurred_at\s*>=?\s*statement_timestamp\(\)/u);
    expect(improvementOpportunitySnapshotEventsSql).not.toContain("INTERVAL '90 days'");
    expect(improvementOpportunitySnapshotEventsSql).not.toContain("CURRENT_TIMESTAMP");
    expect(improvementAnalysisOpenCandidatesSql).toContain("candidate.expires_at > statement_timestamp()");
    expect(improvementAnalysisOpenCandidatesSql).not.toContain("CURRENT_TIMESTAMP");
  });

  it("reads the planning clock only after the account lock and snapshot, and re-reads it after the write", async () => {
    const signals: string[] = [];
    const transaction = new InterleavingTransaction(signals);
    const store = new PostgresImprovementStore(new InterleavingPool(transaction, signals, verifiedSnapshotRows()));
    const queriesAtClockRead: string[][] = [];
    const clock = () => {
      queriesAtClockRead.push(transaction.queries.map((query) => query.text));
      return syntheticAnalysisNow;
    };
    const result = await runImprovementAnalysis(store, syntheticAdminScope, clock);
    expect(result).toMatchObject({ status: "candidate_created" });
    expect(queriesAtClockRead).toHaveLength(2);
    const [planning, response] = queriesAtClockRead;
    // Planning: after BEGIN, the account analysis-run lock, and both snapshot reads; before any write.
    expect(planning).toEqual([
      "BEGIN",
      "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))",
      improvementOpportunitySnapshotEventsSql,
      improvementOpportunitySnapshotSafetySql
    ]);
    // Response: after the candidate insert (still inside the session, before COMMIT).
    expect(response.some((text) => /INSERT INTO improvement_candidates/u.test(text))).toBe(true);
    expect(response).not.toContain("COMMIT");
  });

  it("records the unverified-evidence candidate as not_evaluated (not releasable)", async () => {
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord([lowCompletionBaseline, unverifiedCandidate]);
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toMatchObject({
      status: "created",
      candidate: { hardGateStatus: "not_evaluated", sampleCount: 0 }
    });
  });

  it("suppresses role breakdown below five distinct contributors", async () => {
    const store = new PostgresImprovementStore(new SummaryPool());
    const summary = await store.getSummary(scope);
    expect(summary).toMatchObject({
      totalEventCount: 8,
      contributorCount: 4,
      roleBreakdownSuppressed: true,
      eventsByRole: null
    });
  });

  it("suppresses every role breakdown when any disclosed role has fewer than five contributors", async () => {
    const store = new PostgresImprovementStore(new SparseRoleSummaryPool());
    const summary = await store.getSummary(scope);
    expect(summary).toMatchObject({
      contributorCount: 6,
      roleBreakdownSuppressed: true,
      eventsByRole: null
    });
  });

  it("never serves a synthetic release to a real authenticated client", async () => {
    const pool = new SyntheticConfigPool();
    const store = new PostgresImprovementStore(pool);
    expect(await store.getConfig(scope, "a".repeat(64))).toMatchObject({
      configVersion: "builtin.v1",
      source: "builtin",
      activeReleaseId: null
    });
    expect(pool.queries.some((query) => /INSERT INTO improvement_canary_assignments/iu.test(query))).toBe(false);
  });

  it("keeps an eligible stable release when a newer canary does not include the installation", async () => {
    const pool = new SyntheticConfigPool([
      {
        release_id: "70000000-0000-4000-8000-000000000007",
        stage: "percent_10",
        config_version: "candidate.v2",
        layout_density: "compact",
        default_tab: "tasks",
        default_sort: "priority_desc",
        optional_shortcuts: ["review_queue"],
        workflow_presentation: "guided"
      },
      {
        release_id: "60000000-0000-4000-8000-000000000006",
        stage: "percent_100",
        config_version: "stable.v1",
        layout_density: "comfortable",
        default_tab: "overview",
        default_sort: "updated_desc",
        optional_shortcuts: [],
        workflow_presentation: "standard"
      }
    ]);
    const store = new PostgresImprovementStore(pool);

    await expect(store.getConfig(scope, "f".repeat(64))).resolves.toMatchObject({
      configVersion: "stable.v1",
      source: "release",
      activeReleaseId: "60000000-0000-4000-8000-000000000006"
    });
  });

  it("blocks reuse of a configuration version with different immutable values", async () => {
    const pool = new CandidateConflictPool();
    const store = new PostgresImprovementStore(pool);
    const result = await store.createCandidate(scope, candidate());
    expect(result).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_candidates/iu.test(query))).toBe(false);
    expect(pool.transaction.releaseCount).toBe(1);
  });

  it("blocks candidate creation without one exact account-scoped evaluation receipt", async () => {
    const pool = new CandidateConflictPool([]);
    const store = new PostgresImprovementStore(pool);
    expect(await store.createCandidate(scope, candidate())).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_candidates/iu.test(query))).toBe(false);
  });

  it("blocks non-runtime, hard-gate-failed, and arbitrary stage releases", async () => {
    const nonRuntime = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow({ change_kind: "prompt", risk_class: "human_promotion_required" }), [], 0)
    );
    expect(await nonRuntime.createRelease(scope, releaseInput("synthetic"))).toEqual({ status: "blocked", revision: null });

    const hardGate = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow({ hard_gate_status: "failed" }), [], 0)
    );
    expect(await hardGate.createRelease(scope, releaseInput("synthetic"))).toEqual({ status: "blocked", revision: null });

    const jump = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow(), [priorRelease("synthetic", 15)], 100)
    );
    expect(await jump.createRelease(scope, releaseInput("percent_25"))).toEqual({ status: "blocked", revision: null });
  });

  it("blocks early and low-volume canary progression", async () => {
    const early = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow(), [priorRelease("synthetic", 13)], 100)
    );
    expect(await early.createRelease(scope, releaseInput("percent_10"))).toEqual({ status: "blocked", revision: null });

    const lowVolume = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow({ sample_count: 99 }), [priorRelease("synthetic", 15)], 999)
    );
    expect(await lowVolume.createRelease(scope, releaseInput("percent_10"))).toEqual({ status: "blocked", revision: null });
  });

  it("allows 10% after 14 days using qualifying synthetic evaluation evidence", async () => {
    const pool = new ReleasePool(releasableCandidateRow({ sample_count: 100 }), [priorRelease("synthetic", 15)], 0);
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRelease(scope, releaseInput("percent_10"))).toEqual({ status: "created", revision: 1 });
    const insert = pool.transaction.queries.find((query) => /INSERT INTO improvement_releases/iu.test(query.text));
    expect(insert?.values).toContain("percent_10");
    expect(insert?.values).toContain(100);
    expect(insert?.values).toContain("50000000-0000-4000-8000-000000000005");
    expect(pool.transaction.queries.some((query) => /COUNT\(DISTINCT (?:event\.)?workflow_run_id\)/iu.test(query.text))).toBe(false);
  });

  it.each([
    ["percent_25", "percent_10"],
    ["percent_100", "percent_25"]
  ] as const)("requires actual prior-stage workflow evidence for %s", async (nextStage, priorStage) => {
    const lowVolume = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow(), releaseHistoryThrough(priorStage, 15), 99)
    );
    expect(await lowVolume.createRelease(scope, releaseInput(nextStage))).toEqual({ status: "blocked", revision: null });

    const pool = new ReleasePool(releasableCandidateRow(), releaseHistoryThrough(priorStage, 15), 100);
    const valid = new PostgresImprovementStore(pool);
    expect(await valid.createRelease(scope, releaseInput(nextStage))).toEqual({ status: "created", revision: 1 });
    const evidence = pool.transaction.queries.find((query) => /COUNT\(DISTINCT (?:event\.)?workflow_run_id\)/iu.test(query.text));
    expect(evidence).toBeDefined();
    expect(evidence?.text).toContain("improvement_canary_assignments");
    expect(evidence?.values?.[3]).toBeTruthy();
  });

  it("re-reads the candidate under the configuration lock and blocks one superseded after the first read", async () => {
    class SupersededAfterFirstRead extends ReleaseTransaction {
      reads = 0;
      override async query(text: string, values?: unknown[]) {
        if (/SELECT revision, change_kind, risk_class/iu.test(text)) {
          this.queries.push({ text, values });
          this.reads += 1;
          // A concurrent analysis rerun holding the configuration lock rejected it in between.
          return {
            rows: [this.reads === 1 ? releasableCandidateRow() : releasableCandidateRow({ status: "rejected", revision: 2 })]
          };
        }
        return super.query(text, values);
      }
    }
    const transaction = new SupersededAfterFirstRead(releasableCandidateRow(), [], 0);
    const store = new PostgresImprovementStore({
      connect: async () => transaction,
      query: async () => ({ rows: [] })
    });
    expect(await store.createRelease(scope, releaseInput("synthetic"))).toEqual({ status: "blocked", revision: null });
    const texts = transaction.queries.map((query) => query.text);
    const candidateReads = texts.flatMap((text, index) => (/SELECT revision, change_kind, risk_class/iu.test(text) ? [index] : []));
    const configLock = transaction.queries.findIndex(
      (query) => /pg_advisory_xact_lock/u.test(query.text) && query.values?.[1] === releasableCandidateRow().candidate_config_version
    );
    expect(candidateReads).toHaveLength(2);
    expect(configLock).toBeGreaterThan(candidateReads[0]);
    expect(candidateReads[1]).toBeGreaterThan(configLock);
    expect(texts.some((text) => /INSERT INTO improvement_releases/iu.test(text))).toBe(false);
    expect(texts.some((text) => /UPDATE improvement_candidates SET status = 'released'/iu.test(text))).toBe(false);
  });

  it("blocks promotion from an expired prior release", async () => {
    const expired = {
      ...priorRelease("synthetic", 15),
      expires_at: new Date(Date.now() - 1_000).toISOString()
    };
    const store = new PostgresImprovementStore(
      new ReleasePool(releasableCandidateRow({ sample_count: 100 }), [expired], 100)
    );
    expect(await store.createRelease(scope, releaseInput("percent_10"))).toEqual({ status: "blocked", revision: null });
  });

  it("refuses a release that would outlive its candidate before the configuration lock, allowing expiresAt <= the candidate's", async () => {
    const candidateExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000);
    const at = (offsetMs: number) => ({
      ...releaseInput("synthetic"),
      expiresAt: new Date(candidateExpiresAt.getTime() + offsetMs).toISOString()
    });
    // node-pg returns timestamptz as a Date; an ISO string is handled the same way.
    for (const storedExpiresAt of [candidateExpiresAt, candidateExpiresAt.toISOString()]) {
      const outlives = new ReleasePool(releasableCandidateRow({ expires_at: storedExpiresAt }), [], 0);
      expect(await new PostgresImprovementStore(outlives).createRelease(scope, at(1))).toEqual({ status: "blocked", revision: null });
      const texts = outlives.transaction.queries.map((query) => query.text);
      // Blocked on the first read: no configuration lock, no re-read, no writes.
      expect(texts.filter((text) => /SELECT revision, change_kind, risk_class/iu.test(text))).toHaveLength(1);
      expect(
        outlives.transaction.queries.some((query) => /pg_advisory_xact_lock/u.test(query.text) && query.values?.[1] === "candidate.v1")
      ).toBe(false);
      expect(texts.some((text) => /INSERT INTO improvement_releases/iu.test(text))).toBe(false);
      expect(texts.some((text) => /UPDATE improvement_candidates SET status = 'released'/iu.test(text))).toBe(false);

      for (const offsetMs of [0, -1]) {
        const pool = new ReleasePool(releasableCandidateRow({ expires_at: storedExpiresAt }), [], 0);
        expect(await new PostgresImprovementStore(pool).createRelease(scope, at(offsetMs)), `offset ${offsetMs} ms`).toEqual({
          status: "created",
          revision: 1
        });
        const insert = pool.transaction.queries.find((query) => /INSERT INTO improvement_releases/iu.test(query.text));
        expect(insert?.values).toContain(at(offsetMs).expiresAt);
      }
    }
    // Compared as instants, not strings: the same instant written with a +02:00 offset is allowed.
    const offsetForm = new Date(candidateExpiresAt.getTime() + 2 * 60 * 60 * 1_000).toISOString().replace("Z", "+02:00");
    expect(Date.parse(offsetForm)).toBe(candidateExpiresAt.getTime());
    const offsetPool = new ReleasePool(releasableCandidateRow({ expires_at: candidateExpiresAt }), [], 0);
    expect(await new PostgresImprovementStore(offsetPool).createRelease(scope, { ...releaseInput("synthetic"), expiresAt: offsetForm })).toEqual({
      status: "created",
      revision: 1
    });
  });

  it("re-checks the candidate's expiry under the configuration lock and refuses a release that would then outlive it", async () => {
    const release = releaseInput("synthetic");
    class ExpiryBeforeReleaseOnReread extends ReleaseTransaction {
      reads = 0;
      override async query(text: string, values?: unknown[]) {
        if (/SELECT revision, change_kind, risk_class/iu.test(text)) {
          this.queries.push({ text, values });
          this.reads += 1;
          // First read: the candidate outlives the release. Under the lock: it expires 1 ms before it.
          return {
            rows: [
              this.reads === 1
                ? releasableCandidateRow()
                : releasableCandidateRow({ expires_at: new Date(Date.parse(release.expiresAt) - 1) })
            ]
          };
        }
        return super.query(text, values);
      }
    }
    const transaction = new ExpiryBeforeReleaseOnReread(releasableCandidateRow(), [], 0);
    const store = new PostgresImprovementStore({
      connect: async () => transaction,
      query: async () => ({ rows: [] })
    });
    expect(await store.createRelease(scope, release)).toEqual({ status: "blocked", revision: null });
    const texts = transaction.queries.map((query) => query.text);
    const candidateReads = texts.flatMap((text, index) => (/SELECT revision, change_kind, risk_class/iu.test(text) ? [index] : []));
    const configLock = transaction.queries.findIndex(
      (query) => /pg_advisory_xact_lock/u.test(query.text) && query.values?.[1] === "candidate.v1"
    );
    expect(candidateReads).toHaveLength(2);
    expect(configLock).toBeGreaterThan(candidateReads[0]);
    expect(candidateReads[1]).toBeGreaterThan(configLock);
    expect(texts.some((text) => /INSERT INTO improvement_releases/iu.test(text))).toBe(false);
    expect(texts.some((text) => /UPDATE improvement_candidates SET status = 'released'/iu.test(text))).toBe(false);
  });

  it.each([
    ["1 ms after", 1, { status: "blocked", revision: null }],
    ["exactly at", 0, { status: "created", revision: 1 }],
    ["1 ms before", -1, { status: "created", revision: 1 }]
  ] as const)(
    "InMemoryImprovementStore parity: a release expiring %s its candidate's expiry gets the Postgres store's result",
    async (_label, offsetMs, expected) => {
      const candidateExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000);
      const release = { ...releaseInput("synthetic"), expiresAt: new Date(candidateExpiresAt.getTime() + offsetMs).toISOString() };

      const pool = new ReleasePool(releasableCandidateRow({ expires_at: candidateExpiresAt }), [], 0);
      expect(await new PostgresImprovementStore(pool).createRelease(scope, release)).toEqual(expected);
      expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_releases/iu.test(query.text))).toBe(
        expected.status === "created"
      );

      const memory = new InMemoryImprovementStore();
      memory.seedSyntheticEvaluationCandidate({ ...candidate(), expiresAt: candidateExpiresAt.toISOString() });
      expect(await memory.createRelease(scope, release)).toEqual(expected);
      expect(memory.releases.map((entry) => entry.releaseId)).toEqual(expected.status === "created" ? [release.releaseId] : []);
      expect(memory.candidates.get(candidate().candidateId)?.status).toBe(expected.status === "created" ? "released" : "evaluated");
    }
  );

  it("blocks progression and records a forced rollback on regression evidence", async () => {
    const history = releaseHistoryThrough("percent_10", 15);
    const pool = new ReleasePool(
      releasableCandidateRow(),
      history,
      100,
      [{ signal_type: "rework_regression_detected" }]
    );
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRelease(scope, releaseInput("percent_25"))).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /status = 'rolled_back'/iu.test(query.text))).toBe(true);
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text))).toBe(true);
    // forceRollbackForRelease: statement time (after the lock waits), not transaction start.
    const forced = pool.transaction.queries.find((query) => /UPDATE improvement_releases\s+SET status = 'rolled_back'/iu.test(query.text));
    expect(forced?.text).toContain("SET status = 'rolled_back', revision = revision + 1, updated_at = statement_timestamp()");
    expect(forced?.text).not.toContain("CURRENT_TIMESTAMP");
    expect(forced?.values).toEqual([scope.accountId, history.find((row) => row.status === "active")?.release_id]);
    const receipt = pool.transaction.queries.find((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text));
    expect(receipt?.text).toMatch(/TRUE, \$8, statement_timestamp\(\)\)/u);
    expect(receipt?.text).not.toContain("CURRENT_TIMESTAMP");
  });

  it("blocks the first synthetic release when trusted safety evidence already exists", async () => {
    const pool = new ReleasePool(
      releasableCandidateRow(),
      [],
      0,
      [{ signal_type: "data_ambiguity_detected" }]
    );
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRelease(scope, releaseInput("synthetic"))).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_releases/iu.test(query.text))).toBe(false);
  });

  it("allows only the internal safety-signal store path to force and record rollback", async () => {
    const pool = new SafetySignalPool();
    const store = new PostgresImprovementStore(pool);
    expect(
      await store.recordSafetySignal(scope, {
        schemaVersion: "ccm.improvementSafetySignal.v1",
        signalId: "80000000-0000-4000-8000-000000000008",
        occurredAt: new Date().toISOString(),
        configurationVersion: "candidate.v1",
        signalType: "error_regression_detected",
        evaluatorVersion: "trusted-evaluator.v1"
      })
    ).toEqual({ status: "created", revision: 1 });
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_safety_signals/iu.test(query.text))).toBe(true);
    expect(pool.transaction.queries.some((query) => /UPDATE improvement_releases release/iu.test(query.text))).toBe(true);
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text))).toBe(true);
  });

  it("rolls back by configuration with a qualified release.revision and statement-time updated_at", async () => {
    const pool = new SafetySignalPool();
    const store = new PostgresImprovementStore(pool);
    const signalId = "80000000-0000-4000-8000-000000000018";
    expect(
      await store.recordSafetySignal(scope, {
        schemaVersion: "ccm.improvementSafetySignal.v1",
        signalId,
        occurredAt: new Date().toISOString(),
        configurationVersion: "candidate.v1",
        signalType: "error_regression_detected",
        evaluatorVersion: "trusted-evaluator.v1"
      })
    ).toEqual({ status: "created", revision: 1 });
    const update = pool.transaction.queries.find((query) => /UPDATE improvement_releases release/iu.test(query.text));
    // improvement_candidates (joined via FROM) also has a revision column: an unqualified
    // `revision + 1` is ambiguous (PostgreSQL 42702) and fails even when no release is active.
    expect(update?.text).toContain("FROM improvement_candidates candidate");
    expect(update?.text).toContain("SET status = 'rolled_back', revision = release.revision + 1, updated_at = statement_timestamp()");
    expect(update?.text).not.toMatch(/(?<!\.)\brevision \+ 1/u);
    expect(update?.text).not.toContain("CURRENT_TIMESTAMP");
    expect(update?.values).toEqual([scope.accountId, "candidate.v1"]);
    const receipt = pool.transaction.queries.find((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text));
    expect(receipt?.text).toMatch(/trigger_event_id, created_at\s*\)\s*VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7, TRUE, \$8, statement_timestamp\(\)\)/u);
    expect(receipt?.text).not.toContain("CURRENT_TIMESTAMP");
    expect(receipt?.values).toEqual([
      scope.accountId,
      scope.accountKind,
      scope.synthetic,
      expect.any(String),
      "70000000-0000-4000-8000-000000000007",
      "builtin.v1",
      "error_regression",
      signalId
    ]);
  });

  it("stamps an admin rollback's release updated_at and receipt created_at at statement time, not transaction start", async () => {
    const pool = new RollbackPool();
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRollback(scope, rollbackInput())).toEqual({ status: "created", revision: 2 });
    const update = pool.transaction.queries.find((query) => /UPDATE improvement_releases release/iu.test(query.text));
    expect(update?.text).toContain("SET status = 'rolled_back', revision = revision + 1, updated_at = statement_timestamp()");
    expect(update?.text).not.toContain("CURRENT_TIMESTAMP");
    const receipt = pool.transaction.queries.find((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text));
    expect(receipt?.text).toMatch(/target_config_version, reason_code, created_at\s*\)\s*VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7, statement_timestamp\(\)\)/u);
    expect(receipt?.text).not.toContain("CURRENT_TIMESTAMP");
    expect(receipt?.values).toEqual([
      scope.accountId,
      scope.accountKind,
      scope.synthetic,
      rollbackInput().rollbackId,
      rollbackInput().releaseId,
      "builtin.v1",
      "owner_stop"
    ]);
  });

  it("blocks a rollback ID collision before changing release state", async () => {
    const pool = new RollbackPool([{
      release_id: "different-release",
      target_config_version: "builtin.v1",
      reason_code: "owner_stop"
    }]);
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRollback(scope, rollbackInput())).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /UPDATE improvement_releases release/iu.test(query.text))).toBe(false);
  });

  it("rolls back the transaction if a rollback receipt cannot be inserted", async () => {
    const pool = new RollbackPool([], false);
    const store = new PostgresImprovementStore(pool);
    await expect(store.createRollback(scope, rollbackInput())).rejects.toThrow("Rollback receipt insertion failed");
    expect(pool.transaction.queries.some((query) => query.text === "ROLLBACK")).toBe(true);
  });

  it("fails the internal safety-signal path closed on extra or malformed fields", async () => {
    const pool = new SafetySignalPool();
    const store = new PostgresImprovementStore(pool);
    expect(
      await store.recordSafetySignal(scope, {
        schemaVersion: "ccm.improvementSafetySignal.v1",
        signalId: "80000000-0000-4000-8000-000000000008",
        occurredAt: new Date().toISOString(),
        configurationVersion: "candidate.v1",
        signalType: "error_regression_detected",
        evaluatorVersion: "trusted-evaluator.v1",
        notes: "not allowed"
      } as never)
    ).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries).toEqual([]);
  });
});

/**
 * AnalysisTransaction that also enforces migration 035's SECOND unique key on datasets,
 * (account_id, dataset_version), the way PostgreSQL does: an INSERT whose ON CONFLICT names only
 * (account_id, dataset_id) raises unique_violation 23505 when the version already belongs to a
 * different dataset id; a bare ON CONFLICT DO NOTHING skips the row instead.
 */
class VersionUniqueTransaction extends AnalysisTransaction {
  constructor(existingDataset: { datasetId: string; datasetVersion: string }) {
    super();
    this.tables.datasets.set(existingDataset.datasetId, {
      dataset_version: existingDataset.datasetVersion,
      data_posture: "synthetic",
      fixture_count: 1,
      status: "frozen"
    });
  }
  override async query(text: string, values: unknown[] = []) {
    if (/INSERT INTO improvement_evaluation_datasets/iu.test(text)) {
      const datasetId = String(values[3]);
      const versionTaken = [...this.tables.datasets.entries()].some(
        ([id, row]) => id !== datasetId && row.dataset_version === values[4]
      );
      if (versionTaken) {
        this.queries.push({ text, values });
        if (/ON CONFLICT \(account_id, dataset_id\)/u.test(text)) {
          throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
        }
        return { rows: [] };
      }
    }
    return super.query(text, values);
  }
}

const collidingDatasetId = "60000000-0000-4000-8000-0000000000d1";

describe("Postgres improvement store: dataset version collision (migration 035 UNIQUE (account_id, dataset_version))", () => {
  it("rolls the whole analysis write back as blocked, with no partial writes, when the planned version belongs to another dataset id", async () => {
    const record = analysisRecord();
    const transaction = new VersionUniqueTransaction({ datasetId: collidingDatasetId, datasetVersion: record.dataset.datasetVersion });
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({ status: "blocked" });
    const texts = transaction.queries.map((query) => query.text);
    const datasetInsert = texts.find((text) => /INSERT INTO improvement_evaluation_datasets/u.test(text));
    expect(datasetInsert).toMatch(/ON CONFLICT DO NOTHING/u);
    expect(datasetInsert).not.toMatch(/ON CONFLICT \(/u);
    expect(texts.at(-1)).toBe("ROLLBACK");
    expect(texts).not.toContain("COMMIT");
    // Nothing staged survives: only the pre-existing colliding dataset remains.
    expect([...transaction.datasets.keys()]).toEqual([collidingDatasetId]);
    expect(transaction.receipts.size).toBe(0);
    expect(transaction.candidates.size).toBe(0);
    expect(transaction.tables.configs.size).toBe(0);
    expect(texts.some((text) => /INSERT INTO improvement_evaluation_receipts|INSERT INTO improvement_candidates/u.test(text))).toBe(false);
  });

  it("returns 409 from the analysis-run route (not a 500) with no partial writes for a same-version, different-id collision", async () => {
    const accountId = "10000000-0000-4000-8000-0000000000e9";
    const actorId = "synthetic-analysis-route-admin";
    const routeScope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: actorId, membershipRole: "owner", synthetic: true };
    const fixture = analysisSnapshot([lowCompletionBaseline, improvedCandidate]);
    // The route plans with the clock read inside the run; the dataset version depends only on the
    // evidence, so planning the same fixture now yields the version the route will write.
    const plan = planImprovementAnalysis(routeScope, fixture, new Date());
    if (plan.kind !== "record") throw new Error("fixture must produce a record");
    const transaction = new VersionUniqueTransaction({ datasetId: collidingDatasetId, datasetVersion: plan.record.dataset.datasetVersion });

    /** The real Postgres store write path; only the snapshot read is replaced by the synthetic fixture. */
    class FixtureSnapshotStore extends PostgresImprovementStore {
      override async withExclusiveAnalysisRun<T>(scope: ImprovementAccountScope, operation: (session: ImprovementAnalysisSession) => Promise<T>) {
        return super.withExclusiveAnalysisRun(scope, (session) =>
          operation(Object.freeze({ ...session, getOpportunitySnapshot: async () => fixture }))
        );
      }
    }
    const membership: CaseProofAccountMembershipRecord = {
      membershipId: "20000000-0000-4000-8000-0000000000e9",
      accountId,
      accountKind: "demo",
      userId: actorId,
      role: "owner",
      membershipStatus: "active",
      synthetic: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
      deletedAt: null,
      deleted: false,
      active: true
    };
    const accounts = {
      listMembershipsForUser: async () => [membership],
      getAccountById: async () => null,
      getMembership: async () => null,
      getMembershipForUser: async () => null
    } as unknown as CaseProofAccountStore;
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: "synthetic-improvement-hash-secret-for-tests" }),
      caseProofAccountStore: accounts,
      improvementStore: new FixtureSnapshotStore(new AnalysisPool(transaction))
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/analysis-runs",
        headers: { "x-dev-user": actorId, "x-dev-role": "viewer" },
        payload: { schemaVersion: improvementSchemaVersion }
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "improvement_transition_blocked" });
    } finally {
      await app.close();
    }
    const texts = transaction.queries.map((query) => query.text);
    expect(texts.some((text) => /INSERT INTO improvement_evaluation_datasets/u.test(text))).toBe(true);
    expect(texts.at(-1)).toBe("ROLLBACK");
    expect(texts).not.toContain("COMMIT");
    expect([...transaction.datasets.keys()]).toEqual([collidingDatasetId]);
    expect(transaction.receipts.size).toBe(0);
    expect(transaction.candidates.size).toBe(0);
    expect(transaction.tables.configs.size).toBe(0);
    expect(transaction.releaseCount).toBe(1);
  });

  it("control: the previous (account_id, dataset_id)-only conflict target raises unique_violation on the same collision", async () => {
    const record = analysisRecord();
    const transaction = new VersionUniqueTransaction({ datasetId: collidingDatasetId, datasetVersion: record.dataset.datasetVersion });
    await expect(
      transaction.query(
        "INSERT INTO improvement_evaluation_datasets (account_id) VALUES ($1) ON CONFLICT (account_id, dataset_id) DO NOTHING",
        [syntheticAdminScope.accountId, "demo", true, record.dataset.datasetId, record.dataset.datasetVersion, "synthetic", 1]
      )
    ).rejects.toMatchObject({ code: "23505" });
  });
});

describe("Postgres improvement store: daily aggregates for old events", () => {
  it("age-rejects a 400-day-old event outright and keeps the 13-month aggregate guard as a defensive WHERE", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const dayMs = 24 * 60 * 60 * 1_000;
    // Past the 180-day capture-age cap: no replay key, no raw row, no aggregate; counted as a duplicate.
    const rejected = await store.appendEvents(scope, "a".repeat(64), [
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000f1", occurredAt: new Date(Date.now() - 400 * dayMs).toISOString() }
    ]);
    expect(rejected).toMatchObject({ accepted: 0, duplicates: 1 });
    expect(
      pool.transaction.queries.filter(
        (query) =>
          query.text === improvementEventReplayKeyInsertSql ||
          /INSERT INTO improvement_events|INSERT INTO improvement_daily_aggregates/u.test(query.text)
      )
    ).toEqual([]);

    const result = await store.appendEvents(scope, "a".repeat(64), [
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000f2", occurredAt: new Date(Date.now() - 179 * dayMs).toISOString() }
    ]);
    expect(result).toMatchObject({ accepted: 1, duplicates: 0 });
    const texts = pool.transaction.queries.map((query) => query.text);
    expect(texts.filter((text) => /INSERT INTO improvement_events/u.test(text))).toHaveLength(1);
    const aggregate = texts.find((text) => /INSERT INTO improvement_daily_aggregates/u.test(text)) ?? "";
    // The guard is the generated expires_on expression of migration 035 (aggregate_day + 13 months)
    // compared with the same CURRENT_DATE the prune uses ("expires_on <= CURRENT_DATE" is expired).
    const migration = readFileSync(resolve(__dirname, "../src/db/migrations/035_bounded_improvement_system.sql"), "utf8");
    expect(migration).toContain("expires_on date GENERATED ALWAYS AS ((aggregate_day + INTERVAL '13 months')::date) STORED");
    expect(aggregate).toMatch(/SELECT \$1::uuid,[\s\S]*\$4::timestamptz::date,[\s\S]*WHERE \(\$4::timestamptz::date \+ INTERVAL '13 months'\)::date > CURRENT_DATE\s+ON CONFLICT/u);
    expect(aggregate).not.toMatch(/\bVALUES\b/u);
    expect(texts.at(-1)).toBe("COMMIT");
  });
});

describe("Postgres improvement store: 180-day capture-age cap", () => {
  const dayMs = 24 * 60 * 60 * 1_000;
  const pinnedNow = Date.parse("2026-11-23T12:00:00.000Z");
  const ago = (ms: number) => new Date(pinnedNow - ms).toISOString();
  const withId = (suffix: string, occurredAt: string) => ({
    ...event(),
    eventId: `30000000-0000-4000-8000-${suffix.padStart(12, "0")}`,
    occurredAt
  });
  const inserts = (pool: EventPool, pattern: RegExp | "replay_key") =>
    pool.transaction.queries.filter((query) =>
      pattern === "replay_key" ? query.text === improvementEventReplayKeyInsertSql : pattern.test(query.text)
    );

  it("stores a ~95-day-old event with receipt-anchored expiry", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool, () => pinnedNow);
    expect(await store.appendEvents(scope, "a".repeat(64), [withId("95", ago(95 * dayMs))])).toMatchObject({ accepted: 1, duplicates: 0 });
    const raw = inserts(pool, /INSERT INTO improvement_events/u);
    expect(raw).toHaveLength(1);
    expect(raw[0].text).toContain("GREATEST($7::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days'");
  });

  it("accepts exactly 180 days and age-rejects 180 days + 1 ms with no replay key, raw row, or aggregate", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool, () => pinnedNow);
    const boundary = withId("b0", ago(180 * dayMs));
    const past = withId("b1", ago(180 * dayMs + 1));
    const pastSecond = withId("b2", ago(180 * dayMs + 1_000));
    const result = await store.appendEvents(scope, "a".repeat(64), [past, boundary, pastSecond]);
    expect(result).toMatchObject({ accepted: 1, duplicates: 2 });
    expect(result.accepted + result.duplicates).toBe(3);
    const keyed = inserts(pool, "replay_key");
    expect(keyed.map((query) => query.values?.[3])).toEqual([boundary.eventId]);
    expect(inserts(pool, /INSERT INTO improvement_events/u).map((query) => query.values?.[3])).toEqual([boundary.eventId]);
    expect(inserts(pool, /INSERT INTO improvement_daily_aggregates/u)).toHaveLength(1);
    expect(pool.transaction.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("stores the ~95-day and fresh events of a mixed batch and age-rejects the >180-day one; a replay of it stays rejected", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool, () => pinnedNow);
    const batch = [withId("a1", ago(95 * dayMs)), withId("a2", ago(181 * dayMs)), withId("a3", ago(60_000))];
    const result = await store.appendEvents(scope, "a".repeat(64), batch);
    expect(result).toMatchObject({ accepted: 2, duplicates: 1 });
    expect(result.accepted + result.duplicates).toBe(batch.length);
    expect(inserts(pool, /INSERT INTO improvement_events/u).map((query) => query.values?.[3])).toEqual([batch[0].eventId, batch[2].eventId]);

    const later = withId("a4", ago(1_000));
    const replay = await store.appendEvents(scope, "a".repeat(64), [batch[1], later]);
    expect(replay).toMatchObject({ accepted: 1, duplicates: 1 });
    expect(inserts(pool, "replay_key").map((query) => query.values?.[3])).not.toContain(batch[1].eventId);
    expect(inserts(pool, /INSERT INTO improvement_events/u).map((query) => query.values?.[3])).toEqual([
      batch[0].eventId,
      batch[2].eventId,
      later.eventId
    ]);
  });

  it("runs the transaction, retention included, for an all-too-old batch and returns accepted 0 / duplicates N", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool, () => pinnedNow);
    const batch = [withId("d1", ago(181 * dayMs)), withId("d2", ago(400 * dayMs)), withId("d3", "0001-01-01T00:00:00.000Z")];
    expect(await store.appendEvents(scope, "a".repeat(64), batch)).toEqual({ accepted: 0, duplicates: 3, expiredPruned: 1 });
    const texts = pool.transaction.queries.map((query) => query.text);
    expect(texts).toContain(improvementEventRetentionAccountSql);
    expect(texts).toContain(improvementEventReplayKeyRetentionAccountSql);
    expect(inserts(pool, "replay_key")).toEqual([]);
    expect(inserts(pool, /INSERT INTO improvement_events|INSERT INTO improvement_daily_aggregates/u)).toEqual([]);
    expect(texts.at(-1)).toBe("COMMIT");
  });

  it("reads its clock exactly once per appendEvents call", async () => {
    const pool = new EventPool();
    let reads = 0;
    // Each read moves the clock 1 ms; with one read the boundary event is judged at pinnedNow exactly.
    const store = new PostgresImprovementStore(pool, () => pinnedNow + reads++);
    const boundary = withId("e8", ago(180 * dayMs));
    const fresh = withId("e9", ago(1_000));
    expect(await store.appendEvents(scope, "a".repeat(64), [boundary, fresh])).toMatchObject({ accepted: 2, duplicates: 0 });
    expect(reads).toBe(1);
  });

  describe("route to store: the boundary is decided on the store clock at appendEvents, not the route's earlier clock", () => {
    const routeActorId = "synthetic-capture-age-route-user";
    const routeMembership: CaseProofAccountMembershipRecord = {
      membershipId: "20000000-0000-4000-8000-0000000000c1",
      accountId,
      accountKind: "demo",
      userId: routeActorId,
      role: "operator",
      membershipStatus: "active",
      synthetic: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
      deletedAt: null,
      deleted: false,
      active: true
    };
    // The HTTP route reads Date.now() for the future-skew check, then awaits the account lookup
    // (which advances the clock here), then calls appendEvents on a default-clock (Date.now) store.
    const postThroughRoute = async (events: ImprovementEventInput[], lookupAdvanceMs: number) => {
      let clock = pinnedNow;
      const storeClockReads: number[] = [];
      const spy = vi.spyOn(Date, "now").mockImplementation(() => clock);
      const pool = new EventPool();
      const store = new PostgresImprovementStore(pool, () => {
        const now = Date.now();
        storeClockReads.push(now);
        return now;
      });
      const accounts = {
        listMembershipsForUser: async () => {
          clock += lookupAdvanceMs;
          return [routeMembership];
        },
        getAccountById: async () => null,
        getMembership: async () => null,
        getMembershipForUser: async () => null
      } as unknown as CaseProofAccountStore;
      const app = buildApp({
        config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: "synthetic-improvement-hash-secret-for-tests" }),
        caseProofAccountStore: accounts,
        improvementStore: store
      });
      try {
        const response = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers: { "x-dev-user": routeActorId, "x-dev-role": "viewer" },
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events }
        });
        return { response, pool, storeClockReads };
      } finally {
        spy.mockRestore();
        await app.close();
      }
    };

    it("stores an event that is exactly 180 days old at appendEvents (180 days - 5 ms at validation, 5 ms lookup)", async () => {
      const sent = withId("c0", ago(180 * dayMs - 5));
      const { response, pool, storeClockReads } = await postThroughRoute([sent], 5);
      expect(storeClockReads).toEqual([pinnedNow + 5]);
      expect(storeClockReads[0] - Date.parse(sent.occurredAt)).toBe(improvementMaxCaptureAgeMs);
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 0, expiredPruned: 1 });
      expect(inserts(pool, "replay_key").map((query) => query.values?.[3])).toEqual([sent.eventId]);
      expect(inserts(pool, /INSERT INTO improvement_events/u).map((query) => query.values?.[3])).toEqual([sent.eventId]);
    });

    it("age-rejects an event exactly 180 days old at validation that crossed the cutoff during a 1 ms lookup", async () => {
      const sent = withId("c1", ago(180 * dayMs));
      const { response, pool, storeClockReads } = await postThroughRoute([sent], 1);
      // The route forwarded it to the store; the store's single clock read put it 1 ms past the cap.
      expect(storeClockReads).toEqual([pinnedNow + 1]);
      expect(storeClockReads[0] - Date.parse(sent.occurredAt)).toBe(improvementMaxCaptureAgeMs + 1);
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 0, duplicates: 1, expiredPruned: 1 });
      expect(inserts(pool, "replay_key")).toEqual([]);
      expect(inserts(pool, /INSERT INTO improvement_events|INSERT INTO improvement_daily_aggregates/u)).toEqual([]);
      // The store path still ran (retention, commit) for the all-too-old batch.
      expect(pool.transaction.queries.map((query) => query.text)).toContain(improvementEventRetentionAccountSql);
      expect(pool.transaction.queries.at(-1)?.text).toBe("COMMIT");
    });
  });

  it("uses the process clock by default", async () => {
    const pool = new EventPool();
    const store = new PostgresImprovementStore(pool);
    const now = Date.now();
    expect(await store.appendEvents(scope, "a".repeat(64), [
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000e1", occurredAt: new Date(now - 181 * dayMs).toISOString() },
      { ...event(), eventId: "30000000-0000-4000-8000-0000000000e2", occurredAt: new Date(now - 179 * dayMs).toISOString() }
    ])).toMatchObject({ accepted: 1, duplicates: 1 });
  });
});
