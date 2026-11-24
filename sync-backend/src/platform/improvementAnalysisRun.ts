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
import {
  improvementAnalysisBehaviorOnlyDatasetPolicy,
  type ImprovementAnalysisDatasetApproval
} from "../config";

// Admin-triggered bounded improvement analysis (no scheduler, never releases).
// Reads only the caller account's enum-only event metadata, runs the two existing pure analysis
// functions, and records at most one evaluated CANDIDATE. Release stays the separate human step
// (POST /v1/improvement/admin/releases). No LLM, no external call, no new storage, no retention.
//
// Evidence trust: the baseline is exactly builtin.v1 (the configuration GET /v1/improvement/config
// serves by default). A candidate-version run counts ONLY when, inside the database, its single
// contributor holds an improvement_canary_assignments row (written when GET /v1/improvement/config
// served it) for a served release (percent_10/25/100; the synthetic stage is never served) of that
// exact configuration version, and the server received the run inside that release's active window
// (after both the stage start and the assignment; before expiry, rollback, or a successor stage).
// Every other client-labeled candidate-version run (unassigned contributors during a canary, runs
// after a rollback or expiry, runs with no release) is excluded and reported only as a count, so
// without verified volume the hard gate stays not_evaluated and the candidate is not releasable.

export const improvementAnalysisVersion = "analysis.v1" as const;
export const improvementAnalysisWindowDays = 90 as const;
/** Must outlive the synthetic -> 10% -> 25% -> 100% ladder (3 x 14 days). */
export const improvementAnalysisCandidateTtlDays = 90 as const;
/** More than 5% inconsistent workflow runs on either side marks the comparison ambiguous. */
export const improvementAnalysisAmbiguityBasisPoints = 500 as const;
/** Snapshot row bound; the store fetches one extra row so overflow is detected, not truncated. */
export const improvementAnalysisMaxConfigurationVersions = 64 as const;
export const improvementAnalysisBaselineConfigVersion = "builtin.v1" as const;
/** Release stages GET /v1/improvement/config actually serves (synthetic is never served). */
export const improvementAnalysisServedReleaseStages: readonly string[] = Object.freeze([
  "percent_10",
  "percent_25",
  "percent_100"
]);

/**
 * The only improvement_events columns the analysis may read. Every one is an enum, a bounded
 * version token, a random run UUID used solely for grouping inside SQL, the server-derived HMAC
 * contributor hash used solely to join improvement_canary_assignments inside SQL, a bounded count,
 * a timestamp, or the server-derived account scope. Neither the run UUID nor the contributor hash
 * is ever returned from the database; the snapshot holds aggregate counts only. Role class, field
 * key, disposition, versions of prompts/models, and every other column are deliberately excluded.
 * If a store reports reading any other column, the run refuses before planning or persisting.
 */
export const improvementAnalysisReadableEventColumns: readonly string[] = Object.freeze([
  "account_id",
  "configuration_version",
  "workflow_run_id",
  "contributor_hash",
  "event_type",
  "event_count",
  "occurred_at",
  "received_at",
  "expires_at"
]);

export type ImprovementAnalysisDataPosture = "synthetic" | "approved_deidentified";

const noImprovementAnalysisDatasetApprovals: readonly ImprovementAnalysisDatasetApproval[] = Object.freeze([]);

/**
 * Dataset posture an analysis run may record for one account, or null (posture hold).
 *
 * Synthetic accounts always record "synthetic". A NON-synthetic account records
 * "approved_deidentified" ONLY when the operator-set, boot-validated server config
 * IMPROVEMENT_ANALYSIS_DATASET_APPROVALS holds an approval for exactly that account id and the
 * dataset policy "behavior_only_improvement_events.v1" (the enum-only event metadata listed in
 * improvementAnalysisReadableEventColumns, the only data this run reads). Every other non-synthetic
 * account gets status "posture_hold" with NO derived metrics (opportunity, comparison, and
 * candidateEvidence are null) and NOTHING is read or persisted: runImprovementAnalysis checks the
 * posture before it opens the analysis session, so the event snapshot query never runs, and
 * planImprovementAnalysis checks it before evaluating any row. Unset config means every
 * non-synthetic account holds.
 *
 * Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) approving analysis of
 * behavior-only improvement events is what this per-account, per-policy approval expresses. An
 * approval only changes the posture label and whether the account's events are analyzed at all. It
 * does not change any evidence rule, release anything, enable IMPROVEMENT_SYSTEM_ENABLED, or deploy
 * anything.
 */
export function improvementAnalysisDataPosture(
  scope: ImprovementAccountScope,
  approvals: readonly ImprovementAnalysisDatasetApproval[] = noImprovementAnalysisDatasetApprovals
): ImprovementAnalysisDataPosture | null {
  if (scope.synthetic) return "synthetic";
  const approved = approvals.some(
    (approval) =>
      approval.accountId === scope.accountId && approval.datasetPolicy === improvementAnalysisBehaviorOnlyDatasetPolicy
  );
  return approved ? "approved_deidentified" : null;
}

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
  /** Newest occurred_at among the COUNTED runs; null when no run counted. */
  lastEventAt: string | null;
  /**
   * Proposal versions only: earliest stage_started_at of a served release (percent_10/25/100) of
   * this exact version for this account; null when none exists (and always null for builtin.v1).
   * The counts above then include only runs from a contributor assigned to such a release and
   * received inside that release's active window.
   */
  servedReleaseStartedAt: string | null;
  /** Runs excluded because no assigned, in-window served release verifies them. */
  excludedUnverifiedWorkflows: number;
}

export interface ImprovementOpportunitySnapshot {
  windowDays: typeof improvementAnalysisWindowDays;
  /** improvement_events columns the store's snapshot query read; checked against the allowlist. */
  eventColumnsRead: readonly string[];
  rows: readonly ImprovementConfigurationSnapshotRow[];
  /** Safety-signal versions among improvementRuntimeProposalVersions, queried directly (no cap). */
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

/** The candidate exactly as stored; the run response is derived from this, never from the plan. */
export interface ImprovementAnalysisStoredCandidate {
  candidateId: string;
  revision: number;
  status: string;
  changeKind: string;
  riskClass: string;
  baselineConfigVersion: string;
  candidateConfigVersion: string;
  rollbackConfigVersion: string;
  sampleCount: number;
  baselineMetricBasisPoints: number;
  candidateMetricBasisPoints: number;
  hardGateStatus: string;
  dataQualityStatus: string;
  correctionRegressionStatus: string;
  reworkRegressionStatus: string;
  errorRegressionStatus: string;
  abandonmentRegressionStatus: string;
  expiresAt: string | null;
}

export type ImprovementAnalysisWriteResult =
  | { status: "blocked" }
  | {
      status: "created" | "idempotent_existing" | "existing_open_candidate";
      candidate: ImprovementAnalysisStoredCandidate;
    };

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
  /** How the candidate-side evidence was verified; null when no opportunity was found. */
  candidateEvidence: {
    verification: "served_release" | "unverified";
    servedReleaseStartedAt: string | null;
    verifiedCompletedWorkflows: number;
    excludedUnverifiedWorkflows: number;
  } | null;
  /** Derived from the STORED candidate record (which may be a reused open candidate). */
  candidate: {
    candidateId: string;
    revision: number;
    candidateConfigVersion: string;
    status: string;
    sampleCount: number;
    hardGateStatus: string;
    dataQualityStatus: string;
    correctionRegressionStatus: string;
    reworkRegressionStatus: string;
    errorRegressionStatus: string;
    abandonmentRegressionStatus: string;
    releasable: boolean;
    notReleasableReason: ImprovementAnalysisNotReleasableReason | null;
  } | null;
  /** Literal: the analysis never releases. */
  released: false;
}

export type ImprovementAnalysisNotReleasableReason =
  | "candidate_evidence_unverified"
  | "insufficient_verified_evidence"
  | "evaluation_gates_not_passed"
  | "candidate_not_open";

export type ImprovementAnalysisRunOutcome =
  | ImprovementAnalysisRunResult
  | { status: "blocked" }
  | { status: "refused"; reasonCode: "non_enum_event_field" | "malformed_snapshot" };

type PartialRunResult = Omit<ImprovementAnalysisRunResult, "status" | "candidate">;

export type ImprovementAnalysisPlan =
  | { kind: "hold"; result: ImprovementAnalysisRunResult }
  | { kind: "record"; record: ImprovementAnalysisCandidateRecord; result: PartialRunResult };

type WorkflowCounts = Omit<
  ImprovementConfigurationSnapshotRow,
  "configurationVersion" | "lastEventAt" | "servedReleaseStartedAt" | "excludedUnverifiedWorkflows"
>;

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
  const isTimestampOrNull = (value: unknown) =>
    value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
  const wellFormed =
    snapshot.windowDays === improvementAnalysisWindowDays &&
    Array.isArray(snapshot.rows) &&
    Array.isArray(snapshot.safetySignalConfigVersions) &&
    snapshot.safetySignalConfigVersions.every((version) => typeof version === "string" && versionTokenPattern.test(version)) &&
    new Set(snapshot.rows.map((row) => row.configurationVersion)).size === snapshot.rows.length &&
    snapshot.rows.every((row) => {
      const allowedKeys = new Set<string>([
        "configurationVersion",
        "lastEventAt",
        "servedReleaseStartedAt",
        "excludedUnverifiedWorkflows",
        ...countKeys
      ]);
      const isProposal = improvementRuntimeProposalVersions.includes(row.configurationVersion);
      return (
        Object.keys(row).every((key) => allowedKeys.has(key)) &&
        typeof row.configurationVersion === "string" &&
        versionTokenPattern.test(row.configurationVersion) &&
        countKeys.every((key) => Number.isSafeInteger(row[key]) && row[key] >= 0) &&
        Number.isSafeInteger(row.excludedUnverifiedWorkflows) &&
        row.excludedUnverifiedWorkflows >= 0 &&
        isTimestampOrNull(row.lastEventAt) &&
        isTimestampOrNull(row.servedReleaseStartedAt) &&
        // Only proposal versions can carry served-release verification.
        (isProposal || row.servedReleaseStartedAt === null) &&
        // Store contract: a proposal version without a served release contributes no counted runs.
        (!isProposal || row.servedReleaseStartedAt !== null || countKeys.every((key) => row[key] === 0))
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
  comparison: ImprovementAnalysisRunResult["comparison"] = null,
  candidateEvidence: ImprovementAnalysisRunResult["candidateEvidence"] = null
): Extract<ImprovementAnalysisPlan, { kind: "hold" }> {
  return {
    kind: "hold",
    result: {
      schemaVersion: improvementAnalysisRunSchemaVersion,
      analysisVersion: improvementAnalysisVersion,
      status,
      opportunity,
      comparison,
      candidateEvidence,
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

/** Mirrors the release route's candidate check (minus the caller-supplied revision). */
export function improvementStoredCandidateReleasable(candidate: ImprovementAnalysisStoredCandidate, now: Date): boolean {
  return (
    candidate.changeKind === "runtime_configuration" &&
    candidate.riskClass === "nonclinical_runtime" &&
    candidate.hardGateStatus === "passed" &&
    candidate.dataQualityStatus === "clear" &&
    candidate.correctionRegressionStatus === "clear" &&
    candidate.reworkRegressionStatus === "clear" &&
    candidate.errorRegressionStatus === "clear" &&
    candidate.abandonmentRegressionStatus === "clear" &&
    (candidate.status === "evaluated" || candidate.status === "released") &&
    candidate.expiresAt !== null &&
    Date.parse(candidate.expiresAt) > now.getTime()
  );
}

function notReleasableReason(
  candidate: ImprovementAnalysisStoredCandidate,
  evidence: NonNullable<ImprovementAnalysisRunResult["candidateEvidence"]>,
  now: Date
): ImprovementAnalysisNotReleasableReason | null {
  if (improvementStoredCandidateReleasable(candidate, now)) return null;
  if (
    !(candidate.status === "evaluated" || candidate.status === "released") ||
    candidate.expiresAt === null ||
    Date.parse(candidate.expiresAt) <= now.getTime()
  ) {
    return "candidate_not_open";
  }
  if (candidate.hardGateStatus === "not_evaluated") {
    return evidence.verification === "unverified" ? "candidate_evidence_unverified" : "insufficient_verified_evidence";
  }
  return "evaluation_gates_not_passed";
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
  datasetApprovals: readonly ImprovementAnalysisDatasetApproval[] = noImprovementAnalysisDatasetApprovals
): ImprovementAnalysisPlan {
  // Analysis approval is per account: an unapproved non-synthetic account's rows are never evaluated,
  // so no derived metric (opportunity, comparison, evidence counts) can leave this function.
  const dataPosture = improvementAnalysisDataPosture(scope, datasetApprovals);
  if (dataPosture === null) return hold("posture_hold");
  if (snapshot.rows.length > improvementAnalysisMaxConfigurationVersions) return hold("data_ambiguity_hold");

  // Explicit baseline: only runs labeled builtin.v1 count. Other non-proposal versions (for example
  // device-local labels) are never pooled into, or reported as, builtin.v1 evidence.
  const baselineRow = snapshot.rows.find((row) => row.configurationVersion === improvementAnalysisBaselineConfigVersion);
  const baselineCounts = baselineRow ? sumCounts([baselineRow]) : { ...zeroCounts };
  if (countKeys.every((key) => baselineCounts[key] === 0)) return hold("no_data");

  const baseline = aggregateInput(improvementAnalysisBaselineConfigVersion, baselineCounts);
  const decision = analyzeImprovementOpportunity(baseline);
  const opportunity = opportunitySummary(decision);
  if (decision.status === "invalid_input") return hold("data_ambiguity_hold", opportunity);
  if (decision.status !== "opportunity") return hold(decision.status, opportunity);

  const candidateRow = snapshot.rows.find((row) => row.configurationVersion === decision.proposedConfigVersion);
  const servedReleaseStartedAt = candidateRow?.servedReleaseStartedAt ?? null;
  // Defense in depth: without a served release, candidate counts are zero regardless of the store.
  const candidateCounts: WorkflowCounts =
    candidateRow && servedReleaseStartedAt !== null ? sumCounts([candidateRow]) : { ...zeroCounts };
  const candidateEvidence: NonNullable<ImprovementAnalysisRunResult["candidateEvidence"]> = {
    verification: servedReleaseStartedAt === null ? "unverified" : "served_release",
    servedReleaseStartedAt,
    verifiedCompletedWorkflows: candidateCounts.completedWorkflows,
    excludedUnverifiedWorkflows: candidateRow?.excludedUnverifiedWorkflows ?? 0
  };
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
    return hold("data_ambiguity_hold", opportunity, comparison, candidateEvidence);
  }

  // Invariant: stored statuses are releasable-class if and only if the comparison passed. An
  // all-clear candidate without material improvement (or with too little volume) is stored with a
  // failed hard gate so the release path can never promote it.
  const statuses: CandidateStatuses =
    improvementStatusesReleasable(evaluated) && comparisonDecision.status !== "passed"
      ? { ...evaluated, hardGateStatus: "failed" }
      : evaluated;

  // Expiry derives only from the evidence actually compared: the baseline row and the COUNTED
  // (served-release-verified) candidate runs. Unrelated versions cannot extend a candidate's life.
  const evidenceRows = [baselineRow, servedReleaseStartedAt !== null ? candidateRow : undefined];
  const lastEventTimes = evidenceRows
    .map((row) => (row?.lastEventAt ? Date.parse(row.lastEventAt) : Number.NaN))
    .filter((value) => Number.isFinite(value));
  if (lastEventTimes.length === 0) return hold("data_ambiguity_hold", opportunity, comparison, candidateEvidence);
  const expiresAtMs = utcStartOfDay(Math.max(...lastEventTimes)) + improvementAnalysisCandidateTtlDays * dayMs;
  if (expiresAtMs <= now.getTime()) return hold("stale_evidence_hold", opportunity, comparison, candidateEvidence);
  const expiresAt = new Date(expiresAtMs).toISOString();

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
        servedReleaseStartedAt,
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

  // Receipt and candidate ids derive from the dataset id, so the store can recognize an
  // analysis-generated candidate (and refuse to reuse manually created ones) from stored rows alone.
  const datasetId = deterministicImprovementUuid("dataset", fingerprint);
  const parsedCandidate = improvementCandidateInputSchema.safeParse({
    schemaVersion: improvementSchemaVersion,
    candidateId: improvementAnalysisCandidateIdForDataset(datasetId),
    evaluationReceiptId: improvementAnalysisReceiptIdForDataset(datasetId),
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
  if (!parsedCandidate.success) return hold("data_ambiguity_hold", opportunity, comparison, candidateEvidence);

  return {
    kind: "record",
    record: {
      dataset: {
        datasetId,
        datasetVersion: `${improvementAnalysisDatasetVersionPrefix}${fingerprint.slice(0, 32)}`,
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
      candidateEvidence,
      released: false
    }
  };
}

export const improvementAnalysisDatasetVersionPrefix = "analysis-v1." as const;

export function improvementAnalysisCandidateIdForDataset(datasetId: string): string {
  return deterministicImprovementUuid("candidate", datasetId);
}

export function improvementAnalysisReceiptIdForDataset(datasetId: string): string {
  return deterministicImprovementUuid("receipt", datasetId);
}

/**
 * Snapshot -> plan -> (optional) candidate record. Never releases.
 *
 * The snapshot read and the candidate write happen inside ONE exclusive analysis session for the
 * account (store.withExclusiveAnalysisRun): overlapping runs for the same account are serialized
 * before either reads, so a run holding older passing evidence can never write after a run that
 * read newer regression evidence (the later run then sees, and supersedes, the earlier candidate).
 *
 * `clock` is read only while the session (the account lock) is held: once for planning, after the
 * snapshot, and again after the write for the response's releasable/notReleasableReason. A run that
 * queued behind another run across a candidate's expiry therefore plans and reports with the time
 * it actually ran, never with the time it was requested (the store's snapshot and open-candidate
 * expiry predicates use statement time for the same reason).
 *
 * The dataset posture is decided from server config BEFORE the session opens: an unapproved
 * non-synthetic account returns posture_hold (no metrics) without the store ever being called, so
 * no lock is taken and no event row is read for it.
 */
export async function runImprovementAnalysis(
  store: ImprovementStore,
  scope: ImprovementAccountScope,
  clock: () => Date = () => new Date(),
  datasetApprovals: readonly ImprovementAnalysisDatasetApproval[] = noImprovementAnalysisDatasetApprovals
): Promise<ImprovementAnalysisRunOutcome> {
  if (improvementAnalysisDataPosture(scope, datasetApprovals) === null) return hold("posture_hold").result;
  return store.withExclusiveAnalysisRun(scope, async (session) => {
    const snapshot = await session.getOpportunitySnapshot();
    const refusal = improvementSnapshotRefusal(snapshot);
    if (refusal) return { status: "refused", reasonCode: refusal } as const;

    const plan = planImprovementAnalysis(scope, snapshot, clock(), datasetApprovals);
    if (plan.kind === "hold") return plan.result;

    const written = await session.recordAnalysisCandidate(plan.record);
    return runResultFromWrite(plan, written, clock());
  });
}

function runResultFromWrite(
  plan: Extract<ImprovementAnalysisPlan, { kind: "record" }>,
  written: ImprovementAnalysisWriteResult,
  now: Date
): ImprovementAnalysisRunOutcome {
  if (written.status === "blocked") return { status: "blocked" };
  const stored = written.candidate;
  const evidence = plan.result.candidateEvidence ?? {
    verification: "unverified",
    servedReleaseStartedAt: null,
    verifiedCompletedWorkflows: 0,
    excludedUnverifiedWorkflows: 0
  };
  return {
    ...plan.result,
    status: written.status === "created" ? "candidate_created" : "candidate_existing",
    candidate: {
      candidateId: stored.candidateId,
      revision: stored.revision,
      candidateConfigVersion: stored.candidateConfigVersion,
      status: stored.status,
      sampleCount: stored.sampleCount,
      hardGateStatus: stored.hardGateStatus,
      dataQualityStatus: stored.dataQualityStatus,
      correctionRegressionStatus: stored.correctionRegressionStatus,
      reworkRegressionStatus: stored.reworkRegressionStatus,
      errorRegressionStatus: stored.errorRegressionStatus,
      abandonmentRegressionStatus: stored.abandonmentRegressionStatus,
      releasable: improvementStoredCandidateReleasable(stored, now),
      notReleasableReason: notReleasableReason(stored, evidence, now)
    }
  };
}
