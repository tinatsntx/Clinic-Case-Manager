import { useEffect, useMemo, useState } from "react";
import { Settings } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { webConfig } from "../config";
import type { ApiClient } from "../api/client";
import { ImprovementSettingsView } from "../improvement/ImprovementSettingsView";
import type { SessionImprovementOutbox } from "../improvement/sessionImprovementOutbox";
import { selectCaseProofAccountScope } from "../domain/caseProofAccountScopeSelection";
import {
  getSyntheticCaseProofDemoPacketDetails,
  getSyntheticCaseProofDemoPacketHandoffBoundary,
  getSyntheticCaseProofDemoPacketHandoffBlockers,
  getSyntheticCaseProofDemoPacketHandoffCompletions,
  getSyntheticCaseProofDemoPacketHandoffDependencies,
  getSyntheticCaseProofDemoPacketHandoffExceptions,
  getSyntheticCaseProofDemoPacketHandoffGuardrails,
  getSyntheticCaseProofDemoPacketHandoffOutcomes,
  getSyntheticCaseProofDemoPacketHandoffReadinessToRoute,
  getSyntheticCaseProofDemoPacketHandoffReviewStates,
  getSyntheticCaseProofDemoPacketHandoffRouteBlockers,
  getSyntheticCaseProofDemoPacketHandoffRouteChoices,
  getSyntheticCaseProofDemoPacketHandoffRouteConfirmations,
  getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks,
  getSyntheticCaseProofDemoPacketHandoffRoutePreflights,
  getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  getSyntheticCaseProofDemoPacketNextSteps,
  getSyntheticCaseProofDemoPacketOverview,
  getSyntheticCaseProofDemoPacketReadinessRollup,
  getSyntheticCaseProofDemoPacketReleaseReadiness,
  getSyntheticCaseProofDemoPacketRequirements,
  getSyntheticCaseProofDemoPacketTimeline,
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketHandoffBoundary,
  summarizeCaseProofDemoPacketHandoffBlockers,
  summarizeCaseProofDemoPacketHandoffCompletions,
  summarizeCaseProofDemoPacketHandoffDependencies,
  summarizeCaseProofDemoPacketHandoffExceptions,
  summarizeCaseProofDemoPacketHandoffGuardrails,
  summarizeCaseProofDemoPacketHandoffOutcomes,
  summarizeCaseProofDemoPacketHandoffReadinessToRoute,
  summarizeCaseProofDemoPacketHandoffReviewStates,
  summarizeCaseProofDemoPacketHandoffRouteBlockers,
  summarizeCaseProofDemoPacketHandoffRouteChoices,
  summarizeCaseProofDemoPacketHandoffRouteConfirmations,
  summarizeCaseProofDemoPacketHandoffRouteFinalChecks,
  summarizeCaseProofDemoPacketHandoffRoutePreflights,
  summarizeCaseProofDemoPacketHandoffRouteReadinessReviews,
  summarizeCaseProofDemoPacketHandoffRouteReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBoards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryClosures,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDetails,
  summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDigests,
  summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryGrids,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLists,
  summarizeCaseProofDemoPacketHandoffRouteSummaryNotes,
  summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPanels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions,
  summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStates,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStacks,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTables,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRows,
  summarizeCaseProofDemoPacketHandoffRouteSummaryColumns,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCells,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFields,
  summarizeCaseProofDemoPacketHandoffRouteSummaryValues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics,
  summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators,
  summarizeCaseProofDemoPacketHandoffRouteSummarySignals,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBadges,
  summarizeCaseProofDemoPacketHandoffRouteSummaryChips,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTokens,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTags,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLabels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPills,
  summarizeCaseProofDemoPacketHandoffRouteSummaryQueues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses,
  summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  summarizeCaseProofDemoPacketNextSteps,
  summarizeCaseProofDemoPacketOverview,
  summarizeCaseProofDemoPacketReadinessRollup,
  summarizeCaseProofDemoPacketReleaseReadiness,
  summarizeCaseProofDemoPacketRequirements,
  summarizeCaseProofDemoPacketTimeline,
  summarizeCaseProofDemoWorkflowChecklist,
  summarizeCaseProofDemoWorkflowPreview
} from "../domain/caseProofDemoWorkflowPreview";
import {
  caseProofHumanReviewDecisionOptions,
  formatCaseProofHumanReviewDecisionSummary,
  getSyntheticCaseProofHumanReviewPreview,
  initialCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewPreview,
  type CaseProofHumanReviewDecision
} from "../domain/caseProofHumanReviewPreview";
import {
  summarizeCaseProofRuntimePosture,
  type CaseProofRuntimePostureState
} from "../domain/caseProofRuntimePosture";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { ClinicSettingsPanel } from "../components/ClinicSettingsPanel";
import type { useClinicSettings } from "../hooks/useClinicSettings";
import type { CaseProofAccountScope, CaseProofLabDirectoryEntry } from "../types";

function workdayText(value: number): string {
  return `${value} ${value === 1 ? "workday" : "workdays"}`;
}

function sentenceCase(value: string): string {
  return value
    .split(/[_-]+/u)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function countText(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

function formatFreshnessDate(value: string | null): string {
  if (!value) {
    return "not captured yet";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

type ReadinessTone = "neutral" | "good" | "warn" | "danger";
type CaseProofSectionMapGroup = "Setup status" | "Packet proof" | "Connections and review";

interface ReadinessItem {
  label: string;
  status: string;
  detail: string;
  tone: ReadinessTone;
  anchorId?: string;
  evidenceRows?: ReadonlyArray<{
    label: string;
    value: string;
  }>;
}

interface CaseProofSectionMapItem {
  label: string;
  status: string;
  targetId: string;
  group: CaseProofSectionMapGroup;
  disabled?: boolean;
}

const caseProofSectionMapGroups: ReadonlyArray<{
  label: CaseProofSectionMapGroup;
  detail: string;
}> = Object.freeze([
  { label: "Setup status", detail: "Backend, surface, freshness, gates, safeguards, and next setup action." },
  { label: "Packet proof", detail: "Synthetic checklist, workflow, packet, readiness checkpoints, timeline, and release proof." },
  { label: "Connections and review", detail: "Account scope, lab directory, and human-review proof." }
]);

export function SettingsPage({
  turnaroundSettings,
  onOpenReports,
  clinicSettings,
  canManageClinicSettings,
  writesPaused,
  backendConnected,
  backendService,
  doctorContactsAvailable,
  pendingReviewsAvailable,
  patientsAvailable,
  taskItemsAvailable,
  operationalAssetsAvailable,
  caseProofAccountScopes,
  caseProofLabDirectoryEntries,
  caseProofLabDirectoryError,
  caseProofRuntimePosture,
  lastRefreshedAt,
  webBuildLabel,
  improvementApiClient,
  improvementOutbox,
  improvementCanUpload
}: {
  turnaroundSettings: CdlTurnaroundRuleSettings;
  onOpenReports: () => void;
  clinicSettings?: ReturnType<typeof useClinicSettings>;
  canManageClinicSettings?: boolean;
  writesPaused?: boolean;
  backendConnected: boolean;
  backendService: string | null;
  doctorContactsAvailable: boolean;
  pendingReviewsAvailable: boolean;
  patientsAvailable: boolean;
  taskItemsAvailable: boolean;
  operationalAssetsAvailable: boolean;
  caseProofAccountScopes: CaseProofAccountScope[] | null;
  caseProofLabDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  caseProofLabDirectoryError: boolean;
  caseProofRuntimePosture?: CaseProofRuntimePostureState;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
  improvementApiClient: Pick<ApiClient, "postImprovementEvents" | "getImprovementSummary" | "getImprovementConfig">;
  improvementOutbox: SessionImprovementOutbox;
  improvementCanUpload: boolean;
}) {
  const apiBaseHost = new URL(webConfig.apiBaseUrl).host;
  const authModeLabel = webConfig.authMode === "oidc" ? "OIDC" : "Token";
  const overrideCount = Object.keys(turnaroundSettings.caseTypeOverrides).length;
  const demoWorkflowPreview = useMemo(() => getSyntheticCaseProofDemoWorkflowPreview(), []);
  const demoWorkflowSummary = useMemo(
    () => summarizeCaseProofDemoWorkflowPreview(demoWorkflowPreview),
    [demoWorkflowPreview]
  );
  const demoWorkflowChecklist = useMemo(() => getSyntheticCaseProofDemoWorkflowChecklist(), []);
  const demoWorkflowChecklistSummary = useMemo(
    () => summarizeCaseProofDemoWorkflowChecklist(demoWorkflowChecklist),
    [demoWorkflowChecklist]
  );
  const demoPacketDetails = useMemo(() => getSyntheticCaseProofDemoPacketDetails(), []);
  const demoPacketRequirements = useMemo(() => getSyntheticCaseProofDemoPacketRequirements(), []);
  const demoPacketRequirementSummary = useMemo(
    () => summarizeCaseProofDemoPacketRequirements(demoPacketRequirements),
    [demoPacketRequirements]
  );
  const demoPacketNextSteps = useMemo(() => getSyntheticCaseProofDemoPacketNextSteps(), []);
  const demoPacketNextStepSummary = useMemo(
    () => summarizeCaseProofDemoPacketNextSteps(demoPacketNextSteps),
    [demoPacketNextSteps]
  );
  const demoPacketTimeline = useMemo(() => getSyntheticCaseProofDemoPacketTimeline(), []);
  const demoPacketTimelineSummary = useMemo(
    () => summarizeCaseProofDemoPacketTimeline(demoPacketTimeline),
    [demoPacketTimeline]
  );
  const demoPacketOverview = useMemo(() => getSyntheticCaseProofDemoPacketOverview(), []);
  const demoPacketOverviewSummary = useMemo(
    () => summarizeCaseProofDemoPacketOverview(demoPacketOverview),
    [demoPacketOverview]
  );
  const demoPacketReadinessRollup = useMemo(() => getSyntheticCaseProofDemoPacketReadinessRollup(), []);
  const demoPacketReadinessRollupSummary = useMemo(
    () => summarizeCaseProofDemoPacketReadinessRollup(demoPacketReadinessRollup),
    [demoPacketReadinessRollup]
  );
  const demoPacketReleaseReadiness = useMemo(() => getSyntheticCaseProofDemoPacketReleaseReadiness(), []);
  const demoPacketReleaseReadinessSummary = useMemo(
    () => summarizeCaseProofDemoPacketReleaseReadiness(demoPacketReleaseReadiness),
    [demoPacketReleaseReadiness]
  );
  const demoPacketHandoffBoundary = useMemo(() => getSyntheticCaseProofDemoPacketHandoffBoundary(), []);
  const demoPacketHandoffBoundarySummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffBoundary(demoPacketHandoffBoundary),
    [demoPacketHandoffBoundary]
  );
  const demoPacketHandoffGuardrails = useMemo(() => getSyntheticCaseProofDemoPacketHandoffGuardrails(), []);
  const demoPacketHandoffGuardrailSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffGuardrails(demoPacketHandoffGuardrails),
    [demoPacketHandoffGuardrails]
  );
  const demoPacketHandoffBlockers = useMemo(() => getSyntheticCaseProofDemoPacketHandoffBlockers(), []);
  const demoPacketHandoffBlockerSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffBlockers(demoPacketHandoffBlockers),
    [demoPacketHandoffBlockers]
  );
  const demoPacketHandoffDependencies = useMemo(() => getSyntheticCaseProofDemoPacketHandoffDependencies(), []);
  const demoPacketHandoffDependencySummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffDependencies(demoPacketHandoffDependencies),
    [demoPacketHandoffDependencies]
  );
  const demoPacketHandoffReviewStates = useMemo(() => getSyntheticCaseProofDemoPacketHandoffReviewStates(), []);
  const demoPacketHandoffReviewStateSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffReviewStates(demoPacketHandoffReviewStates),
    [demoPacketHandoffReviewStates]
  );
  const demoPacketHandoffExceptions = useMemo(() => getSyntheticCaseProofDemoPacketHandoffExceptions(), []);
  const demoPacketHandoffExceptionSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffExceptions(demoPacketHandoffExceptions),
    [demoPacketHandoffExceptions]
  );
  const demoPacketHandoffCompletions = useMemo(() => getSyntheticCaseProofDemoPacketHandoffCompletions(), []);
  const demoPacketHandoffCompletionSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffCompletions(demoPacketHandoffCompletions),
    [demoPacketHandoffCompletions]
  );
  const demoPacketHandoffOutcomes = useMemo(() => getSyntheticCaseProofDemoPacketHandoffOutcomes(), []);
  const demoPacketHandoffOutcomeSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffOutcomes(demoPacketHandoffOutcomes),
    [demoPacketHandoffOutcomes]
  );
  const demoPacketHandoffReadinessToRoute = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffReadinessToRoute(),
    []
  );
  const demoPacketHandoffReadinessToRouteSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffReadinessToRoute(demoPacketHandoffReadinessToRoute),
    [demoPacketHandoffReadinessToRoute]
  );
  const demoPacketHandoffRouteBlockers = useMemo(() => getSyntheticCaseProofDemoPacketHandoffRouteBlockers(), []);
  const demoPacketHandoffRouteBlockerSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteBlockers(demoPacketHandoffRouteBlockers),
    [demoPacketHandoffRouteBlockers]
  );
  const demoPacketHandoffRouteChoices = useMemo(() => getSyntheticCaseProofDemoPacketHandoffRouteChoices(), []);
  const demoPacketHandoffRouteChoiceSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteChoices(demoPacketHandoffRouteChoices),
    [demoPacketHandoffRouteChoices]
  );
  const demoPacketHandoffRouteReviews = useMemo(() => getSyntheticCaseProofDemoPacketHandoffRouteReviews(), []);
  const demoPacketHandoffRouteReviewSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteReviews(demoPacketHandoffRouteReviews),
    [demoPacketHandoffRouteReviews]
  );
  const demoPacketHandoffRouteConfirmations = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteConfirmations(),
    []
  );
  const demoPacketHandoffRouteConfirmationSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteConfirmations(demoPacketHandoffRouteConfirmations),
    [demoPacketHandoffRouteConfirmations]
  );
  const demoPacketHandoffRouteReadinessReviews = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews(),
    []
  );
  const demoPacketHandoffRouteReadinessReviewSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteReadinessReviews(demoPacketHandoffRouteReadinessReviews),
    [demoPacketHandoffRouteReadinessReviews]
  );
  const demoPacketHandoffRoutePreflights = useMemo(() => getSyntheticCaseProofDemoPacketHandoffRoutePreflights(), []);
  const demoPacketHandoffRoutePreflightSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRoutePreflights(demoPacketHandoffRoutePreflights),
    [demoPacketHandoffRoutePreflights]
  );
  const demoPacketHandoffRouteFinalChecks = useMemo(() => getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks(), []);
  const demoPacketHandoffRouteFinalCheckSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteFinalChecks(demoPacketHandoffRouteFinalChecks),
    [demoPacketHandoffRouteFinalChecks]
  );
  const demoPacketHandoffRouteSummaryCards = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards(),
    []
  );
  const demoPacketHandoffRouteSummaryCardSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryCards(demoPacketHandoffRouteSummaryCards),
    [demoPacketHandoffRouteSummaryCards]
  );
  const demoPacketHandoffRouteSummaryDetails = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails(),
    []
  );
  const demoPacketHandoffRouteSummaryDetailSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryDetails(demoPacketHandoffRouteSummaryDetails),
    [demoPacketHandoffRouteSummaryDetails]
  );
  const demoPacketHandoffRouteSummaryNotes = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes(),
    []
  );
  const demoPacketHandoffRouteSummaryNoteSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryNotes(demoPacketHandoffRouteSummaryNotes),
    [demoPacketHandoffRouteSummaryNotes]
  );
  const demoPacketHandoffRouteSummaryStatuses = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses(),
    []
  );
  const demoPacketHandoffRouteSummaryStatusSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses(demoPacketHandoffRouteSummaryStatuses),
    [demoPacketHandoffRouteSummaryStatuses]
  );
  const demoPacketHandoffRouteSummaryVerdicts = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts(),
    []
  );
  const demoPacketHandoffRouteSummaryVerdictSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts(demoPacketHandoffRouteSummaryVerdicts),
    [demoPacketHandoffRouteSummaryVerdicts]
  );
  const demoPacketHandoffRouteSummaryDecisions = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions(),
    []
  );
  const demoPacketHandoffRouteSummaryDecisionSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions(demoPacketHandoffRouteSummaryDecisions),
    [demoPacketHandoffRouteSummaryDecisions]
  );
  const demoPacketHandoffRouteSummaryStaffReviews = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews(),
    []
  );
  const demoPacketHandoffRouteSummaryStaffReviewSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews(demoPacketHandoffRouteSummaryStaffReviews),
    [demoPacketHandoffRouteSummaryStaffReviews]
  );
  const demoPacketHandoffRouteSummaryFollowUps = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps(),
    []
  );
  const demoPacketHandoffRouteSummaryFollowUpSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps(demoPacketHandoffRouteSummaryFollowUps),
    [demoPacketHandoffRouteSummaryFollowUps]
  );
  const demoPacketHandoffRouteSummaryWatchlists = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists(),
    []
  );
  const demoPacketHandoffRouteSummaryWatchlistSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists(demoPacketHandoffRouteSummaryWatchlists),
    [demoPacketHandoffRouteSummaryWatchlists]
  );
  const demoPacketHandoffRouteSummaryAttentions = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions(),
    []
  );
  const demoPacketHandoffRouteSummaryAttentionSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions(demoPacketHandoffRouteSummaryAttentions),
    [demoPacketHandoffRouteSummaryAttentions]
  );
  const demoPacketHandoffRouteSummaryEscalations = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations(),
    []
  );
  const demoPacketHandoffRouteSummaryEscalationSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations(demoPacketHandoffRouteSummaryEscalations),
    [demoPacketHandoffRouteSummaryEscalations]
  );
  const demoPacketHandoffRouteSummaryResolutions = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions(),
    []
  );
  const demoPacketHandoffRouteSummaryResolutionSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions(demoPacketHandoffRouteSummaryResolutions),
    [demoPacketHandoffRouteSummaryResolutions]
  );
  const demoPacketHandoffRouteSummaryClosures = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures(),
    []
  );
  const demoPacketHandoffRouteSummaryClosureSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryClosures(demoPacketHandoffRouteSummaryClosures),
    [demoPacketHandoffRouteSummaryClosures]
  );
  const demoPacketHandoffRouteSummaryRecaps = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps(),
    []
  );
  const demoPacketHandoffRouteSummaryRecapSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps(demoPacketHandoffRouteSummaryRecaps),
    [demoPacketHandoffRouteSummaryRecaps]
  );
  const demoPacketHandoffRouteSummaryReadouts = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts(),
    []
  );
  const demoPacketHandoffRouteSummaryReadoutSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts(demoPacketHandoffRouteSummaryReadouts),
    [demoPacketHandoffRouteSummaryReadouts]
  );
  const demoPacketHandoffRouteSummaryBriefs = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs(),
    []
  );
  const demoPacketHandoffRouteSummaryBriefSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs(demoPacketHandoffRouteSummaryBriefs),
    [demoPacketHandoffRouteSummaryBriefs]
  );
  const demoPacketHandoffRouteSummaryDigests = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests(),
    []
  );
  const demoPacketHandoffRouteSummaryDigestSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryDigests(demoPacketHandoffRouteSummaryDigests),
    [demoPacketHandoffRouteSummaryDigests]
  );
  const demoPacketHandoffRouteSummarySnapshots = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots(),
    []
  );
  const demoPacketHandoffRouteSummarySnapshotSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots(demoPacketHandoffRouteSummarySnapshots),
    [demoPacketHandoffRouteSummarySnapshots]
  );
  const demoPacketHandoffRouteSummaryOverviews = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews(),
    []
  );
  const demoPacketHandoffRouteSummaryOverviewSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews(demoPacketHandoffRouteSummaryOverviews),
    [demoPacketHandoffRouteSummaryOverviews]
  );
  const demoPacketHandoffRouteSummaryStates = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates(),
    []
  );
  const demoPacketHandoffRouteSummaryStateSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryStates(demoPacketHandoffRouteSummaryStates),
    [demoPacketHandoffRouteSummaryStates]
  );
  const demoPacketHandoffRouteSummaryQueues = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues(),
    []
  );
  const demoPacketHandoffRouteSummaryQueueSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryQueues(demoPacketHandoffRouteSummaryQueues),
    [demoPacketHandoffRouteSummaryQueues]
  );
  const demoPacketHandoffRouteSummaryBoards = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards(),
    []
  );
  const demoPacketHandoffRouteSummaryBoardSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryBoards(demoPacketHandoffRouteSummaryBoards),
    [demoPacketHandoffRouteSummaryBoards]
  );
  const demoPacketHandoffRouteSummaryGrids = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids(),
    []
  );
  const demoPacketHandoffRouteSummaryGridSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryGrids(demoPacketHandoffRouteSummaryGrids),
    [demoPacketHandoffRouteSummaryGrids]
  );
  const demoPacketHandoffRouteSummaryPanels = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels(),
    []
  );
  const demoPacketHandoffRouteSummaryPanelSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryPanels(demoPacketHandoffRouteSummaryPanels),
    [demoPacketHandoffRouteSummaryPanels]
  );
  const demoPacketHandoffRouteSummaryLayouts = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts(),
    []
  );
  const demoPacketHandoffRouteSummaryLayoutSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts(demoPacketHandoffRouteSummaryLayouts),
    [demoPacketHandoffRouteSummaryLayouts]
  );
  const demoPacketHandoffRouteSummaryStacks = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks(),
    []
  );
  const demoPacketHandoffRouteSummaryStackSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryStacks(demoPacketHandoffRouteSummaryStacks),
    [demoPacketHandoffRouteSummaryStacks]
  );
  const demoPacketHandoffRouteSummaryLists = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists(),
    []
  );
  const demoPacketHandoffRouteSummaryListSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryLists(demoPacketHandoffRouteSummaryLists),
    [demoPacketHandoffRouteSummaryLists]
  );
  const demoPacketHandoffRouteSummaryTables = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables(),
    []
  );
  const demoPacketHandoffRouteSummaryTableSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryTables(demoPacketHandoffRouteSummaryTables),
    [demoPacketHandoffRouteSummaryTables]
  );
  const demoPacketHandoffRouteSummaryRows = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows(),
    []
  );
  const demoPacketHandoffRouteSummaryRowSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryRows(demoPacketHandoffRouteSummaryRows),
    [demoPacketHandoffRouteSummaryRows]
  );
  const demoPacketHandoffRouteSummaryColumns = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns(),
    []
  );
  const demoPacketHandoffRouteSummaryColumnSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryColumns(demoPacketHandoffRouteSummaryColumns),
    [demoPacketHandoffRouteSummaryColumns]
  );
  const demoPacketHandoffRouteSummaryCells = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells(),
    []
  );
  const demoPacketHandoffRouteSummaryCellSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryCells(demoPacketHandoffRouteSummaryCells),
    [demoPacketHandoffRouteSummaryCells]
  );
  const demoPacketHandoffRouteSummaryFields = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields(),
    []
  );
  const demoPacketHandoffRouteSummaryFieldSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryFields(demoPacketHandoffRouteSummaryFields),
    [demoPacketHandoffRouteSummaryFields]
  );
  const demoPacketHandoffRouteSummaryValues = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues(),
    []
  );
  const demoPacketHandoffRouteSummaryValueSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryValues(demoPacketHandoffRouteSummaryValues),
    [demoPacketHandoffRouteSummaryValues]
  );
  const demoPacketHandoffRouteSummaryMetrics = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics(),
    []
  );
  const demoPacketHandoffRouteSummaryMetricSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics(demoPacketHandoffRouteSummaryMetrics),
    [demoPacketHandoffRouteSummaryMetrics]
  );
  const demoPacketHandoffRouteSummaryIndicators = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators(),
    []
  );
  const demoPacketHandoffRouteSummaryIndicatorSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators(demoPacketHandoffRouteSummaryIndicators),
    [demoPacketHandoffRouteSummaryIndicators]
  );
  const demoPacketHandoffRouteSummarySignals = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals(),
    []
  );
  const demoPacketHandoffRouteSummarySignalSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummarySignals(demoPacketHandoffRouteSummarySignals),
    [demoPacketHandoffRouteSummarySignals]
  );
  const demoPacketHandoffRouteSummaryMarkers = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers(),
    []
  );
  const demoPacketHandoffRouteSummaryMarkerSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers(demoPacketHandoffRouteSummaryMarkers),
    [demoPacketHandoffRouteSummaryMarkers]
  );
  const demoPacketHandoffRouteSummaryBadges = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges(),
    []
  );
  const demoPacketHandoffRouteSummaryBadgeSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryBadges(demoPacketHandoffRouteSummaryBadges),
    [demoPacketHandoffRouteSummaryBadges]
  );
  const demoPacketHandoffRouteSummaryChips = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips(),
    []
  );
  const demoPacketHandoffRouteSummaryChipSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryChips(demoPacketHandoffRouteSummaryChips),
    [demoPacketHandoffRouteSummaryChips]
  );
  const demoPacketHandoffRouteSummaryTokens = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens(),
    []
  );
  const demoPacketHandoffRouteSummaryTokenSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryTokens(demoPacketHandoffRouteSummaryTokens),
    [demoPacketHandoffRouteSummaryTokens]
  );
  const demoPacketHandoffRouteSummaryTags = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags(),
    []
  );
  const demoPacketHandoffRouteSummaryTagSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryTags(demoPacketHandoffRouteSummaryTags),
    [demoPacketHandoffRouteSummaryTags]
  );
  const demoPacketHandoffRouteSummaryLabels = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels(),
    []
  );
  const demoPacketHandoffRouteSummaryLabelSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryLabels(demoPacketHandoffRouteSummaryLabels),
    [demoPacketHandoffRouteSummaryLabels]
  );
  const demoPacketHandoffRouteSummaryPills = useMemo(
    () => getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills(),
    []
  );
  const demoPacketHandoffRouteSummaryPillSummary = useMemo(
    () => summarizeCaseProofDemoPacketHandoffRouteSummaryPills(demoPacketHandoffRouteSummaryPills),
    [demoPacketHandoffRouteSummaryPills]
  );
  const humanReviewPreview = useMemo(() => getSyntheticCaseProofHumanReviewPreview(), []);
  const humanReviewSummary = useMemo(
    () => summarizeCaseProofHumanReviewPreview(humanReviewPreview),
    [humanReviewPreview]
  );
  const [humanReviewDecisions, setHumanReviewDecisions] = useState(() =>
    initialCaseProofHumanReviewDecisions(humanReviewPreview)
  );
  const humanReviewDecisionSummary = useMemo(
    () => summarizeCaseProofHumanReviewDecisions(humanReviewPreview, humanReviewDecisions),
    [humanReviewPreview, humanReviewDecisions]
  );
  const humanReviewAttentionSummary = useMemo(
    () =>
      humanReviewPreview.requirements
        .filter((requirement) => requirement.status === "missing")
        .map((requirement) => `${requirement.label} - ${requirement.evidence}`)
        .join("; "),
    [humanReviewPreview]
  );
  const humanReviewSectionStatus =
    humanReviewSummary.attention > 0 ? `${humanReviewSummary.attention} needs review` : "All clear";
  const [syntheticProofLadderOpen, setSyntheticProofLadderOpen] = useState(false);
  const [selectedPreviewAccountId, setSelectedPreviewAccountId] = useState<string | null>(null);
  const accountScopePreview = useMemo(
    () => selectCaseProofAccountScope(caseProofAccountScopes ?? [], selectedPreviewAccountId),
    [caseProofAccountScopes, selectedPreviewAccountId]
  );
  const selectedPreviewScopeId =
    accountScopePreview.status === "selected" ? accountScopePreview.selectedScope?.accountId ?? null : null;
  const runtimePostureSignal = useMemo(
    () => summarizeCaseProofRuntimePosture(caseProofRuntimePosture),
    [caseProofRuntimePosture]
  );
  const readinessItems = useMemo<ReadinessItem[]>(() => {
    const accountRoute: ReadinessItem =
      caseProofAccountScopes === null
        ? {
            label: "Account-scope status",
            status: "Disabled",
            tone: "neutral",
            detail: "The account-scope probe returned no display data."
          }
        : caseProofAccountScopes.length === 0
          ? {
              label: "Account-scope status",
              status: "No scopes",
              tone: "warn",
              detail: "The read-only route responded, but no active memberships were returned."
            }
          : {
              label: "Account-scope status",
              status: "Available",
              tone: "good",
              detail: `${countText(caseProofAccountScopes.length, "active scope")} returned from the read-only route.`
            };
    const labRoute: ReadinessItem =
      caseProofLabDirectoryError
        ? {
            label: "Lab-directory status",
            status: "Error",
            tone: "danger",
            detail: "The route failed to load; raw backend payloads are not displayed here."
          }
        : caseProofLabDirectoryEntries === undefined
          ? {
              label: "Lab-directory status",
              status: "Checking",
              tone: "neutral",
              detail: "Waiting for the read-only lab directory probe to finish."
            }
          : caseProofLabDirectoryEntries === null
            ? {
                label: "Lab-directory status",
                status: "Disabled",
                tone: "neutral",
                detail: "The lab-directory probe returned no display data."
              }
            : caseProofLabDirectoryEntries.length === 0
              ? {
                  label: "Lab-directory status",
                  status: "No entries",
                  tone: "warn",
                  detail: "The read-only route responded, but no lab rows are visible for this account."
                }
              : {
                  label: "Lab-directory status",
                  status: "Available",
                  tone: "good",
                  detail: `${countText(caseProofLabDirectoryEntries.length, "directory entry")} returned from the read-only route.`
                };
    const syntheticCount = Array.isArray(caseProofLabDirectoryEntries)
      ? caseProofLabDirectoryEntries.filter((entry) => entry.synthetic).length
      : 0;
    const syntheticReadiness: ReadinessItem =
      caseProofLabDirectoryEntries === undefined
        ? {
            label: "Synthetic demo data",
            status: "Checking",
            tone: "neutral",
            detail: "Waiting for lab directory data before checking synthetic readiness."
          }
        : syntheticCount > 0
          ? {
              label: "Synthetic demo data",
              status: "Ready",
              tone: "good",
              detail: `${countText(syntheticCount, "synthetic lab entry")} available for local/dev display.`
            }
          : {
              label: "Synthetic demo data",
              status: "Missing",
              tone: "warn",
              detail: "No synthetic lab entries are visible yet; add demo rows before previewing a workflow."
            };
    const flagTone: ReadinessTone = caseProofLabDirectoryError
      ? "danger"
      : caseProofLabDirectoryEntries === undefined
        ? "neutral"
        : caseProofAccountScopes !== null && caseProofLabDirectoryEntries !== null
          ? "good"
          : "warn";
    const flagStatus =
      flagTone === "good" ? "Routes responding" : flagTone === "danger" ? "Route error" : flagTone === "warn" ? "Partly off" : "Checking";

    return [
      {
        label: "Backend availability",
        status: backendConnected ? "Connected" : "Unavailable",
        tone: backendConnected ? "good" : "danger",
        anchorId: "caseproof-backend-availability",
        detail: backendConnected
          ? `${backendService ?? "Sync backend"} health check has responded.`
          : "The sync backend health check has not completed successfully."
      },
      runtimePostureSignal,
      accountRoute,
      labRoute,
      {
        label: "External-exchange draft status",
        status: "Gated off",
        tone: "neutral",
        anchorId: "caseproof-external-exchange-draft-status",
        detail: "Draft preparation and exchange routes remain disabled here; this panel does not call draft APIs or create drafts."
      },
      {
        label: "Feature flag/gate status",
        status: flagStatus,
        tone: flagTone,
        anchorId: "caseproof-feature-gate-status",
        detail: [
          caseProofAccountScopes === null ? "accounts off or inaccessible" : "accounts route responding",
          caseProofLabDirectoryEntries === undefined
            ? "lab directory checking"
            : caseProofLabDirectoryError
              ? "lab directory error"
              : caseProofLabDirectoryEntries === null
                ? "lab directory off or inaccessible"
                : "lab directory route responding",
          "external-exchange drafts gated off",
          "production and PHI behavior disabled"
        ].join("; ")
      },
      syntheticReadiness
    ];
  }, [
    backendConnected,
    backendService,
    caseProofAccountScopes,
    caseProofLabDirectoryEntries,
    caseProofLabDirectoryError,
    runtimePostureSignal
  ]);
  const readinessNextAction = useMemo(() => {
    if (!backendConnected) {
      return "Start the sync backend and reload Settings.";
    }
    if (caseProofRuntimePosture === undefined) {
      return "Wait for the runtime posture check to finish; protected capabilities remain closed.";
    }
    if (caseProofRuntimePosture === null) {
      return "Check the authenticated runtime posture route; protected capabilities remain closed.";
    }
    if (caseProofRuntimePosture.environment === "production_closed") {
      return "Keep production closed and review only the read-only readiness evidence shown here.";
    }
    if (caseProofAccountScopes === null) {
      return "Enable the local/dev account-scope route with synthetic memberships.";
    }
    if (caseProofAccountScopes.length === 0) {
      return "Load synthetic account memberships for the current dev user.";
    }
    if (caseProofLabDirectoryError) {
      return "Check the read-only lab directory route and store wiring.";
    }
    if (caseProofLabDirectoryEntries === undefined) {
      return "Wait for the lab directory check to finish.";
    }
    if (caseProofLabDirectoryEntries === null) {
      return "Enable the local/dev lab-directory route with synthetic rows.";
    }
    if (caseProofLabDirectoryEntries.length === 0 || !caseProofLabDirectoryEntries.some((entry) => entry.synthetic)) {
      return "Load synthetic lab directory rows for a visible demo.";
    }
    return "Review the synthetic workflow below; exchange drafts, sending, and production flags remain disabled.";
  }, [
    backendConnected,
    caseProofAccountScopes,
    caseProofLabDirectoryEntries,
    caseProofLabDirectoryError,
    caseProofRuntimePosture
  ]);
  const readinessOverviewItems = useMemo<ReadinessItem[]>(() => {
    const accountsVisible = caseProofAccountScopes !== null && caseProofAccountScopes.length > 0;
    const labEntriesVisible = Array.isArray(caseProofLabDirectoryEntries) && caseProofLabDirectoryEntries.length > 0;
    const syntheticDemoVisible =
      Array.isArray(caseProofLabDirectoryEntries) && caseProofLabDirectoryEntries.some((entry) => entry.synthetic);
    const caseProofStatus: ReadinessItem = !backendConnected
      ? {
          label: "CaseProof status",
          status: "Backend offline",
          tone: "danger",
          detail: "Settings is waiting for the sync backend before checking CaseProof readiness."
        }
      : caseProofRuntimePosture === undefined
        ? {
            label: "CaseProof status",
            status: "Checking runtime",
            tone: "neutral",
            detail: "Settings remains available while the runtime posture check completes."
          }
        : caseProofRuntimePosture === null
          ? {
              label: "CaseProof status",
              status: "Runtime unavailable",
              tone: "danger",
              detail: "Runtime posture could not be verified, so protected capabilities remain treated as closed."
            }
          : caseProofRuntimePosture.environment === "production_closed"
            ? {
                label: "CaseProof status",
                status: "Production closed",
                tone: "warn",
                detail: "The backend reports a closed production posture; Settings exposes no protected action."
              }
            : caseProofLabDirectoryError
              ? {
                  label: "CaseProof status",
                  status: "Needs backend check",
                  tone: "danger",
                  detail: "A read-only display check failed; raw backend details stay hidden."
                }
              : accountsVisible && labEntriesVisible && syntheticDemoVisible
                ? {
                    label: "CaseProof status",
                    status: runtimePostureSignal.status,
                    tone: runtimePostureSignal.tone,
                    detail: "Settings can show account scope, lab directory, external-exchange gates, and synthetic workflow status within the reported runtime posture."
                  }
                : {
                    label: "CaseProof status",
                    status: "Setup needed",
                    tone: "warn",
                    detail: "One or more read-only display inputs is still unavailable."
                  };

    return [
      caseProofStatus,
      ...readinessItems,
      {
        label: "Enabled in this view",
        status: "Read-only",
        tone: "neutral",
        detail: "Settings display, read-only probes, and the synthetic demo workflow."
      },
      {
        label: "Setup overview",
        status: "Settings detail",
        tone: "neutral",
        detail:
          "Account scope, lab directory, draft gates, synthetic workflow, and human review proof stay available in this Settings setup detail."
      },
      {
        label: "Module home",
        status: "CaseProof tab",
        tone: "good",
        anchorId: "caseproof-current-home",
        detail: "CaseProof now has its own primary navigation module; detailed setup proof remains available in Settings."
      },
      {
        label: "Visible surface",
        status: "CaseProof tab",
        tone: "good",
        anchorId: "caseproof-placement-status",
        detail: "CaseProof readiness is visible in its own read-only module; Dashboard keeps only the compact module shortcut.",
        evidenceRows: [
          { label: "CaseProof module", value: "Primary navigation tab for overview and readiness." },
          { label: "Setup proof", value: "Settings retains deeper read-only setup/proof detail." },
          { label: "Operational screens", value: "Synced clinical operations stay separate from setup proof." },
          { label: "Reports", value: "Operations reporting stays separate from CaseProof setup proof." }
        ]
      },
      {
        label: "Freshness evidence",
        status: lastRefreshedAt ? "Captured" : "Waiting",
        tone: lastRefreshedAt ? "good" : "neutral",
        anchorId: "caseproof-freshness-evidence",
        detail: lastRefreshedAt
          ? "Use these labels, then compare the Patients page's Patient source status, Endpoint Rows, Next Check, and Patient list mismatch before changing patient data flow."
          : "Refresh web data, then compare the Patients page's Patient source status before treating this browser session as current live-bundle evidence.",
        evidenceRows: [
          { label: "Web build", value: webBuildLabel },
          { label: "Last web refresh", value: formatFreshnessDate(lastRefreshedAt) },
          {
            label: "Patients source status",
            value: "Compare Patient source status, Endpoint Rows, Next Check, and Patient list mismatch before changing data flow."
          }
        ]
      },
      {
        label: "Disabled safeguards",
        status: "Off",
        tone: "neutral",
        anchorId: "caseproof-disabled-safeguards",
        detail: "Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off."
      },
      {
        label: "Next setup action",
        status: "Next",
        tone: caseProofStatus.tone,
        anchorId: "caseproof-next-setup-action",
        detail: readinessNextAction
      }
    ];
  }, [
    backendConnected,
    caseProofAccountScopes,
    caseProofLabDirectoryEntries,
    caseProofLabDirectoryError,
    caseProofRuntimePosture,
    lastRefreshedAt,
    readinessItems,
    readinessNextAction,
    runtimePostureSignal,
    webBuildLabel
  ]);
  const readinessOverviewSignalCount = countText(readinessOverviewItems.length, "readiness signal");

  useEffect(() => {
    setSelectedPreviewAccountId(null);
  }, [caseProofAccountScopes]);

  const caseProofGateStatus =
    readinessItems.find((item) => item.label === "Feature flag/gate status")?.status ?? "Checking";

  const caseProofSectionMapItems = useMemo<CaseProofSectionMapItem[]>(
    () => [
      { label: "Readiness", status: readinessOverviewSignalCount, targetId: "caseproof-readiness", group: "Setup status" },
      { label: "Module home", status: "CaseProof tab", targetId: "caseproof-current-home", group: "Setup status" },
      {
        label: "Backend",
        status: backendConnected ? "Connected" : "Unavailable",
        targetId: "caseproof-backend-availability",
        group: "Setup status"
      },
      {
        label: "Surface",
        status: "CaseProof tab",
        targetId: "caseproof-placement-status",
        group: "Setup status"
      },
      {
        label: "Freshness",
        status: lastRefreshedAt ? "Captured" : "Waiting",
        targetId: "caseproof-freshness-evidence",
        group: "Setup status"
      },
      {
        label: "Draft gate",
        status: "Gated off",
        targetId: "caseproof-external-exchange-draft-status",
        group: "Setup status"
      },
      { label: "Gates", status: caseProofGateStatus, targetId: "caseproof-feature-gate-status", group: "Setup status" },
      { label: "Safeguards", status: "Off", targetId: "caseproof-disabled-safeguards", group: "Setup status" },
      { label: "Next action", status: "Next", targetId: "caseproof-next-setup-action", group: "Setup status" },
      { label: "Checklist", status: "Visible", targetId: "caseproof-readiness-checklist", group: "Packet proof" },
      {
        label: "Synthetic proof",
        status: syntheticProofLadderOpen ? "Open" : "Collapsed",
        targetId: "caseproof-synthetic-proof-ladder",
        group: "Packet proof"
      },
      { label: "Workflow", status: "Visible", targetId: "caseproof-demo-workflow", group: "Packet proof" },
      { label: "Packet", status: "Visible", targetId: "caseproof-packet-detail", group: "Packet proof" },
      { label: "Packet overview", status: "Visible", targetId: "caseproof-packet-overview", group: "Packet proof" },
      {
        label: "Readiness checkpoints",
        status: "Visible",
        targetId: "caseproof-packet-readiness-rollup",
        group: "Packet proof"
      },
      { label: "Release", status: "Visible", targetId: "caseproof-packet-release-readiness", group: "Packet proof" },
      { label: "Requirements", status: "Visible", targetId: "caseproof-packet-requirements", group: "Packet proof" },
      { label: "Next steps", status: "Visible", targetId: "caseproof-packet-next-steps", group: "Packet proof" },
      { label: "Timeline", status: "Visible", targetId: "caseproof-packet-progress-timeline", group: "Packet proof" },
      {
        label: "Account scopes",
        status:
          caseProofAccountScopes === null
            ? "Unavailable"
            : caseProofAccountScopes.length > 0
              ? `${caseProofAccountScopes.length} active`
              : "Empty",
        targetId: "caseproof-account-scopes",
        group: "Connections and review",
        disabled: caseProofAccountScopes === null
      },
      {
        label: "Lab directory",
        status: caseProofLabDirectoryError
          ? "Check failed"
          : caseProofLabDirectoryEntries === undefined
            ? "Loading"
            : caseProofLabDirectoryEntries === null
              ? "Disabled"
              : caseProofLabDirectoryEntries.length > 0
                ? countText(caseProofLabDirectoryEntries.length, "entry")
                : "Empty",
        targetId: "caseproof-lab-directory",
        group: "Connections and review"
      },
      {
        label: "Human review",
        status: humanReviewSectionStatus,
        targetId: "caseproof-human-review",
        group: "Connections and review"
      }
    ],
    [
      backendConnected,
      caseProofAccountScopes,
      caseProofLabDirectoryEntries,
      caseProofLabDirectoryError,
      caseProofGateStatus,
      humanReviewSectionStatus,
      lastRefreshedAt,
      readinessOverviewSignalCount,
      syntheticProofLadderOpen
    ]
  );

  function scrollToCaseProofSection(targetId: string): void {
    const scrollToTarget = () => {
      const target = document.getElementById(targetId);
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    };

    if (
      targetId === "caseproof-synthetic-proof-ladder" ||
      targetId.startsWith("caseproof-demo-") ||
      targetId.startsWith("caseproof-packet-")
    ) {
      setSyntheticProofLadderOpen(true);
      window.setTimeout(scrollToTarget, 0);
      return;
    }

    scrollToTarget();
  }

  function setHumanReviewDecision(requirementKey: string, decision: CaseProofHumanReviewDecision): void {
    setHumanReviewDecisions((current) => ({ ...current, [requirementKey]: decision }));
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Configuration and system status for the web app.</p>
        </div>
        <div className="status-cluster">
          <Settings size={20} />
        </div>
      </header>

      {clinicSettings && clinicSettings.source !== "local" ? (
        <ClinicSettingsPanel clinic={clinicSettings} canManage={Boolean(canManageClinicSettings)} writesPaused={Boolean(writesPaused)} />
      ) : (
        <section className="content-band" aria-label="CDL Turnaround Rules">
          <div className="section-heading">
            <div>
              <h2>CDL Turnaround Rules</h2>
              <span>{workdayText(turnaroundSettings.defaultWorkdays)} global, {overrideCount} case-type overrides</span>
            </div>
          </div>
          <div className="settings-cdl-summary">
            <p>Edit the global turnaround rule and case-type overrides in the Reports page.</p>
            <button onClick={onOpenReports}>Edit in Reports</button>
          </div>
        </section>
      )}

      <section className="content-band" aria-label="Connection">
        <div className="section-heading">
          <h2>Connection</h2>
        </div>
        <div className="settings-connection-info">
          <div className="settings-info-row">
            <span className="settings-label">API base:</span>
            <code>{apiBaseHost}</code>
          </div>
          <div className="settings-info-row">
            <span className="settings-label">Auth mode:</span>
            <span>{authModeLabel}</span>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="Bounded improvement">
        <ImprovementSettingsView
          apiClient={improvementApiClient}
          outbox={improvementOutbox}
          backendConnected={backendConnected}
          canUpload={improvementCanUpload}
        />
      </section>

      <section className="content-band" aria-label="Sync surfaces">
        <div className="section-heading">
          <h2>Sync surfaces</h2>
        </div>
        <div className="settings-sync-list">
          <div className="settings-sync-item">
            <div className="settings-sync-label">Doctor Contacts</div>
            <StatusPill tone={doctorContactsAvailable ? "good" : "neutral"}>
              {doctorContactsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Pending Reviews</div>
            <StatusPill tone={pendingReviewsAvailable ? "good" : "neutral"}>
              {pendingReviewsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Patients</div>
            <StatusPill tone={patientsAvailable ? "good" : "neutral"}>
              {patientsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Tasks</div>
            <StatusPill tone={taskItemsAvailable ? "good" : "neutral"}>
              {taskItemsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Equipment & Systems</div>
            <StatusPill tone={operationalAssetsAvailable ? "good" : "neutral"}>
              {operationalAssetsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof readiness" id="caseproof-readiness">
        <div className="section-heading">
          <div>
            <h2>CaseProof readiness</h2>
            <span>Always visible, read-only, synthetic-safe</span>
          </div>
          <div className="status-cluster">
            <StatusPill tone="neutral">{readinessOverviewSignalCount}</StatusPill>
            <StatusPill tone="neutral">Read-only</StatusPill>
          </div>
        </div>
        <p className="settings-readiness-boundary">
          This Settings setup/status panel always renders with backend availability, account-scope status,
          lab-directory status, external-exchange draft status, feature flag/gate status, and the next setup action. It
          exposes no writes, PHI behavior, sending, uploads, AI, or production enablement.
        </p>
        <div className="settings-readiness-overview" role="group" aria-label="CaseProof readiness overview">
          {readinessOverviewItems.map((item) => (
            <div className="settings-readiness-overview-item" id={item.anchorId} key={item.label}>
              <div className="settings-readiness-overview-title">
                <div className="settings-readiness-label">{item.label}</div>
                <StatusPill tone={item.tone}>{item.status}</StatusPill>
              </div>
              <p>{item.detail}</p>
              {item.evidenceRows ? (
                <dl className="settings-readiness-evidence" aria-label={`${item.label} details`}>
                  {item.evidenceRows.map((row) => (
                    <div className="settings-readiness-evidence-row" key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          ))}
        </div>
        <div className="settings-readiness-list" role="group" aria-label="CaseProof readiness detail checks">
          {readinessItems.map((item) => (
            <div className="settings-readiness-item" key={item.label}>
              <div>
                <div className="settings-readiness-label">{item.label}</div>
                <p>{item.detail}</p>
              </div>
              <StatusPill tone={item.tone}>{item.status}</StatusPill>
            </div>
          ))}
        </div>
        <div className="settings-readiness-next" role="status">
          <span className="settings-label">Next setup action:</span>
          <span>{readinessNextAction}</span>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof section map">
        <div className="section-heading">
          <div>
            <h2>CaseProof section map</h2>
            <span>Grouped read-only map for setup status, packet proof, connections, and review</span>
          </div>
          <StatusPill tone="neutral">Settings</StatusPill>
        </div>
        <p className="settings-caseproof-section-map-note">
          Settings read-only table of contents: detailed CaseProof setup proof stays here with grouped setup, packet,
          and connection/review sections; no account switches, writes, sends, uploads, or packet actions.
        </p>
        <div className="settings-caseproof-section-map" role="group" aria-label="CaseProof setup sections">
          {caseProofSectionMapGroups.map((group) => {
            const groupItems = caseProofSectionMapItems.filter((item) => item.group === group.label);
            const groupLabel = `${group.label} (${groupItems.length})`;

            return (
              <div
                className="settings-caseproof-section-map-group"
                key={group.label}
                role="group"
                aria-label={`CaseProof ${groupLabel} sections`}
              >
                <div className="settings-caseproof-section-map-group-title">
                  <span>{groupLabel}</span>
                  <small>{group.detail}</small>
                </div>
                {groupItems.map((item) => (
                  <button
                    className="settings-caseproof-section-map-item"
                    disabled={item.disabled}
                    key={item.label}
                    onClick={() => scrollToCaseProofSection(item.targetId)}
                    type="button"
                  >
                    <span>{item.label}</span>
                    <StatusPill tone={item.disabled ? "neutral" : item.status === "Visible" ? "good" : "neutral"}>
                      {item.status}
                    </StatusPill>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      <details
        aria-label="CaseProof synthetic proof ladder"
        className="settings-proof-ladder"
        id="caseproof-synthetic-proof-ladder"
        onToggle={(event) => setSyntheticProofLadderOpen(event.currentTarget.open)}
        open={syntheticProofLadderOpen}
      >
        <summary className="settings-proof-ladder-summary">
          <div>
            <h2>CaseProof synthetic proof ladder</h2>
            <span>Collapsed by default; workflow, checklist, packet, handoff, and route-summary proof</span>
          </div>
          <StatusPill tone="neutral">Open details</StatusPill>
        </summary>
        <div className="settings-proof-ladder-content">
          <section className="content-band" aria-label="CaseProof demo workflow" id="caseproof-demo-workflow">
            <div className="section-heading">
              <div>
                <h2>CaseProof demo workflow</h2>
                <span>{demoWorkflowSummary.ready} ready, {demoWorkflowSummary.attention} needs review</span>
              </div>
              <StatusPill tone={demoWorkflowPreview.readinessTone}>{demoWorkflowPreview.readinessLabel}</StatusPill>
            </div>
            <div className="settings-demo-workflow-preview">
              <div className="settings-demo-workflow-summary" role="group" aria-label="CaseProof demo workflow summary">
                <div className="settings-info-row">
                  <span className="settings-label">Packet:</span>
                  <code>{demoWorkflowPreview.packetLabel}</code>
                </div>
                <div className="settings-info-row">
                  <span className="settings-label">Account:</span>
                  <span>{demoWorkflowPreview.accountLabel}</span>
                </div>
                <div className="settings-info-row">
                  <span className="settings-label">Lab:</span>
                  <span>{demoWorkflowPreview.labLabel}</span>
                </div>
                <div className="settings-info-row">
                  <span className="settings-label">Route:</span>
                  <span>{demoWorkflowPreview.routeLabel}</span>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table settings-demo-workflow-table">
                  <thead>
                    <tr>
                      <th>Step</th>
                      <th>Status</th>
                      <th>What this proves</th>
                    </tr>
                  </thead>
                  <tbody>
                    {demoWorkflowPreview.steps.map((step) => (
                      <tr key={step.key}>
                        <td>{step.label}</td>
                        <td><StatusPill tone={step.tone}>{step.statusLabel}</StatusPill></td>
                        <td>{step.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

      <section
        className="content-band"
        aria-label="CaseProof readiness checklist"
        id="caseproof-readiness-checklist"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof readiness checklist</h2>
            <span>
              {demoWorkflowChecklistSummary.ready} ready, {demoWorkflowChecklistSummary.attention} needs review,{" "}
              {demoWorkflowChecklistSummary.locked} locked
            </span>
          </div>
          <StatusPill tone="warn">Synthetic only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Requirement</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Boundary</th>
                </tr>
              </thead>
              <tbody>
                {demoWorkflowChecklist.map((item) => (
                  <tr key={item.key}>
                    <td>{item.requirement}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.ownerLabel}</td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet detail preview" id="caseproof-packet-detail">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet detail preview</h2>
            <span>{demoPacketDetails.length} synthetic details</span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-summary" role="group" aria-label="CaseProof packet detail summary">
          {demoPacketDetails.map((item) => (
            <div className="settings-info-row" key={item.key}>
              <span className="settings-label">{item.label}:</span>
              <span>{item.value}</span>
              <span>{item.detail}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet requirements" id="caseproof-packet-requirements">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet requirements</h2>
            <span>
              {demoPacketRequirementSummary.ready} ready, {demoPacketRequirementSummary.attention} needs review,{" "}
              {demoPacketRequirementSummary.locked} locked
            </span>
          </div>
          <StatusPill tone="neutral">Preview only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Requirement</th>
                  <th>Status</th>
                  <th>Source</th>
                  <th>Boundary</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketRequirements.map((item) => (
                  <tr key={item.key}>
                    <td>{item.requirement}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.sourceLabel}</td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet next steps" id="caseproof-packet-next-steps">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet next steps</h2>
            <span>
              {demoPacketNextStepSummary.clear} clear, {demoPacketNextStepSummary.review} needs review,{" "}
              {demoPacketNextStepSummary.parked} parked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Next step</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketNextSteps.map((item) => (
                  <tr key={item.key}>
                    <td>{item.item}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.ownerLabel}</td>
                    <td>{item.nextStep}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet progress timeline" id="caseproof-packet-progress-timeline">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet progress timeline</h2>
            <span>
              {demoPacketTimelineSummary.complete} complete, {demoPacketTimelineSummary.review} needs review,{" "}
              {demoPacketTimelineSummary.waiting} waiting
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Milestone</th>
                  <th>Status</th>
                  <th>Progress note</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketTimeline.map((item) => (
                  <tr key={item.key}>
                    <td>{item.milestone}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet overview summary" id="caseproof-packet-overview">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet overview summary</h2>
            <span>
              {demoPacketOverviewSummary.clear} clear, {demoPacketOverviewSummary.review} needs review,{" "}
              {demoPacketOverviewSummary.waiting} waiting
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Area</th>
                  <th>Status</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketOverview.map((item) => (
                  <tr key={item.key}>
                    <td>{item.area}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet readiness rollup" id="caseproof-packet-readiness-rollup">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet readiness rollup</h2>
            <span>
              {demoPacketReadinessRollupSummary.ready} ready, {demoPacketReadinessRollupSummary.review} needs review,{" "}
              {demoPacketReadinessRollupSummary.parked} parked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Checkpoint</th>
                  <th>Readiness</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketReadinessRollup.map((item) => (
                  <tr key={item.key}>
                    <td>{item.checkpoint}</td>
                    <td><StatusPill tone={item.tone}>{item.readinessLabel}</StatusPill></td>
                    <td>{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet release-readiness summary" id="caseproof-packet-release-readiness">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet release-readiness summary</h2>
            <span>
              {demoPacketReleaseReadinessSummary.clear} clear, {demoPacketReleaseReadinessSummary.review} needs review,{" "}
              {demoPacketReleaseReadinessSummary.locked} locked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Gate</th>
                  <th>Release readiness</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketReleaseReadiness.map((item) => (
                  <tr key={item.key}>
                    <td>{item.gate}</td>
                    <td><StatusPill tone={item.tone}>{item.readinessLabel}</StatusPill></td>
                    <td>{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff boundary summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff boundary summary</h2>
            <span>
              {demoPacketHandoffBoundarySummary.clear} clear, {demoPacketHandoffBoundarySummary.review} needs review,{" "}
              {demoPacketHandoffBoundarySummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Boundary</th>
                  <th>Handoff status</th>
                  <th>Guardrail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffBoundary.map((item) => (
                  <tr key={item.key}>
                    <td>{item.boundary}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.guardrail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff guardrail checklist">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff guardrail checklist</h2>
            <span>
              {demoPacketHandoffGuardrailSummary.clear} clear, {demoPacketHandoffGuardrailSummary.review} needs review,{" "}
              {demoPacketHandoffGuardrailSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Guardrail</th>
                  <th>Checklist status</th>
                  <th>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffGuardrails.map((item) => (
                  <tr key={item.key}>
                    <td>{item.guardrail}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff blocker summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff blocker summary</h2>
            <span>
              {demoPacketHandoffBlockerSummary.clear} clear, {demoPacketHandoffBlockerSummary.review} needs review,{" "}
              {demoPacketHandoffBlockerSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Blocker</th>
                  <th>Blocker status</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffBlockers.map((item) => (
                  <tr key={item.key}>
                    <td>{item.blocker}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff dependency summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff dependency summary</h2>
            <span>
              {demoPacketHandoffDependencySummary.clear} clear, {demoPacketHandoffDependencySummary.review} needs review,{" "}
              {demoPacketHandoffDependencySummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Dependency</th>
                  <th>Dependency status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffDependencies.map((item) => (
                  <tr key={item.key}>
                    <td>{item.dependency}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff review-state summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff review-state summary</h2>
            <span>
              {demoPacketHandoffReviewStateSummary.clear} clear, {demoPacketHandoffReviewStateSummary.review} needs review,{" "}
              {demoPacketHandoffReviewStateSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Review area</th>
                  <th>Review status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffReviewStates.map((item) => (
                  <tr key={item.key}>
                    <td>{item.reviewArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff exception summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff exception summary</h2>
            <span>
              {demoPacketHandoffExceptionSummary.clear} clear, {demoPacketHandoffExceptionSummary.review} needs review,{" "}
              {demoPacketHandoffExceptionSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Exception area</th>
                  <th>Exception status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffExceptions.map((item) => (
                  <tr key={item.key}>
                    <td>{item.exceptionArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff completion summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff completion summary</h2>
            <span>
              {demoPacketHandoffCompletionSummary.clear} clear, {demoPacketHandoffCompletionSummary.review} needs
              review, {demoPacketHandoffCompletionSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Completion area</th>
                  <th>Completion status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffCompletions.map((item) => (
                  <tr key={item.key}>
                    <td>{item.completionArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff outcome summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff outcome summary</h2>
            <span>
              {demoPacketHandoffOutcomeSummary.clear} clear, {demoPacketHandoffOutcomeSummary.review} needs review,{" "}
              {demoPacketHandoffOutcomeSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Outcome area</th>
                  <th>Outcome status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffOutcomes.map((item) => (
                  <tr key={item.key}>
                    <td>{item.outcomeArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff readiness-to-route summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff readiness-to-route summary</h2>
            <span>
              {demoPacketHandoffReadinessToRouteSummary.clear} clear,{" "}
              {demoPacketHandoffReadinessToRouteSummary.review} needs review,{" "}
              {demoPacketHandoffReadinessToRouteSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Readiness area</th>
                  <th>Readiness status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffReadinessToRoute.map((item) => (
                  <tr key={item.key}>
                    <td>{item.readinessArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-blocker summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-blocker summary</h2>
            <span>
              {demoPacketHandoffRouteBlockerSummary.clear} clear, {demoPacketHandoffRouteBlockerSummary.review} needs
              review, {demoPacketHandoffRouteBlockerSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Blocker area</th>
                  <th>Blocker status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteBlockers.map((item) => (
                  <tr key={item.key}>
                    <td>{item.blockerArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-choice summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-choice summary</h2>
            <span>
              {demoPacketHandoffRouteChoiceSummary.clear} clear, {demoPacketHandoffRouteChoiceSummary.review} needs
              review, {demoPacketHandoffRouteChoiceSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Choice area</th>
                  <th>Choice status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteChoices.map((item) => (
                  <tr key={item.key}>
                    <td>{item.choiceArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-review summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-review summary</h2>
            <span>
              {demoPacketHandoffRouteReviewSummary.clear} clear, {demoPacketHandoffRouteReviewSummary.review} needs
              review, {demoPacketHandoffRouteReviewSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Review area</th>
                  <th>Review status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteReviews.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeReviewArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-confirmation summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-confirmation summary</h2>
            <span>
              {demoPacketHandoffRouteConfirmationSummary.clear} clear,{" "}
              {demoPacketHandoffRouteConfirmationSummary.review} needs review,{" "}
              {demoPacketHandoffRouteConfirmationSummary.blocked} blocked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Confirmation area</th>
                  <th>Confirmation status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteConfirmations.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeConfirmationArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-readiness review preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-readiness review preview summary</h2>
            <span>
              {demoPacketHandoffRouteReadinessReviewSummary.ready} ready,{" "}
              {demoPacketHandoffRouteReadinessReviewSummary.review} needs review,{" "}
              {demoPacketHandoffRouteReadinessReviewSummary.parked} parked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Review preview area</th>
                  <th>Review preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteReadinessReviews.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeReadinessReviewArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-preflight preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-preflight preview summary</h2>
            <span>
              {demoPacketHandoffRoutePreflightSummary.ready} ready,{" "}
              {demoPacketHandoffRoutePreflightSummary.review} needs review,{" "}
              {demoPacketHandoffRoutePreflightSummary.parked} parked
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Preflight preview area</th>
                  <th>Preflight preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRoutePreflights.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routePreflightArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-final-check preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-final-check preview summary</h2>
            <span>
              {demoPacketHandoffRouteFinalCheckSummary.visible} visible,{" "}
              {demoPacketHandoffRouteFinalCheckSummary.open} open item,{" "}
              {demoPacketHandoffRouteFinalCheckSummary.parked} parked,{" "}
              {demoPacketHandoffRouteFinalCheckSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Final-check preview area</th>
                  <th>Final-check preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteFinalChecks.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeFinalCheckArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-card preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-card preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryCardSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryCardSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryCardSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryCardSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-card preview area</th>
                  <th>Summary-card preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryCards.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryCardArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-detail preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-detail preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryDetailSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryDetailSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryDetailSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryDetailSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-detail preview area</th>
                  <th>Summary-detail preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryDetails.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryDetailArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-note preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-note preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryNoteSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryNoteSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryNoteSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryNoteSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-note preview area</th>
                  <th>Summary-note preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryNotes.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryNoteArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-status preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-status preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryStatusSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryStatusSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryStatusSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryStatusSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-status preview area</th>
                  <th>Summary-status preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryStatuses.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryStatusArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-verdict preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-verdict preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryVerdictSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryVerdictSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryVerdictSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryVerdictSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-verdict preview area</th>
                  <th>Summary-verdict preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryVerdicts.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryVerdictArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-decision preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-decision preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryDecisionSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryDecisionSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryDecisionSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryDecisionSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Summary-decision preview area</th>
                  <th>Summary-decision preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryDecisions.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryDecisionArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-staff-review preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-staff-review preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryStaffReviewSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryStaffReviewSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryStaffReviewSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryStaffReviewSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-staff-review preview area</th>
                  <th>Route-summary-staff-review preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryStaffReviews.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryStaffReviewArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-follow-up preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-follow-up preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryFollowUpSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryFollowUpSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryFollowUpSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryFollowUpSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-follow-up preview area</th>
                  <th>Route-summary-follow-up preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryFollowUps.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryFollowUpArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-watchlist preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-watchlist preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryWatchlistSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryWatchlistSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryWatchlistSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryWatchlistSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-watchlist preview area</th>
                  <th>Route-summary-watchlist preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryWatchlists.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryWatchlistArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-attention preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-attention preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryAttentionSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryAttentionSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryAttentionSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryAttentionSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-attention preview area</th>
                  <th>Route-summary-attention preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryAttentions.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryAttentionArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-escalation preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-escalation preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryEscalationSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryEscalationSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryEscalationSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryEscalationSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-escalation preview area</th>
                  <th>Route-summary-escalation preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryEscalations.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryEscalationArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-resolution preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-resolution preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryResolutionSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryResolutionSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryResolutionSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryResolutionSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-resolution preview area</th>
                  <th>Route-summary-resolution preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryResolutions.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryResolutionArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-closure preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-closure preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryClosureSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryClosureSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryClosureSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryClosureSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-closure preview area</th>
                  <th>Route-summary-closure preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryClosures.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryClosureArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-recap preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-recap preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryRecapSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryRecapSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryRecapSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryRecapSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-recap preview area</th>
                  <th>Route-summary-recap preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryRecaps.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryRecapArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-readout preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-readout preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryReadoutSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryReadoutSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryReadoutSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryReadoutSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-readout preview area</th>
                  <th>Route-summary-readout preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryReadouts.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryReadoutArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-brief preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-brief preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryBriefSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryBriefSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryBriefSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryBriefSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-brief preview area</th>
                  <th>Route-summary-brief preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryBriefs.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryBriefArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-digest preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-digest preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryDigestSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryDigestSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryDigestSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryDigestSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-digest preview area</th>
                  <th>Route-summary-digest preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryDigests.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryDigestArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-snapshot preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-snapshot preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummarySnapshotSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummarySnapshotSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummarySnapshotSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummarySnapshotSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-snapshot preview area</th>
                  <th>Route-summary-snapshot preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummarySnapshots.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummarySnapshotArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-overview preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-overview preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryOverviewSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryOverviewSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryOverviewSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryOverviewSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-overview preview area</th>
                  <th>Route-summary-overview preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryOverviews.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryOverviewArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-state preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-state preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryStateSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryStateSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryStateSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryStateSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-state preview area</th>
                  <th>Route-summary-state preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryStates.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryStateArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-queue preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-queue preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryQueueSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryQueueSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryQueueSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryQueueSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-queue preview area</th>
                  <th>Route-summary-queue preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryQueues.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryQueueArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-board preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-board preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryBoardSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryBoardSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryBoardSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryBoardSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-board preview area</th>
                  <th>Route-summary-board preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryBoards.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryBoardArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-grid preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-grid preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryGridSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryGridSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryGridSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryGridSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-grid preview area</th>
                  <th>Route-summary-grid preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryGrids.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryGridArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-panel preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-panel preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryPanelSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryPanelSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryPanelSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryPanelSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-panel preview area</th>
                  <th>Route-summary-panel preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryPanels.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryPanelArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-layout preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-layout preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryLayoutSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryLayoutSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryLayoutSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryLayoutSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-layout preview area</th>
                  <th>Route-summary-layout preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryLayouts.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryLayoutArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-stack preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-stack preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryStackSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryStackSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryStackSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryStackSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-stack preview area</th>
                  <th>Route-summary-stack preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryStacks.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryStackArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-list preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-list preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryListSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryListSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryListSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryListSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-list preview area</th>
                  <th>Route-summary-list preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryLists.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryListArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-table preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-table preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryTableSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryTableSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryTableSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryTableSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-table preview area</th>
                  <th>Route-summary-table preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryTables.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryTableArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-row preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-row preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryRowSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryRowSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryRowSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryRowSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-row preview area</th>
                  <th>Route-summary-row preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryRows.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryRowArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-column preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-column preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryColumnSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryColumnSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryColumnSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryColumnSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-column preview area</th>
                  <th>Route-summary-column preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryColumns.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryColumnArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-cell preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-cell preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryCellSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryCellSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryCellSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryCellSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-cell preview area</th>
                  <th>Route-summary-cell preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryCells.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryCellArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-field preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-field preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryFieldSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryFieldSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryFieldSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryFieldSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-field preview area</th>
                  <th>Route-summary-field preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryFields.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryFieldArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-value preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-value preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryValueSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryValueSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryValueSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryValueSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-value preview area</th>
                  <th>Route-summary-value preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryValues.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryValueArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-metric preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-metric preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryMetricSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryMetricSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryMetricSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryMetricSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-metric preview area</th>
                  <th>Route-summary-metric preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryMetrics.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryMetricArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-indicator preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-indicator preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryIndicatorSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryIndicatorSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryIndicatorSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryIndicatorSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-indicator preview area</th>
                  <th>Route-summary-indicator preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryIndicators.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryIndicatorArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-signal preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-signal preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummarySignalSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummarySignalSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummarySignalSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummarySignalSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-signal preview area</th>
                  <th>Route-summary-signal preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummarySignals.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummarySignalArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-marker preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-marker preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryMarkerSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryMarkerSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryMarkerSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryMarkerSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-marker preview area</th>
                  <th>Route-summary-marker preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryMarkers.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryMarkerArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-badge preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-badge preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryBadgeSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryBadgeSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryBadgeSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryBadgeSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-badge preview area</th>
                  <th>Route-summary-badge preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryBadges.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryBadgeArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-chip preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-chip preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryChipSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryChipSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryChipSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryChipSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-chip preview area</th>
                  <th>Route-summary-chip preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryChips.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryChipArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-token preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-token preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryTokenSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryTokenSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryTokenSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryTokenSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-token preview area</th>
                  <th>Route-summary-token preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryTokens.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryTokenArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-tag preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-tag preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryTagSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryTagSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryTagSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryTagSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-tag preview area</th>
                  <th>Route-summary-tag preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryTags.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryTagArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-label preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-label preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryLabelSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryLabelSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryLabelSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryLabelSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-label preview area</th>
                  <th>Route-summary-label preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryLabels.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryLabelArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof packet handoff route-summary-pill preview summary">
        <div className="section-heading">
          <div>
            <h2>CaseProof packet handoff route-summary-pill preview summary</h2>
            <span>
              {demoPacketHandoffRouteSummaryPillSummary.visible} visible,{" "}
              {demoPacketHandoffRouteSummaryPillSummary.open} open item,{" "}
              {demoPacketHandoffRouteSummaryPillSummary.parked} parked,{" "}
              {demoPacketHandoffRouteSummaryPillSummary.outsideDemo} outside demo
            </span>
          </div>
          <StatusPill tone="neutral">Read-only</StatusPill>
        </div>
        <div className="settings-demo-workflow-preview">
          <div className="table-scroll">
            <table className="data-table settings-demo-workflow-table">
              <thead>
                <tr>
                  <th>Route-summary-pill preview area</th>
                  <th>Route-summary-pill preview status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {demoPacketHandoffRouteSummaryPills.map((item) => (
                  <tr key={item.key}>
                    <td>{item.routeSummaryPillArea}</td>
                    <td><StatusPill tone={item.tone}>{item.statusLabel}</StatusPill></td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

        </div>
      </details>

      {caseProofAccountScopes !== null ? (
        <section className="content-band" aria-label="CaseProof account scopes" id="caseproof-account-scopes">
          <div className="section-heading">
            <h2>CaseProof account scopes</h2>
          </div>
          {caseProofAccountScopes.length === 0 ? (
            <div className="empty-state">No CaseProof account scopes returned.</div>
          ) : (
            <div className="settings-account-scope-preview">
              <p className="settings-account-scope-note">
                Preview only - this does not switch accounts or change case access.
              </p>
              <div className="table-scroll">
                <table className="data-table settings-account-scope-table">
                  <thead>
                    <tr>
                      <th>Preview</th>
                      <th>Account ID</th>
                      <th>Kind</th>
                      <th>User ID</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {caseProofAccountScopes.map((scope) => (
                      <tr key={`${scope.accountId}:${scope.accountKind}:${scope.userId}:${scope.membershipRole}`}>
                        <td>
                          <input
                            aria-label={`Preview CaseProof account scope ${scope.accountId}`}
                            checked={selectedPreviewScopeId === scope.accountId}
                            name="caseproof-account-scope-preview"
                            onChange={() => setSelectedPreviewAccountId(scope.accountId)}
                            type="radio"
                          />
                        </td>
                        <td><code>{scope.accountId}</code></td>
                        <td>{scope.accountKind}</td>
                        <td><code>{scope.userId}</code></td>
                        <td>{scope.membershipRole}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {accountScopePreview.status === "selected" && accountScopePreview.selectedScope ? (
                <div
                  className="settings-account-scope-selected-preview"
                  aria-label="Selected CaseProof account scope preview"
                  role="region"
                >
                  <div className="settings-info-row">
                    <span className="settings-label">Account ID:</span>
                    <code>{accountScopePreview.selectedScope.accountId}</code>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">Kind:</span>
                    <span>{accountScopePreview.selectedScope.accountKind}</span>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">User ID:</span>
                    <code>{accountScopePreview.selectedScope.userId}</code>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">Role:</span>
                    <span>{accountScopePreview.selectedScope.membershipRole}</span>
                  </div>
                </div>
              ) : (
                <div className="empty-state">No CaseProof account scope preview selected.</div>
              )}
            </div>
          )}
        </section>
      ) : null}

      <section className="content-band" aria-label="CaseProof lab directory" id="caseproof-lab-directory">
        <div className="section-heading">
          <div>
            <h2>CaseProof lab directory</h2>
            <span>Read-only directory from the backend account scope</span>
          </div>
        </div>
        {caseProofLabDirectoryError ? (
          <div className="empty-state">CaseProof lab directory could not be loaded.</div>
        ) : caseProofLabDirectoryEntries === undefined ? (
          <div className="empty-state">Loading CaseProof lab directory...</div>
        ) : caseProofLabDirectoryEntries === null ? (
          <div className="empty-state">CaseProof lab directory is not enabled in this environment.</div>
        ) : caseProofLabDirectoryEntries.length === 0 ? (
          <div className="empty-state">No CaseProof lab directory entries are available for this account.</div>
        ) : (
          <div className="settings-lab-directory-preview">
            <p className="settings-account-scope-note">
              Display names are recognition only. Seamless candidate status does not send cases or approve lab exchange.
            </p>
            <div className="table-scroll">
              <table className="data-table settings-lab-directory-table">
                <thead>
                  <tr>
                    <th>Lab</th>
                    <th>Kind</th>
                    <th>Connection</th>
                    <th>CaseProof status</th>
                    <th>Manual packet</th>
                    <th>Seamless candidate</th>
                    <th>Synthetic</th>
                    <th>ID</th>
                  </tr>
                </thead>
                <tbody>
                  {caseProofLabDirectoryEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.displayName}</td>
                      <td>{sentenceCase(entry.entryKind)}</td>
                      <td>{sentenceCase(entry.connectionStatus)}</td>
                      <td>{sentenceCase(entry.caseProofVerificationStatus)}</td>
                      <td>{entry.manualPacketAllowed ? "Allowed candidate" : "Not indicated"}</td>
                      <td>{entry.seamlessExchangeEligible ? "Candidate only" : "Not eligible"}</td>
                      <td>{entry.synthetic ? "Synthetic" : "No"}</td>
                      <td><code>{entry.id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="content-band" aria-label="CaseProof human review proof" id="caseproof-human-review">
        <div className="section-heading">
          <div>
            <h2>CaseProof human review</h2>
            <span>{humanReviewPreview.workflowLabel}</span>
          </div>
          <StatusPill tone={humanReviewPreview.reviewTone}>{humanReviewPreview.reviewStatusLabel}</StatusPill>
        </div>
        <div className="settings-human-review-preview">
          <p className="settings-account-scope-note">
            Human review choices stay local to this Settings preview. They do not persist, transmit, publish, or change packet state.
          </p>
          <div className="settings-human-review-summary" role="group" aria-label="CaseProof human review summary">
            {humanReviewAttentionSummary ? (
              <div className="settings-info-row">
                <span className="settings-label">Needs review:</span>
                <span>{humanReviewAttentionSummary}</span>
              </div>
            ) : null}
            <div className="settings-info-row">
              <span className="settings-label">Packet:</span>
              <code>{humanReviewPreview.packetLabel}</code>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Template:</span>
              <span>{humanReviewPreview.templateLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Draft:</span>
              <span>{humanReviewPreview.draftStateLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Manual packet:</span>
              <span>{humanReviewPreview.manualPacketLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Exchange:</span>
              <span>{humanReviewPreview.exchangeLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Checklist:</span>
              <span>{humanReviewSummary.cleared} clear, {humanReviewSummary.attention} needs review</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Local decisions:</span>
              <span>{formatCaseProofHumanReviewDecisionSummary(humanReviewDecisionSummary)}</span>
            </div>
          </div>
          <details className="settings-human-review-details" aria-label="CaseProof human review detail choices">
            <summary className="settings-human-review-details-summary">
              <div>
                <span className="settings-human-review-details-title">CaseProof human review choices</span>
                <span>Collapsed by default; requirement evidence and local-only decisions</span>
              </div>
              <StatusPill tone="neutral">Open choices</StatusPill>
            </summary>
            <div className="settings-human-review-details-content">
              <div className="table-scroll">
                <table className="data-table settings-human-review-table">
                  <thead>
                    <tr>
                      <th>Requirement</th>
                      <th>Evidence</th>
                      <th>Suggested status</th>
                      <th>Human review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {humanReviewPreview.requirements.map((requirement) => (
                      <tr key={requirement.key}>
                        <td>{requirement.label}</td>
                        <td>{requirement.evidence}</td>
                        <td><StatusPill tone={requirement.tone}>{requirement.statusLabel}</StatusPill></td>
                        <td>
                          <div
                            className="settings-human-review-decision-group"
                            role="radiogroup"
                            aria-label={`Human review choice for ${requirement.label}`}
                          >
                            {caseProofHumanReviewDecisionOptions.map((option) => (
                              <label
                                className={`settings-human-review-decision settings-human-review-decision--${option.value}`}
                                key={option.value}
                              >
                                <input
                                  checked={humanReviewDecisions[requirement.key] === option.value}
                                  name={`caseproof-review-${requirement.key}`}
                                  onChange={() => setHumanReviewDecision(requirement.key, option.value)}
                                  type="radio"
                                />
                                <span>{option.label}</span>
                              </label>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </div>
      </section>

      <section className="content-band" aria-label="About">
        <div className="section-heading">
          <h2>About</h2>
        </div>
        <div className="settings-about-info">
          <div className="settings-info-row">
            <span className="settings-label">App:</span>
            <span>Clinic Case Manager</span>
          </div>
          <p className="settings-about-note">
            Photo and OCR retention settings are iPhone-only by design. Web app configuration focuses on CDL sync and case management.
          </p>
        </div>
      </section>
    </div>
  );
}
