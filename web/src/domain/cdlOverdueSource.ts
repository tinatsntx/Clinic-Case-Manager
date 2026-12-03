import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";
import { isAwaitingCdlReturn, isOverdueAtCdl } from "./cdlCaseMetrics";
import { buildTurnaroundEvaluationContext, type CdlTurnaroundRuleSettings } from "./cdlTurnaroundPolicy";
import { clinicDayKey } from "./clinicTime";

export type CurrentOverdueSourceMode = "iphone_exact" | "iphone_count_only" | "web_estimate";

export interface CurrentOverdueResolution {
  mode: CurrentOverdueSourceMode;
  phoneCount: number | null;
  headlineCount: number;
  caseStableIds: ReadonlySet<string> | null;
  availableCaseStableIds: ReadonlySet<string> | null;
  rows: CDLCaseSyncEnvelope[];
  webEstimateRows: CDLCaseSyncEnvelope[];
  webEstimateRowIds?: ReadonlySet<string>;
  missingCaseStableIds: string[];
  missingCount: number;
  noLongerOpenCaseStableIds: string[];
  noLongerOpenCount: number;
  unavailableCount: number;
  countInvariantMatches: boolean;
  policyVersion: string | null;
  timeZone: string | null;
}

function normalizedStableId(value: string): string {
  return value.trim().toLowerCase();
}

export function resolveCurrentOverdueCases(
  cases: CDLCaseSyncEnvelope[],
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null,
  turnaroundSettings: CdlTurnaroundRuleSettings,
  now: Date = new Date()
): CurrentOverdueResolution {
  const evaluationContext = buildTurnaroundEvaluationContext(cases, turnaroundSettings);
  const nowDayKey = clinicDayKey(now);
  const webEstimateRows = cases.filter((item) =>
    isOverdueAtCdl(item, now, turnaroundSettings, cases, evaluationContext, nowDayKey)
  );
  const webEstimateRowIds = new Set(webEstimateRows.map((item) => normalizedStableId(item.sync.stableId)));
  const phoneCount = iphoneDashboardSnapshot?.counts.overdueCases ?? null;

  if (iphoneDashboardSnapshot?.schemaVersion === 2) {
    const caseStableIds = new Set(iphoneDashboardSnapshot.overdue.caseStableIds.map(normalizedStableId));
    const rowsByStableId = new Map(cases.map((item) => [normalizedStableId(item.sync.stableId), item]));
    const missingCaseStableIds = [...caseStableIds].filter((stableId) => !rowsByStableId.has(stableId));
    const noLongerOpenCaseStableIds = [...caseStableIds].filter((stableId) => {
      const item = rowsByStableId.get(stableId);
      return item !== undefined && !isAwaitingCdlReturn(item, now);
    });
    const noLongerOpenSet = new Set(noLongerOpenCaseStableIds);
    const availableCaseStableIds = new Set(
      [...caseStableIds].filter((stableId) => rowsByStableId.has(stableId) && !noLongerOpenSet.has(stableId))
    );
    const rows = cases.filter((item) => availableCaseStableIds.has(normalizedStableId(item.sync.stableId)));

    return {
      mode: "iphone_exact",
      phoneCount,
      headlineCount: caseStableIds.size,
      caseStableIds,
      availableCaseStableIds,
      rows,
      webEstimateRows,
      webEstimateRowIds,
      missingCaseStableIds,
      missingCount: missingCaseStableIds.length,
      noLongerOpenCaseStableIds,
      noLongerOpenCount: noLongerOpenCaseStableIds.length,
      unavailableCount: missingCaseStableIds.length + noLongerOpenCaseStableIds.length,
      countInvariantMatches: phoneCount === caseStableIds.size,
      policyVersion: iphoneDashboardSnapshot.overdue.policyVersion,
      timeZone: iphoneDashboardSnapshot.overdue.timeZone
    };
  }

  if (iphoneDashboardSnapshot) {
    return {
      mode: "iphone_count_only",
      phoneCount,
      headlineCount: phoneCount ?? webEstimateRows.length,
      caseStableIds: null,
      availableCaseStableIds: null,
      rows: webEstimateRows,
      webEstimateRows,
      webEstimateRowIds,
      missingCaseStableIds: [],
      missingCount: 0,
      noLongerOpenCaseStableIds: [],
      noLongerOpenCount: 0,
      unavailableCount: 0,
      countInvariantMatches: true,
      policyVersion: null,
      timeZone: null
    };
  }

  return {
    mode: "web_estimate",
    phoneCount: null,
    headlineCount: webEstimateRows.length,
    caseStableIds: null,
    availableCaseStableIds: null,
    rows: webEstimateRows,
    webEstimateRows,
    webEstimateRowIds,
    missingCaseStableIds: [],
    missingCount: 0,
    noLongerOpenCaseStableIds: [],
    noLongerOpenCount: 0,
    unavailableCount: 0,
    countInvariantMatches: true,
    policyVersion: null,
    timeZone: null
  };
}

export function isResolvedOverdueCase(item: CDLCaseSyncEnvelope, resolution: CurrentOverdueResolution): boolean {
  const stableId = normalizedStableId(item.sync.stableId);
  if (resolution.mode === "iphone_exact") {
    return resolution.availableCaseStableIds?.has(stableId) === true;
  }
  if (resolution.webEstimateRowIds) {
    return resolution.webEstimateRowIds.has(stableId);
  }
  return resolution.webEstimateRows.some((candidate) => normalizedStableId(candidate.sync.stableId) === stableId);
}
