import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialLabRoute
} from "../types";

export interface CaseProofSyntheticTrialManualLabRouteProjection {
  readonly displayName: string;
  readonly routeMode: "manual_review";
  readonly postureLabel: "Human review only";
  readonly detail: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function projectCaseProofSyntheticTrialManualLabRoute(
  currentWorkspaceId: string | null,
  selectedSummary: Pick<CaseProofSyntheticTrialCaseSummary, "summaryId" | "displayOrder"> | null,
  route: CaseProofSyntheticTrialLabRoute | null | undefined
): CaseProofSyntheticTrialManualLabRouteProjection | null {
  if (
    !currentWorkspaceId ||
    !uuidPattern.test(currentWorkspaceId) ||
    !selectedSummary ||
    !uuidPattern.test(selectedSummary.summaryId) ||
    !Number.isSafeInteger(selectedSummary.displayOrder) ||
    selectedSummary.displayOrder < 1 ||
    selectedSummary.displayOrder > 3 ||
    !route ||
    route.workspaceId !== currentWorkspaceId ||
    !uuidPattern.test(route.workspaceId) ||
    !route.labRoute ||
    !uuidPattern.test(route.labRoute.labDirectoryEntryId) ||
    route.labRoute.displayName !== "Synthetic Review Lab" ||
    route.labRoute.routeMode !== "manual_review" ||
    route.labRoute.manualPacketAllowed !== true ||
    route.labRoute.seamlessExchangeEligible !== false ||
    route.labRoute.synthetic !== true ||
    !Array.isArray(route.summaryBindings) ||
    route.summaryBindings.length !== 3
  ) {
    return null;
  }

  const summaryIds = new Set<string>();
  const displayOrders = new Set<number>();
  let selectedBindingCount = 0;

  for (const binding of route.summaryBindings) {
    if (
      !binding ||
      !uuidPattern.test(binding.summaryId) ||
      !Number.isSafeInteger(binding.displayOrder) ||
      binding.displayOrder < 1 ||
      binding.displayOrder > 3 ||
      !uuidPattern.test(binding.labDirectoryEntryId) ||
      binding.labDirectoryEntryId !== route.labRoute.labDirectoryEntryId ||
      summaryIds.has(binding.summaryId) ||
      displayOrders.has(binding.displayOrder)
    ) {
      return null;
    }

    summaryIds.add(binding.summaryId);
    displayOrders.add(binding.displayOrder);
    if (
      binding.summaryId === selectedSummary.summaryId &&
      binding.displayOrder === selectedSummary.displayOrder
    ) {
      selectedBindingCount += 1;
    }
  }

  if (selectedBindingCount !== 1 || ![1, 2, 3].every((order) => displayOrders.has(order))) {
    return null;
  }

  return Object.freeze({
    displayName: route.labRoute.displayName,
    routeMode: "manual_review",
    postureLabel: "Human review only",
    detail: "Manual packet preview only; seamless exchange remains unavailable."
  });
}
