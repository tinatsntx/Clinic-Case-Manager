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

/** Candidate completion 105/110 = 9545 bp: material improvement with enough volume. */
export const improvedCandidate = snapshotRow(candidateVersion, {
  startedWorkflows: 110,
  completedWorkflows: 105,
  successfulOperations: 20
});
