import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialHandoffRehearsalState,
  CaseProofSyntheticTrialLabRoute
} from "../types";

export interface CaseProofSyntheticTrialHandoffRehearsalQueue {
  workspaceId: string;
  rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
  preparedCount: number;
  recordedCount: number;
  allRecorded: boolean;
  firstPendingDisplayOrder: number | null;
}

export function isCaseProofSyntheticTrialHandoffRehearsalContext(
  workspaceId: string,
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  labRoute: CaseProofSyntheticTrialLabRoute
): boolean {
  if (
    !workspaceId ||
    labRoute.workspaceId !== workspaceId ||
    labRoute.labRoute.displayName !== "Synthetic Review Lab" ||
    labRoute.labRoute.routeMode !== "manual_review" ||
    labRoute.labRoute.manualPacketAllowed !== true ||
    labRoute.labRoute.seamlessExchangeEligible !== false ||
    labRoute.labRoute.synthetic !== true ||
    summaries.length !== 3 ||
    labRoute.summaryBindings.length !== 3 ||
    new Set(summaries.map((summary) => summary.summaryId)).size !== 3
  ) {
    return false;
  }
  return summaries.every((summary, index) => {
    const displayOrder = index + 1;
    const binding = labRoute.summaryBindings[index];
    return (
      summary.displayOrder === displayOrder &&
      binding?.displayOrder === displayOrder &&
      binding.summaryId === summary.summaryId &&
      binding.labDirectoryEntryId === labRoute.labRoute.labDirectoryEntryId
    );
  });
}

const rehearsalKeys = [
  "workspaceId",
  "summaryId",
  "displayOrder",
  "labDirectoryEntryId",
  "state",
  "followUpRequired",
  "revision"
] as const;

const rehearsalStates: readonly CaseProofSyntheticTrialHandoffRehearsalState[] = [
  "not_started",
  "rehearsal_prepared",
  "rehearsal_recorded"
];

function hasExactRehearsalShape(value: unknown): value is CaseProofSyntheticTrialHandoffRehearsal {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const source = value as Record<string, unknown>;
  const canonicalRevision =
    source.state === "not_started"
      ? 0
      : source.state === "rehearsal_prepared"
        ? 1
        : source.state === "rehearsal_recorded"
          ? 2
          : null;
  return (
    Object.keys(source).length === rehearsalKeys.length &&
    rehearsalKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) &&
    typeof source.workspaceId === "string" &&
    typeof source.summaryId === "string" &&
    Number.isSafeInteger(source.displayOrder) &&
    typeof source.labDirectoryEntryId === "string" &&
    rehearsalStates.includes(source.state as CaseProofSyntheticTrialHandoffRehearsalState) &&
    typeof source.followUpRequired === "boolean" &&
    Number.isSafeInteger(source.revision) &&
    source.revision === canonicalRevision
  );
}

export function deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
  workspaceId: string,
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  labRoute: CaseProofSyntheticTrialLabRoute,
  rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[]
): CaseProofSyntheticTrialHandoffRehearsalQueue | null {
  if (
    !isCaseProofSyntheticTrialHandoffRehearsalContext(workspaceId, summaries, labRoute) ||
    rehearsals.length !== 3
  ) {
    return null;
  }

  for (let index = 0; index < 3; index += 1) {
    const displayOrder = index + 1;
    const summary = summaries[index];
    const binding = labRoute.summaryBindings[index];
    const rehearsal = rehearsals[index];
    if (
      !summary ||
      !binding ||
      !hasExactRehearsalShape(rehearsal) ||
      summary.displayOrder !== displayOrder ||
      binding.displayOrder !== displayOrder ||
      rehearsal.displayOrder !== displayOrder ||
      binding.summaryId !== summary.summaryId ||
      rehearsal.summaryId !== summary.summaryId ||
      rehearsal.workspaceId !== workspaceId ||
      binding.labDirectoryEntryId !== labRoute.labRoute.labDirectoryEntryId ||
      rehearsal.labDirectoryEntryId !== labRoute.labRoute.labDirectoryEntryId
    ) {
      return null;
    }
  }

  if (
    new Set(summaries.map((summary) => summary.summaryId)).size !== 3 ||
    new Set(rehearsals.map((rehearsal) => rehearsal.summaryId)).size !== 3
  ) {
    return null;
  }

  const preparedCount = rehearsals.filter(
    (rehearsal) => rehearsal.state === "rehearsal_prepared"
  ).length;
  const recordedCount = rehearsals.filter(
    (rehearsal) => rehearsal.state === "rehearsal_recorded"
  ).length;
  const firstPending = rehearsals.find(
    (rehearsal) => rehearsal.state !== "rehearsal_recorded"
  );
  return Object.freeze({
    workspaceId,
    rehearsals: Object.freeze([...rehearsals]),
    preparedCount,
    recordedCount,
    allRecorded: recordedCount === 3,
    firstPendingDisplayOrder: firstPending?.displayOrder ?? null
  });
}

export function getCaseProofSyntheticTrialHandoffRehearsalStateLabel(
  state: CaseProofSyntheticTrialHandoffRehearsalState
): string {
  switch (state) {
    case "rehearsal_prepared":
      return "Prepared";
    case "rehearsal_recorded":
      return "Recorded";
    default:
      return "Not started";
  }
}

export function getCaseProofSyntheticTrialHandoffRehearsalNextState(
  state: CaseProofSyntheticTrialHandoffRehearsalState
): Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started"> | null {
  if (state === "not_started") {
    return "rehearsal_prepared";
  }
  if (state === "rehearsal_prepared") {
    return "rehearsal_recorded";
  }
  return null;
}
