import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  improvementAnalysisReadableEventColumns,
  planImprovementAnalysis,
  type ImprovementAnalysisCandidateRecord
} from "../src/platform/improvementAnalysisRun";
import {
  improvementEventSchemaVersion,
  improvementSchemaVersion,
  type ImprovementCandidateInput,
  type ImprovementEventInput
} from "../src/platform/improvementContracts";
import {
  ImprovementEventReplayConflictError,
  type ImprovementAccountScope
} from "../src/platform/improvementStore";
import {
  improvementOpportunitySnapshotEventColumns,
  improvementOpportunitySnapshotEventsSql,
  PostgresImprovementStore,
  type ImprovementConnectionProvider,
  type ImprovementTransactionClient
} from "../src/platform/postgresImprovementStore";
import {
  improvedCandidate,
  lowCompletionBaseline,
  snapshot as analysisSnapshot,
  syntheticAdminScope,
  syntheticAnalysisNow
} from "./helpers/improvementAnalysisFixtures";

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
  readonly eventFingerprints = new Map<string, string>();
  releaseCount = 0;

  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/DELETE FROM improvement_events/iu.test(text) && /RETURNING event_id/iu.test(text)) {
      return { rows: [{ event_id: "expired" }] };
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
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString(),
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

class SnapshotPool implements ImprovementConnectionProvider {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  async connect(): Promise<ImprovementTransactionClient> {
    throw new Error("snapshot must not open a write transaction");
  }
  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/FROM improvement_safety_signals/iu.test(text)) {
      return { rows: [{ configuration_version: "runtime.rework-guided.v1" }] };
    }
    return {
      rows: [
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
          last_event_at: new Date("2026-11-23T17:30:00.000Z")
        }
      ]
    };
  }
}

function analysisRecord(): ImprovementAnalysisCandidateRecord {
  const plan = planImprovementAnalysis(
    syntheticAdminScope,
    analysisSnapshot([lowCompletionBaseline, improvedCandidate]),
    syntheticAnalysisNow
  );
  if (plan.kind !== "record") throw new Error("fixture must produce a record");
  return plan.record;
}

/** Scripted transaction that stores receipts, configs, and candidates in memory. */
class AnalysisTransaction implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  readonly receipts = new Map<string, Record<string, unknown>>();
  readonly configs = new Map<string, Record<string, unknown>>();
  readonly candidates = new Map<string, Record<string, unknown>>();
  releaseCount = 0;

  constructor(
    private readonly openRows: Record<string, unknown>[] = [],
    preexistingConfig?: { version: string; row: Record<string, unknown> }
  ) {
    if (preexistingConfig) this.configs.set(preexistingConfig.version, preexistingConfig.row);
  }

  async query(text: string, values: unknown[] = []) {
    this.queries.push({ text, values });
    if (/FROM improvement_candidates\s+WHERE account_id = \$1 AND candidate_config_version/iu.test(text)) {
      return { rows: this.openRows };
    }
    if (/INSERT INTO improvement_workflow_configs/iu.test(text)) {
      const version = /'builtin\.v1'/u.test(text) ? "builtin.v1" : String(values[3]);
      if (!this.configs.has(version)) {
        this.configs.set(
          version,
          version === "builtin.v1"
            ? { layout_density: "comfortable", default_tab: "overview", default_sort: "updated_desc", optional_shortcuts: [], workflow_presentation: "standard" }
            : { layout_density: values[5], default_tab: values[6], default_sort: values[7], optional_shortcuts: values[8], workflow_presentation: values[9] }
        );
      }
      return { rows: [] };
    }
    if (/INSERT INTO improvement_evaluation_receipts/iu.test(text)) {
      const receiptId = String(values[3]);
      if (!this.receipts.has(receiptId)) {
        this.receipts.set(receiptId, {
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
      const row = this.receipts.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    if (/SELECT layout_density/iu.test(text)) {
      const row = this.configs.get(String(values[1]));
      return { rows: row ? [row] : [] };
    }
    if (/SELECT 1 FROM improvement_workflow_configs/iu.test(text)) {
      return { rows: this.configs.has(String(values[1])) ? [{ "?column?": 1 }] : [] };
    }
    if (/INSERT INTO improvement_candidates/iu.test(text)) {
      const candidateId = String(values[3]);
      if (this.candidates.has(candidateId)) return { rows: [] };
      this.candidates.set(candidateId, {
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
    if (/SELECT revision, evaluation_receipt_id/iu.test(text) || /SELECT status FROM improvement_candidates/iu.test(text)) {
      const row = this.candidates.get(String(values[1]));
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
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_events/iu.test(query.text))).toHaveLength(2);
    expect(pool.transaction.queries.filter((query) => /INSERT INTO improvement_daily_aggregates/iu.test(query.text))).toHaveLength(1);
    const insert = pool.transaction.queries.find((query) => /INSERT INTO improvement_events/iu.test(query.text));
    expect(insert?.values).toContain("ccm.improvementEvent.v1");
    expect(insert?.values).toContain("20400");
    expect(insert?.values).toContain("safe-model.v1");
    expect(insert?.values).not.toContain(scope.userId);
    expect(insert?.text).toContain("$7::timestamptz + INTERVAL '90 days'");
    expect(pool.transaction.queries.some((query) => /expires_on <= CURRENT_DATE/iu.test(query.text))).toBe(true);
    expect(pool.transaction.releaseCount).toBe(1);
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

  it("reads the opportunity snapshot with account scope only and maps rows", async () => {
    const pool = new SnapshotPool();
    const store = new PostgresImprovementStore(pool);
    const result = await store.getOpportunitySnapshot(syntheticAdminScope);

    expect(pool.queries).toHaveLength(2);
    for (const query of pool.queries) {
      expect(query.values?.[0]).toBe(syntheticAdminScope.accountId);
      expect(query.values).not.toContain(syntheticAdminScope.userId);
      expect(query.text).toMatch(/WHERE account_id = \$1/u);
      expect(query.text).toMatch(/LIMIT/u);
      expect(query.text).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/u);
    }
    expect(pool.queries[0].values).toEqual([syntheticAdminScope.accountId, 65]);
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
          lastEventAt: "2026-11-23T17:30:00.000Z"
        }
      ],
      safetySignalConfigVersions: ["runtime.rework-guided.v1"]
    });
  });

  it("declares every improvement_events column the snapshot SQL reads, all within the enum-only allowlist", () => {
    const columns = migrationEventColumns();
    expect(columns).toEqual(expect.arrayContaining(["contributor_hash", "role_class", "field_key", "disposition", "model_label"]));
    const referenced = columns.filter((column) => new RegExp(`\\b${column}\\b`, "u").test(improvementOpportunitySnapshotEventsSql));
    expect([...referenced].sort()).toEqual([...improvementOpportunitySnapshotEventColumns].sort());
    for (const column of improvementOpportunitySnapshotEventColumns) {
      expect(improvementAnalysisReadableEventColumns).toContain(column);
    }
  });

  it("records dataset, receipt, and candidate in order under the analysis advisory lock", async () => {
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord();
    const result = await store.recordAnalysisCandidate(syntheticAdminScope, record);

    expect(result).toEqual({
      status: "created",
      candidateId: record.candidate.candidateId,
      revision: 1,
      candidateStatus: "evaluated"
    });
    const texts = transaction.queries.map((query) => query.text);
    const index = (pattern: RegExp) => texts.findIndex((text) => pattern.test(text));
    const lock = transaction.queries.find((query) => /pg_advisory_xact_lock/u.test(query.text));
    expect(lock?.values).toEqual([syntheticAdminScope.accountId, `analysis:${record.candidate.candidateConfigVersion}`]);
    expect(index(/^BEGIN$/u)).toBe(0);
    expect(index(/pg_advisory_xact_lock/u)).toBeLessThan(index(/INSERT INTO improvement_evaluation_datasets/u));
    expect(index(/INSERT INTO improvement_evaluation_datasets/u)).toBeLessThan(index(/INSERT INTO improvement_evaluation_receipts/u));
    expect(index(/INSERT INTO improvement_evaluation_receipts/u)).toBeLessThan(index(/INSERT INTO improvement_candidates/u));
    expect(texts.at(-1)).toBe("COMMIT");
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

  it("reuses an open candidate with the same status tuple without inserting", async () => {
    const record = analysisRecord();
    const openId = "50000000-0000-4000-8000-0000000000d4";
    const transaction = new AnalysisTransaction([
      {
        candidate_id: "50000000-0000-4000-8000-0000000000d5",
        revision: 1,
        status: "evaluated",
        hard_gate_status: "not_evaluated",
        data_quality_status: "not_evaluated",
        correction_regression_status: "not_evaluated",
        rework_regression_status: "not_evaluated",
        error_regression_status: "not_evaluated",
        abandonment_regression_status: "not_evaluated"
      },
      {
        candidate_id: openId,
        revision: 1,
        status: "released",
        hard_gate_status: record.candidate.hardGateStatus,
        data_quality_status: record.candidate.dataQualityStatus,
        correction_regression_status: record.candidate.correctionRegressionStatus,
        rework_regression_status: record.candidate.reworkRegressionStatus,
        error_regression_status: record.candidate.errorRegressionStatus,
        abandonment_regression_status: record.candidate.abandonmentRegressionStatus
      }
    ]);
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({
      status: "existing_open_candidate",
      candidateId: openId,
      revision: 1,
      candidateStatus: "released"
    });
    const open = transaction.queries.find((query) => /candidate_config_version = \$2/u.test(query.text));
    expect(open?.text).toContain("status IN ('evaluated', 'released') AND expires_at > CURRENT_TIMESTAMP");
    expect(transaction.queries.some((query) => /\bINSERT\b/u.test(query.text))).toBe(false);
  });

  it("returns idempotent_existing when an identical rerun hits the same candidate id", async () => {
    const transaction = new AnalysisTransaction();
    const store = new PostgresImprovementStore(new AnalysisPool(transaction));
    const record = analysisRecord();
    expect((await store.recordAnalysisCandidate(syntheticAdminScope, record)).status).toBe("created");
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({
      status: "idempotent_existing",
      candidateId: record.candidate.candidateId,
      revision: 1,
      candidateStatus: "evaluated"
    });
    expect(transaction.candidates.size).toBe(1);
  });

  it("blocks when the candidate configuration version already holds different values", async () => {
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
    expect(await store.recordAnalysisCandidate(syntheticAdminScope, record)).toEqual({
      status: "blocked",
      candidateId: null,
      revision: null,
      candidateStatus: null
    });
    expect(transaction.inserts("improvement_candidates")).toBe(0);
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

  it("blocks progression and records a forced rollback on regression evidence", async () => {
    const pool = new ReleasePool(
      releasableCandidateRow(),
      releaseHistoryThrough("percent_10", 15),
      100,
      [{ signal_type: "rework_regression_detected" }]
    );
    const store = new PostgresImprovementStore(pool);
    expect(await store.createRelease(scope, releaseInput("percent_25"))).toEqual({ status: "blocked", revision: null });
    expect(pool.transaction.queries.some((query) => /status = 'rolled_back'/iu.test(query.text))).toBe(true);
    expect(pool.transaction.queries.some((query) => /INSERT INTO improvement_rollbacks/iu.test(query.text))).toBe(true);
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
