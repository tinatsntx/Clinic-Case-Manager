// Synthetic-only fixtures for the bounded improvement analysis run. No real people, accounts, or cases.
import {
  improvementAnalysisReadableEventColumns,
  improvementAnalysisWindowDays,
  type ImprovementConfigurationSnapshotRow,
  type ImprovementOpportunitySnapshot
} from "../../src/platform/improvementAnalysisRun";
import type { ImprovementAccountScope } from "../../src/platform/improvementStore";

export const syntheticAnalysisAccountId = "10000000-0000-4000-8000-0000000000a1";
export const syntheticAnalysisNow = new Date("2026-11-23T18:00:00.000Z");
export const syntheticAnalysisLastEventAt = "2026-11-23T17:30:00.000Z";
/** A synthetic percent_10 release of the candidate version that started before its counted runs. */
export const syntheticServedReleaseStartedAt = "2026-11-20T12:00:00.000Z";
export const candidateVersion = "runtime.completion-guided.v1";

export const syntheticAdminScope: ImprovementAccountScope = Object.freeze({
  accountId: syntheticAnalysisAccountId,
  accountKind: "demo",
  userId: "synthetic-analysis-admin",
  membershipRole: "owner",
  synthetic: true
});

export function snapshotRow(
  configurationVersion: string,
  counts: Partial<Omit<ImprovementConfigurationSnapshotRow, "configurationVersion">> = {}
): ImprovementConfigurationSnapshotRow {
  return {
    configurationVersion,
    startedWorkflows: 0,
    completedWorkflows: 0,
    abandonedWorkflows: 0,
    correctedWorkflows: 0,
    reworkedWorkflows: 0,
    successfulOperations: 0,
    failedOperations: 0,
    inconsistentWorkflows: 0,
    lastEventAt: syntheticAnalysisLastEventAt,
    servedReleaseStartedAt: null,
    excludedUnverifiedWorkflows: 0,
    ...counts
  };
}

export function snapshot(
  rows: ImprovementConfigurationSnapshotRow[],
  safetySignalConfigVersions: string[] = []
): ImprovementOpportunitySnapshot {
  return {
    windowDays: improvementAnalysisWindowDays,
    eventColumnsRead: improvementAnalysisReadableEventColumns,
    rows,
    safetySignalConfigVersions
  };
}

/** Baseline completion 110/150 = 7333 bp (< 8500 bp) -> low_completion opportunity. */
export const lowCompletionBaseline = snapshotRow("builtin.v1", {
  startedWorkflows: 150,
  completedWorkflows: 110,
  successfulOperations: 20
});

/**
 * Candidate completion 105/110 = 9545 bp: material improvement with enough volume, counted because a
 * served release of the candidate version started before those runs were received.
 */
export const improvedCandidate = snapshotRow(candidateVersion, {
  startedWorkflows: 110,
  completedWorkflows: 105,
  successfulOperations: 20,
  servedReleaseStartedAt: syntheticServedReleaseStartedAt
});

/**
 * The same 110 candidate-version runs as client claims only: no served release of the version
 * existed, so the store counts nothing and reports every run as excluded.
 */
export const unverifiedCandidate = snapshotRow(candidateVersion, {
  lastEventAt: null,
  excludedUnverifiedWorkflows: 110
});

/**
 * A later, served-release-verified rerun of the candidate version with a material regression:
 * 60 extra runs abandoned (abandonment 60/170 = 3529 bp vs 0 bp baseline).
 */
export const regressedCandidate = snapshotRow(candidateVersion, {
  startedWorkflows: 170,
  completedWorkflows: 105,
  abandonedWorkflows: 60,
  successfulOperations: 20,
  servedReleaseStartedAt: syntheticServedReleaseStartedAt
});
