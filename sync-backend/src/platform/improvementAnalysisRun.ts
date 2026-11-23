import { createHash } from "node:crypto";
import {
  analyzeImprovementOpportunity,
  calculateImprovementMetrics,
  evaluateImprovementComparison,
  improvementAggregateSchemaVersion,
  improvementComparisonSchemaVersion,
  improvementRuntimeProposalVersions,
  materialImprovementBasisPoints,
  minimumCompletedWorkflows,
  type ImprovementAggregateInput,
  type ImprovementComparisonDecision,
  type ImprovementOpportunityDecision
} from "./improvementCandidateAnalysis";
import {
  improvementAnalysisRunSchemaVersion,
  improvementCandidateInputSchema,
  improvementSchemaVersion,
  type ImprovementCandidateInput
} from "./improvementContracts";
import type { ImprovementAccountScope, ImprovementStore } from "./improvementStore";

// Admin-triggered bounded improvement analysis (no scheduler, never releases).
// Reads only the caller account's enum-only event metadata, runs the two existing pure analysis
// functions, and records at most one evaluated CANDIDATE. Release stays the separate human step
// (POST /v1/improvement/admin/releases). No LLM, no external call, no new storage.

export const improvementAnalysisVersion = "analysis.v1" as const;
export const improvementAnalysisWindowDays = 90 as const;
/** Must outlive the synthetic -> 10% -> 25% -> 100% ladder (3 x 14 days). */
export const improvementAnalysisCandidateTtlDays = 90 as const;
/** More than 5% inconsistent workflow runs on either side marks the comparison ambiguous. */
export const improvementAnalysisAmbiguityBasisPoints = 500 as const;
/** Snapshot row bound; the store fetches one extra row so overflow is detected, not truncated. */
export const improvementAnalysisMaxConfigurationVersions = 64 as const;
export const improvementAnalysisBaselineConfigVersion = "builtin.v1" as const;

/**
 * The only improvement_events columns the analysis may read. Every one is an enum, a bounded
 * version token, a random run UUID used solely for grouping inside SQL, a bounded count, a
 * timestamp, or the server-derived account scope. Contributor hash, role class, field key,
 * disposition, versions of prompts/models, and every other column are deliberately excluded.
 * If a store reports reading any other column, the run refuses before planning or persisting.
 */
export const improvementAnalysisReadableEventColumns: readonly string[] = Object.freeze([
  "account_id",
  "configuration_version",
  "workflow_run_id",
  "event_type",
  "event_count",
  "occurred_at",
  "expires_at"
]);

export type ImprovementAnalysisDataPosture = "synthetic" | "approved_deidentified";

/**
 * Dataset posture recorded for NON-synthetic accounts.
 *
 * "approved_deidentified" is used only because the analysis inputs are enum-only metadata counts
 * (no names, identifiers, images, OCR, notes, or raw values) and because Tina Whatley decided on
 * Nov 23, 2026 at 11:43 AM CT: "Build the drafts, and I approve overriding the patient-data rule so
 * you can plan the production switch-on (each deploy still comes to me)."
 *
 * To flip: set this to null. Non-synthetic accounts then get the analysis decision back with
 * status "posture_hold" and nothing is persisted. Synthetic accounts always record "synthetic".
 */
export const improvementAnalysisNonSyntheticDataPosture: ImprovementAnalysisDataPosture | null =
  "approved_deidentified";

export interface ImprovementConfigurationSnapshotRow {
  configurationVersion: string;
  startedWorkflows: number;
  completedWorkflows: number;
  abandonedWorkflows: number;
  correctedWorkflows: number;
  reworkedWorkflows: number;
  successfulOperations: number;
  failedOperations: number;
  /** Completed/abandoned runs without a start, or runs that both completed and were abandoned. */
  inconsistentWorkflows: number;
  lastEventAt: string | null;
}

export interface ImprovementOpportunitySnapshot {
  windowDays: typeof improvementAnalysisWindowDays;
  /** improvement_events columns the store's snapshot query read; checked against the allowlist. */
  eventColumnsRead: readonly string[];
  rows: readonly ImprovementConfigurationSnapshotRow[];
  safetySignalConfigVersions: readonly string[];
}

export interface ImprovementAnalysisCandidateRecord {
  dataset: {
    datasetId: string;
    datasetVersion: string;
    dataPosture: ImprovementAnalysisDataPosture;
    fixtureCount: number;
  };
  /** The evaluation receipt row is derived from this candidate plus dataset.datasetId. */
  candidate: ImprovementCandidateInput;
}

export interface ImprovementAnalysisWriteResult {
  status: "created" | "idempotent_existing" | "existing_open_candidate" | "blocked";
  candidateId: string | null;
  revision: number | null;
  candidateStatus: string | null;
}

export type ImprovementAnalysisRunStatus =
  | "candidate_created"
  | "candidate_existing"
  | "no_data"
  | "low_volume_hold"
  | "no_opportunity"
  | "data_ambiguity_hold"
  | "stale_evidence_hold"
  | "posture_hold";

export interface ImprovementAnalysisRunResult {
  schemaVersion: typeof improvementAnalysisRunSchemaVersion;
  analysisVersion: typeof improvementAnalysisVersion;
  status: ImprovementAnalysisRunStatus;
  opportunity: {
    status: ImprovementOpportunityDecision["status"];
    reasonCode: ImprovementOpportunityDecision["reasonCode"];
    selectedProblem: ImprovementOpportunityDecision["selectedProblem"];
    hypothesisCode: ImprovementOpportunityDecision["hypothesisCode"];
    targetMetric: ImprovementOpportunityDecision["targetMetric"];
    proposedConfigVersion: string | null;
  } | null;
  comparison: {
    status: ImprovementComparisonDecision["status"];
    reasonCode: ImprovementComparisonDecision["reasonCode"];
    baselineMetricBasisPoints: number | null;
    candidateMetricBasisPoints: number | null;
    improvementBasisPoints: number | null;
  } | null;
  candidate: {
    candidateId: string;
    revision: number;
    candidateConfigVersion: string;
    status: string;
    releasable: boolean;
  } | null;
  /** Literal: the analysis never releases. */
  released: false;
}

export type ImprovementAnalysisRunOutcome =
  | ImprovementAnalysisRunResult
  | { status: "blocked" }
  | { status: "refused"; reasonCode: "non_enum_event_field" | "malformed_snapshot" };

type PartialRunResult = Omit<ImprovementAnalysisRunResult, "status" | "candidate">;

export type ImprovementAnalysisPlan =
  | { kind: "hold"; result: ImprovementAnalysisRunResult }
  | { kind: "record"; record: ImprovementAnalysisCandidateRecord; result: PartialRunResult };

export interface ImprovementAnalysisPlanOptions {
  nonSyntheticDataPosture?: ImprovementAnalysisDataPosture | null;
}

type WorkflowCounts = Omit<ImprovementConfigurationSnapshotRow, "configurationVersion" | "lastEventAt">;

const zeroCounts: Readonly<WorkflowCounts> = Object.freeze({
  startedWorkflows: 0,
  completedWorkflows: 0,
  abandonedWorkflows: 0,
  correctedWorkflows: 0,
  reworkedWorkflows: 0,
  successfulOperations: 0,
  failedOperations: 0,
  inconsistentWorkflows: 0
});

const countKeys = Object.keys(zeroCounts) as (keyof WorkflowCounts)[];
const versionTokenPattern = /^[A-Za-z0-9][A-Za-z0-9.:-]{0,63}$/u;
const dayMs = 24 * 60 * 60 * 1_000;

/** sha256-derived UUID with RFC 9562 version 8 (custom) and variant bits set. */
export function deterministicImprovementUuid(...parts: readonly string[]): string {
  const hex = createHash("sha256").update(JSON.stringify(["ccm.improvementUuid.v1", ...parts])).digest("hex");
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32)
  ].join("-");
}

/** Returns a refusal reason when the snapshot is outside the enum-only contract, else null. */
export function improvementSnapshotRefusal(
  snapshot: ImprovementOpportunitySnapshot
): "non_enum_event_field" | "malformed_snapshot" | null {
  if (
    !Array.isArray(snapshot.eventColumnsRead) ||
    snapshot.eventColumnsRead.length === 0 ||
    snapshot.eventColumnsRead.some((column) => !improvementAnalysisReadableEventColumns.includes(column))
  ) {
    return "non_enum_event_field";
  }
  const wellFormed =
    snapshot.windowDays === improvementAnalysisWindowDays &&
    Array.isArray(snapshot.rows) &&
    Array.isArray(snapshot.safetySignalConfigVersions) &&
    snapshot.safetySignalConfigVersions.every((version) => typeof version === "string" && versionTokenPattern.test(version)) &&
    snapshot.rows.every((row) => {
      const allowedKeys = new Set<string>(["configurationVersion", "lastEventAt", ...countKeys]);
      return (
        Object.keys(row).every((key) => allowedKeys.has(key)) &&
        typeof row.configurationVersion === "string" &&
        versionTokenPattern.test(row.configurationVersion) &&
        countKeys.every((key) => Number.isSafeInteger(row[key]) && row[key] >= 0) &&
        (row.lastEventAt === null || (typeof row.lastEventAt === "string" && !Number.isNaN(Date.parse(row.lastEventAt))))
      );
    });
  return wellFormed ? null : "malformed_snapshot";
}

function sumCounts(rows: readonly ImprovementConfigurationSnapshotRow[]): WorkflowCounts {
  const total: WorkflowCounts = { ...zeroCounts };
  for (const row of rows) {
    for (const key of countKeys) total[key] += row[key];
  }
  return total;
}

function aggregateInput(configurationVersion: string, counts: WorkflowCounts): ImprovementAggregateInput {
  return {
    schemaVersion: improvementAggregateSchemaVersion,
    configurationVersion,
    startedWorkflows: counts.startedWorkflows,
    completedWorkflows: counts.completedWorkflows,
    abandonedWorkflows: counts.abandonedWorkflows,
    correctedWorkflows: counts.correctedWorkflows,
    reworkedWorkflows: counts.reworkedWorkflows,
    totalOperations: counts.successfulOperations + counts.failedOperations,
    successfulOperations: counts.successfulOperations,
    failedOperations: counts.failedOperations
  };
}

function exceedsAmbiguity(counts: WorkflowCounts): boolean {
  return counts.inconsistentWorkflows * 10_000 > improvementAnalysisAmbiguityBasisPoints * counts.startedWorkflows;
}

function opportunitySummary(decision: ImprovementOpportunityDecision): ImprovementAnalysisRunResult["opportunity"] {
  return {
    status: decision.status,
    reasonCode: decision.reasonCode,
    selectedProblem: decision.selectedProblem,
    hypothesisCode: decision.hypothesisCode,
    targetMetric: decision.targetMetric,
    proposedConfigVersion: decision.proposedConfigVersion
  };
}

function comparisonSummary(decision: ImprovementComparisonDecision): ImprovementAnalysisRunResult["comparison"] {
  return {
    status: decision.status,
    reasonCode: decision.reasonCode,
    baselineMetricBasisPoints: decision.baselineMetricBasisPoints,
    candidateMetricBasisPoints: decision.candidateMetricBasisPoints,
    improvementBasisPoints: decision.improvementBasisPoints
  };
}

function hold(
  status: ImprovementAnalysisRunStatus,
  opportunity: ImprovementAnalysisRunResult["opportunity"] = null,
  comparison: ImprovementAnalysisRunResult["comparison"] = null
): ImprovementAnalysisPlan {
  return {
    kind: "hold",
    result: {
      schemaVersion: improvementAnalysisRunSchemaVersion,
      analysisVersion: improvementAnalysisVersion,
      status,
      opportunity,
      comparison,
      candidate: null,
      released: false
    }
  };
}

type CandidateStatuses = Pick<
  ImprovementCandidateInput,
  | "hardGateStatus"
  | "dataQualityStatus"
  | "correctionRegressionStatus"
  | "reworkRegressionStatus"
  | "errorRegressionStatus"
  | "abandonmentRegressionStatus"
>;

export function improvementStatusesReleasable(statuses: CandidateStatuses): boolean {
  return (
    statuses.hardGateStatus === "passed" &&
    statuses.dataQualityStatus === "clear" &&
    statuses.correctionRegressionStatus === "clear" &&
    statuses.reworkRegressionStatus === "clear" &&
    statuses.errorRegressionStatus === "clear" &&
    statuses.abandonmentRegressionStatus === "clear"
  );
}

function evaluateStatuses(
  baseline: ImprovementAggregateInput,
  baselineCounts: WorkflowCounts,
  candidate: ImprovementAggregateInput,
  candidateCounts: WorkflowCounts,
  safetySignal: boolean
): CandidateStatuses {
  const evidence = candidate.completedWorkflows >= minimumCompletedWorkflows;
  if (!evidence) {
    return {
      hardGateStatus: safetySignal ? "failed" : "not_evaluated",
      dataQualityStatus: "not_evaluated",
      correctionRegressionStatus: "not_evaluated",
      reworkRegressionStatus: "not_evaluated",
      errorRegressionStatus: "not_evaluated",
      abandonmentRegressionStatus: "not_evaluated"
    };
  }
  const baselineMetrics = calculateImprovementMetrics(baseline);
  const candidateMetrics = calculateImprovementMetrics(candidate);
  const worse = (delta: number) => (delta >= materialImprovementBasisPoints ? "regression" : "clear");
  return {
    hardGateStatus: safetySignal ? "failed" : "passed",
    dataQualityStatus: exceedsAmbiguity(baselineCounts) || exceedsAmbiguity(candidateCounts) ? "ambiguous" : "clear",
    correctionRegressionStatus: worse(candidateMetrics.correctionRateBasisPoints - baselineMetrics.correctionRateBasisPoints),
    reworkRegressionStatus: worse(candidateMetrics.reworkRateBasisPoints - baselineMetrics.reworkRateBasisPoints),
    errorRegressionStatus: worse(baselineMetrics.reliabilityBasisPoints - candidateMetrics.reliabilityBasisPoints),
    abandonmentRegressionStatus: worse(candidateMetrics.abandonmentRateBasisPoints - baselineMetrics.abandonmentRateBasisPoints)
  };
}

function utcStartOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Pure, deterministic planner. Same scope + snapshot gives the same ids and expiry regardless of
 * when it runs (expiry derives from the newest event day, not the clock); `now` only decides staleness.
 */
export function planImprovementAnalysis(
  scope: ImprovementAccountScope,
  snapshot: ImprovementOpportunitySnapshot,
  now: Date,
  options: ImprovementAnalysisPlanOptions = {}
): ImprovementAnalysisPlan {
  const nonSyntheticDataPosture =
    options.nonSyntheticDataPosture === undefined
      ? improvementAnalysisNonSyntheticDataPosture
      : options.nonSyntheticDataPosture;

  if (snapshot.rows.length > improvementAnalysisMaxConfigurationVersions) return hold("data_ambiguity_hold");

  const baselineRows = snapshot.rows.filter((row) => !improvementRuntimeProposalVersions.includes(row.configurationVersion));
  const baselineCounts = sumCounts(baselineRows);
  if (countKeys.every((key) => baselineCounts[key] === 0)) return hold("no_data");

  const baseline = aggregateInput(improvementAnalysisBaselineConfigVersion, baselineCounts);
  const decision = analyzeImprovementOpportunity(baseline);
  const opportunity = opportunitySummary(decision);
  if (decision.status === "invalid_input") return hold("data_ambiguity_hold", opportunity);
  if (decision.status !== "opportunity") return hold(decision.status, opportunity);

  const candidateRow = snapshot.rows.find((row) => row.configurationVersion === decision.proposedConfigVersion);
  const candidateCounts: WorkflowCounts = candidateRow ? sumCounts([candidateRow]) : { ...zeroCounts };
  const candidateAggregate = aggregateInput(decision.proposedConfigVersion, candidateCounts);
  const safetySignal = snapshot.safetySignalConfigVersions.includes(decision.proposedConfigVersion);
  const evaluated = evaluateStatuses(baseline, baselineCounts, candidateAggregate, candidateCounts, safetySignal);

  const comparisonDecision = evaluateImprovementComparison({
    schemaVersion: improvementComparisonSchemaVersion,
    targetMetric: decision.targetMetric,
    baseline,
    candidate: candidateAggregate,
    ...evaluated
  });
  const comparison = comparisonSummary(comparisonDecision);
  if (
    comparisonDecision.status === "invalid_input" ||
    comparisonDecision.baselineMetricBasisPoints === null ||
    comparisonDecision.candidateMetricBasisPoints === null
  ) {
    return hold("data_ambiguity_hold", opportunity, comparison);
  }

  // Invariant: stored statuses are releasable-class if and only if the comparison passed. An
  // all-clear candidate without material improvement (or with too little volume) is stored with a
  // failed hard gate so the release path can never promote it.
  const statuses: CandidateStatuses =
    improvementStatusesReleasable(evaluated) && comparisonDecision.status !== "passed"
      ? { ...evaluated, hardGateStatus: "failed" }
      : evaluated;

  const lastEventTimes = snapshot.rows
    .map((row) => (row.lastEventAt === null ? Number.NaN : Date.parse(row.lastEventAt)))
    .filter((value) => Number.isFinite(value));
  if (lastEventTimes.length === 0) return hold("data_ambiguity_hold", opportunity, comparison);
  const expiresAtMs = utcStartOfDay(Math.max(...lastEventTimes)) + improvementAnalysisCandidateTtlDays * dayMs;
  if (expiresAtMs <= now.getTime()) return hold("stale_evidence_hold", opportunity, comparison);
  const expiresAt = new Date(expiresAtMs).toISOString();

  const dataPosture: ImprovementAnalysisDataPosture | null = scope.synthetic ? "synthetic" : nonSyntheticDataPosture;
  if (dataPosture === null) return hold("posture_hold", opportunity, comparison);

  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        improvementAnalysisVersion,
        scope.accountId,
        dataPosture,
        improvementAnalysisBaselineConfigVersion,
        decision.proposedConfigVersion,
        decision.selectedProblem,
        decision.hypothesisCode,
        decision.targetMetric,
        countKeys.map((key) => baselineCounts[key]),
        countKeys.map((key) => candidateCounts[key]),
        statuses.hardGateStatus,
        statuses.dataQualityStatus,
        statuses.correctionRegressionStatus,
        statuses.reworkRegressionStatus,
        statuses.errorRegressionStatus,
        statuses.abandonmentRegressionStatus,
        expiresAt
      ])
    )
    .digest("hex");

  const parsedCandidate = improvementCandidateInputSchema.safeParse({
    schemaVersion: improvementSchemaVersion,
    candidateId: deterministicImprovementUuid("candidate", fingerprint),
    evaluationReceiptId: deterministicImprovementUuid("receipt", fingerprint),
    observedProblemCode: decision.selectedProblem,
    hypothesisCode: decision.hypothesisCode,
    changeKind: "runtime_configuration",
    targetMetric: decision.targetMetric,
    riskClass: "nonclinical_runtime",
    baselineConfigVersion: improvementAnalysisBaselineConfigVersion,
    candidateConfigVersion: decision.proposedConfigVersion,
    rollbackConfigVersion: improvementAnalysisBaselineConfigVersion,
    proposedConfig: {
      layoutDensity: decision.proposedConfig.layoutDensity,
      defaultTab: decision.proposedConfig.defaultTab,
      defaultSort: decision.proposedConfig.defaultSort,
      optionalShortcuts: [...decision.proposedConfig.optionalShortcuts],
      workflowPresentation: decision.proposedConfig.workflowPresentation
    },
    baselineMetricBasisPoints: comparisonDecision.baselineMetricBasisPoints,
    candidateMetricBasisPoints: comparisonDecision.candidateMetricBasisPoints,
    sampleCount: candidateCounts.completedWorkflows,
    ...statuses,
    expiresAt
  });
  if (!parsedCandidate.success) return hold("data_ambiguity_hold", opportunity, comparison);

  return {
    kind: "record",
    record: {
      dataset: {
        datasetId: deterministicImprovementUuid("dataset", fingerprint),
        datasetVersion: `analysis-v1.${fingerprint.slice(0, 32)}`,
        dataPosture,
        fixtureCount: Math.max(1, baselineCounts.startedWorkflows + candidateCounts.startedWorkflows)
      },
      candidate: parsedCandidate.data
    },
    result: {
      schemaVersion: improvementAnalysisRunSchemaVersion,
      analysisVersion: improvementAnalysisVersion,
      opportunity,
      comparison,
      released: false
    }
  };
}

/** Snapshot -> plan -> (optional) candidate record. Never releases. */
export async function runImprovementAnalysis(
  store: ImprovementStore,
  scope: ImprovementAccountScope,
  now = new Date(),
  options: ImprovementAnalysisPlanOptions = {}
): Promise<ImprovementAnalysisRunOutcome> {
  const snapshot = await store.getOpportunitySnapshot(scope);
  const refusal = improvementSnapshotRefusal(snapshot);
  if (refusal) return { status: "refused", reasonCode: refusal };

  const plan = planImprovementAnalysis(scope, snapshot, now, options);
  if (plan.kind === "hold") return plan.result;

  const written = await store.recordAnalysisCandidate(scope, plan.record);
  if (written.status === "blocked" || written.candidateId === null || written.revision === null) {
    return { status: "blocked" };
  }
  return {
    ...plan.result,
    status: written.status === "created" ? "candidate_created" : "candidate_existing",
    candidate: {
      candidateId: written.candidateId,
      revision: written.revision,
      candidateConfigVersion: plan.record.candidate.candidateConfigVersion,
      status: written.candidateStatus ?? "evaluated",
      releasable: improvementStatusesReleasable(plan.record.candidate)
    }
  };
}
