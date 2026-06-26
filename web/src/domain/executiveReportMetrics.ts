import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";
import { elapsedBusinessDays, parseDate, startOfLocalDay } from "./businessDays";
import {
  getSyntheticCaseProofAccountIsolationSnapshot,
  summarizeCaseProofAccountIsolationSnapshot
} from "./caseProofAccountIsolationSnapshot";
import {
  getSyntheticCaseProofDemoPacketHandoffBoundary,
  getSyntheticCaseProofDemoPacketHandoffBlockers,
  getSyntheticCaseProofDemoPacketHandoffCompletions,
  getSyntheticCaseProofDemoPacketHandoffDependencies,
  getSyntheticCaseProofDemoPacketHandoffExceptions,
  getSyntheticCaseProofDemoPacketHandoffGuardrails,
  getSyntheticCaseProofDemoPacketHandoffOutcomes,
  getSyntheticCaseProofDemoPacketHandoffReviewStates,
  getSyntheticCaseProofDemoPacketHandoffReadinessToRoute,
  getSyntheticCaseProofDemoPacketHandoffRouteBlockers,
  getSyntheticCaseProofDemoPacketHandoffRouteChoices,
  getSyntheticCaseProofDemoPacketHandoffRouteReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteConfirmations,
  getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews,
  getSyntheticCaseProofDemoPacketHandoffRoutePreflights,
  getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists,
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
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketHandoffBoundary,
  summarizeCaseProofDemoPacketHandoffBlockers,
  summarizeCaseProofDemoPacketHandoffCompletions,
  summarizeCaseProofDemoPacketHandoffDependencies,
  summarizeCaseProofDemoPacketHandoffExceptions,
  summarizeCaseProofDemoPacketHandoffGuardrails,
  summarizeCaseProofDemoPacketHandoffOutcomes,
  summarizeCaseProofDemoPacketHandoffReviewStates,
  summarizeCaseProofDemoPacketHandoffReadinessToRoute,
  summarizeCaseProofDemoPacketHandoffRouteBlockers,
  summarizeCaseProofDemoPacketHandoffRouteChoices,
  summarizeCaseProofDemoPacketHandoffRouteReviews,
  summarizeCaseProofDemoPacketHandoffRouteConfirmations,
  summarizeCaseProofDemoPacketHandoffRouteReadinessReviews,
  summarizeCaseProofDemoPacketHandoffRoutePreflights,
  summarizeCaseProofDemoPacketHandoffRouteFinalChecks,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDetails,
  summarizeCaseProofDemoPacketHandoffRouteSummaryNotes,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses,
  summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations,
  summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryClosures,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDigests,
  summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots,
  summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStates,
  summarizeCaseProofDemoPacketHandoffRouteSummaryQueues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBoards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryGrids,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPanels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStacks,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLists,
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
  summarizeCaseProofDemoWorkflowChecklist,
  summarizeCaseProofDemoWorkflowPreview
} from "./caseProofDemoWorkflowPreview";
import {
  getSyntheticCaseProofDraftGateSnapshot,
  summarizeCaseProofDraftGateSnapshot
} from "./caseProofDraftGateSnapshot";
import {
  getSyntheticCaseProofHumanReviewPreview,
  initialCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewPreview
} from "./caseProofHumanReviewPreview";
import { hasCdlQualityIssues, isOpenCdlCase, isOverdueAtCdl } from "./cdlCaseMetrics";
import { observedTurnaroundForCase, type CdlTurnaroundRuleSettings } from "./cdlTurnaroundPolicy";

export type ExecutiveReportPeriod = "week" | "month" | "quarter" | "year";

export interface ExecutiveReportOptions {
  period: ExecutiveReportPeriod;
  asOfDate: string;
}

export interface ExecutiveReportMetric {
  label: string;
  value: string;
  note: string;
  source: "synced_cdl_rows" | "iphone_snapshot" | "mixed";
  tone?: "default" | "good" | "warn" | "danger";
}

export interface ExecutiveReportSummaryRow {
  label: string;
  value: string;
  note: string;
}

export interface ExecutiveReportProviderWorkload {
  providerName: string;
  open: number;
  overdue: number;
  review: number;
}

export interface ExecutiveReportCaseProofStatusRow {
  label: string;
  value: string;
  statusLabel: string;
  note: string;
  tone: "neutral" | "good" | "warn" | "danger";
}

export interface ExecutiveReportCaseProofStatus {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofStatusRow[];
}

export interface ExecutiveReportCaseProofScorecardRow {
  label: string;
  value: string;
  statusLabel: string;
  note: string;
  tone: "neutral" | "good" | "warn" | "danger";
}

export interface ExecutiveReportCaseProofPracticeScorecard {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofMissingItemTrend {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofLabOwnerReadinessScorecard {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofRemakeReworkReadiness {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofOfficeReadiness {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofNextSetupActions {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffBoundary {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffGuardrails {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffBlockers {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffDependencies {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffReviewState {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffExceptions {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffCompletion {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffOutcome {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffReadinessToRoute {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteBlocker {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteChoice {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteReview {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteConfirmation {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteReadinessReview {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRoutePreflight {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteFinalCheck {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryCard {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryDetail {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryNote {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryStatus {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryVerdict {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryDecision {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryStaffReview {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryFollowUp {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryWatchlist {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryAttention {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryEscalation {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryResolution {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryClosure {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryRecap {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryReadout {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryBrief {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryDigest {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummarySnapshot {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryOverview {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryState {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryQueue {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryBoard {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryGrid {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryPanel {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryLayout {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryStack {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryList {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryTable {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryRow {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryColumn {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryCell {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryField {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryValue {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryMetric {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryIndicator {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummarySignal {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryMarker {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryBadge {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryChip {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryToken {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryTag {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryLabel {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReportCaseProofHandoffRouteSummaryPill {
  summaryLabel: string;
  summaryValue: string;
  summaryNote: string;
  safetyNote: string;
  rows: ExecutiveReportCaseProofScorecardRow[];
}

export interface ExecutiveReport {
  period: ExecutiveReportPeriod;
  periodLabel: string;
  periodStartLabel: string;
  periodEndLabel: string;
  metrics: ExecutiveReportMetric[];
  cdlSummary: ExecutiveReportSummaryRow[];
  labSummary: ExecutiveReportSummaryRow[];
  caseProofStatus: ExecutiveReportCaseProofStatus;
  caseProofPracticeScorecard: ExecutiveReportCaseProofPracticeScorecard;
  caseProofMissingItemTrend: ExecutiveReportCaseProofMissingItemTrend;
  caseProofLabOwnerReadinessScorecard: ExecutiveReportCaseProofLabOwnerReadinessScorecard;
  caseProofRemakeReworkReadiness: ExecutiveReportCaseProofRemakeReworkReadiness;
  caseProofOfficeReadiness: ExecutiveReportCaseProofOfficeReadiness;
  caseProofNextSetupActions: ExecutiveReportCaseProofNextSetupActions;
  caseProofHandoffBoundary: ExecutiveReportCaseProofHandoffBoundary;
  caseProofHandoffGuardrails: ExecutiveReportCaseProofHandoffGuardrails;
  caseProofHandoffBlockers: ExecutiveReportCaseProofHandoffBlockers;
  caseProofHandoffDependencies: ExecutiveReportCaseProofHandoffDependencies;
  caseProofHandoffReviewState: ExecutiveReportCaseProofHandoffReviewState;
  caseProofHandoffExceptions: ExecutiveReportCaseProofHandoffExceptions;
  caseProofHandoffCompletion: ExecutiveReportCaseProofHandoffCompletion;
  caseProofHandoffOutcome: ExecutiveReportCaseProofHandoffOutcome;
  caseProofHandoffReadinessToRoute: ExecutiveReportCaseProofHandoffReadinessToRoute;
  caseProofHandoffRouteBlocker: ExecutiveReportCaseProofHandoffRouteBlocker;
  caseProofHandoffRouteChoice: ExecutiveReportCaseProofHandoffRouteChoice;
  caseProofHandoffRouteReview: ExecutiveReportCaseProofHandoffRouteReview;
  caseProofHandoffRouteConfirmation: ExecutiveReportCaseProofHandoffRouteConfirmation;
  caseProofHandoffRouteReadinessReview: ExecutiveReportCaseProofHandoffRouteReadinessReview;
  caseProofHandoffRoutePreflight: ExecutiveReportCaseProofHandoffRoutePreflight;
  caseProofHandoffRouteFinalCheck: ExecutiveReportCaseProofHandoffRouteFinalCheck;
  caseProofHandoffRouteSummaryCard: ExecutiveReportCaseProofHandoffRouteSummaryCard;
  caseProofHandoffRouteSummaryDetail: ExecutiveReportCaseProofHandoffRouteSummaryDetail;
  caseProofHandoffRouteSummaryNote: ExecutiveReportCaseProofHandoffRouteSummaryNote;
  caseProofHandoffRouteSummaryStatus: ExecutiveReportCaseProofHandoffRouteSummaryStatus;
  caseProofHandoffRouteSummaryVerdict: ExecutiveReportCaseProofHandoffRouteSummaryVerdict;
  caseProofHandoffRouteSummaryDecision: ExecutiveReportCaseProofHandoffRouteSummaryDecision;
  caseProofHandoffRouteSummaryStaffReview: ExecutiveReportCaseProofHandoffRouteSummaryStaffReview;
  caseProofHandoffRouteSummaryFollowUp: ExecutiveReportCaseProofHandoffRouteSummaryFollowUp;
  caseProofHandoffRouteSummaryWatchlist: ExecutiveReportCaseProofHandoffRouteSummaryWatchlist;
  caseProofHandoffRouteSummaryAttention: ExecutiveReportCaseProofHandoffRouteSummaryAttention;
  caseProofHandoffRouteSummaryEscalation: ExecutiveReportCaseProofHandoffRouteSummaryEscalation;
  caseProofHandoffRouteSummaryResolution: ExecutiveReportCaseProofHandoffRouteSummaryResolution;
  caseProofHandoffRouteSummaryClosure: ExecutiveReportCaseProofHandoffRouteSummaryClosure;
  caseProofHandoffRouteSummaryRecap: ExecutiveReportCaseProofHandoffRouteSummaryRecap;
  caseProofHandoffRouteSummaryReadout: ExecutiveReportCaseProofHandoffRouteSummaryReadout;
  caseProofHandoffRouteSummaryBrief: ExecutiveReportCaseProofHandoffRouteSummaryBrief;
  caseProofHandoffRouteSummaryDigest: ExecutiveReportCaseProofHandoffRouteSummaryDigest;
  caseProofHandoffRouteSummarySnapshot: ExecutiveReportCaseProofHandoffRouteSummarySnapshot;
  caseProofHandoffRouteSummaryOverview: ExecutiveReportCaseProofHandoffRouteSummaryOverview;
  caseProofHandoffRouteSummaryState: ExecutiveReportCaseProofHandoffRouteSummaryState;
  caseProofHandoffRouteSummaryQueue: ExecutiveReportCaseProofHandoffRouteSummaryQueue;
  caseProofHandoffRouteSummaryBoard: ExecutiveReportCaseProofHandoffRouteSummaryBoard;
  caseProofHandoffRouteSummaryGrid: ExecutiveReportCaseProofHandoffRouteSummaryGrid;
  caseProofHandoffRouteSummaryPanel: ExecutiveReportCaseProofHandoffRouteSummaryPanel;
  caseProofHandoffRouteSummaryLayout: ExecutiveReportCaseProofHandoffRouteSummaryLayout;
  caseProofHandoffRouteSummaryStack: ExecutiveReportCaseProofHandoffRouteSummaryStack;
  caseProofHandoffRouteSummaryList: ExecutiveReportCaseProofHandoffRouteSummaryList;
  caseProofHandoffRouteSummaryTable: ExecutiveReportCaseProofHandoffRouteSummaryTable;
  caseProofHandoffRouteSummaryRow: ExecutiveReportCaseProofHandoffRouteSummaryRow;
  caseProofHandoffRouteSummaryColumn: ExecutiveReportCaseProofHandoffRouteSummaryColumn;
  caseProofHandoffRouteSummaryCell: ExecutiveReportCaseProofHandoffRouteSummaryCell;
  caseProofHandoffRouteSummaryField: ExecutiveReportCaseProofHandoffRouteSummaryField;
  caseProofHandoffRouteSummaryValue: ExecutiveReportCaseProofHandoffRouteSummaryValue;
  caseProofHandoffRouteSummaryMetric: ExecutiveReportCaseProofHandoffRouteSummaryMetric;
  caseProofHandoffRouteSummaryIndicator: ExecutiveReportCaseProofHandoffRouteSummaryIndicator;
  caseProofHandoffRouteSummarySignal: ExecutiveReportCaseProofHandoffRouteSummarySignal;
  caseProofHandoffRouteSummaryMarker: ExecutiveReportCaseProofHandoffRouteSummaryMarker;
  caseProofHandoffRouteSummaryBadge: ExecutiveReportCaseProofHandoffRouteSummaryBadge;
  caseProofHandoffRouteSummaryChip: ExecutiveReportCaseProofHandoffRouteSummaryChip;
  caseProofHandoffRouteSummaryToken: ExecutiveReportCaseProofHandoffRouteSummaryToken;
  caseProofHandoffRouteSummaryTag: ExecutiveReportCaseProofHandoffRouteSummaryTag;
  caseProofHandoffRouteSummaryLabel: ExecutiveReportCaseProofHandoffRouteSummaryLabel;
  caseProofHandoffRouteSummaryPill: ExecutiveReportCaseProofHandoffRouteSummaryPill;
  caseTypeMix: ExecutiveReportSummaryRow[];
  providerWorkload: ExecutiveReportProviderWorkload[];
  actions: string[];
  textBody: string;
}

interface PeriodRange {
  start: Date;
  end: Date;
}

function periodTitle(period: ExecutiveReportPeriod): string {
  const labels: Record<ExecutiveReportPeriod, string> = {
    week: "Week",
    month: "Month",
    quarter: "Quarter",
    year: "Year"
  };
  return labels[period];
}

function toDateLabel(value: Date): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(value);
}

function safeAsOfDate(value: string): Date {
  return parseDate(value) ?? new Date();
}

function periodRange(period: ExecutiveReportPeriod, asOfDate: string): PeriodRange {
  const asOf = startOfLocalDay(safeAsOfDate(asOfDate));
  if (period === "week") {
    const day = asOf.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    return {
      start: new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate() + mondayOffset),
      end: endOfLocalDay(asOf)
    };
  }
  if (period === "month") {
    return {
      start: new Date(asOf.getFullYear(), asOf.getMonth(), 1),
      end: endOfLocalDay(asOf)
    };
  }
  if (period === "quarter") {
    const quarterStartMonth = Math.floor(asOf.getMonth() / 3) * 3;
    return {
      start: new Date(asOf.getFullYear(), quarterStartMonth, 1),
      end: endOfLocalDay(asOf)
    };
  }
  return {
    start: new Date(asOf.getFullYear(), 0, 1),
    end: endOfLocalDay(asOf)
  };
}

function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function isInRange(value: string | null | undefined, range: PeriodRange): boolean {
  const date = parseDate(value);
  if (!date) return false;
  return date.getTime() >= range.start.getTime() && date.getTime() <= range.end.getTime();
}

function isOnOrBefore(value: string | null | undefined, end: Date): boolean {
  const date = parseDate(value);
  return Boolean(date && date.getTime() <= end.getTime());
}

function returnedAt(item: CDLCaseSyncEnvelope): string | null {
  return item.record.receivedFromCdlAt ?? item.record.completedAt;
}

function percent(numerator: number, denominator: number): string {
  if (!denominator) return "--";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function averageLabel(value: number | null): string {
  return value === null ? "--" : `${value.toFixed(1)} workdays`;
}

function sourceLabel(source: ExecutiveReportMetric["source"]): string {
  if (source === "iphone_snapshot") return "latest iPhone snapshot";
  if (source === "mixed") return "synced CDL rows + latest iPhone snapshot";
  return "synced CDL rows";
}

function caseTypeLabel(value: string): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned || "Unspecified";
}

function topCaseTypeMix(rows: CDLCaseSyncEnvelope[]): ExecutiveReportSummaryRow[] {
  const counts = new Map<string, number>();
  for (const item of rows) {
    const label = caseTypeLabel(item.record.caseType);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([label, value]) => ({
      label,
      value: String(value),
      note: "Created during the selected period"
    }));
}

function providerWorkload(rows: CDLCaseSyncEnvelope[], overdue: CDLCaseSyncEnvelope[]): ExecutiveReportProviderWorkload[] {
  const overdueIds = new Set(overdue.map((item) => item.record.id));
  const providers = new Map<string, ExecutiveReportProviderWorkload>();
  for (const item of rows) {
    const providerName = item.record.providerName.trim() || "Unassigned provider";
    const current = providers.get(providerName) ?? { providerName, open: 0, overdue: 0, review: 0 };
    current.open += 1;
    if (overdueIds.has(item.record.id)) current.overdue += 1;
    if (hasCdlQualityIssues(item)) current.review += 1;
    providers.set(providerName, current);
  }
  return [...providers.values()]
    .sort((a, b) => b.overdue - a.overdue || b.review - a.review || b.open - a.open || a.providerName.localeCompare(b.providerName))
    .slice(0, 5);
}

function actionList({
  overdueCount,
  reviewCount,
  onTimeRate,
  snapshot
}: {
  overdueCount: number;
  reviewCount: number;
  onTimeRate: string;
  snapshot: IPhoneDashboardSnapshot | null;
}): string[] {
  const actions: string[] = [];
  if (overdueCount) {
    actions.push(`Follow up on ${overdueCount} overdue CDL ${overdueCount === 1 ? "case" : "cases"} before the next patient-facing visit.`);
  }
  if (reviewCount) {
    actions.push(`Clear ${reviewCount} quality-review ${reviewCount === 1 ? "row" : "rows"} so doctor reports and CDL requests do not carry stale gaps.`);
  }
  if (onTimeRate !== "--") {
    actions.push(`Use the on-time return rate (${onTimeRate}) when setting expectations for requested return dates.`);
  }
  if (snapshot) {
    actions.push(`Treat in-house lab counts as latest iPhone snapshot only until row-level lab sync is approved.`);
  }
  if (!actions.length) {
    actions.push("No immediate executive action is indicated by the synced CDL rows for this period.");
  }
  return actions;
}

function buildCaseProofStatus(): ExecutiveReportCaseProofStatus {
  const workflow = getSyntheticCaseProofDemoWorkflowPreview();
  const workflowSummary = summarizeCaseProofDemoWorkflowPreview(workflow);
  const checklistSummary = summarizeCaseProofDemoWorkflowChecklist(getSyntheticCaseProofDemoWorkflowChecklist());
  const accountIsolationSummary = summarizeCaseProofAccountIsolationSnapshot(getSyntheticCaseProofAccountIsolationSnapshot());
  const draftGateSummary = summarizeCaseProofDraftGateSnapshot(getSyntheticCaseProofDraftGateSnapshot());

  return {
    summaryLabel: "CaseProof platform status",
    summaryValue: "Synthetic / read-only",
    summaryNote: `${workflowSummary.ready} of ${workflowSummary.total} workflow steps ready; ${checklistSummary.attention} checklist items need review; ${draftGateSummary.gated} draft gates visible.`,
    safetyNote:
      "Report-only status band - no CaseProof backend calls, write paths, export content, sends, uploads, AI calls, production flags, or PHI behavior are added.",
    rows: [
      {
        label: "Packet readiness preview",
        value: `${workflowSummary.ready}/${workflowSummary.total}`,
        statusLabel: workflow.readinessLabel,
        note: `${checklistSummary.ready} checklist ready, ${checklistSummary.attention} needs review, ${checklistSummary.locked} parked.`,
        tone: workflow.readinessTone
      },
      {
        label: "Account isolation",
        value: `${accountIsolationSummary.blocked} blocked`,
        statusLabel: accountIsolationSummary.statusLabel,
        note: accountIsolationSummary.detail,
        tone: accountIsolationSummary.tone
      },
      {
        label: "Lab directory posture",
        value: "Settings-only",
        statusLabel: "Read-only",
        note: "Lab-directory visibility stays minimized and report-local; no lab lookup, routing decision, or send path is performed.",
        tone: "neutral"
      },
      {
        label: "External exchange",
        value: `${draftGateSummary.gated}/${draftGateSummary.total}`,
        statusLabel: draftGateSummary.statusLabel,
        note: draftGateSummary.detail,
        tone: draftGateSummary.tone
      }
    ]
  };
}

function buildCaseProofPracticeScorecard(): ExecutiveReportCaseProofPracticeScorecard {
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const decisionSummary = summarizeCaseProofHumanReviewDecisions(
    reviewPreview,
    initialCaseProofHumanReviewDecisions(reviewPreview)
  );
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");
  const waivedCount = reviewPreview.requirements.filter((item) => item.status === "waived").length;

  return {
    summaryLabel: "Practice submission-quality scorecard",
    summaryValue: "Synthetic monthly preview",
    summaryNote: `${reviewSummary.cleared} of ${reviewSummary.total} requirements clear; ${reviewSummary.attention} needs review; ${waivedCount} waived with reason.`,
    safetyNote:
      "Report-only scorecard preview - uses synthetic completeness proof only and stays out of copy/download output, backend calls, writes, sends, uploads, AI calls, production flags, and PHI behavior.",
    rows: [
      {
        label: "Completeness preview",
        value: `${reviewSummary.cleared}/${reviewSummary.total}`,
        statusLabel: reviewSummary.attention ? "Needs review" : "Ready",
        note: "Counts come from the synthetic human-review requirement checklist, not live patient or case data.",
        tone: reviewSummary.attention ? "warn" : "good"
      },
      {
        label: "Top missing item",
        value: missingRequirement?.label ?? "None",
        statusLabel: missingRequirement ? missingRequirement.statusLabel : "Clear",
        note: missingRequirement
          ? `${missingRequirement.evidence} is the only synthetic item blocking a clean packet.`
          : "Synthetic packet has no missing requirement.",
        tone: missingRequirement ? missingRequirement.tone : "good"
      },
      {
        label: "Human review decisions",
        value: `${decisionSummary.confirmed} confirmed`,
        statusLabel: `${decisionSummary.held} held`,
        note: `${decisionSummary.corrected} corrected, ${decisionSummary.waived} waived; decisions remain local preview facts only.`,
        tone: decisionSummary.held ? "warn" : "good"
      },
      {
        label: "Remake/rework inputs",
        value: "Not wired",
        statusLabel: "Future phase",
        note: "Root-cause, hold-time, and late-impact scorecard inputs remain roadmap items, with no runtime reporting data connected.",
        tone: "neutral"
      }
    ]
  };
}

function buildCaseProofMissingItemTrend(): ExecutiveReportCaseProofMissingItemTrend {
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");
  const waivedCount = reviewPreview.requirements.filter((item) => item.status === "waived").length;
  const currentMissing = reviewSummary.attention;
  const priorMissing = currentMissing + waivedCount + 1;
  const baselineMissing = priorMissing + 1;

  return {
    summaryLabel: "Synthetic missing-item trend",
    summaryValue: "3-month preview",
    summaryNote: `${currentMissing} current missing item; ${priorMissing} prior synthetic gaps; ${baselineMissing} baseline synthetic gaps.`,
    safetyNote:
      "Report-only trend preview - uses synthetic completeness counts only and stays out of copy/download output, backend calls, writes, sends, uploads, AI calls, production flags, and PHI behavior.",
    rows: [
      {
        label: "Current synthetic month",
        value: `${currentMissing} missing`,
        statusLabel: missingRequirement?.label ?? "Clear",
        note: missingRequirement
          ? `${missingRequirement.label} remains the only synthetic requirement needing review.`
          : "Synthetic packet has no missing requirement.",
        tone: currentMissing ? "warn" : "good"
      },
      {
        label: "Prior synthetic month",
        value: `${priorMissing} gaps`,
        statusLabel: "Improving",
        note: "Synthetic trend keeps prior gaps aggregate-only; no live case, account, lab, or patient rows are consulted.",
        tone: "neutral"
      },
      {
        label: "Baseline synthetic month",
        value: `${baselineMissing} gaps`,
        statusLabel: "Reference only",
        note: "Static baseline gives leadership a visible improvement cue without turning on reporting history or storage.",
        tone: "neutral"
      }
    ]
  };
}

function buildCaseProofLabOwnerReadinessScorecard(): ExecutiveReportCaseProofLabOwnerReadinessScorecard {
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const decisionSummary = summarizeCaseProofHumanReviewDecisions(
    reviewPreview,
    initialCaseProofHumanReviewDecisions(reviewPreview)
  );
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");
  const accountIsolationSummary = summarizeCaseProofAccountIsolationSnapshot(getSyntheticCaseProofAccountIsolationSnapshot());
  const draftGateSummary = summarizeCaseProofDraftGateSnapshot(getSyntheticCaseProofDraftGateSnapshot());

  return {
    summaryLabel: "Synthetic lab-owner readiness scorecard",
    summaryValue: "Preview only",
    summaryNote: `${reviewSummary.cleared} of ${reviewSummary.total} requirements clear; ${reviewSummary.attention} lab-side blocker visible; ${draftGateSummary.gated} draft gates held.`,
    safetyNote:
      "Report-only lab-owner readiness preview - uses synthetic proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, work assignment, and PHI behavior.",
    rows: [
      {
        label: "Packet handoff readiness",
        value: `${reviewSummary.cleared}/${reviewSummary.total}`,
        statusLabel: reviewSummary.attention ? "Hold visible" : "Ready",
        note: "Lab-owner lens shows packet completeness only; no lab assignment, acceptance, or routing decision is activated.",
        tone: reviewSummary.attention ? "warn" : "good"
      },
      {
        label: "Lab-side blocker view",
        value: `${reviewSummary.attention} blocker`,
        statusLabel: missingRequirement?.label ?? "Clear",
        note: missingRequirement
          ? `${missingRequirement.label} remains a synthetic hold reason; no missing-info send, exchange, or lab work action is available.`
          : "Synthetic packet has no blocker visible to the lab-owner preview.",
        tone: missingRequirement ? "warn" : "good"
      },
      {
        label: "Draft exchange posture",
        value: `${draftGateSummary.gated}/${draftGateSummary.total}`,
        statusLabel: draftGateSummary.statusLabel,
        note: `${draftGateSummary.detail} The preview never prepares, stores, or sends a draft.`,
        tone: draftGateSummary.tone
      },
      {
        label: "Ownership boundary",
        value: `${accountIsolationSummary.blocked} blocked`,
        statusLabel: `${decisionSummary.held} held review`,
        note: "Account isolation and human-review holds stay synthetic; no live lab owner, account switch, or work assignment is created.",
        tone: accountIsolationSummary.blocked ? "good" : "neutral"
      }
    ]
  };
}

function buildCaseProofRemakeReworkReadiness(): ExecutiveReportCaseProofRemakeReworkReadiness {
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const decisionSummary = summarizeCaseProofHumanReviewDecisions(
    reviewPreview,
    initialCaseProofHumanReviewDecisions(reviewPreview)
  );
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");

  return {
    summaryLabel: "Synthetic remake/rework readiness",
    summaryValue: "Preview only",
    summaryNote: `${reviewSummary.attention} active hold; ${decisionSummary.waived} waived signal; no remake/rework events wired.`,
    safetyNote:
      "Report-only remake/rework readiness preview - uses synthetic proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, work assignment, resolution, closure, archive, remake event creation, and PHI behavior.",
    rows: [
      {
        label: "Hold-impact preview",
        value: `${reviewSummary.attention} active hold`,
        statusLabel: missingRequirement?.label ?? "Clear",
        note: missingRequirement
          ? `${missingRequirement.label} shows future office-owner hold impact without sending a missing-info request, changing schedules, or assigning work.`
          : "Synthetic packet has no active hold to preview.",
        tone: missingRequirement ? "warn" : "good"
      },
      {
        label: "Root-cause input readiness",
        value: `${reviewSummary.cleared}/${reviewSummary.total}`,
        statusLabel: "Inputs partial",
        note: "Requirement statuses can seed future root-cause reporting, but no remake/rework event store or live case history is queried.",
        tone: "neutral"
      },
      {
        label: "Waiver signal",
        value: `${decisionSummary.waived} waived`,
        statusLabel: `${decisionSummary.held} held`,
        note: "Waived and held review decisions stay local preview facts only; no audited production decision or lab action is created.",
        tone: decisionSummary.held ? "warn" : "neutral"
      },
      {
        label: "Reporting boundary",
        value: "No event write",
        statusLabel: "Report-only",
        note: "Preview does not create remake, rework, resolution, closure, archive, notification, or work-assignment records.",
        tone: "neutral"
      }
    ]
  };
}

function buildCaseProofOfficeReadiness(): ExecutiveReportCaseProofOfficeReadiness {
  const workflow = getSyntheticCaseProofDemoWorkflowPreview();
  const workflowSummary = summarizeCaseProofDemoWorkflowPreview(workflow);
  const checklistSummary = summarizeCaseProofDemoWorkflowChecklist(getSyntheticCaseProofDemoWorkflowChecklist());
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");
  const draftGateSummary = summarizeCaseProofDraftGateSnapshot(getSyntheticCaseProofDraftGateSnapshot());
  const attentionItemLabel = checklistSummary.attention === 1 ? "item" : "items";

  return {
    summaryLabel: "Synthetic office readiness",
    summaryValue: "Preview only",
    summaryNote: `${workflowSummary.ready} workflow steps ready; ${checklistSummary.attention} setup ${attentionItemLabel} need review; ${draftGateSummary.gated} draft safeguards visible.`,
    safetyNote:
      "Report-only office readiness preview - uses synthetic workflow and review proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, operational routing, work assignment, and PHI behavior.",
    rows: [
      {
        label: "Workflow readiness",
        value: `${workflowSummary.ready}/${workflowSummary.total}`,
        statusLabel: workflow.readinessLabel,
        note: "Office view shows demo workflow progress without enabling an operator workflow or changing any queue.",
        tone: workflow.readinessTone
      },
      {
        label: "Setup attention",
        value: `${checklistSummary.attention} ${attentionItemLabel}`,
        statusLabel: missingRequirement?.label ?? "Clear",
        note: missingRequirement
          ? `${missingRequirement.label} remains the synthetic setup item to review before any future handoff.`
          : "Synthetic setup checklist is clear.",
        tone: checklistSummary.attention ? "warn" : "good"
      },
      {
        label: "Review coverage",
        value: `${reviewSummary.cleared}/${reviewSummary.total}`,
        statusLabel: reviewSummary.attention ? "Partial" : "Ready",
        note: "Requirement coverage is shown as aggregate synthetic proof only; no live row, account, lab, or case lookup is consulted.",
        tone: reviewSummary.attention ? "warn" : "good"
      },
      {
        label: "Safeguard posture",
        value: `${draftGateSummary.gated}/${draftGateSummary.total}`,
        statusLabel: draftGateSummary.statusLabel,
        note: "Draft and exchange safeguards remain visible to leadership while all operational paths stay unavailable.",
        tone: draftGateSummary.tone
      }
    ]
  };
}

function buildCaseProofNextSetupActions(): ExecutiveReportCaseProofNextSetupActions {
  const checklistSummary = summarizeCaseProofDemoWorkflowChecklist(getSyntheticCaseProofDemoWorkflowChecklist());
  const reviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const reviewSummary = summarizeCaseProofHumanReviewPreview(reviewPreview);
  const missingRequirement = reviewPreview.requirements.find((item) => item.status === "missing");
  const accountIsolationSummary = summarizeCaseProofAccountIsolationSnapshot(getSyntheticCaseProofAccountIsolationSnapshot());
  const draftGateSummary = summarizeCaseProofDraftGateSnapshot(getSyntheticCaseProofDraftGateSnapshot());
  const attentionItemLabel = checklistSummary.attention === 1 ? "item" : "items";

  return {
    summaryLabel: "Synthetic next setup actions",
    summaryValue: "Preview only",
    summaryNote: `${checklistSummary.attention} setup ${attentionItemLabel} need review; ${reviewSummary.attention} packet hold; ${draftGateSummary.gated} safeguards stay closed.`,
    safetyNote:
      "Report-only next setup preview - uses synthetic checklist and review proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, operational routing, follow-up, reminders, notifications, work assignment, and PHI behavior.",
    rows: [
      {
        label: "Next setup action",
        value: missingRequirement?.label ?? "None",
        statusLabel: missingRequirement?.statusLabel ?? "Clear",
        note: missingRequirement
          ? `Review the synthetic ${missingRequirement.label} requirement before any future handoff; no task, reminder, notification, or assignment is created.`
          : "Synthetic packet has no setup action to review.",
        tone: missingRequirement ? "warn" : "good"
      },
      {
        label: "Packet action posture",
        value: reviewPreview.manualPacketLabel,
        statusLabel: reviewPreview.reviewStatusLabel,
        note: "Packet action remains a leadership preview only; the report does not add case packet copy, download, or send behavior.",
        tone: reviewPreview.reviewTone
      },
      {
        label: "Exchange action posture",
        value: draftGateSummary.statusLabel,
        statusLabel: `${draftGateSummary.gated}/${draftGateSummary.total} closed`,
        note: "Draft preparation, external transfer, lab exchange, and status-event paths remain unavailable from this report.",
        tone: draftGateSummary.tone
      },
      {
        label: "Account action posture",
        value: accountIsolationSummary.statusLabel,
        statusLabel: `${accountIsolationSummary.blocked} blocked`,
        note: "Account boundary proof stays visible without selecting accounts, filtering cases, authorizing resources, or changing routes.",
        tone: accountIsolationSummary.tone
      }
    ]
  };
}

function buildCaseProofHandoffBoundary(): ExecutiveReportCaseProofHandoffBoundary {
  const handoffBoundary = getSyntheticCaseProofDemoPacketHandoffBoundary();
  const boundarySummary = summarizeCaseProofDemoPacketHandoffBoundary(handoffBoundary);
  const reviewLabel = boundarySummary.review === 1 ? "review item" : "review items";
  const blockedLabel = boundarySummary.blocked === 1 ? "blocked boundary" : "blocked boundaries";

  return {
    summaryLabel: "Synthetic handoff boundary",
    summaryValue: "Preview only",
    summaryNote: `${boundarySummary.clear} clear boundary; ${boundarySummary.review} ${reviewLabel}; ${boundarySummary.blocked} ${blockedLabel}.`,
    safetyNote:
      "Report-only handoff boundary preview - uses synthetic handoff-boundary proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffBoundary.map((item) => ({
      label: item.boundary,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good" ? "Ready boundary" : item.tone === "warn" ? "Review boundary" : "Parked boundary",
      note: item.guardrail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffGuardrails(): ExecutiveReportCaseProofHandoffGuardrails {
  const handoffGuardrails = getSyntheticCaseProofDemoPacketHandoffGuardrails();
  const guardrailSummary = summarizeCaseProofDemoPacketHandoffGuardrails(handoffGuardrails);
  const clearLabel = guardrailSummary.clear === 1 ? "guardrail" : "guardrails";
  const blockedLabel = guardrailSummary.blocked === 1 ? "blocked guardrail" : "blocked guardrails";

  return {
    summaryLabel: "Synthetic handoff guardrails",
    summaryValue: "Preview only",
    summaryNote: `${guardrailSummary.clear} ${clearLabel} clear; ${guardrailSummary.review} need review; ${guardrailSummary.blocked} ${blockedLabel}.`,
    safetyNote:
      "Report-only handoff guardrail preview - uses synthetic handoff-guardrail proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, external transfer, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffGuardrails.map((item) => ({
      label: item.guardrail,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear guardrail"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review guardrail"
            : "Parked guardrail",
      note: item.evidence,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffBlockers(): ExecutiveReportCaseProofHandoffBlockers {
  const handoffBlockers = getSyntheticCaseProofDemoPacketHandoffBlockers();
  const blockerSummary = summarizeCaseProofDemoPacketHandoffBlockers(handoffBlockers);
  const clearLabel = blockerSummary.clear === 1 ? "blocker" : "blockers";
  const parkedLabel = blockerSummary.blocked === 1 ? "parked blocker" : "parked blockers";

  return {
    summaryLabel: "Synthetic handoff blockers",
    summaryValue: "Preview only",
    summaryNote: `${blockerSummary.clear} ${clearLabel} clear; ${blockerSummary.review} need review; ${blockerSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff blocker preview - uses synthetic handoff-blocker proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, delivery action, external transfer, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffBlockers.map((item) => ({
      label: item.blocker,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear blocker"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review blocker"
            : "Parked blocker",
      note: item.reason,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffDependencies(): ExecutiveReportCaseProofHandoffDependencies {
  const handoffDependencies = getSyntheticCaseProofDemoPacketHandoffDependencies();
  const dependencySummary = summarizeCaseProofDemoPacketHandoffDependencies(handoffDependencies);
  const clearLabel = dependencySummary.clear === 1 ? "dependency" : "dependencies";
  const parkedLabel = dependencySummary.blocked === 1 ? "parked dependency" : "parked dependencies";

  return {
    summaryLabel: "Synthetic handoff dependencies",
    summaryValue: "Preview only",
    summaryNote: `${dependencySummary.clear} ${clearLabel} clear; ${dependencySummary.review} need review; ${dependencySummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff dependency preview - uses synthetic handoff-dependency proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, dependency action, delivery action, external transfer, production release, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffDependencies.map((item) => ({
      label: item.dependency,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear dependency"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review dependency"
            : "Parked dependency",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffReviewState(): ExecutiveReportCaseProofHandoffReviewState {
  const handoffReviewStates = getSyntheticCaseProofDemoPacketHandoffReviewStates();
  const reviewStateSummary = summarizeCaseProofDemoPacketHandoffReviewStates(handoffReviewStates);
  const clearLabel = reviewStateSummary.clear === 1 ? "review area" : "review areas";
  const parkedLabel = reviewStateSummary.blocked === 1 ? "parked review area" : "parked review areas";

  return {
    summaryLabel: "Synthetic handoff review-state",
    summaryValue: "Preview only",
    summaryNote: `${reviewStateSummary.clear} ${clearLabel} clear; ${reviewStateSummary.review} need review; ${reviewStateSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff review-state preview - uses synthetic handoff-review-state proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, review action, delivery action, external transfer, production review, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffReviewStates.map((item) => ({
      label: item.reviewArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear review"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review open"
            : "Parked review",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffExceptions(): ExecutiveReportCaseProofHandoffExceptions {
  const handoffExceptions = getSyntheticCaseProofDemoPacketHandoffExceptions();
  const exceptionSummary = summarizeCaseProofDemoPacketHandoffExceptions(handoffExceptions);
  const clearLabel = exceptionSummary.clear === 1 ? "exception area" : "exception areas";
  const parkedLabel = exceptionSummary.blocked === 1 ? "parked exception area" : "parked exception areas";

  return {
    summaryLabel: "Synthetic handoff exceptions",
    summaryValue: "Preview only",
    summaryNote: `${exceptionSummary.clear} ${clearLabel} clear; ${exceptionSummary.review} need review; ${exceptionSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff exception preview - uses synthetic handoff-exception proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, exception action, delivery action, external transfer, production exception, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffExceptions.map((item) => ({
      label: item.exceptionArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear exception"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review exception"
            : "Parked exception",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffCompletion(): ExecutiveReportCaseProofHandoffCompletion {
  const handoffCompletions = getSyntheticCaseProofDemoPacketHandoffCompletions();
  const completionSummary = summarizeCaseProofDemoPacketHandoffCompletions(handoffCompletions);
  const clearLabel = completionSummary.clear === 1 ? "completion area" : "completion areas";
  const parkedLabel = completionSummary.blocked === 1 ? "parked completion area" : "parked completion areas";

  return {
    summaryLabel: "Synthetic handoff completion",
    summaryValue: "Preview only",
    summaryNote: `${completionSummary.clear} ${clearLabel} clear; ${completionSummary.review} need review; ${completionSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff completion preview - uses synthetic handoff-completion proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, completion action, delivery action, external transfer, production completion, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffCompletions.map((item) => ({
      label: item.completionArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear completion"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review completion"
            : "Parked completion",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffOutcome(): ExecutiveReportCaseProofHandoffOutcome {
  const handoffOutcomes = getSyntheticCaseProofDemoPacketHandoffOutcomes();
  const outcomeSummary = summarizeCaseProofDemoPacketHandoffOutcomes(handoffOutcomes);
  const clearLabel = outcomeSummary.clear === 1 ? "outcome area" : "outcome areas";
  const parkedLabel = outcomeSummary.blocked === 1 ? "parked outcome area" : "parked outcome areas";

  return {
    summaryLabel: "Synthetic handoff outcome",
    summaryValue: "Preview only",
    summaryNote: `${outcomeSummary.clear} ${clearLabel} clear; ${outcomeSummary.review} need review; ${outcomeSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff outcome preview - uses synthetic handoff-outcome proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, outcome action, delivery action, external transfer, production outcome, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: handoffOutcomes.map((item) => ({
      label: item.outcomeArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear outcome"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review outcome"
            : "Parked outcome",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffReadinessToRoute(): ExecutiveReportCaseProofHandoffReadinessToRoute {
  const readiness = getSyntheticCaseProofDemoPacketHandoffReadinessToRoute();
  const readinessSummary = summarizeCaseProofDemoPacketHandoffReadinessToRoute(readiness);
  const clearLabel = readinessSummary.clear === 1 ? "readiness item" : "readiness items";
  const parkedLabel = readinessSummary.blocked === 1 ? "parked item" : "parked items";

  return {
    summaryLabel: "Synthetic handoff readiness-to-route",
    summaryValue: "Preview only",
    summaryNote: `${readinessSummary.clear} ${clearLabel} clear; ${readinessSummary.review} need review; ${readinessSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff readiness-to-route preview - uses synthetic handoff-readiness-to-route proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: readiness.map((item) => ({
      label: item.readinessArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear readiness"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review readiness"
            : "Parked readiness",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteBlocker(): ExecutiveReportCaseProofHandoffRouteBlocker {
  const blockers = getSyntheticCaseProofDemoPacketHandoffRouteBlockers();
  const blockersSummary = summarizeCaseProofDemoPacketHandoffRouteBlockers(blockers);
  const clearLabel = blockersSummary.clear === 1 ? "blocker check clear" : "blocker checks clear";
  const parkedLabel = blockersSummary.blocked === 1 ? "parked blocker" : "parked blockers";

  return {
    summaryLabel: "Synthetic handoff route blockers",
    summaryValue: "Preview only",
    summaryNote: `${blockersSummary.clear} ${clearLabel}; ${blockersSummary.review} need review; ${blockersSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-blocker preview - uses synthetic handoff-route-blockers proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: blockers.map((item) => ({
      label: item.blockerArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear route blocker"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route blocker"
            : "Parked route blocker",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteChoice(): ExecutiveReportCaseProofHandoffRouteChoice {
  const choices = getSyntheticCaseProofDemoPacketHandoffRouteChoices();
  const choicesSummary = summarizeCaseProofDemoPacketHandoffRouteChoices(choices);
  const clearLabel = choicesSummary.clear === 1 ? "route choice clear" : "route choices clear";
  const parkedLabel = choicesSummary.blocked === 1 ? "parked choice" : "parked choices";

  return {
    summaryLabel: "Synthetic handoff route choices",
    summaryValue: "Preview only",
    summaryNote: `${choicesSummary.clear} ${clearLabel}; ${choicesSummary.review} need review; ${choicesSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-choices preview - uses synthetic handoff-route-choices proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: choices.map((item) => ({
      label: item.choiceArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear route choice"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route choice"
            : "Parked route choice",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteReview(): ExecutiveReportCaseProofHandoffRouteReview {
  const reviews = getSyntheticCaseProofDemoPacketHandoffRouteReviews();
  const reviewsSummary = summarizeCaseProofDemoPacketHandoffRouteReviews(reviews);
  const clearLabel = reviewsSummary.clear === 1 ? "route review clear" : "route reviews clear";
  const parkedLabel = reviewsSummary.blocked === 1 ? "parked review" : "parked reviews";

  return {
    summaryLabel: "Synthetic handoff route reviews",
    summaryValue: "Preview only",
    summaryNote: `${reviewsSummary.clear} ${clearLabel}; ${reviewsSummary.review} need review; ${reviewsSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-reviews preview - uses synthetic handoff-route-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: reviews.map((item) => ({
      label: item.routeReviewArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear route review"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route review"
            : "Parked route review",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteConfirmation(): ExecutiveReportCaseProofHandoffRouteConfirmation {
  const confirmations = getSyntheticCaseProofDemoPacketHandoffRouteConfirmations();
  const confirmationsSummary = summarizeCaseProofDemoPacketHandoffRouteConfirmations(confirmations);
  const clearLabel = confirmationsSummary.clear === 1 ? "route confirmation clear" : "route confirmations clear";
  const parkedLabel = confirmationsSummary.blocked === 1 ? "parked confirmation" : "parked confirmations";

  return {
    summaryLabel: "Synthetic handoff route confirmations",
    summaryValue: "Preview only",
    summaryNote: `${confirmationsSummary.clear} ${clearLabel}; ${confirmationsSummary.review} need review; ${confirmationsSummary.blocked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-confirmations preview - uses synthetic handoff-route-confirmations proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: confirmations.map((item) => ({
      label: item.routeConfirmationArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Clear route confirmation"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route confirmation"
            : "Parked route confirmation",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteReadinessReview(): ExecutiveReportCaseProofHandoffRouteReadinessReview {
  const reviews = getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews();
  const reviewsSummary = summarizeCaseProofDemoPacketHandoffRouteReadinessReviews(reviews);
  const readyLabel = reviewsSummary.ready === 1 ? "route-readiness review ready" : "route-readiness reviews ready";
  const parkedLabel = reviewsSummary.parked === 1 ? "parked review" : "parked reviews";

  return {
    summaryLabel: "Synthetic handoff route-readiness reviews",
    summaryValue: "Preview only",
    summaryNote: `${reviewsSummary.ready} ${readyLabel}; ${reviewsSummary.review} need review; ${reviewsSummary.parked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-readiness preview - uses synthetic handoff-route-readiness-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: reviews.map((item) => ({
      label: item.routeReadinessReviewArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-readiness review"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-readiness review"
            : "Parked route-readiness review",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRoutePreflight(): ExecutiveReportCaseProofHandoffRoutePreflight {
  const preflights = getSyntheticCaseProofDemoPacketHandoffRoutePreflights();
  const preflightSummary = summarizeCaseProofDemoPacketHandoffRoutePreflights(preflights);
  const readyLabel = preflightSummary.ready === 1 ? "route-preflight ready" : "route-preflights ready";
  const parkedLabel = preflightSummary.parked === 1 ? "parked preflight" : "parked preflights";

  return {
    summaryLabel: "Synthetic handoff route preflights",
    summaryValue: "Preview only",
    summaryNote: `${preflightSummary.ready} ${readyLabel}; ${preflightSummary.review} need review; ${preflightSummary.parked} ${parkedLabel}.`,
    safetyNote:
      "Report-only handoff route-preflights preview - uses synthetic handoff-route-preflights proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: preflights.map((item) => ({
      label: item.routePreflightArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-preflight"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-preflight"
            : "Parked route-preflight",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteFinalCheck(): ExecutiveReportCaseProofHandoffRouteFinalCheck {
  const checks = getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks();
  const checksSummary = summarizeCaseProofDemoPacketHandoffRouteFinalChecks(checks);
  const visibleLabel = checksSummary.visible === 1 ? "route-final-check visible" : "route-final-checks visible";
  const parkedLabel = checksSummary.parked === 1 ? "parked final-check" : "parked final-checks";

  return {
    summaryLabel: "Synthetic handoff route final checks",
    summaryValue: "Preview only",
    summaryNote: `${checksSummary.visible} ${visibleLabel}; ${checksSummary.open} open item; ${checksSummary.parked} ${parkedLabel}; ${checksSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-final-checks preview - uses synthetic handoff-route-final-checks proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: checks.map((item) => ({
      label: item.routeFinalCheckArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-final-check"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-final-check"
            : "Parked route-final-check",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryCard(): ExecutiveReportCaseProofHandoffRouteSummaryCard {
  const cards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards();
  const cardsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryCards(cards);
  const visibleLabel = cardsSummary.visible === 1 ? "route-summary-card visible" : "route-summary-cards visible";
  const parkedLabel = cardsSummary.parked === 1 ? "parked summary-card" : "parked summary-cards";

  return {
    summaryLabel: "Synthetic handoff route summary cards",
    summaryValue: "Preview only",
    summaryNote: `${cardsSummary.visible} ${visibleLabel}; ${cardsSummary.open} open item; ${cardsSummary.parked} ${parkedLabel}; ${cardsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-cards preview - uses synthetic handoff-route-summary-cards proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: cards.map((item) => ({
      label: item.routeSummaryCardArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-card"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-card"
            : "Parked route-summary-card",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryDetail(): ExecutiveReportCaseProofHandoffRouteSummaryDetail {
  const details = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails();
  const detailsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryDetails(details);
  const visibleLabel = detailsSummary.visible === 1 ? "route-summary-detail visible" : "route-summary-details visible";
  const parkedLabel = detailsSummary.parked === 1 ? "parked summary-detail" : "parked summary-details";

  return {
    summaryLabel: "Synthetic handoff route-summary-details",
    summaryValue: "Preview only",
    summaryNote: `${detailsSummary.visible} ${visibleLabel}; ${detailsSummary.open} open item; ${detailsSummary.parked} ${parkedLabel}; ${detailsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-details preview - uses synthetic handoff-route-summary-details proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: details.map((item) => ({
      label: item.routeSummaryDetailArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-detail"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-detail"
            : "Parked route-summary-detail",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryNote(): ExecutiveReportCaseProofHandoffRouteSummaryNote {
  const notes = getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes();
  const notesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryNotes(notes);
  const visibleLabel = notesSummary.visible === 1 ? "route-summary-note visible" : "route-summary-notes visible";
  const parkedLabel = notesSummary.parked === 1 ? "parked summary-note" : "parked summary-notes";

  return {
    summaryLabel: "Synthetic handoff route-summary-notes",
    summaryValue: "Preview only",
    summaryNote: `${notesSummary.visible} ${visibleLabel}; ${notesSummary.open} open item; ${notesSummary.parked} ${parkedLabel}; ${notesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-notes preview - uses synthetic handoff-route-summary-notes proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: notes.map((item) => ({
      label: item.routeSummaryNoteArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-note"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-note"
            : "Parked route-summary-note",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryStatus(): ExecutiveReportCaseProofHandoffRouteSummaryStatus {
  const statuses = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses();
  const statusesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses(statuses);
  const visibleLabel = statusesSummary.visible === 1 ? "route-summary-status visible" : "route-summary-statuses visible";
  const parkedLabel = statusesSummary.parked === 1 ? "parked summary-status" : "parked summary-statuses";

  return {
    summaryLabel: "Synthetic handoff route-summary-statuses",
    summaryValue: "Preview only",
    summaryNote: `${statusesSummary.visible} ${visibleLabel}; ${statusesSummary.open} open item; ${statusesSummary.parked} ${parkedLabel}; ${statusesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-statuses preview - uses synthetic handoff-route-summary-statuses proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: statuses.map((item) => ({
      label: item.routeSummaryStatusArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-status"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-status"
            : "Parked route-summary-status",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryVerdict(): ExecutiveReportCaseProofHandoffRouteSummaryVerdict {
  const verdicts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts();
  const verdictsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts(verdicts);
  const visibleLabel = verdictsSummary.visible === 1 ? "route-summary-verdict visible" : "route-summary-verdicts visible";
  const parkedLabel = verdictsSummary.parked === 1 ? "parked summary-verdict" : "parked summary-verdicts";

  return {
    summaryLabel: "Synthetic handoff route-summary-verdicts",
    summaryValue: "Preview only",
    summaryNote: `${verdictsSummary.visible} ${visibleLabel}; ${verdictsSummary.open} open item; ${verdictsSummary.parked} ${parkedLabel}; ${verdictsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-verdicts preview - uses synthetic handoff-route-summary-verdicts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: verdicts.map((item) => ({
      label: item.routeSummaryVerdictArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-verdict"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-verdict"
            : "Parked route-summary-verdict",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryDecision(): ExecutiveReportCaseProofHandoffRouteSummaryDecision {
  const decisions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions();
  const decisionsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions(decisions);
  const visibleLabel = decisionsSummary.visible === 1 ? "route-summary-decision visible" : "route-summary-decisions visible";
  const parkedLabel = decisionsSummary.parked === 1 ? "parked summary-decision" : "parked summary-decisions";

  return {
    summaryLabel: "Synthetic handoff route-summary-decisions",
    summaryValue: "Preview only",
    summaryNote: `${decisionsSummary.visible} ${visibleLabel}; ${decisionsSummary.open} open item; ${decisionsSummary.parked} ${parkedLabel}; ${decisionsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-decisions preview - uses synthetic handoff-route-summary-decisions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: decisions.map((item) => ({
      label: item.routeSummaryDecisionArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-decision"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-decision"
            : "Parked route-summary-decision",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryStaffReview(): ExecutiveReportCaseProofHandoffRouteSummaryStaffReview {
  const staffReviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews();
  const staffReviewsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews(staffReviews);
  const visibleLabel =
    staffReviewsSummary.visible === 1 ? "route-summary-staff-review visible" : "route-summary-staff-reviews visible";
  const parkedLabel =
    staffReviewsSummary.parked === 1 ? "parked summary-staff-review" : "parked summary-staff-reviews";

  return {
    summaryLabel: "Synthetic handoff route-summary-staff-reviews",
    summaryValue: "Preview only",
    summaryNote: `${staffReviewsSummary.visible} ${visibleLabel}; ${staffReviewsSummary.open} open item; ${staffReviewsSummary.parked} ${parkedLabel}; ${staffReviewsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-staff-reviews preview - uses synthetic handoff-route-summary-staff-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: staffReviews.map((item) => ({
      label: item.routeSummaryStaffReviewArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-staff-review"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-staff-review"
            : "Parked route-summary-staff-review",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryFollowUp(): ExecutiveReportCaseProofHandoffRouteSummaryFollowUp {
  const followUps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps();
  const followUpsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps(followUps);
  const visibleLabel =
    followUpsSummary.visible === 1 ? "route-summary-follow-up visible" : "route-summary-follow-ups visible";
  const parkedLabel = followUpsSummary.parked === 1 ? "parked summary-follow-up" : "parked summary-follow-ups";

  return {
    summaryLabel: "Synthetic handoff route-summary-follow-ups",
    summaryValue: "Preview only",
    summaryNote: `${followUpsSummary.visible} ${visibleLabel}; ${followUpsSummary.open} open item; ${followUpsSummary.parked} ${parkedLabel}; ${followUpsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-follow-ups preview - uses synthetic handoff-route-summary-follow-ups proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: followUps.map((item) => ({
      label: item.routeSummaryFollowUpArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-follow-up"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-follow-up"
            : "Parked route-summary-follow-up",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryWatchlist(): ExecutiveReportCaseProofHandoffRouteSummaryWatchlist {
  const watchlists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists();
  const watchlistsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists(watchlists);
  const visibleLabel =
    watchlistsSummary.visible === 1 ? "route-summary-watchlist visible" : "route-summary-watchlists visible";
  const parkedLabel = watchlistsSummary.parked === 1 ? "parked summary-watchlist" : "parked summary-watchlists";

  return {
    summaryLabel: "Synthetic handoff route-summary-watchlists",
    summaryValue: "Preview only",
    summaryNote: `${watchlistsSummary.visible} ${visibleLabel}; ${watchlistsSummary.open} open item; ${watchlistsSummary.parked} ${parkedLabel}; ${watchlistsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-watchlists preview - uses synthetic handoff-route-summary-watchlists proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: watchlists.map((item) => ({
      label: item.routeSummaryWatchlistArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-watchlist"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-watchlist"
            : "Parked route-summary-watchlist",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryAttention(): ExecutiveReportCaseProofHandoffRouteSummaryAttention {
  const attentions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions();
  const attentionsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions(attentions);
  const visibleLabel =
    attentionsSummary.visible === 1 ? "route-summary-attention visible" : "route-summary-attentions visible";
  const parkedLabel = attentionsSummary.parked === 1 ? "parked summary-attention" : "parked summary-attentions";

  return {
    summaryLabel: "Synthetic handoff route-summary-attentions",
    summaryValue: "Preview only",
    summaryNote: `${attentionsSummary.visible} ${visibleLabel}; ${attentionsSummary.open} open item; ${attentionsSummary.parked} ${parkedLabel}; ${attentionsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-attentions preview - uses synthetic handoff-route-summary-attentions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: attentions.map((item) => ({
      label: item.routeSummaryAttentionArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-attention"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-attention"
            : "Parked route-summary-attention",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryEscalation(): ExecutiveReportCaseProofHandoffRouteSummaryEscalation {
  const escalations = getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations();
  const escalationsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations(escalations);
  const visibleLabel =
    escalationsSummary.visible === 1 ? "route-summary-escalation visible" : "route-summary-escalations visible";
  const parkedLabel = escalationsSummary.parked === 1 ? "parked summary-escalation" : "parked summary-escalations";

  return {
    summaryLabel: "Synthetic handoff route-summary-escalations",
    summaryValue: "Preview only",
    summaryNote: `${escalationsSummary.visible} ${visibleLabel}; ${escalationsSummary.open} open item; ${escalationsSummary.parked} ${parkedLabel}; ${escalationsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-escalations preview - uses synthetic handoff-route-summary-escalations proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: escalations.map((item) => ({
      label: item.routeSummaryEscalationArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-escalation"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-escalation"
            : "Parked route-summary-escalation",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryResolution(): ExecutiveReportCaseProofHandoffRouteSummaryResolution {
  const resolutions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions();
  const resolutionsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions(resolutions);
  const visibleLabel =
    resolutionsSummary.visible === 1 ? "route-summary-resolution visible" : "route-summary-resolutions visible";
  const parkedLabel = resolutionsSummary.parked === 1 ? "parked summary-resolution" : "parked summary-resolutions";

  return {
    summaryLabel: "Synthetic handoff route-summary-resolutions",
    summaryValue: "Preview only",
    summaryNote: `${resolutionsSummary.visible} ${visibleLabel}; ${resolutionsSummary.open} open item; ${resolutionsSummary.parked} ${parkedLabel}; ${resolutionsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-resolutions preview - uses synthetic handoff-route-summary-resolutions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: resolutions.map((item) => ({
      label: item.routeSummaryResolutionArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-resolution"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-resolution"
            : "Parked route-summary-resolution",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryClosure(): ExecutiveReportCaseProofHandoffRouteSummaryClosure {
  const closures = getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures();
  const closuresSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryClosures(closures);
  const visibleLabel =
    closuresSummary.visible === 1 ? "route-summary-closure visible" : "route-summary-closures visible";
  const parkedLabel = closuresSummary.parked === 1 ? "parked summary-closure" : "parked summary-closures";

  return {
    summaryLabel: "Synthetic handoff route-summary-closures",
    summaryValue: "Preview only",
    summaryNote: `${closuresSummary.visible} ${visibleLabel}; ${closuresSummary.open} open item; ${closuresSummary.parked} ${parkedLabel}; ${closuresSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-closures preview - uses synthetic handoff-route-summary-closures proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: closures.map((item) => ({
      label: item.routeSummaryClosureArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-closure"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-closure"
            : "Parked route-summary-closure",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryRecap(): ExecutiveReportCaseProofHandoffRouteSummaryRecap {
  const recaps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps();
  const recapsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps(recaps);
  const visibleLabel =
    recapsSummary.visible === 1 ? "route-summary-recap visible" : "route-summary-recaps visible";
  const parkedLabel = recapsSummary.parked === 1 ? "parked summary-recap" : "parked summary-recaps";

  return {
    summaryLabel: "Synthetic handoff route-summary-recaps",
    summaryValue: "Preview only",
    summaryNote: `${recapsSummary.visible} ${visibleLabel}; ${recapsSummary.open} open item; ${recapsSummary.parked} ${parkedLabel}; ${recapsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-recaps preview - uses synthetic handoff-route-summary-recaps proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: recaps.map((item) => ({
      label: item.routeSummaryRecapArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-recap"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-recap"
            : "Parked route-summary-recap",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryReadout(): ExecutiveReportCaseProofHandoffRouteSummaryReadout {
  const readouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts();
  const readoutsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts(readouts);
  const visibleLabel =
    readoutsSummary.visible === 1 ? "route-summary-readout visible" : "route-summary-readouts visible";
  const parkedLabel = readoutsSummary.parked === 1 ? "parked summary-readout" : "parked summary-readouts";

  return {
    summaryLabel: "Synthetic handoff route-summary-readouts",
    summaryValue: "Preview only",
    summaryNote: `${readoutsSummary.visible} ${visibleLabel}; ${readoutsSummary.open} open item; ${readoutsSummary.parked} ${parkedLabel}; ${readoutsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-readouts preview - uses synthetic handoff-route-summary-readouts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: readouts.map((item) => ({
      label: item.routeSummaryReadoutArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-readout"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-readout"
            : "Parked route-summary-readout",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryBrief(): ExecutiveReportCaseProofHandoffRouteSummaryBrief {
  const briefs = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs();
  const briefsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs(briefs);
  const visibleLabel =
    briefsSummary.visible === 1 ? "route-summary-brief visible" : "route-summary-briefs visible";
  const parkedLabel = briefsSummary.parked === 1 ? "parked summary-brief" : "parked summary-briefs";

  return {
    summaryLabel: "Synthetic handoff route-summary-briefs",
    summaryValue: "Preview only",
    summaryNote: `${briefsSummary.visible} ${visibleLabel}; ${briefsSummary.open} open item; ${briefsSummary.parked} ${parkedLabel}; ${briefsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-briefs preview - uses synthetic handoff-route-summary-briefs proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: briefs.map((item) => ({
      label: item.routeSummaryBriefArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-brief"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-brief"
            : "Parked route-summary-brief",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryDigest(): ExecutiveReportCaseProofHandoffRouteSummaryDigest {
  const digests = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests();
  const digestsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryDigests(digests);
  const visibleLabel =
    digestsSummary.visible === 1 ? "route-summary-digest visible" : "route-summary-digests visible";
  const parkedLabel = digestsSummary.parked === 1 ? "parked summary-digest" : "parked summary-digests";

  return {
    summaryLabel: "Synthetic handoff route-summary-digests",
    summaryValue: "Preview only",
    summaryNote: `${digestsSummary.visible} ${visibleLabel}; ${digestsSummary.open} open item; ${digestsSummary.parked} ${parkedLabel}; ${digestsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-digests preview - uses synthetic handoff-route-summary-digests proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: digests.map((item) => ({
      label: item.routeSummaryDigestArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-digest"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-digest"
            : "Parked route-summary-digest",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummarySnapshot(): ExecutiveReportCaseProofHandoffRouteSummarySnapshot {
  const snapshots = getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots();
  const snapshotsSummary = summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots(snapshots);
  const visibleLabel =
    snapshotsSummary.visible === 1 ? "route-summary-snapshot visible" : "route-summary-snapshots visible";
  const parkedLabel = snapshotsSummary.parked === 1 ? "parked summary-snapshot" : "parked summary-snapshots";

  return {
    summaryLabel: "Synthetic handoff route-summary-snapshots",
    summaryValue: "Preview only",
    summaryNote: `${snapshotsSummary.visible} ${visibleLabel}; ${snapshotsSummary.open} open item; ${snapshotsSummary.parked} ${parkedLabel}; ${snapshotsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-snapshots preview - uses synthetic handoff-route-summary-snapshots proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: snapshots.map((item) => ({
      label: item.routeSummarySnapshotArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-snapshot"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-snapshot"
            : "Parked route-summary-snapshot",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryOverview(): ExecutiveReportCaseProofHandoffRouteSummaryOverview {
  const overviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews();
  const overviewsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews(overviews);
  const visibleLabel =
    overviewsSummary.visible === 1 ? "route-summary-overview visible" : "route-summary-overviews visible";
  const parkedLabel = overviewsSummary.parked === 1 ? "parked summary-overview" : "parked summary-overviews";

  return {
    summaryLabel: "Synthetic handoff route-summary-overviews",
    summaryValue: "Preview only",
    summaryNote: `${overviewsSummary.visible} ${visibleLabel}; ${overviewsSummary.open} open item; ${overviewsSummary.parked} ${parkedLabel}; ${overviewsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-overviews preview - uses synthetic handoff-route-summary-overviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: overviews.map((item) => ({
      label: item.routeSummaryOverviewArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-overview"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-overview"
            : "Parked route-summary-overview",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryState(): ExecutiveReportCaseProofHandoffRouteSummaryState {
  const states = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates();
  const statesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryStates(states);
  const visibleLabel =
    statesSummary.visible === 1 ? "route-summary-state visible" : "route-summary-states visible";
  const parkedLabel = statesSummary.parked === 1 ? "parked summary-state" : "parked summary-states";

  return {
    summaryLabel: "Synthetic handoff route-summary-states",
    summaryValue: "Preview only",
    summaryNote: `${statesSummary.visible} ${visibleLabel}; ${statesSummary.open} open item; ${statesSummary.parked} ${parkedLabel}; ${statesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-states preview - uses synthetic handoff-route-summary-states proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: states.map((item) => ({
      label: item.routeSummaryStateArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-state"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-state"
            : "Parked route-summary-state",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryQueue(): ExecutiveReportCaseProofHandoffRouteSummaryQueue {
  const queues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues();
  const queuesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryQueues(queues);
  const visibleLabel =
    queuesSummary.visible === 1 ? "route-summary-queue visible" : "route-summary-queues visible";
  const parkedLabel = queuesSummary.parked === 1 ? "parked summary-queue" : "parked summary-queues";

  return {
    summaryLabel: "Synthetic handoff route-summary-queues",
    summaryValue: "Preview only",
    summaryNote: `${queuesSummary.visible} ${visibleLabel}; ${queuesSummary.open} open item; ${queuesSummary.parked} ${parkedLabel}; ${queuesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-queues preview - uses synthetic handoff-route-summary-queues proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: queues.map((item) => ({
      label: item.routeSummaryQueueArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-queue"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-queue"
            : "Parked route-summary-queue",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryBoard(): ExecutiveReportCaseProofHandoffRouteSummaryBoard {
  const boards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards();
  const boardsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryBoards(boards);
  const visibleLabel =
    boardsSummary.visible === 1 ? "route-summary-board visible" : "route-summary-boards visible";
  const parkedLabel = boardsSummary.parked === 1 ? "parked summary-board" : "parked summary-boards";

  return {
    summaryLabel: "Synthetic handoff route-summary-boards",
    summaryValue: "Preview only",
    summaryNote: `${boardsSummary.visible} ${visibleLabel}; ${boardsSummary.open} open item; ${boardsSummary.parked} ${parkedLabel}; ${boardsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-boards preview - uses synthetic handoff-route-summary-boards proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: boards.map((item) => ({
      label: item.routeSummaryBoardArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-board"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-board"
            : "Parked route-summary-board",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryGrid(): ExecutiveReportCaseProofHandoffRouteSummaryGrid {
  const grids = getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids();
  const gridsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryGrids(grids);
  const visibleLabel =
    gridsSummary.visible === 1 ? "route-summary-grid visible" : "route-summary-grids visible";
  const parkedLabel = gridsSummary.parked === 1 ? "parked summary-grid" : "parked summary-grids";

  return {
    summaryLabel: "Synthetic handoff route-summary-grids",
    summaryValue: "Preview only",
    summaryNote: `${gridsSummary.visible} ${visibleLabel}; ${gridsSummary.open} open item; ${gridsSummary.parked} ${parkedLabel}; ${gridsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-grids preview - uses synthetic handoff-route-summary-grids proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: grids.map((item) => ({
      label: item.routeSummaryGridArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-grid"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-grid"
            : "Parked route-summary-grid",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryPanel(): ExecutiveReportCaseProofHandoffRouteSummaryPanel {
  const panels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels();
  const panelsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryPanels(panels);
  const visibleLabel =
    panelsSummary.visible === 1 ? "route-summary-panel visible" : "route-summary-panels visible";
  const parkedLabel = panelsSummary.parked === 1 ? "parked summary-panel" : "parked summary-panels";

  return {
    summaryLabel: "Synthetic handoff route-summary-panels",
    summaryValue: "Preview only",
    summaryNote: `${panelsSummary.visible} ${visibleLabel}; ${panelsSummary.open} open item; ${panelsSummary.parked} ${parkedLabel}; ${panelsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-panels preview - uses synthetic handoff-route-summary-panels proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: panels.map((item) => ({
      label: item.routeSummaryPanelArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-panel"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-panel"
            : "Parked route-summary-panel",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryLayout(): ExecutiveReportCaseProofHandoffRouteSummaryLayout {
  const layouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts();
  const layoutsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts(layouts);
  const visibleLabel =
    layoutsSummary.visible === 1 ? "route-summary-layout visible" : "route-summary-layouts visible";
  const parkedLabel = layoutsSummary.parked === 1 ? "parked summary-layout" : "parked summary-layouts";

  return {
    summaryLabel: "Synthetic handoff route-summary-layouts",
    summaryValue: "Preview only",
    summaryNote: `${layoutsSummary.visible} ${visibleLabel}; ${layoutsSummary.open} open item; ${layoutsSummary.parked} ${parkedLabel}; ${layoutsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-layouts preview - uses synthetic handoff-route-summary-layouts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: layouts.map((item) => ({
      label: item.routeSummaryLayoutArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-layout"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-layout"
            : "Parked route-summary-layout",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryStack(): ExecutiveReportCaseProofHandoffRouteSummaryStack {
  const stacks = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks();
  const stacksSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryStacks(stacks);
  const visibleLabel =
    stacksSummary.visible === 1 ? "route-summary-stack visible" : "route-summary-stacks visible";
  const parkedLabel = stacksSummary.parked === 1 ? "parked summary-stack" : "parked summary-stacks";

  return {
    summaryLabel: "Synthetic handoff route-summary-stacks",
    summaryValue: "Preview only",
    summaryNote: `${stacksSummary.visible} ${visibleLabel}; ${stacksSummary.open} open item; ${stacksSummary.parked} ${parkedLabel}; ${stacksSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-stacks preview - uses synthetic handoff-route-summary-stacks proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: stacks.map((item) => ({
      label: item.routeSummaryStackArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-stack"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-stack"
            : "Parked route-summary-stack",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryList(): ExecutiveReportCaseProofHandoffRouteSummaryList {
  const lists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists();
  const listsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryLists(lists);
  const visibleLabel =
    listsSummary.visible === 1 ? "route-summary-list visible" : "route-summary-lists visible";
  const parkedLabel = listsSummary.parked === 1 ? "parked summary-list" : "parked summary-lists";

  return {
    summaryLabel: "Synthetic handoff route-summary-lists",
    summaryValue: "Preview only",
    summaryNote: `${listsSummary.visible} ${visibleLabel}; ${listsSummary.open} open item; ${listsSummary.parked} ${parkedLabel}; ${listsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-lists preview - uses synthetic handoff-route-summary-lists proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: lists.map((item) => ({
      label: item.routeSummaryListArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-list"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-list"
            : "Parked route-summary-list",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryTable(): ExecutiveReportCaseProofHandoffRouteSummaryTable {
  const tables = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables();
  const tablesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryTables(tables);
  const visibleLabel =
    tablesSummary.visible === 1 ? "route-summary-table visible" : "route-summary-tables visible";
  const parkedLabel = tablesSummary.parked === 1 ? "parked summary-table" : "parked summary-tables";

  return {
    summaryLabel: "Synthetic handoff route-summary-tables",
    summaryValue: "Preview only",
    summaryNote: `${tablesSummary.visible} ${visibleLabel}; ${tablesSummary.open} open item; ${tablesSummary.parked} ${parkedLabel}; ${tablesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-tables preview - uses synthetic handoff-route-summary-tables proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: tables.map((item) => ({
      label: item.routeSummaryTableArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-table"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-table"
            : "Parked route-summary-table",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryRow(): ExecutiveReportCaseProofHandoffRouteSummaryRow {
  const rows = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows();
  const rowsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryRows(rows);
  const visibleLabel =
    rowsSummary.visible === 1 ? "route-summary-row visible" : "route-summary-rows visible";
  const parkedLabel = rowsSummary.parked === 1 ? "parked summary-row" : "parked summary-rows";

  return {
    summaryLabel: "Synthetic handoff route-summary-rows",
    summaryValue: "Preview only",
    summaryNote: `${rowsSummary.visible} ${visibleLabel}; ${rowsSummary.open} open item; ${rowsSummary.parked} ${parkedLabel}; ${rowsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-rows preview - uses synthetic handoff-route-summary-rows proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: rows.map((item) => ({
      label: item.routeSummaryRowArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-row"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-row"
            : "Parked route-summary-row",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryColumn(): ExecutiveReportCaseProofHandoffRouteSummaryColumn {
  const columns = getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns();
  const columnsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryColumns(columns);
  const visibleLabel =
    columnsSummary.visible === 1 ? "route-summary-column visible" : "route-summary-columns visible";
  const parkedLabel = columnsSummary.parked === 1 ? "parked summary-column" : "parked summary-columns";

  return {
    summaryLabel: "Synthetic handoff route-summary-columns",
    summaryValue: "Preview only",
    summaryNote: `${columnsSummary.visible} ${visibleLabel}; ${columnsSummary.open} open item; ${columnsSummary.parked} ${parkedLabel}; ${columnsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-columns preview - uses synthetic handoff-route-summary-columns proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: columns.map((item) => ({
      label: item.routeSummaryColumnArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-column"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-column"
            : "Parked route-summary-column",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryCell(): ExecutiveReportCaseProofHandoffRouteSummaryCell {
  const cells = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells();
  const cellsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryCells(cells);
  const visibleLabel =
    cellsSummary.visible === 1 ? "route-summary-cell visible" : "route-summary-cells visible";
  const parkedLabel = cellsSummary.parked === 1 ? "parked summary-cell" : "parked summary-cells";

  return {
    summaryLabel: "Synthetic handoff route-summary-cells",
    summaryValue: "Preview only",
    summaryNote: `${cellsSummary.visible} ${visibleLabel}; ${cellsSummary.open} open item; ${cellsSummary.parked} ${parkedLabel}; ${cellsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-cells preview - uses synthetic handoff-route-summary-cells proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: cells.map((item) => ({
      label: item.routeSummaryCellArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-cell"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-cell"
            : "Parked route-summary-cell",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryField(): ExecutiveReportCaseProofHandoffRouteSummaryField {
  const fields = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields();
  const fieldsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryFields(fields);
  const visibleLabel =
    fieldsSummary.visible === 1 ? "route-summary-field visible" : "route-summary-fields visible";
  const parkedLabel = fieldsSummary.parked === 1 ? "parked summary-field" : "parked summary-fields";

  return {
    summaryLabel: "Synthetic handoff route-summary-fields",
    summaryValue: "Preview only",
    summaryNote: `${fieldsSummary.visible} ${visibleLabel}; ${fieldsSummary.open} open item; ${fieldsSummary.parked} ${parkedLabel}; ${fieldsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-fields preview - uses synthetic handoff-route-summary-fields proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: fields.map((item) => ({
      label: item.routeSummaryFieldArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-field"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-field"
            : "Parked route-summary-field",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryValue(): ExecutiveReportCaseProofHandoffRouteSummaryValue {
  const values = getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues();
  const valuesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryValues(values);
  const visibleLabel =
    valuesSummary.visible === 1 ? "route-summary-value visible" : "route-summary-values visible";
  const parkedLabel = valuesSummary.parked === 1 ? "parked summary-value" : "parked summary-values";

  return {
    summaryLabel: "Synthetic handoff route-summary-values",
    summaryValue: "Preview only",
    summaryNote: `${valuesSummary.visible} ${visibleLabel}; ${valuesSummary.open} open item; ${valuesSummary.parked} ${parkedLabel}; ${valuesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-values preview - uses synthetic handoff-route-summary-values proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: values.map((item) => ({
      label: item.routeSummaryValueArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-value"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-value"
            : "Parked route-summary-value",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryMetric(): ExecutiveReportCaseProofHandoffRouteSummaryMetric {
  const metrics = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics();
  const metricsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics(metrics);
  const visibleLabel =
    metricsSummary.visible === 1 ? "route-summary-metric visible" : "route-summary-metrics visible";
  const parkedLabel = metricsSummary.parked === 1 ? "parked summary-metric" : "parked summary-metrics";

  return {
    summaryLabel: "Synthetic handoff route-summary-metrics",
    summaryValue: "Preview only",
    summaryNote: `${metricsSummary.visible} ${visibleLabel}; ${metricsSummary.open} open item; ${metricsSummary.parked} ${parkedLabel}; ${metricsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-metrics preview - uses synthetic handoff-route-summary-metrics proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: metrics.map((item) => ({
      label: item.routeSummaryMetricArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-metric"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-metric"
            : "Parked route-summary-metric",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryIndicator(): ExecutiveReportCaseProofHandoffRouteSummaryIndicator {
  const indicators = getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators();
  const indicatorsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators(indicators);
  const visibleLabel =
    indicatorsSummary.visible === 1 ? "route-summary-indicator visible" : "route-summary-indicators visible";
  const parkedLabel = indicatorsSummary.parked === 1 ? "parked summary-indicator" : "parked summary-indicators";

  return {
    summaryLabel: "Synthetic handoff route-summary-indicators",
    summaryValue: "Preview only",
    summaryNote: `${indicatorsSummary.visible} ${visibleLabel}; ${indicatorsSummary.open} open item; ${indicatorsSummary.parked} ${parkedLabel}; ${indicatorsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-indicators preview - uses synthetic handoff-route-summary-indicators proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: indicators.map((item) => ({
      label: item.routeSummaryIndicatorArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-indicator"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-indicator"
            : "Parked route-summary-indicator",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummarySignal(): ExecutiveReportCaseProofHandoffRouteSummarySignal {
  const signals = getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals();
  const signalsSummary = summarizeCaseProofDemoPacketHandoffRouteSummarySignals(signals);
  const visibleLabel =
    signalsSummary.visible === 1 ? "route-summary-signal visible" : "route-summary-signals visible";
  const parkedLabel = signalsSummary.parked === 1 ? "parked summary-signal" : "parked summary-signals";

  return {
    summaryLabel: "Synthetic handoff route-summary-signals",
    summaryValue: "Preview only",
    summaryNote: `${signalsSummary.visible} ${visibleLabel}; ${signalsSummary.open} open item; ${signalsSummary.parked} ${parkedLabel}; ${signalsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-signals preview - uses synthetic handoff-route-summary-signals proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: signals.map((item) => ({
      label: item.routeSummarySignalArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-signal"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-signal"
            : "Parked route-summary-signal",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryMarker(): ExecutiveReportCaseProofHandoffRouteSummaryMarker {
  const markers = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers();
  const markersSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers(markers);
  const visibleLabel =
    markersSummary.visible === 1 ? "route-summary-marker visible" : "route-summary-markers visible";
  const parkedLabel = markersSummary.parked === 1 ? "parked summary-marker" : "parked summary-markers";

  return {
    summaryLabel: "Synthetic handoff route-summary-markers",
    summaryValue: "Preview only",
    summaryNote: `${markersSummary.visible} ${visibleLabel}; ${markersSummary.open} open item; ${markersSummary.parked} ${parkedLabel}; ${markersSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-markers preview - uses synthetic handoff-route-summary-markers proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: markers.map((item) => ({
      label: item.routeSummaryMarkerArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-marker"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-marker"
            : "Parked route-summary-marker",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryBadge(): ExecutiveReportCaseProofHandoffRouteSummaryBadge {
  const badges = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges();
  const badgesSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryBadges(badges);
  const visibleLabel =
    badgesSummary.visible === 1 ? "route-summary-badge visible" : "route-summary-badges visible";
  const parkedLabel = badgesSummary.parked === 1 ? "parked summary-badge" : "parked summary-badges";

  return {
    summaryLabel: "Synthetic handoff route-summary-badges",
    summaryValue: "Preview only",
    summaryNote: `${badgesSummary.visible} ${visibleLabel}; ${badgesSummary.open} open item; ${badgesSummary.parked} ${parkedLabel}; ${badgesSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-badges preview - uses synthetic handoff-route-summary-badges proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: badges.map((item) => ({
      label: item.routeSummaryBadgeArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-badge"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-badge"
            : "Parked route-summary-badge",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryChip(): ExecutiveReportCaseProofHandoffRouteSummaryChip {
  const chips = getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips();
  const chipsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryChips(chips);
  const visibleLabel =
    chipsSummary.visible === 1 ? "route-summary-chip visible" : "route-summary-chips visible";
  const parkedLabel = chipsSummary.parked === 1 ? "parked summary-chip" : "parked summary-chips";

  return {
    summaryLabel: "Synthetic handoff route-summary-chips",
    summaryValue: "Preview only",
    summaryNote: `${chipsSummary.visible} ${visibleLabel}; ${chipsSummary.open} open item; ${chipsSummary.parked} ${parkedLabel}; ${chipsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-chips preview - uses synthetic handoff-route-summary-chips proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: chips.map((item) => ({
      label: item.routeSummaryChipArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-chip"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-chip"
            : "Parked route-summary-chip",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryToken(): ExecutiveReportCaseProofHandoffRouteSummaryToken {
  const tokens = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens();
  const tokensSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryTokens(tokens);
  const visibleLabel =
    tokensSummary.visible === 1 ? "route-summary-token visible" : "route-summary-tokens visible";
  const parkedLabel = tokensSummary.parked === 1 ? "parked summary-token" : "parked summary-tokens";

  return {
    summaryLabel: "Synthetic handoff route-summary-tokens",
    summaryValue: "Preview only",
    summaryNote: `${tokensSummary.visible} ${visibleLabel}; ${tokensSummary.open} open item; ${tokensSummary.parked} ${parkedLabel}; ${tokensSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-tokens preview - uses synthetic handoff-route-summary-tokens proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: tokens.map((item) => ({
      label: item.routeSummaryTokenArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-token"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-token"
            : "Parked route-summary-token",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryTag(): ExecutiveReportCaseProofHandoffRouteSummaryTag {
  const tags = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags();
  const tagsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryTags(tags);
  const visibleLabel =
    tagsSummary.visible === 1 ? "route-summary-tag visible" : "route-summary-tags visible";
  const parkedLabel = tagsSummary.parked === 1 ? "parked summary-tag" : "parked summary-tags";

  return {
    summaryLabel: "Synthetic handoff route-summary-tags",
    summaryValue: "Preview only",
    summaryNote: `${tagsSummary.visible} ${visibleLabel}; ${tagsSummary.open} open item; ${tagsSummary.parked} ${parkedLabel}; ${tagsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-tags preview - uses synthetic handoff-route-summary-tags proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: tags.map((item) => ({
      label: item.routeSummaryTagArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-tag"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-tag"
            : "Parked route-summary-tag",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryLabel(): ExecutiveReportCaseProofHandoffRouteSummaryLabel {
  const labels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels();
  const labelsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryLabels(labels);
  const visibleLabel =
    labelsSummary.visible === 1 ? "route-summary-label visible" : "route-summary-labels visible";
  const parkedLabel = labelsSummary.parked === 1 ? "parked summary-label" : "parked summary-labels";

  return {
    summaryLabel: "Synthetic handoff route-summary-labels",
    summaryValue: "Preview only",
    summaryNote: `${labelsSummary.visible} ${visibleLabel}; ${labelsSummary.open} open item; ${labelsSummary.parked} ${parkedLabel}; ${labelsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-labels preview - uses synthetic handoff-route-summary-labels proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: labels.map((item) => ({
      label: item.routeSummaryLabelArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-label"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-label"
            : "Parked route-summary-label",
      note: item.detail,
      tone: item.tone
    }))
  };
}

function buildCaseProofHandoffRouteSummaryPill(): ExecutiveReportCaseProofHandoffRouteSummaryPill {
  const pills = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills();
  const pillsSummary = summarizeCaseProofDemoPacketHandoffRouteSummaryPills(pills);
  const visibleLabel =
    pillsSummary.visible === 1 ? "route-summary-pill visible" : "route-summary-pills visible";
  const parkedLabel = pillsSummary.parked === 1 ? "parked summary-pill" : "parked summary-pills";

  return {
    summaryLabel: "Synthetic handoff route-summary-pills",
    summaryValue: "Preview only",
    summaryNote: `${pillsSummary.visible} ${visibleLabel}; ${pillsSummary.open} open item; ${pillsSummary.parked} ${parkedLabel}; ${pillsSummary.outsideDemo} outside demo.`,
    safetyNote:
      "Report-only handoff route-summary-pills preview - uses synthetic handoff-route-summary-pills proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior.",
    rows: pills.map((item) => ({
      label: item.routeSummaryPillArea,
      value: item.statusLabel,
      statusLabel:
        item.tone === "good"
          ? "Ready route-summary-pill"
          : item.tone === "warn" || item.tone === "danger"
            ? "Review route-summary-pill"
            : "Parked route-summary-pill",
      note: item.detail,
      tone: item.tone
    }))
  };
}

export function buildExecutiveReport(
  cases: CDLCaseSyncEnvelope[],
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null,
  turnaroundSettings: CdlTurnaroundRuleSettings,
  options: ExecutiveReportOptions
): ExecutiveReport {
  const range = periodRange(options.period, options.asOfDate);
  const activeRows = cases.filter((item) => item.sync.deletedAt === null);
  const createdRows = activeRows.filter((item) => isInRange(item.record.caseDate, range));
  const receivedRows = activeRows.filter((item) => isInRange(item.record.receivedFromCdlAt, range));
  const completedRows = activeRows.filter((item) => item.record.status === "completed" && isInRange(returnedAt(item), range));
  const openRows = activeRows.filter((item) => isOpenCdlCase(item) && isOnOrBefore(item.record.caseDate, range.end));
  const overdueRows = openRows.filter((item) => isOverdueAtCdl(item, range.end, turnaroundSettings));
  const reviewRows = openRows.filter(hasCdlQualityIssues);
  const returnSamples = activeRows.filter((item) => isInRange(returnedAt(item), range) && parseDate(item.record.requestedReturnDate));
  const onTimeRows = returnSamples.filter((item) => {
    const returned = parseDate(returnedAt(item));
    const requested = parseDate(item.record.requestedReturnDate);
    return Boolean(returned && requested && startOfLocalDay(returned).getTime() <= startOfLocalDay(requested).getTime());
  });
  const lateRows = returnSamples.filter((item) => !onTimeRows.some((onTime) => onTime.record.id === item.record.id));
  const turnaroundValues = completedRows
    .map(observedTurnaroundForCase)
    .filter((value): value is number => value !== null);
  const averageTurnaround = average(turnaroundValues);
  const digitalRows = createdRows.filter((item) => item.record.digitalCase === true);
  const completionRate = percent(completedRows.length, createdRows.length);
  const onTimeRate = percent(onTimeRows.length, returnSamples.length);
  const digitalRate = percent(digitalRows.length, createdRows.length);
  const labOpen = iphoneDashboardSnapshot?.counts.inHouseLab ?? null;
  const labOverdue = iphoneDashboardSnapshot?.counts.overdueLab ?? null;

  const metrics: ExecutiveReportMetric[] = [
    {
      label: "Created",
      value: String(createdRows.length),
      note: `${periodTitle(options.period)} CDL rows`,
      source: "synced_cdl_rows"
    },
    {
      label: "Completed",
      value: String(completedRows.length),
      note: "Returned or closed in period",
      source: "synced_cdl_rows",
      tone: completedRows.length ? "good" : "default"
    },
    {
      label: "Completion Rate",
      value: completionRate,
      note: "Completed / created in period",
      source: "synced_cdl_rows",
      tone: completionRate === "--" ? "default" : "good"
    },
    {
      label: "Open Backlog",
      value: String(openRows.length),
      note: "Current open synced rows",
      source: "synced_cdl_rows",
      tone: openRows.length ? "warn" : "good"
    },
    {
      label: "Overdue Work",
      value: String(overdueRows.length),
      note: "Past configured CDL rule",
      source: "synced_cdl_rows",
      tone: overdueRows.length ? "danger" : "good"
    },
    {
      label: "Review Load",
      value: String(reviewRows.length),
      note: "Quality-review rows",
      source: "synced_cdl_rows",
      tone: reviewRows.length ? "warn" : "good"
    },
    {
      label: "On-Time Returns",
      value: onTimeRate,
      note: `${onTimeRows.length} on time, ${lateRows.length} late`,
      source: "synced_cdl_rows",
      tone: lateRows.length ? "warn" : returnSamples.length ? "good" : "default"
    },
    {
      label: "Avg Turnaround",
      value: averageLabel(averageTurnaround),
      note: `${turnaroundValues.length} completed sample ${turnaroundValues.length === 1 ? "row" : "rows"}`,
      source: "synced_cdl_rows"
    },
    {
      label: "Digital Mix",
      value: digitalRate,
      note: `${digitalRows.length} digital period ${digitalRows.length === 1 ? "row" : "rows"}`,
      source: "synced_cdl_rows"
    },
    {
      label: "In-House Lab",
      value: labOpen === null ? "--" : String(labOpen),
      note: labOverdue === null ? "No iPhone snapshot" : `${labOverdue} overdue snapshot ${labOverdue === 1 ? "row" : "rows"}`,
      source: "iphone_snapshot",
      tone: labOverdue ? "danger" : labOpen ? "warn" : "default"
    }
  ];

  const cdlSummary: ExecutiveReportSummaryRow[] = [
    { label: "Received From CDL", value: String(receivedRows.length), note: "Synced returned rows in period" },
    { label: "Late Returns", value: String(lateRows.length), note: "Returned after requested return target" },
    { label: "Average Turnaround", value: averageLabel(averageTurnaround), note: "Business days from sent to returned" },
    { label: "Current At-Risk Rows", value: String(overdueRows.length + reviewRows.length), note: "Overdue plus review load" }
  ];
  const labSummary: ExecutiveReportSummaryRow[] = [
    {
      label: "Open Lab Work",
      value: labOpen === null ? "--" : String(labOpen),
      note: "Latest iPhone dashboard snapshot only"
    },
    {
      label: "Overdue Lab Work",
      value: labOverdue === null ? "--" : String(labOverdue),
      note: "Snapshot count; no row-level web history yet"
    }
  ];
  const caseProofStatus = buildCaseProofStatus();
  const caseProofPracticeScorecard = buildCaseProofPracticeScorecard();
  const caseProofMissingItemTrend = buildCaseProofMissingItemTrend();
  const caseProofLabOwnerReadinessScorecard = buildCaseProofLabOwnerReadinessScorecard();
  const caseProofRemakeReworkReadiness = buildCaseProofRemakeReworkReadiness();
  const caseProofOfficeReadiness = buildCaseProofOfficeReadiness();
  const caseProofNextSetupActions = buildCaseProofNextSetupActions();
  const caseProofHandoffBoundary = buildCaseProofHandoffBoundary();
  const caseProofHandoffGuardrails = buildCaseProofHandoffGuardrails();
  const caseProofHandoffBlockers = buildCaseProofHandoffBlockers();
  const caseProofHandoffDependencies = buildCaseProofHandoffDependencies();
  const caseProofHandoffReviewState = buildCaseProofHandoffReviewState();
  const caseProofHandoffExceptions = buildCaseProofHandoffExceptions();
  const caseProofHandoffCompletion = buildCaseProofHandoffCompletion();
  const caseProofHandoffOutcome = buildCaseProofHandoffOutcome();
  const caseProofHandoffReadinessToRoute = buildCaseProofHandoffReadinessToRoute();
  const caseProofHandoffRouteBlocker = buildCaseProofHandoffRouteBlocker();
  const caseProofHandoffRouteChoice = buildCaseProofHandoffRouteChoice();
  const caseProofHandoffRouteReview = buildCaseProofHandoffRouteReview();
  const caseProofHandoffRouteConfirmation = buildCaseProofHandoffRouteConfirmation();
  const caseProofHandoffRouteReadinessReview = buildCaseProofHandoffRouteReadinessReview();
  const caseProofHandoffRoutePreflight = buildCaseProofHandoffRoutePreflight();
  const caseProofHandoffRouteFinalCheck = buildCaseProofHandoffRouteFinalCheck();
  const caseProofHandoffRouteSummaryCard = buildCaseProofHandoffRouteSummaryCard();
  const caseProofHandoffRouteSummaryDetail = buildCaseProofHandoffRouteSummaryDetail();
  const caseProofHandoffRouteSummaryNote = buildCaseProofHandoffRouteSummaryNote();
  const caseProofHandoffRouteSummaryStatus = buildCaseProofHandoffRouteSummaryStatus();
  const caseProofHandoffRouteSummaryVerdict = buildCaseProofHandoffRouteSummaryVerdict();
  const caseProofHandoffRouteSummaryDecision = buildCaseProofHandoffRouteSummaryDecision();
  const caseProofHandoffRouteSummaryStaffReview = buildCaseProofHandoffRouteSummaryStaffReview();
  const caseProofHandoffRouteSummaryFollowUp = buildCaseProofHandoffRouteSummaryFollowUp();
  const caseProofHandoffRouteSummaryWatchlist = buildCaseProofHandoffRouteSummaryWatchlist();
  const caseProofHandoffRouteSummaryAttention = buildCaseProofHandoffRouteSummaryAttention();
  const caseProofHandoffRouteSummaryEscalation = buildCaseProofHandoffRouteSummaryEscalation();
  const caseProofHandoffRouteSummaryResolution = buildCaseProofHandoffRouteSummaryResolution();
  const caseProofHandoffRouteSummaryClosure = buildCaseProofHandoffRouteSummaryClosure();
  const caseProofHandoffRouteSummaryRecap = buildCaseProofHandoffRouteSummaryRecap();
  const caseProofHandoffRouteSummaryReadout = buildCaseProofHandoffRouteSummaryReadout();
  const caseProofHandoffRouteSummaryBrief = buildCaseProofHandoffRouteSummaryBrief();
  const caseProofHandoffRouteSummaryDigest = buildCaseProofHandoffRouteSummaryDigest();
  const caseProofHandoffRouteSummarySnapshot = buildCaseProofHandoffRouteSummarySnapshot();
  const caseProofHandoffRouteSummaryOverview = buildCaseProofHandoffRouteSummaryOverview();
  const caseProofHandoffRouteSummaryState = buildCaseProofHandoffRouteSummaryState();
  const caseProofHandoffRouteSummaryQueue = buildCaseProofHandoffRouteSummaryQueue();
  const caseProofHandoffRouteSummaryBoard = buildCaseProofHandoffRouteSummaryBoard();
  const caseProofHandoffRouteSummaryGrid = buildCaseProofHandoffRouteSummaryGrid();
  const caseProofHandoffRouteSummaryPanel = buildCaseProofHandoffRouteSummaryPanel();
  const caseProofHandoffRouteSummaryLayout = buildCaseProofHandoffRouteSummaryLayout();
  const caseProofHandoffRouteSummaryStack = buildCaseProofHandoffRouteSummaryStack();
  const caseProofHandoffRouteSummaryList = buildCaseProofHandoffRouteSummaryList();
  const caseProofHandoffRouteSummaryTable = buildCaseProofHandoffRouteSummaryTable();
  const caseProofHandoffRouteSummaryRow = buildCaseProofHandoffRouteSummaryRow();
  const caseProofHandoffRouteSummaryColumn = buildCaseProofHandoffRouteSummaryColumn();
  const caseProofHandoffRouteSummaryCell = buildCaseProofHandoffRouteSummaryCell();
  const caseProofHandoffRouteSummaryField = buildCaseProofHandoffRouteSummaryField();
  const caseProofHandoffRouteSummaryValue = buildCaseProofHandoffRouteSummaryValue();
  const caseProofHandoffRouteSummaryMetric = buildCaseProofHandoffRouteSummaryMetric();
  const caseProofHandoffRouteSummaryIndicator = buildCaseProofHandoffRouteSummaryIndicator();
  const caseProofHandoffRouteSummarySignal = buildCaseProofHandoffRouteSummarySignal();
  const caseProofHandoffRouteSummaryMarker = buildCaseProofHandoffRouteSummaryMarker();
  const caseProofHandoffRouteSummaryBadge = buildCaseProofHandoffRouteSummaryBadge();
  const caseProofHandoffRouteSummaryChip = buildCaseProofHandoffRouteSummaryChip();
  const caseProofHandoffRouteSummaryToken = buildCaseProofHandoffRouteSummaryToken();
  const caseProofHandoffRouteSummaryTag = buildCaseProofHandoffRouteSummaryTag();
  const caseProofHandoffRouteSummaryLabel = buildCaseProofHandoffRouteSummaryLabel();
  const caseProofHandoffRouteSummaryPill = buildCaseProofHandoffRouteSummaryPill();
  const providerRows = providerWorkload(openRows, overdueRows);
  const caseTypeRows = topCaseTypeMix(createdRows);
  const actions = actionList({ overdueCount: overdueRows.length, reviewCount: reviewRows.length, onTimeRate, snapshot: iphoneDashboardSnapshot });
  const periodLabel = `${periodTitle(options.period)} ending ${toDateLabel(range.end)}`;
  const lines = [
    `CCM Executive Report - ${periodLabel}`,
    `Period: ${toDateLabel(range.start)} through ${toDateLabel(range.end)}`,
    "",
    "Source Labels",
    `- CDL metrics: synced CDL rows (${activeRows.length} active rows)`,
    `- Lab metrics: ${iphoneDashboardSnapshot ? "latest iPhone dashboard snapshot" : "no iPhone dashboard snapshot available"}`,
    "",
    "Leadership Metrics",
    ...metrics.map((metric) => `- ${metric.label}: ${metric.value} (${metric.note}; ${sourceLabel(metric.source)})`),
    "",
    "Recommended Actions",
    ...actions.map((action) => `- ${action}`),
    "",
    "Provider Workload",
    ...(providerRows.length
      ? providerRows.map((row) => `- ${row.providerName}: ${row.open} open, ${row.overdue} overdue, ${row.review} review`)
      : ["- No open provider workload in synced CDL rows."]),
    "",
    "Generated by Clinic Case Manager."
  ];

  return {
    period: options.period,
    periodLabel,
    periodStartLabel: toDateLabel(range.start),
    periodEndLabel: toDateLabel(range.end),
    metrics,
    cdlSummary,
    labSummary,
    caseProofStatus,
    caseProofPracticeScorecard,
    caseProofMissingItemTrend,
    caseProofLabOwnerReadinessScorecard,
    caseProofRemakeReworkReadiness,
    caseProofOfficeReadiness,
    caseProofNextSetupActions,
    caseProofHandoffBoundary,
    caseProofHandoffGuardrails,
    caseProofHandoffBlockers,
    caseProofHandoffDependencies,
    caseProofHandoffReviewState,
    caseProofHandoffExceptions,
    caseProofHandoffCompletion,
    caseProofHandoffOutcome,
    caseProofHandoffReadinessToRoute,
    caseProofHandoffRouteBlocker,
    caseProofHandoffRouteChoice,
    caseProofHandoffRouteReview,
    caseProofHandoffRouteConfirmation,
    caseProofHandoffRouteReadinessReview,
    caseProofHandoffRoutePreflight,
    caseProofHandoffRouteFinalCheck,
    caseProofHandoffRouteSummaryCard,
    caseProofHandoffRouteSummaryDetail,
    caseProofHandoffRouteSummaryNote,
    caseProofHandoffRouteSummaryStatus,
    caseProofHandoffRouteSummaryVerdict,
    caseProofHandoffRouteSummaryDecision,
    caseProofHandoffRouteSummaryStaffReview,
    caseProofHandoffRouteSummaryFollowUp,
    caseProofHandoffRouteSummaryWatchlist,
    caseProofHandoffRouteSummaryAttention,
    caseProofHandoffRouteSummaryEscalation,
    caseProofHandoffRouteSummaryResolution,
    caseProofHandoffRouteSummaryClosure,
    caseProofHandoffRouteSummaryRecap,
    caseProofHandoffRouteSummaryReadout,
    caseProofHandoffRouteSummaryBrief,
    caseProofHandoffRouteSummaryDigest,
    caseProofHandoffRouteSummarySnapshot,
    caseProofHandoffRouteSummaryOverview,
    caseProofHandoffRouteSummaryState,
    caseProofHandoffRouteSummaryQueue,
    caseProofHandoffRouteSummaryBoard,
    caseProofHandoffRouteSummaryGrid,
    caseProofHandoffRouteSummaryPanel,
    caseProofHandoffRouteSummaryLayout,
    caseProofHandoffRouteSummaryStack,
    caseProofHandoffRouteSummaryList,
    caseProofHandoffRouteSummaryTable,
    caseProofHandoffRouteSummaryRow,
    caseProofHandoffRouteSummaryColumn,
    caseProofHandoffRouteSummaryCell,
    caseProofHandoffRouteSummaryField,
    caseProofHandoffRouteSummaryValue,
    caseProofHandoffRouteSummaryMetric,
    caseProofHandoffRouteSummaryIndicator,
    caseProofHandoffRouteSummarySignal,
    caseProofHandoffRouteSummaryMarker,
    caseProofHandoffRouteSummaryBadge,
    caseProofHandoffRouteSummaryChip,
    caseProofHandoffRouteSummaryToken,
    caseProofHandoffRouteSummaryTag,
    caseProofHandoffRouteSummaryLabel,
    caseProofHandoffRouteSummaryPill,
    caseTypeMix: caseTypeRows,
    providerWorkload: providerRows,
    actions,
    textBody: lines.join("\n")
  };
}
