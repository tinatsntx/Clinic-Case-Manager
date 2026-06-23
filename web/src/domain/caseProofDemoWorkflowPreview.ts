export type CaseProofDemoWorkflowTone = "neutral" | "good" | "warn" | "danger";

export interface CaseProofDemoWorkflowStep {
  key: string;
  label: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoWorkflowChecklistItem {
  key: string;
  requirement: string;
  statusLabel: string;
  ownerLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketDetailItem {
  key: string;
  label: string;
  value: string;
  detail: string;
}

export interface CaseProofDemoPacketRequirementRow {
  key: string;
  requirement: string;
  statusLabel: string;
  sourceLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketNextStep {
  key: string;
  item: string;
  statusLabel: string;
  ownerLabel: string;
  nextStep: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketTimelineItem {
  key: string;
  milestone: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketOverviewItem {
  key: string;
  area: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketReadinessRollupItem {
  key: string;
  checkpoint: string;
  readinessLabel: string;
  reason: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketReleaseReadinessItem {
  key: string;
  gate: string;
  readinessLabel: string;
  reason: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffBoundaryItem {
  key: string;
  boundary: string;
  statusLabel: string;
  guardrail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffGuardrailItem {
  key: string;
  guardrail: string;
  statusLabel: string;
  evidence: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffBlockerItem {
  key: string;
  blocker: string;
  statusLabel: string;
  reason: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffDependencyItem {
  key: string;
  dependency: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffReviewStateItem {
  key: string;
  reviewArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffExceptionItem {
  key: string;
  exceptionArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffCompletionItem {
  key: string;
  completionArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffOutcomeItem {
  key: string;
  outcomeArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffReadinessToRouteItem {
  key: string;
  readinessArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteBlockerItem {
  key: string;
  blockerArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteChoiceItem {
  key: string;
  choiceArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteReviewItem {
  key: string;
  routeReviewArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteConfirmationItem {
  key: string;
  routeConfirmationArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteReadinessReviewItem {
  key: string;
  routeReadinessReviewArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRoutePreflightItem {
  key: string;
  routePreflightArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteFinalCheckItem {
  key: string;
  routeFinalCheckArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryCardItem {
  key: string;
  routeSummaryCardArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDetailItem {
  key: string;
  routeSummaryDetailArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryNoteItem {
  key: string;
  routeSummaryNoteArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStatusItem {
  key: string;
  routeSummaryStatusArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryVerdictItem {
  key: string;
  routeSummaryVerdictArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDecisionItem {
  key: string;
  routeSummaryDecisionArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStaffReviewItem {
  key: string;
  routeSummaryStaffReviewArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryFollowUpItem {
  key: string;
  routeSummaryFollowUpArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryWatchlistItem {
  key: string;
  routeSummaryWatchlistArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryAttentionItem {
  key: string;
  routeSummaryAttentionArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryEscalationItem {
  key: string;
  routeSummaryEscalationArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryResolutionItem {
  key: string;
  routeSummaryResolutionArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryClosureItem {
  key: string;
  routeSummaryClosureArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryRecapItem {
  key: string;
  routeSummaryRecapArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryReadoutItem {
  key: string;
  routeSummaryReadoutArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBriefItem {
  key: string;
  routeSummaryBriefArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDigestItem {
  key: string;
  routeSummaryDigestArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummarySnapshotItem {
  key: string;
  routeSummarySnapshotArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryOverviewItem {
  key: string;
  routeSummaryOverviewArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStateItem {
  key: string;
  routeSummaryStateArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryQueueItem {
  key: string;
  routeSummaryQueueArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBoardItem {
  key: string;
  routeSummaryBoardArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryGridItem {
  key: string;
  routeSummaryGridArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryPanelItem {
  key: string;
  routeSummaryPanelArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryLayoutItem {
  key: string;
  routeSummaryLayoutArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStackItem {
  key: string;
  routeSummaryStackArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryListItem {
  key: string;
  routeSummaryListArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTableItem {
  key: string;
  routeSummaryTableArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryRowItem {
  key: string;
  routeSummaryRowArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryColumnItem {
  key: string;
  routeSummaryColumnArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryCellItem {
  key: string;
  routeSummaryCellArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryFieldItem {
  key: string;
  routeSummaryFieldArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryValueItem {
  key: string;
  routeSummaryValueArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryMetricItem {
  key: string;
  routeSummaryMetricArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryIndicatorItem {
  key: string;
  routeSummaryIndicatorArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummarySignalItem {
  key: string;
  routeSummarySignalArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryMarkerItem {
  key: string;
  routeSummaryMarkerArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBadgeItem {
  key: string;
  routeSummaryBadgeArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryChipItem {
  key: string;
  routeSummaryChipArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTokenItem {
  key: string;
  routeSummaryTokenArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTagItem {
  key: string;
  routeSummaryTagArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryLabelItem {
  key: string;
  routeSummaryLabelArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoPacketHandoffRouteSummaryPillItem {
  key: string;
  routeSummaryPillArea: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoWorkflowPreview {
  workflowId: string;
  packetLabel: string;
  accountLabel: string;
  labLabel: string;
  routeLabel: string;
  readinessLabel: string;
  readinessTone: CaseProofDemoWorkflowTone;
  synthetic: true;
  steps: CaseProofDemoWorkflowStep[];
}

export interface CaseProofDemoWorkflowSummary {
  total: number;
  ready: number;
  attention: number;
}

export interface CaseProofDemoWorkflowChecklistSummary {
  total: number;
  ready: number;
  attention: number;
  locked: number;
}

export interface CaseProofDemoPacketRequirementSummary {
  total: number;
  ready: number;
  attention: number;
  locked: number;
}

export interface CaseProofDemoPacketNextStepSummary {
  total: number;
  clear: number;
  review: number;
  parked: number;
}

export interface CaseProofDemoPacketTimelineSummary {
  total: number;
  complete: number;
  review: number;
  waiting: number;
}

export interface CaseProofDemoPacketOverviewSummary {
  total: number;
  clear: number;
  review: number;
  waiting: number;
}

export interface CaseProofDemoPacketReadinessRollupSummary {
  total: number;
  ready: number;
  review: number;
  parked: number;
}

export interface CaseProofDemoPacketReleaseReadinessSummary {
  total: number;
  clear: number;
  review: number;
  locked: number;
}

export interface CaseProofDemoPacketHandoffBoundarySummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffGuardrailSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffBlockerSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffDependencySummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffReviewStateSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffExceptionSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffCompletionSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffOutcomeSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffReadinessToRouteSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffRouteBlockerSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffRouteChoiceSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffRouteReviewSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffRouteConfirmationSummary {
  total: number;
  clear: number;
  review: number;
  blocked: number;
}

export interface CaseProofDemoPacketHandoffRouteReadinessReviewSummary {
  total: number;
  ready: number;
  review: number;
  parked: number;
}

export interface CaseProofDemoPacketHandoffRoutePreflightSummary {
  total: number;
  ready: number;
  review: number;
  parked: number;
}

export interface CaseProofDemoPacketHandoffRouteFinalCheckSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryCardSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDetailSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryNoteSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStatusSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryVerdictSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDecisionSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStaffReviewSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryFollowUpSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryWatchlistSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryAttentionSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryEscalationSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryResolutionSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryClosureSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryRecapSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryReadoutSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBriefSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryDigestSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummarySnapshotSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryOverviewSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStateSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryQueueSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBoardSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryGridSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryPanelSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryLayoutSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryStackSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryListSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTableSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryRowSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryColumnSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryCellSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryFieldSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryValueSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryMetricSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryIndicatorSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummarySignalSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryMarkerSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryBadgeSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryChipSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTokenSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryTagSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryLabelSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

export interface CaseProofDemoPacketHandoffRouteSummaryPillSummary {
  total: number;
  visible: number;
  open: number;
  parked: number;
  outsideDemo: number;
}

const syntheticSteps: readonly CaseProofDemoWorkflowStep[] = Object.freeze([
  step("capture", "Clinic capture", "Draft packet", "Synthetic case facts are gathered into a case packet.", "neutral"),
  step("review", "Completeness review", "Needs staff review", "One checklist item is still marked for human review.", "warn"),
  step("route", "Lab route", "Manual packet candidate", "The selected lab can be previewed without starting handoff.", "neutral"),
  step("ready", "Lab readiness", "Blocked before send", "The packet is not sent until review and delivery are explicitly approved.", "warn")
]);

const syntheticChecklist: readonly CaseProofDemoWorkflowChecklistItem[] = Object.freeze([
  checklistItem(
    "packet",
    "Packet foundation",
    "Ready",
    "Office",
    "Synthetic packet metadata is present without case details.",
    "good"
  ),
  checklistItem(
    "requirements",
    "Required items",
    "Needs review",
    "Staff",
    "One synthetic requirement still needs human review.",
    "warn"
  ),
  checklistItem(
    "route",
    "Lab route",
    "Ready",
    "Office",
    "A synthetic lab route is selected for preview only.",
    "good"
  ),
  checklistItem(
    "exchange",
    "Exchange controls",
    "Blocked",
    "System",
    "Sending and lab exchange stay blocked in this demo.",
    "warn"
  ),
  checklistItem(
    "release",
    "Release safety",
    "Locked",
    "System",
    "Release flags and sensitive-data handling remain disabled.",
    "neutral"
  )
]);

const syntheticPacketDetails: readonly CaseProofDemoPacketDetailItem[] = Object.freeze([
  packetDetail(
    "packet-stage",
    "Packet stage",
    "Draft review",
    "The packet is visible for local/dev review only."
  ),
  packetDetail(
    "requirement-set",
    "Requirement set",
    "Demo requirements",
    "The demo includes material choice, return-window preference, and readiness review."
  ),
  packetDetail(
    "lab-path",
    "Lab path",
    "Manual packet preview",
    "The route can be inspected without starting handoff."
  ),
  packetDetail(
    "open-item",
    "Open item",
    "Staff review needed",
    "One synthetic requirement remains intentionally unresolved."
  )
]);

const syntheticPacketRequirements: readonly CaseProofDemoPacketRequirementRow[] = Object.freeze([
  packetRequirement(
    "material-choice",
    "Material choice",
    "Ready",
    "Office",
    "Demo material preference is present for review.",
    "good"
  ),
  packetRequirement(
    "return-window",
    "Return window",
    "Ready",
    "Office",
    "Demo return timing preference is present for review.",
    "good"
  ),
  packetRequirement(
    "review-note",
    "Review note",
    "Needs review",
    "Staff",
    "One synthetic note remains queued for staff review.",
    "warn"
  ),
  packetRequirement(
    "release-check",
    "Release check",
    "Locked",
    "System",
    "Demo release remains locked until review is complete.",
    "neutral"
  )
]);

const syntheticPacketNextSteps: readonly CaseProofDemoPacketNextStep[] = Object.freeze([
  packetNextStep(
    "basics-captured",
    "Basics captured",
    "Clear",
    "Office",
    "Keep demo basics visible.",
    "good"
  ),
  packetNextStep(
    "staff-note",
    "Staff note",
    "Needs review",
    "Staff",
    "Resolve the synthetic review note.",
    "warn"
  ),
  packetNextStep(
    "lab-preview",
    "Lab preview",
    "Parked",
    "System",
    "Keep the route in preview mode.",
    "neutral"
  ),
  packetNextStep(
    "release-lock",
    "Release lock",
    "Parked",
    "System",
    "Wait for the review row to clear.",
    "neutral"
  )
]);

const syntheticPacketTimeline: readonly CaseProofDemoPacketTimelineItem[] = Object.freeze([
  packetTimelineItem(
    "captured",
    "Capture",
    "Complete",
    "Demo basics are gathered into the packet preview.",
    "good"
  ),
  packetTimelineItem(
    "review",
    "Review",
    "Needs review",
    "Synthetic staff note is still open.",
    "warn"
  ),
  packetTimelineItem(
    "route-preview",
    "Route preview",
    "Waiting",
    "Demo lab route stays in preview mode.",
    "neutral"
  ),
  packetTimelineItem(
    "ready-check",
    "Ready check",
    "Waiting",
    "Readiness waits for the review row to clear.",
    "neutral"
  )
]);

const syntheticPacketOverview: readonly CaseProofDemoPacketOverviewItem[] = Object.freeze([
  packetOverviewItem(
    "packet-mode",
    "Packet mode",
    "Clear",
    "Demo packet is visible as a local preview.",
    "good"
  ),
  packetOverviewItem(
    "review-state",
    "Review state",
    "Needs review",
    "Synthetic staff note remains open.",
    "warn"
  ),
  packetOverviewItem(
    "route-mode",
    "Route mode",
    "Waiting",
    "Demo route remains informational.",
    "neutral"
  ),
  packetOverviewItem(
    "readiness",
    "Readiness",
    "Waiting",
    "Readiness remains parked until review clears.",
    "neutral"
  )
]);

const syntheticPacketReadinessRollup: readonly CaseProofDemoPacketReadinessRollupItem[] = Object.freeze([
  packetReadinessRollupItem(
    "packet-basics",
    "Packet basics",
    "Ready",
    "Synthetic packet basics are present for the demo.",
    "good"
  ),
  packetReadinessRollupItem(
    "staff-review",
    "Staff review",
    "Needs review",
    "Synthetic staff note must clear before readiness advances.",
    "warn"
  ),
  packetReadinessRollupItem(
    "lab-route",
    "Lab route",
    "Parked",
    "Demo route remains preview-only.",
    "neutral"
  ),
  packetReadinessRollupItem(
    "release-gate",
    "Release gate",
    "Parked",
    "Release remains locked for this demo.",
    "neutral"
  )
]);

const syntheticPacketReleaseReadiness: readonly CaseProofDemoPacketReleaseReadinessItem[] = Object.freeze([
  packetReleaseReadinessItem(
    "packet-review",
    "Packet review",
    "Clear",
    "Synthetic packet basics are visible for release review.",
    "good"
  ),
  packetReleaseReadinessItem(
    "staff-note",
    "Staff note",
    "Needs review",
    "Synthetic staff note must clear before release can advance.",
    "warn"
  ),
  packetReleaseReadinessItem(
    "lab-exchange",
    "Lab exchange",
    "Locked",
    "Demo lab exchange remains disabled.",
    "neutral"
  ),
  packetReleaseReadinessItem(
    "production-release",
    "Production release",
    "Locked",
    "Production release remains disabled for this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffBoundary: readonly CaseProofDemoPacketHandoffBoundaryItem[] = Object.freeze([
  packetHandoffBoundaryItem(
    "packet-snapshot",
    "Packet snapshot",
    "Clear",
    "Synthetic packet can be reviewed locally without exposing case details.",
    "good"
  ),
  packetHandoffBoundaryItem(
    "review-note",
    "Review note",
    "Needs review",
    "Synthetic staff note must clear before handoff can be considered.",
    "warn"
  ),
  packetHandoffBoundaryItem(
    "delivery-channel",
    "Delivery channel",
    "Blocked",
    "No send path, public link, or lab exchange is enabled.",
    "neutral"
  ),
  packetHandoffBoundaryItem(
    "operational-handoff",
    "Operational handoff",
    "Blocked",
    "Production handoff remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffGuardrails: readonly CaseProofDemoPacketHandoffGuardrailItem[] = Object.freeze([
  packetHandoffGuardrailItem(
    "synthetic-demo-safe",
    "Synthetic/demo-safe only",
    "Clear",
    "Uses synthetic handoff checks only.",
    "good"
  ),
  packetHandoffGuardrailItem(
    "read-only",
    "Read-only",
    "Clear",
    "Displays guardrail status without controls.",
    "good"
  ),
  packetHandoffGuardrailItem(
    "route-creation",
    "Route creation",
    "Blocked",
    "No backend route or API method is added.",
    "neutral"
  ),
  packetHandoffGuardrailItem(
    "write-path",
    "Write path",
    "Blocked",
    "No persistence or storage path is available.",
    "neutral"
  ),
  packetHandoffGuardrailItem(
    "external-transfer",
    "External transfer",
    "Blocked",
    "No send path, public link, lab exchange, or external transfer is available.",
    "neutral"
  ),
  packetHandoffGuardrailItem(
    "runtime-expansion",
    "Runtime expansion",
    "Blocked",
    "No file intake, model review, production enablement, or account switching is available.",
    "neutral"
  )
]);

const syntheticPacketHandoffBlockers: readonly CaseProofDemoPacketHandoffBlockerItem[] = Object.freeze([
  packetHandoffBlockerItem(
    "packet-visible",
    "Packet visible",
    "Clear",
    "Synthetic packet preview remains available for local review.",
    "good"
  ),
  packetHandoffBlockerItem(
    "staff-note-open",
    "Staff note open",
    "Needs review",
    "Synthetic staff note must clear before handoff can advance.",
    "warn"
  ),
  packetHandoffBlockerItem(
    "delivery-disabled",
    "Delivery disabled",
    "Blocked",
    "No delivery action is available from this demo.",
    "neutral"
  ),
  packetHandoffBlockerItem(
    "exchange-disabled",
    "Exchange disabled",
    "Blocked",
    "Lab exchange remains disabled for this demo.",
    "neutral"
  ),
  packetHandoffBlockerItem(
    "production-locked",
    "Production locked",
    "Blocked",
    "Production release remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffDependencies: readonly CaseProofDemoPacketHandoffDependencyItem[] = Object.freeze([
  packetHandoffDependencyItem(
    "packet-preview",
    "Packet preview",
    "Clear",
    "Synthetic packet remains visible for handoff review.",
    "good"
  ),
  packetHandoffDependencyItem(
    "staff-review",
    "Staff review",
    "Needs review",
    "Synthetic staff note remains the open dependency.",
    "warn"
  ),
  packetHandoffDependencyItem(
    "delivery-control",
    "Delivery control",
    "Blocked",
    "Delivery remains unavailable in this demo.",
    "neutral"
  ),
  packetHandoffDependencyItem(
    "exchange-path",
    "Exchange path",
    "Blocked",
    "Exchange remains unavailable in this demo.",
    "neutral"
  ),
  packetHandoffDependencyItem(
    "production-release",
    "Production release",
    "Blocked",
    "Production remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffReviewStates: readonly CaseProofDemoPacketHandoffReviewStateItem[] = Object.freeze([
  packetHandoffReviewStateItem(
    "packet-review",
    "Packet review",
    "Clear",
    "Synthetic packet can be reviewed locally.",
    "good"
  ),
  packetHandoffReviewStateItem(
    "staff-note-review",
    "Staff note review",
    "Needs review",
    "Synthetic staff note remains open.",
    "warn"
  ),
  packetHandoffReviewStateItem(
    "delivery-review",
    "Delivery review",
    "Blocked",
    "Delivery remains unavailable for this review.",
    "neutral"
  ),
  packetHandoffReviewStateItem(
    "exchange-review",
    "Exchange review",
    "Blocked",
    "Exchange remains unavailable for this review.",
    "neutral"
  ),
  packetHandoffReviewStateItem(
    "production-review",
    "Production review",
    "Blocked",
    "Production remains outside this review.",
    "neutral"
  )
]);

const syntheticPacketHandoffExceptions: readonly CaseProofDemoPacketHandoffExceptionItem[] = Object.freeze([
  packetHandoffExceptionItem(
    "packet-exception-check",
    "Packet exception check",
    "Clear",
    "Synthetic packet has no open exception in this demo.",
    "good"
  ),
  packetHandoffExceptionItem(
    "staff-note-exception",
    "Staff note exception",
    "Needs review",
    "Synthetic staff note remains the open exception.",
    "warn"
  ),
  packetHandoffExceptionItem(
    "delivery-exception",
    "Delivery exception",
    "Blocked",
    "Delivery exception stays parked in this demo.",
    "neutral"
  ),
  packetHandoffExceptionItem(
    "exchange-exception",
    "Exchange exception",
    "Blocked",
    "Exchange exception stays parked in this demo.",
    "neutral"
  ),
  packetHandoffExceptionItem(
    "production-exception",
    "Production exception",
    "Blocked",
    "Production exception remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffCompletions: readonly CaseProofDemoPacketHandoffCompletionItem[] = Object.freeze([
  packetHandoffCompletionItem(
    "packet-completion-check",
    "Packet completion check",
    "Clear",
    "Synthetic packet has the visible completion check in this demo.",
    "good"
  ),
  packetHandoffCompletionItem(
    "staff-note-completion",
    "Staff note completion",
    "Needs review",
    "Synthetic staff note remains the open completion item.",
    "warn"
  ),
  packetHandoffCompletionItem(
    "delivery-completion",
    "Delivery completion",
    "Blocked",
    "Delivery completion stays parked in this demo.",
    "neutral"
  ),
  packetHandoffCompletionItem(
    "exchange-completion",
    "Exchange completion",
    "Blocked",
    "Exchange completion stays parked in this demo.",
    "neutral"
  ),
  packetHandoffCompletionItem(
    "production-completion",
    "Production completion",
    "Blocked",
    "Production completion remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffOutcomes: readonly CaseProofDemoPacketHandoffOutcomeItem[] = Object.freeze([
  packetHandoffOutcomeItem(
    "packet-outcome-check",
    "Packet outcome check",
    "Clear",
    "Synthetic packet has an outcome summary available for review.",
    "good"
  ),
  packetHandoffOutcomeItem(
    "staff-note-outcome",
    "Staff note outcome",
    "Needs review",
    "Synthetic staff note remains the open outcome item.",
    "warn"
  ),
  packetHandoffOutcomeItem(
    "delivery-outcome",
    "Delivery outcome",
    "Blocked",
    "Delivery outcome stays parked in this demo.",
    "neutral"
  ),
  packetHandoffOutcomeItem(
    "exchange-outcome",
    "Exchange outcome",
    "Blocked",
    "Exchange outcome stays parked in this demo.",
    "neutral"
  ),
  packetHandoffOutcomeItem(
    "production-outcome",
    "Production outcome",
    "Blocked",
    "Production outcome remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffReadinessToRoute: readonly CaseProofDemoPacketHandoffReadinessToRouteItem[] = Object.freeze([
  packetHandoffReadinessToRouteItem(
    "packet-route-readiness",
    "Packet route readiness",
    "Clear",
    "Synthetic packet can be reviewed for route readiness in this demo.",
    "good"
  ),
  packetHandoffReadinessToRouteItem(
    "staff-note-route-readiness",
    "Staff note route readiness",
    "Needs review",
    "Synthetic staff note remains the open readiness-to-route item.",
    "warn"
  ),
  packetHandoffReadinessToRouteItem(
    "delivery-route-readiness",
    "Delivery route readiness",
    "Blocked",
    "Delivery route remains parked in this demo.",
    "neutral"
  ),
  packetHandoffReadinessToRouteItem(
    "exchange-route-readiness",
    "Exchange route readiness",
    "Blocked",
    "Exchange route remains parked in this demo.",
    "neutral"
  ),
  packetHandoffReadinessToRouteItem(
    "production-route-readiness",
    "Production route readiness",
    "Blocked",
    "Production route remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteBlockers: readonly CaseProofDemoPacketHandoffRouteBlockerItem[] = Object.freeze([
  packetHandoffRouteBlockerItem(
    "packet-route-blocker-check",
    "Packet route blocker check",
    "Clear",
    "Synthetic packet has no route blocker in this demo.",
    "good"
  ),
  packetHandoffRouteBlockerItem(
    "staff-note-route-blocker",
    "Staff note route blocker",
    "Needs review",
    "Synthetic staff note remains the open route blocker.",
    "warn"
  ),
  packetHandoffRouteBlockerItem(
    "delivery-route-blocker",
    "Delivery route blocker",
    "Blocked",
    "Delivery route blocker stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteBlockerItem(
    "exchange-route-blocker",
    "Exchange route blocker",
    "Blocked",
    "Exchange route blocker stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteBlockerItem(
    "production-route-blocker",
    "Production route blocker",
    "Blocked",
    "Production route blocker remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteChoices: readonly CaseProofDemoPacketHandoffRouteChoiceItem[] = Object.freeze([
  packetHandoffRouteChoiceItem(
    "packet-route-choice",
    "Packet route choice",
    "Clear",
    "Synthetic packet has a route-choice summary available for review.",
    "good"
  ),
  packetHandoffRouteChoiceItem(
    "staff-note-route-choice",
    "Staff note route choice",
    "Needs review",
    "Synthetic staff note remains the open route-choice item.",
    "warn"
  ),
  packetHandoffRouteChoiceItem(
    "delivery-route-choice",
    "Delivery route choice",
    "Blocked",
    "Delivery route choice stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteChoiceItem(
    "exchange-route-choice",
    "Exchange route choice",
    "Blocked",
    "Exchange route choice stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteChoiceItem(
    "production-route-choice",
    "Production route choice",
    "Blocked",
    "Production route choice remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteReviews: readonly CaseProofDemoPacketHandoffRouteReviewItem[] = Object.freeze([
  packetHandoffRouteReviewItem(
    "packet-route-review",
    "Packet route review",
    "Clear",
    "Synthetic packet has a route-review summary ready for staff review.",
    "good"
  ),
  packetHandoffRouteReviewItem(
    "staff-note-route-review",
    "Staff note route review",
    "Needs review",
    "Synthetic staff note remains the open route-review item.",
    "warn"
  ),
  packetHandoffRouteReviewItem(
    "delivery-route-review",
    "Delivery route review",
    "Blocked",
    "Delivery route review stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteReviewItem(
    "exchange-route-review",
    "Exchange route review",
    "Blocked",
    "Exchange route review stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteReviewItem(
    "production-route-review",
    "Production route review",
    "Blocked",
    "Production route review remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteConfirmations: readonly CaseProofDemoPacketHandoffRouteConfirmationItem[] = Object.freeze([
  packetHandoffRouteConfirmationItem(
    "packet-route-confirmation",
    "Packet route confirmation",
    "Clear",
    "Synthetic packet has a route-confirmation summary ready for staff review.",
    "good"
  ),
  packetHandoffRouteConfirmationItem(
    "staff-note-route-confirmation",
    "Staff note route confirmation",
    "Needs review",
    "Synthetic staff note remains the open route-confirmation item.",
    "warn"
  ),
  packetHandoffRouteConfirmationItem(
    "delivery-route-confirmation",
    "Delivery route confirmation",
    "Blocked",
    "Delivery route confirmation stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteConfirmationItem(
    "exchange-route-confirmation",
    "Exchange route confirmation",
    "Blocked",
    "Exchange route confirmation stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteConfirmationItem(
    "production-route-confirmation",
    "Production route confirmation",
    "Blocked",
    "Production route confirmation remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteReadinessReviews: readonly CaseProofDemoPacketHandoffRouteReadinessReviewItem[] = Object.freeze([
  packetHandoffRouteReadinessReviewItem(
    "packet-route-readiness-review",
    "Packet route-readiness review preview",
    "Ready",
    "Synthetic packet is ready for staff route-readiness review.",
    "good"
  ),
  packetHandoffRouteReadinessReviewItem(
    "staff-note-route-readiness-review",
    "Staff note route-readiness review preview",
    "Review needed",
    "Synthetic staff note remains the open route-readiness review item.",
    "warn"
  ),
  packetHandoffRouteReadinessReviewItem(
    "delivery-route-readiness-review",
    "Delivery route-readiness review preview",
    "Parked",
    "Delivery route-readiness review stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteReadinessReviewItem(
    "exchange-route-readiness-review",
    "Exchange route-readiness review preview",
    "Parked",
    "Exchange route-readiness review stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteReadinessReviewItem(
    "production-route-readiness-review",
    "Production route-readiness review preview",
    "Parked",
    "Production route-readiness review remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRoutePreflights: readonly CaseProofDemoPacketHandoffRoutePreflightItem[] = Object.freeze([
  packetHandoffRoutePreflightItem(
    "packet-route-preflight",
    "Packet route-preflight preview",
    "Ready",
    "Synthetic packet preflight is available for staff review; no handoff starts from Settings.",
    "good"
  ),
  packetHandoffRoutePreflightItem(
    "staff-note-route-preflight",
    "Staff note route-preflight preview",
    "Review needed",
    "Synthetic staff note remains the open route-preflight item.",
    "warn"
  ),
  packetHandoffRoutePreflightItem(
    "delivery-route-preflight",
    "Delivery route-preflight preview",
    "Parked",
    "Delivery route-preflight stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRoutePreflightItem(
    "exchange-route-preflight",
    "Exchange route-preflight preview",
    "Parked",
    "Exchange route-preflight stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRoutePreflightItem(
    "production-route-preflight",
    "Production route-preflight preview",
    "Parked",
    "Production route-preflight remains outside this demo.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteFinalChecks: readonly CaseProofDemoPacketHandoffRouteFinalCheckItem[] = Object.freeze([
  packetHandoffRouteFinalCheckItem(
    "packet-route-final-check",
    "Packet route-final-check preview",
    "Visible",
    "Synthetic packet final-check context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteFinalCheckItem(
    "staff-note-route-final-check",
    "Staff note route-final-check preview",
    "Open item",
    "Synthetic staff note remains the open final-check preview item.",
    "warn"
  ),
  packetHandoffRouteFinalCheckItem(
    "delivery-route-final-check",
    "Delivery route-final-check preview",
    "Parked",
    "Delivery final-check context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteFinalCheckItem(
    "exchange-route-final-check",
    "Exchange route-final-check preview",
    "Parked",
    "Exchange final-check context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteFinalCheckItem(
    "production-route-final-check",
    "Production route-final-check preview",
    "Outside demo",
    "Production final-check context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryCards: readonly CaseProofDemoPacketHandoffRouteSummaryCardItem[] = Object.freeze([
  packetHandoffRouteSummaryCardItem(
    "packet-route-summary-card",
    "Packet route-summary-card preview",
    "Visible",
    "Synthetic packet summary-card context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryCardItem(
    "staff-note-route-summary-card",
    "Staff note route-summary-card preview",
    "Open item",
    "Synthetic staff note remains the open summary-card preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryCardItem(
    "delivery-route-summary-card",
    "Delivery route-summary-card preview",
    "Parked",
    "Delivery summary-card context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryCardItem(
    "exchange-route-summary-card",
    "Exchange route-summary-card preview",
    "Parked",
    "Exchange summary-card context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryCardItem(
    "production-route-summary-card",
    "Production route-summary-card preview",
    "Outside demo",
    "Production summary-card context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryDetails: readonly CaseProofDemoPacketHandoffRouteSummaryDetailItem[] = Object.freeze([
  packetHandoffRouteSummaryDetailItem(
    "packet-route-summary-detail",
    "Packet route-summary-detail preview",
    "Visible",
    "Synthetic packet summary-detail context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryDetailItem(
    "staff-note-route-summary-detail",
    "Staff note route-summary-detail preview",
    "Open item",
    "Synthetic staff note remains the open summary-detail preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryDetailItem(
    "delivery-route-summary-detail",
    "Delivery route-summary-detail preview",
    "Parked",
    "Delivery summary-detail context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryDetailItem(
    "exchange-route-summary-detail",
    "Exchange route-summary-detail preview",
    "Parked",
    "Exchange summary-detail context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryDetailItem(
    "production-route-summary-detail",
    "Production route-summary-detail preview",
    "Outside demo",
    "Production summary-detail context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryNotes: readonly CaseProofDemoPacketHandoffRouteSummaryNoteItem[] = Object.freeze([
  packetHandoffRouteSummaryNoteItem(
    "packet-route-summary-note",
    "Packet route-summary-note preview",
    "Visible",
    "Synthetic packet summary-note context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryNoteItem(
    "staff-note-route-summary-note",
    "Staff note route-summary-note preview",
    "Open item",
    "Synthetic staff note remains the open summary-note preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryNoteItem(
    "delivery-route-summary-note",
    "Delivery route-summary-note preview",
    "Parked",
    "Delivery summary-note context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryNoteItem(
    "exchange-route-summary-note",
    "Exchange route-summary-note preview",
    "Parked",
    "Exchange summary-note context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryNoteItem(
    "production-route-summary-note",
    "Production route-summary-note preview",
    "Outside demo",
    "Production summary-note context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryStatuses: readonly CaseProofDemoPacketHandoffRouteSummaryStatusItem[] = Object.freeze([
  packetHandoffRouteSummaryStatusItem(
    "packet-route-summary-status",
    "Packet route-summary-status preview",
    "Visible",
    "Synthetic packet summary-status context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryStatusItem(
    "staff-note-route-summary-status",
    "Staff note route-summary-status preview",
    "Open item",
    "Synthetic staff note remains the open summary-status preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryStatusItem(
    "delivery-route-summary-status",
    "Delivery route-summary-status preview",
    "Parked",
    "Delivery summary-status context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryStatusItem(
    "exchange-route-summary-status",
    "Exchange route-summary-status preview",
    "Parked",
    "Exchange summary-status context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryStatusItem(
    "production-route-summary-status",
    "Production route-summary-status preview",
    "Outside demo",
    "Production summary-status context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryVerdicts: readonly CaseProofDemoPacketHandoffRouteSummaryVerdictItem[] = Object.freeze([
  packetHandoffRouteSummaryVerdictItem(
    "packet-route-summary-verdict",
    "Packet route-summary-verdict preview",
    "Visible",
    "Synthetic packet summary-verdict context is visible for staff review; Settings does not start routing or handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryVerdictItem(
    "staff-note-route-summary-verdict",
    "Staff note route-summary-verdict preview",
    "Open item",
    "Synthetic staff note remains the open summary-verdict preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryVerdictItem(
    "delivery-route-summary-verdict",
    "Delivery route-summary-verdict preview",
    "Parked",
    "Delivery summary-verdict context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryVerdictItem(
    "exchange-route-summary-verdict",
    "Exchange route-summary-verdict preview",
    "Parked",
    "Exchange summary-verdict context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryVerdictItem(
    "production-route-summary-verdict",
    "Production route-summary-verdict preview",
    "Outside demo",
    "Production summary-verdict context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryDecisions: readonly CaseProofDemoPacketHandoffRouteSummaryDecisionItem[] = Object.freeze([
  packetHandoffRouteSummaryDecisionItem(
    "packet-route-summary-decision",
    "Packet route-summary-decision preview",
    "Visible",
    "Synthetic packet summary-decision context is visible for staff review; Settings does not make routing decisions or start handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryDecisionItem(
    "staff-note-route-summary-decision",
    "Staff note route-summary-decision preview",
    "Open item",
    "Synthetic staff note remains the open summary-decision preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryDecisionItem(
    "delivery-route-summary-decision",
    "Delivery route-summary-decision preview",
    "Parked",
    "Delivery summary-decision context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryDecisionItem(
    "exchange-route-summary-decision",
    "Exchange route-summary-decision preview",
    "Parked",
    "Exchange summary-decision context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryDecisionItem(
    "production-route-summary-decision",
    "Production route-summary-decision preview",
    "Outside demo",
    "Production summary-decision context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryStaffReviews: readonly CaseProofDemoPacketHandoffRouteSummaryStaffReviewItem[] = Object.freeze([
  packetHandoffRouteSummaryStaffReviewItem(
    "packet-route-summary-staff-review",
    "Packet route-summary-staff-review preview",
    "Visible",
    "Synthetic packet route-summary-staff-review context is visible for staff review; Settings does not approve routing or start handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryStaffReviewItem(
    "staff-note-route-summary-staff-review",
    "Staff note route-summary-staff-review preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-staff-review preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryStaffReviewItem(
    "delivery-route-summary-staff-review",
    "Delivery route-summary-staff-review preview",
    "Parked",
    "Delivery route-summary-staff-review context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryStaffReviewItem(
    "exchange-route-summary-staff-review",
    "Exchange route-summary-staff-review preview",
    "Parked",
    "Exchange route-summary-staff-review context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryStaffReviewItem(
    "production-route-summary-staff-review",
    "Production route-summary-staff-review preview",
    "Outside demo",
    "Production route-summary-staff-review context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryFollowUps: readonly CaseProofDemoPacketHandoffRouteSummaryFollowUpItem[] = Object.freeze([
  packetHandoffRouteSummaryFollowUpItem(
    "packet-route-summary-follow-up",
    "Packet route-summary-follow-up preview",
    "Visible",
    "Synthetic packet route-summary-follow-up context is visible for staff review; Settings does not schedule follow-up or start handoff work.",
    "good"
  ),
  packetHandoffRouteSummaryFollowUpItem(
    "staff-note-route-summary-follow-up",
    "Staff note route-summary-follow-up preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-follow-up preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryFollowUpItem(
    "delivery-route-summary-follow-up",
    "Delivery route-summary-follow-up preview",
    "Parked",
    "Delivery route-summary-follow-up context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryFollowUpItem(
    "exchange-route-summary-follow-up",
    "Exchange route-summary-follow-up preview",
    "Parked",
    "Exchange route-summary-follow-up context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryFollowUpItem(
    "production-route-summary-follow-up",
    "Production route-summary-follow-up preview",
    "Outside demo",
    "Production route-summary-follow-up context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryWatchlists: readonly CaseProofDemoPacketHandoffRouteSummaryWatchlistItem[] = Object.freeze([
  packetHandoffRouteSummaryWatchlistItem(
    "packet-route-summary-watchlist",
    "Packet route-summary-watchlist preview",
    "Visible",
    "Synthetic packet route-summary-watchlist context is visible for staff review; Settings does not create reminders or schedule follow-up work.",
    "good"
  ),
  packetHandoffRouteSummaryWatchlistItem(
    "staff-note-route-summary-watchlist",
    "Staff note route-summary-watchlist preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-watchlist preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryWatchlistItem(
    "delivery-route-summary-watchlist",
    "Delivery route-summary-watchlist preview",
    "Parked",
    "Delivery route-summary-watchlist context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryWatchlistItem(
    "exchange-route-summary-watchlist",
    "Exchange route-summary-watchlist preview",
    "Parked",
    "Exchange route-summary-watchlist context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryWatchlistItem(
    "production-route-summary-watchlist",
    "Production route-summary-watchlist preview",
    "Outside demo",
    "Production route-summary-watchlist context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryAttentions: readonly CaseProofDemoPacketHandoffRouteSummaryAttentionItem[] = Object.freeze([
  packetHandoffRouteSummaryAttentionItem(
    "packet-route-summary-attention",
    "Packet route-summary-attention preview",
    "Visible",
    "Synthetic packet route-summary-attention context is visible for staff review; Settings does not create alerts or assign work.",
    "good"
  ),
  packetHandoffRouteSummaryAttentionItem(
    "staff-note-route-summary-attention",
    "Staff note route-summary-attention preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-attention preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryAttentionItem(
    "delivery-route-summary-attention",
    "Delivery route-summary-attention preview",
    "Parked",
    "Delivery route-summary-attention context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryAttentionItem(
    "exchange-route-summary-attention",
    "Exchange route-summary-attention preview",
    "Parked",
    "Exchange route-summary-attention context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryAttentionItem(
    "production-route-summary-attention",
    "Production route-summary-attention preview",
    "Outside demo",
    "Production route-summary-attention context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryEscalations: readonly CaseProofDemoPacketHandoffRouteSummaryEscalationItem[] = Object.freeze([
  packetHandoffRouteSummaryEscalationItem(
    "packet-route-summary-escalation",
    "Packet route-summary-escalation preview",
    "Visible",
    "Synthetic packet route-summary-escalation context is visible for staff review; Settings does not notify, escalate, or assign work.",
    "good"
  ),
  packetHandoffRouteSummaryEscalationItem(
    "staff-note-route-summary-escalation",
    "Staff note route-summary-escalation preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-escalation preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryEscalationItem(
    "delivery-route-summary-escalation",
    "Delivery route-summary-escalation preview",
    "Parked",
    "Delivery route-summary-escalation context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryEscalationItem(
    "exchange-route-summary-escalation",
    "Exchange route-summary-escalation preview",
    "Parked",
    "Exchange route-summary-escalation context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryEscalationItem(
    "production-route-summary-escalation",
    "Production route-summary-escalation preview",
    "Outside demo",
    "Production route-summary-escalation context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryResolutions: readonly CaseProofDemoPacketHandoffRouteSummaryResolutionItem[] = Object.freeze([
  packetHandoffRouteSummaryResolutionItem(
    "packet-route-summary-resolution",
    "Packet route-summary-resolution preview",
    "Visible",
    "Synthetic packet route-summary-resolution context is visible for staff review; Settings does not resolve, close, or write status.",
    "good"
  ),
  packetHandoffRouteSummaryResolutionItem(
    "staff-note-route-summary-resolution",
    "Staff note route-summary-resolution preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-resolution preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryResolutionItem(
    "delivery-route-summary-resolution",
    "Delivery route-summary-resolution preview",
    "Parked",
    "Delivery route-summary-resolution context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryResolutionItem(
    "exchange-route-summary-resolution",
    "Exchange route-summary-resolution preview",
    "Parked",
    "Exchange route-summary-resolution context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryResolutionItem(
    "production-route-summary-resolution",
    "Production route-summary-resolution preview",
    "Outside demo",
    "Production route-summary-resolution context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryClosures: readonly CaseProofDemoPacketHandoffRouteSummaryClosureItem[] = Object.freeze([
  packetHandoffRouteSummaryClosureItem(
    "packet-route-summary-closure",
    "Packet route-summary-closure preview",
    "Visible",
    "Synthetic packet route-summary-closure context is visible for staff review; Settings does not close, archive, or write status.",
    "good"
  ),
  packetHandoffRouteSummaryClosureItem(
    "staff-note-route-summary-closure",
    "Staff note route-summary-closure preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-closure preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryClosureItem(
    "delivery-route-summary-closure",
    "Delivery route-summary-closure preview",
    "Parked",
    "Delivery route-summary-closure context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryClosureItem(
    "exchange-route-summary-closure",
    "Exchange route-summary-closure preview",
    "Parked",
    "Exchange route-summary-closure context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryClosureItem(
    "production-route-summary-closure",
    "Production route-summary-closure preview",
    "Outside demo",
    "Production route-summary-closure context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryRecaps: readonly CaseProofDemoPacketHandoffRouteSummaryRecapItem[] = Object.freeze([
  packetHandoffRouteSummaryRecapItem(
    "packet-route-summary-recap",
    "Packet route-summary-recap preview",
    "Visible",
    "Synthetic packet route-summary-recap context is visible for staff review; Settings does not send, close, archive, or write status.",
    "good"
  ),
  packetHandoffRouteSummaryRecapItem(
    "staff-note-route-summary-recap",
    "Staff note route-summary-recap preview",
    "Open item",
    "Synthetic staff note remains the open route-summary-recap preview item.",
    "warn"
  ),
  packetHandoffRouteSummaryRecapItem(
    "delivery-route-summary-recap",
    "Delivery route-summary-recap preview",
    "Parked",
    "Delivery route-summary-recap context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryRecapItem(
    "exchange-route-summary-recap",
    "Exchange route-summary-recap preview",
    "Parked",
    "Exchange route-summary-recap context stays parked in this demo.",
    "neutral"
  ),
  packetHandoffRouteSummaryRecapItem(
    "production-route-summary-recap",
    "Production route-summary-recap preview",
    "Outside demo",
    "Production route-summary-recap context remains outside this synthetic Settings preview.",
    "neutral"
  )
]);

const syntheticPacketHandoffRouteSummaryReadouts: readonly CaseProofDemoPacketHandoffRouteSummaryReadoutItem[] =
  Object.freeze([
    packetHandoffRouteSummaryReadoutItem(
      "packet-route-summary-readout",
      "Packet route-summary-readout preview",
      "Visible",
      "Synthetic packet route-summary-readout context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryReadoutItem(
      "staff-note-route-summary-readout",
      "Staff note route-summary-readout preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-readout preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryReadoutItem(
      "delivery-route-summary-readout",
      "Delivery route-summary-readout preview",
      "Parked",
      "Delivery route-summary-readout context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryReadoutItem(
      "exchange-route-summary-readout",
      "Exchange route-summary-readout preview",
      "Parked",
      "Exchange route-summary-readout context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryReadoutItem(
      "production-route-summary-readout",
      "Production route-summary-readout preview",
      "Outside demo",
      "Production route-summary-readout context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryBriefs: readonly CaseProofDemoPacketHandoffRouteSummaryBriefItem[] =
  Object.freeze([
    packetHandoffRouteSummaryBriefItem(
      "packet-route-summary-brief",
      "Packet route-summary-brief preview",
      "Visible",
      "Synthetic packet route-summary-brief context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryBriefItem(
      "staff-note-route-summary-brief",
      "Staff note route-summary-brief preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-brief preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryBriefItem(
      "delivery-route-summary-brief",
      "Delivery route-summary-brief preview",
      "Parked",
      "Delivery route-summary-brief context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBriefItem(
      "exchange-route-summary-brief",
      "Exchange route-summary-brief preview",
      "Parked",
      "Exchange route-summary-brief context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBriefItem(
      "production-route-summary-brief",
      "Production route-summary-brief preview",
      "Outside demo",
      "Production route-summary-brief context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryDigests: readonly CaseProofDemoPacketHandoffRouteSummaryDigestItem[] =
  Object.freeze([
    packetHandoffRouteSummaryDigestItem(
      "packet-route-summary-digest",
      "Packet route-summary-digest preview",
      "Visible",
      "Synthetic packet route-summary-digest context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryDigestItem(
      "staff-note-route-summary-digest",
      "Staff note route-summary-digest preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-digest preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryDigestItem(
      "delivery-route-summary-digest",
      "Delivery route-summary-digest preview",
      "Parked",
      "Delivery route-summary-digest context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryDigestItem(
      "exchange-route-summary-digest",
      "Exchange route-summary-digest preview",
      "Parked",
      "Exchange route-summary-digest context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryDigestItem(
      "production-route-summary-digest",
      "Production route-summary-digest preview",
      "Outside demo",
      "Production route-summary-digest context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummarySnapshots: readonly CaseProofDemoPacketHandoffRouteSummarySnapshotItem[] =
  Object.freeze([
    packetHandoffRouteSummarySnapshotItem(
      "packet-route-summary-snapshot",
      "Packet route-summary-snapshot preview",
      "Visible",
      "Synthetic packet route-summary-snapshot context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummarySnapshotItem(
      "staff-note-route-summary-snapshot",
      "Staff note route-summary-snapshot preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-snapshot preview item.",
      "warn"
    ),
    packetHandoffRouteSummarySnapshotItem(
      "delivery-route-summary-snapshot",
      "Delivery route-summary-snapshot preview",
      "Parked",
      "Delivery route-summary-snapshot context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummarySnapshotItem(
      "exchange-route-summary-snapshot",
      "Exchange route-summary-snapshot preview",
      "Parked",
      "Exchange route-summary-snapshot context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummarySnapshotItem(
      "production-route-summary-snapshot",
      "Production route-summary-snapshot preview",
      "Outside demo",
      "Production route-summary-snapshot context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryOverviews: readonly CaseProofDemoPacketHandoffRouteSummaryOverviewItem[] =
  Object.freeze([
    packetHandoffRouteSummaryOverviewItem(
      "packet-route-summary-overview",
      "Packet route-summary-overview preview",
      "Visible",
      "Synthetic packet route-summary-overview context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryOverviewItem(
      "staff-note-route-summary-overview",
      "Staff note route-summary-overview preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-overview preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryOverviewItem(
      "delivery-route-summary-overview",
      "Delivery route-summary-overview preview",
      "Parked",
      "Delivery route-summary-overview context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryOverviewItem(
      "exchange-route-summary-overview",
      "Exchange route-summary-overview preview",
      "Parked",
      "Exchange route-summary-overview context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryOverviewItem(
      "production-route-summary-overview",
      "Production route-summary-overview preview",
      "Outside demo",
      "Production route-summary-overview context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryStates: readonly CaseProofDemoPacketHandoffRouteSummaryStateItem[] =
  Object.freeze([
    packetHandoffRouteSummaryStateItem(
      "packet-route-summary-state",
      "Packet route-summary-state preview",
      "Visible",
      "Synthetic packet route-summary-state context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryStateItem(
      "staff-note-route-summary-state",
      "Staff note route-summary-state preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-state preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryStateItem(
      "delivery-route-summary-state",
      "Delivery route-summary-state preview",
      "Parked",
      "Delivery route-summary-state context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryStateItem(
      "exchange-route-summary-state",
      "Exchange route-summary-state preview",
      "Parked",
      "Exchange route-summary-state context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryStateItem(
      "production-route-summary-state",
      "Production route-summary-state preview",
      "Outside demo",
      "Production route-summary-state context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryQueues: readonly CaseProofDemoPacketHandoffRouteSummaryQueueItem[] =
  Object.freeze([
    packetHandoffRouteSummaryQueueItem(
      "packet-route-summary-queue",
      "Packet route-summary-queue preview",
      "Visible",
      "Synthetic packet route-summary-queue context is visible for staff review; Settings does not send, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryQueueItem(
      "staff-note-route-summary-queue",
      "Staff note route-summary-queue preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-queue preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryQueueItem(
      "delivery-route-summary-queue",
      "Delivery route-summary-queue preview",
      "Parked",
      "Delivery route-summary-queue context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryQueueItem(
      "exchange-route-summary-queue",
      "Exchange route-summary-queue preview",
      "Parked",
      "Exchange route-summary-queue context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryQueueItem(
      "production-route-summary-queue",
      "Production route-summary-queue preview",
      "Outside demo",
      "Production route-summary-queue context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryBoards: readonly CaseProofDemoPacketHandoffRouteSummaryBoardItem[] =
  Object.freeze([
    packetHandoffRouteSummaryBoardItem(
      "packet-route-summary-board",
      "Packet route-summary-board preview",
      "Visible",
      "Synthetic packet route-summary-board context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryBoardItem(
      "staff-note-route-summary-board",
      "Staff note route-summary-board preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-board preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryBoardItem(
      "delivery-route-summary-board",
      "Delivery route-summary-board preview",
      "Parked",
      "Delivery route-summary-board context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBoardItem(
      "exchange-route-summary-board",
      "Exchange route-summary-board preview",
      "Parked",
      "Exchange route-summary-board context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBoardItem(
      "production-route-summary-board",
      "Production route-summary-board preview",
      "Outside demo",
      "Production route-summary-board context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryGrids: readonly CaseProofDemoPacketHandoffRouteSummaryGridItem[] =
  Object.freeze([
    packetHandoffRouteSummaryGridItem(
      "packet-route-summary-grid",
      "Packet route-summary-grid preview",
      "Visible",
      "Synthetic packet route-summary-grid context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryGridItem(
      "staff-note-route-summary-grid",
      "Staff note route-summary-grid preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-grid preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryGridItem(
      "delivery-route-summary-grid",
      "Delivery route-summary-grid preview",
      "Parked",
      "Delivery route-summary-grid context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryGridItem(
      "exchange-route-summary-grid",
      "Exchange route-summary-grid preview",
      "Parked",
      "Exchange route-summary-grid context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryGridItem(
      "production-route-summary-grid",
      "Production route-summary-grid preview",
      "Outside demo",
      "Production route-summary-grid context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryPanels: readonly CaseProofDemoPacketHandoffRouteSummaryPanelItem[] =
  Object.freeze([
    packetHandoffRouteSummaryPanelItem(
      "packet-route-summary-panel",
      "Packet route-summary-panel preview",
      "Visible",
      "Synthetic packet route-summary-panel context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryPanelItem(
      "staff-note-route-summary-panel",
      "Staff note route-summary-panel preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-panel preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryPanelItem(
      "delivery-route-summary-panel",
      "Delivery route-summary-panel preview",
      "Parked",
      "Delivery route-summary-panel context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryPanelItem(
      "exchange-route-summary-panel",
      "Exchange route-summary-panel preview",
      "Parked",
      "Exchange route-summary-panel context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryPanelItem(
      "production-route-summary-panel",
      "Production route-summary-panel preview",
      "Outside demo",
      "Production route-summary-panel context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryLayouts: readonly CaseProofDemoPacketHandoffRouteSummaryLayoutItem[] =
  Object.freeze([
    packetHandoffRouteSummaryLayoutItem(
      "packet-route-summary-layout",
      "Packet route-summary-layout preview",
      "Visible",
      "Synthetic packet route-summary-layout context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryLayoutItem(
      "staff-note-route-summary-layout",
      "Staff note route-summary-layout preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-layout preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryLayoutItem(
      "delivery-route-summary-layout",
      "Delivery route-summary-layout preview",
      "Parked",
      "Delivery route-summary-layout context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryLayoutItem(
      "exchange-route-summary-layout",
      "Exchange route-summary-layout preview",
      "Parked",
      "Exchange route-summary-layout context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryLayoutItem(
      "production-route-summary-layout",
      "Production route-summary-layout preview",
      "Outside demo",
      "Production route-summary-layout context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryStacks: readonly CaseProofDemoPacketHandoffRouteSummaryStackItem[] =
  Object.freeze([
    packetHandoffRouteSummaryStackItem(
      "packet-route-summary-stack",
      "Packet route-summary-stack preview",
      "Visible",
      "Synthetic packet route-summary-stack context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryStackItem(
      "staff-note-route-summary-stack",
      "Staff note route-summary-stack preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-stack preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryStackItem(
      "delivery-route-summary-stack",
      "Delivery route-summary-stack preview",
      "Parked",
      "Delivery route-summary-stack context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryStackItem(
      "exchange-route-summary-stack",
      "Exchange route-summary-stack preview",
      "Parked",
      "Exchange route-summary-stack context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryStackItem(
      "production-route-summary-stack",
      "Production route-summary-stack preview",
      "Outside demo",
      "Production route-summary-stack context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryLists: readonly CaseProofDemoPacketHandoffRouteSummaryListItem[] =
  Object.freeze([
    packetHandoffRouteSummaryListItem(
      "packet-route-summary-list",
      "Packet route-summary-list preview",
      "Visible",
      "Synthetic packet route-summary-list context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryListItem(
      "staff-note-route-summary-list",
      "Staff note route-summary-list preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-list preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryListItem(
      "delivery-route-summary-list",
      "Delivery route-summary-list preview",
      "Parked",
      "Delivery route-summary-list context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryListItem(
      "exchange-route-summary-list",
      "Exchange route-summary-list preview",
      "Parked",
      "Exchange route-summary-list context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryListItem(
      "production-route-summary-list",
      "Production route-summary-list preview",
      "Outside demo",
      "Production route-summary-list context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryTables: readonly CaseProofDemoPacketHandoffRouteSummaryTableItem[] =
  Object.freeze([
    packetHandoffRouteSummaryTableItem(
      "packet-route-summary-table",
      "Packet route-summary-table preview",
      "Visible",
      "Synthetic packet route-summary-table context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryTableItem(
      "staff-note-route-summary-table",
      "Staff note route-summary-table preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-table preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryTableItem(
      "delivery-route-summary-table",
      "Delivery route-summary-table preview",
      "Parked",
      "Delivery route-summary-table context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTableItem(
      "exchange-route-summary-table",
      "Exchange route-summary-table preview",
      "Parked",
      "Exchange route-summary-table context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTableItem(
      "production-route-summary-table",
      "Production route-summary-table preview",
      "Outside demo",
      "Production route-summary-table context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryRows: readonly CaseProofDemoPacketHandoffRouteSummaryRowItem[] =
  Object.freeze([
    packetHandoffRouteSummaryRowItem(
      "packet-route-summary-row",
      "Packet route-summary-row preview",
      "Visible",
      "Synthetic packet route-summary-row context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryRowItem(
      "staff-note-route-summary-row",
      "Staff note route-summary-row preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-row preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryRowItem(
      "delivery-route-summary-row",
      "Delivery route-summary-row preview",
      "Parked",
      "Delivery route-summary-row context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryRowItem(
      "exchange-route-summary-row",
      "Exchange route-summary-row preview",
      "Parked",
      "Exchange route-summary-row context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryRowItem(
      "production-route-summary-row",
      "Production route-summary-row preview",
      "Outside demo",
      "Production route-summary-row context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryColumns: readonly CaseProofDemoPacketHandoffRouteSummaryColumnItem[] =
  Object.freeze([
    packetHandoffRouteSummaryColumnItem(
      "packet-route-summary-column",
      "Packet route-summary-column preview",
      "Visible",
      "Synthetic packet route-summary-column context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryColumnItem(
      "staff-note-route-summary-column",
      "Staff note route-summary-column preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-column preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryColumnItem(
      "delivery-route-summary-column",
      "Delivery route-summary-column preview",
      "Parked",
      "Delivery route-summary-column context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryColumnItem(
      "exchange-route-summary-column",
      "Exchange route-summary-column preview",
      "Parked",
      "Exchange route-summary-column context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryColumnItem(
      "production-route-summary-column",
      "Production route-summary-column preview",
      "Outside demo",
      "Production route-summary-column context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryCells: readonly CaseProofDemoPacketHandoffRouteSummaryCellItem[] =
  Object.freeze([
    packetHandoffRouteSummaryCellItem(
      "packet-route-summary-cell",
      "Packet route-summary-cell preview",
      "Visible",
      "Synthetic packet route-summary-cell context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryCellItem(
      "staff-note-route-summary-cell",
      "Staff note route-summary-cell preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-cell preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryCellItem(
      "delivery-route-summary-cell",
      "Delivery route-summary-cell preview",
      "Parked",
      "Delivery route-summary-cell context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryCellItem(
      "exchange-route-summary-cell",
      "Exchange route-summary-cell preview",
      "Parked",
      "Exchange route-summary-cell context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryCellItem(
      "production-route-summary-cell",
      "Production route-summary-cell preview",
      "Outside demo",
      "Production route-summary-cell context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryFields: readonly CaseProofDemoPacketHandoffRouteSummaryFieldItem[] =
  Object.freeze([
    packetHandoffRouteSummaryFieldItem(
      "packet-route-summary-field",
      "Packet route-summary-field preview",
      "Visible",
      "Synthetic packet route-summary-field context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryFieldItem(
      "staff-note-route-summary-field",
      "Staff note route-summary-field preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-field preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryFieldItem(
      "delivery-route-summary-field",
      "Delivery route-summary-field preview",
      "Parked",
      "Delivery route-summary-field context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryFieldItem(
      "exchange-route-summary-field",
      "Exchange route-summary-field preview",
      "Parked",
      "Exchange route-summary-field context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryFieldItem(
      "production-route-summary-field",
      "Production route-summary-field preview",
      "Outside demo",
      "Production route-summary-field context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryValues: readonly CaseProofDemoPacketHandoffRouteSummaryValueItem[] =
  Object.freeze([
    packetHandoffRouteSummaryValueItem(
      "packet-route-summary-value",
      "Packet route-summary-value preview",
      "Visible",
      "Synthetic packet route-summary-value context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryValueItem(
      "staff-note-route-summary-value",
      "Staff note route-summary-value preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-value preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryValueItem(
      "delivery-route-summary-value",
      "Delivery route-summary-value preview",
      "Parked",
      "Delivery route-summary-value context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryValueItem(
      "exchange-route-summary-value",
      "Exchange route-summary-value preview",
      "Parked",
      "Exchange route-summary-value context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryValueItem(
      "production-route-summary-value",
      "Production route-summary-value preview",
      "Outside demo",
      "Production route-summary-value context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryMetrics: readonly CaseProofDemoPacketHandoffRouteSummaryMetricItem[] =
  Object.freeze([
    packetHandoffRouteSummaryMetricItem(
      "packet-route-summary-metric",
      "Packet route-summary-metric preview",
      "Visible",
      "Synthetic packet route-summary-metric context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryMetricItem(
      "staff-note-route-summary-metric",
      "Staff note route-summary-metric preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-metric preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryMetricItem(
      "delivery-route-summary-metric",
      "Delivery route-summary-metric preview",
      "Parked",
      "Delivery route-summary-metric context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryMetricItem(
      "exchange-route-summary-metric",
      "Exchange route-summary-metric preview",
      "Parked",
      "Exchange route-summary-metric context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryMetricItem(
      "production-route-summary-metric",
      "Production route-summary-metric preview",
      "Outside demo",
      "Production route-summary-metric context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryIndicators: readonly CaseProofDemoPacketHandoffRouteSummaryIndicatorItem[] =
  Object.freeze([
    packetHandoffRouteSummaryIndicatorItem(
      "packet-route-summary-indicator",
      "Packet route-summary-indicator preview",
      "Visible",
      "Synthetic packet route-summary-indicator context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryIndicatorItem(
      "staff-note-route-summary-indicator",
      "Staff note route-summary-indicator preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-indicator preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryIndicatorItem(
      "delivery-route-summary-indicator",
      "Delivery route-summary-indicator preview",
      "Parked",
      "Delivery route-summary-indicator context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryIndicatorItem(
      "exchange-route-summary-indicator",
      "Exchange route-summary-indicator preview",
      "Parked",
      "Exchange route-summary-indicator context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryIndicatorItem(
      "production-route-summary-indicator",
      "Production route-summary-indicator preview",
      "Outside demo",
      "Production route-summary-indicator context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummarySignals: readonly CaseProofDemoPacketHandoffRouteSummarySignalItem[] =
  Object.freeze([
    packetHandoffRouteSummarySignalItem(
      "packet-route-summary-signal",
      "Packet route-summary-signal preview",
      "Visible",
      "Synthetic packet route-summary-signal context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummarySignalItem(
      "staff-note-route-summary-signal",
      "Staff note route-summary-signal preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-signal preview item.",
      "warn"
    ),
    packetHandoffRouteSummarySignalItem(
      "delivery-route-summary-signal",
      "Delivery route-summary-signal preview",
      "Parked",
      "Delivery route-summary-signal context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummarySignalItem(
      "exchange-route-summary-signal",
      "Exchange route-summary-signal preview",
      "Parked",
      "Exchange route-summary-signal context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummarySignalItem(
      "production-route-summary-signal",
      "Production route-summary-signal preview",
      "Outside demo",
      "Production route-summary-signal context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryMarkers: readonly CaseProofDemoPacketHandoffRouteSummaryMarkerItem[] =
  Object.freeze([
    packetHandoffRouteSummaryMarkerItem(
      "packet-route-summary-marker",
      "Packet route-summary-marker preview",
      "Visible",
      "Synthetic packet route-summary-marker context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryMarkerItem(
      "staff-note-route-summary-marker",
      "Staff note route-summary-marker preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-marker preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryMarkerItem(
      "delivery-route-summary-marker",
      "Delivery route-summary-marker preview",
      "Parked",
      "Delivery route-summary-marker context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryMarkerItem(
      "exchange-route-summary-marker",
      "Exchange route-summary-marker preview",
      "Parked",
      "Exchange route-summary-marker context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryMarkerItem(
      "production-route-summary-marker",
      "Production route-summary-marker preview",
      "Outside demo",
      "Production route-summary-marker context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryBadges: readonly CaseProofDemoPacketHandoffRouteSummaryBadgeItem[] =
  Object.freeze([
    packetHandoffRouteSummaryBadgeItem(
      "packet-route-summary-badge",
      "Packet route-summary-badge preview",
      "Visible",
      "Synthetic packet route-summary-badge context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryBadgeItem(
      "staff-note-route-summary-badge",
      "Staff note route-summary-badge preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-badge preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryBadgeItem(
      "delivery-route-summary-badge",
      "Delivery route-summary-badge preview",
      "Parked",
      "Delivery route-summary-badge context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBadgeItem(
      "exchange-route-summary-badge",
      "Exchange route-summary-badge preview",
      "Parked",
      "Exchange route-summary-badge context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryBadgeItem(
      "production-route-summary-badge",
      "Production route-summary-badge preview",
      "Outside demo",
      "Production route-summary-badge context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryChips: readonly CaseProofDemoPacketHandoffRouteSummaryChipItem[] =
  Object.freeze([
    packetHandoffRouteSummaryChipItem(
      "packet-route-summary-chip",
      "Packet route-summary-chip preview",
      "Visible",
      "Synthetic packet route-summary-chip context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryChipItem(
      "staff-note-route-summary-chip",
      "Staff note route-summary-chip preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-chip preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryChipItem(
      "delivery-route-summary-chip",
      "Delivery route-summary-chip preview",
      "Parked",
      "Delivery route-summary-chip context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryChipItem(
      "exchange-route-summary-chip",
      "Exchange route-summary-chip preview",
      "Parked",
      "Exchange route-summary-chip context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryChipItem(
      "production-route-summary-chip",
      "Production route-summary-chip preview",
      "Outside demo",
      "Production route-summary-chip context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryTokens: readonly CaseProofDemoPacketHandoffRouteSummaryTokenItem[] =
  Object.freeze([
    packetHandoffRouteSummaryTokenItem(
      "packet-route-summary-token",
      "Packet route-summary-token preview",
      "Visible",
      "Synthetic packet route-summary-token context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryTokenItem(
      "staff-note-route-summary-token",
      "Staff note route-summary-token preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-token preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryTokenItem(
      "delivery-route-summary-token",
      "Delivery route-summary-token preview",
      "Parked",
      "Delivery route-summary-token context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTokenItem(
      "exchange-route-summary-token",
      "Exchange route-summary-token preview",
      "Parked",
      "Exchange route-summary-token context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTokenItem(
      "production-route-summary-token",
      "Production route-summary-token preview",
      "Outside demo",
      "Production route-summary-token context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryTags: readonly CaseProofDemoPacketHandoffRouteSummaryTagItem[] =
  Object.freeze([
    packetHandoffRouteSummaryTagItem(
      "packet-route-summary-tag",
      "Packet route-summary-tag preview",
      "Visible",
      "Synthetic packet route-summary-tag context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryTagItem(
      "staff-note-route-summary-tag",
      "Staff note route-summary-tag preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-tag preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryTagItem(
      "delivery-route-summary-tag",
      "Delivery route-summary-tag preview",
      "Parked",
      "Delivery route-summary-tag context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTagItem(
      "exchange-route-summary-tag",
      "Exchange route-summary-tag preview",
      "Parked",
      "Exchange route-summary-tag context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryTagItem(
      "production-route-summary-tag",
      "Production route-summary-tag preview",
      "Outside demo",
      "Production route-summary-tag context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryLabels: readonly CaseProofDemoPacketHandoffRouteSummaryLabelItem[] =
  Object.freeze([
    packetHandoffRouteSummaryLabelItem(
      "packet-route-summary-label",
      "Packet route-summary-label preview",
      "Visible",
      "Synthetic packet route-summary-label context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryLabelItem(
      "staff-note-route-summary-label",
      "Staff note route-summary-label preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-label preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryLabelItem(
      "delivery-route-summary-label",
      "Delivery route-summary-label preview",
      "Parked",
      "Delivery route-summary-label context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryLabelItem(
      "exchange-route-summary-label",
      "Exchange route-summary-label preview",
      "Parked",
      "Exchange route-summary-label context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryLabelItem(
      "production-route-summary-label",
      "Production route-summary-label preview",
      "Outside demo",
      "Production route-summary-label context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPacketHandoffRouteSummaryPills: readonly CaseProofDemoPacketHandoffRouteSummaryPillItem[] =
  Object.freeze([
    packetHandoffRouteSummaryPillItem(
      "packet-route-summary-pill",
      "Packet route-summary-pill preview",
      "Visible",
      "Synthetic packet route-summary-pill context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "good"
    ),
    packetHandoffRouteSummaryPillItem(
      "staff-note-route-summary-pill",
      "Staff note route-summary-pill preview",
      "Open item",
      "Synthetic staff note remains the open route-summary-pill preview item.",
      "warn"
    ),
    packetHandoffRouteSummaryPillItem(
      "delivery-route-summary-pill",
      "Delivery route-summary-pill preview",
      "Parked",
      "Delivery route-summary-pill context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryPillItem(
      "exchange-route-summary-pill",
      "Exchange route-summary-pill preview",
      "Parked",
      "Exchange route-summary-pill context stays parked in this demo.",
      "neutral"
    ),
    packetHandoffRouteSummaryPillItem(
      "production-route-summary-pill",
      "Production route-summary-pill preview",
      "Outside demo",
      "Production route-summary-pill context remains outside this synthetic Settings preview.",
      "neutral"
    )
  ]);

const syntheticPreview: Readonly<CaseProofDemoWorkflowPreview> = Object.freeze({
  workflowId: "workflow.synthetic-settings",
  packetLabel: "SYN-WORKFLOW-001",
  accountLabel: "Synthetic Doctor Office",
  labLabel: "Synthetic Ready Lab",
  routeLabel: "Universal packet preview",
  readinessLabel: "Demo readiness only",
  readinessTone: "warn",
  synthetic: true,
  steps: [...syntheticSteps]
});

export function getSyntheticCaseProofDemoWorkflowPreview(): CaseProofDemoWorkflowPreview {
  return {
    ...syntheticPreview,
    steps: syntheticPreview.steps.map((item) => ({ ...item }))
  };
}

export function getSyntheticCaseProofDemoWorkflowChecklist(): CaseProofDemoWorkflowChecklistItem[] {
  return syntheticChecklist.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketDetails(): CaseProofDemoPacketDetailItem[] {
  return syntheticPacketDetails.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketRequirements(): CaseProofDemoPacketRequirementRow[] {
  return syntheticPacketRequirements.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketNextSteps(): CaseProofDemoPacketNextStep[] {
  return syntheticPacketNextSteps.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketTimeline(): CaseProofDemoPacketTimelineItem[] {
  return syntheticPacketTimeline.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketOverview(): CaseProofDemoPacketOverviewItem[] {
  return syntheticPacketOverview.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketReadinessRollup(): CaseProofDemoPacketReadinessRollupItem[] {
  return syntheticPacketReadinessRollup.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketReleaseReadiness(): CaseProofDemoPacketReleaseReadinessItem[] {
  return syntheticPacketReleaseReadiness.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffBoundary(): CaseProofDemoPacketHandoffBoundaryItem[] {
  return syntheticPacketHandoffBoundary.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffGuardrails(): CaseProofDemoPacketHandoffGuardrailItem[] {
  return syntheticPacketHandoffGuardrails.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffBlockers(): CaseProofDemoPacketHandoffBlockerItem[] {
  return syntheticPacketHandoffBlockers.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffDependencies(): CaseProofDemoPacketHandoffDependencyItem[] {
  return syntheticPacketHandoffDependencies.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffReviewStates(): CaseProofDemoPacketHandoffReviewStateItem[] {
  return syntheticPacketHandoffReviewStates.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffExceptions(): CaseProofDemoPacketHandoffExceptionItem[] {
  return syntheticPacketHandoffExceptions.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffCompletions(): CaseProofDemoPacketHandoffCompletionItem[] {
  return syntheticPacketHandoffCompletions.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffOutcomes(): CaseProofDemoPacketHandoffOutcomeItem[] {
  return syntheticPacketHandoffOutcomes.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffReadinessToRoute(): CaseProofDemoPacketHandoffReadinessToRouteItem[] {
  return syntheticPacketHandoffReadinessToRoute.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteBlockers(): CaseProofDemoPacketHandoffRouteBlockerItem[] {
  return syntheticPacketHandoffRouteBlockers.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteChoices(): CaseProofDemoPacketHandoffRouteChoiceItem[] {
  return syntheticPacketHandoffRouteChoices.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteReviews(): CaseProofDemoPacketHandoffRouteReviewItem[] {
  return syntheticPacketHandoffRouteReviews.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteConfirmations(): CaseProofDemoPacketHandoffRouteConfirmationItem[] {
  return syntheticPacketHandoffRouteConfirmations.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews(): CaseProofDemoPacketHandoffRouteReadinessReviewItem[] {
  return syntheticPacketHandoffRouteReadinessReviews.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRoutePreflights(): CaseProofDemoPacketHandoffRoutePreflightItem[] {
  return syntheticPacketHandoffRoutePreflights.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks(): CaseProofDemoPacketHandoffRouteFinalCheckItem[] {
  return syntheticPacketHandoffRouteFinalChecks.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards(): CaseProofDemoPacketHandoffRouteSummaryCardItem[] {
  return syntheticPacketHandoffRouteSummaryCards.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails(): CaseProofDemoPacketHandoffRouteSummaryDetailItem[] {
  return syntheticPacketHandoffRouteSummaryDetails.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes(): CaseProofDemoPacketHandoffRouteSummaryNoteItem[] {
  return syntheticPacketHandoffRouteSummaryNotes.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses(): CaseProofDemoPacketHandoffRouteSummaryStatusItem[] {
  return syntheticPacketHandoffRouteSummaryStatuses.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts(): CaseProofDemoPacketHandoffRouteSummaryVerdictItem[] {
  return syntheticPacketHandoffRouteSummaryVerdicts.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions(): CaseProofDemoPacketHandoffRouteSummaryDecisionItem[] {
  return syntheticPacketHandoffRouteSummaryDecisions.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews(): CaseProofDemoPacketHandoffRouteSummaryStaffReviewItem[] {
  return syntheticPacketHandoffRouteSummaryStaffReviews.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps(): CaseProofDemoPacketHandoffRouteSummaryFollowUpItem[] {
  return syntheticPacketHandoffRouteSummaryFollowUps.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists(): CaseProofDemoPacketHandoffRouteSummaryWatchlistItem[] {
  return syntheticPacketHandoffRouteSummaryWatchlists.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions(): CaseProofDemoPacketHandoffRouteSummaryAttentionItem[] {
  return syntheticPacketHandoffRouteSummaryAttentions.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations(): CaseProofDemoPacketHandoffRouteSummaryEscalationItem[] {
  return syntheticPacketHandoffRouteSummaryEscalations.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions(): CaseProofDemoPacketHandoffRouteSummaryResolutionItem[] {
  return syntheticPacketHandoffRouteSummaryResolutions.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures(): CaseProofDemoPacketHandoffRouteSummaryClosureItem[] {
  return syntheticPacketHandoffRouteSummaryClosures.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps(): CaseProofDemoPacketHandoffRouteSummaryRecapItem[] {
  return syntheticPacketHandoffRouteSummaryRecaps.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts(): CaseProofDemoPacketHandoffRouteSummaryReadoutItem[] {
  return syntheticPacketHandoffRouteSummaryReadouts.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs(): CaseProofDemoPacketHandoffRouteSummaryBriefItem[] {
  return syntheticPacketHandoffRouteSummaryBriefs.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests(): CaseProofDemoPacketHandoffRouteSummaryDigestItem[] {
  return syntheticPacketHandoffRouteSummaryDigests.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots(): CaseProofDemoPacketHandoffRouteSummarySnapshotItem[] {
  return syntheticPacketHandoffRouteSummarySnapshots.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews(): CaseProofDemoPacketHandoffRouteSummaryOverviewItem[] {
  return syntheticPacketHandoffRouteSummaryOverviews.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates(): CaseProofDemoPacketHandoffRouteSummaryStateItem[] {
  return syntheticPacketHandoffRouteSummaryStates.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues(): CaseProofDemoPacketHandoffRouteSummaryQueueItem[] {
  return syntheticPacketHandoffRouteSummaryQueues.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards(): CaseProofDemoPacketHandoffRouteSummaryBoardItem[] {
  return syntheticPacketHandoffRouteSummaryBoards.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids(): CaseProofDemoPacketHandoffRouteSummaryGridItem[] {
  return syntheticPacketHandoffRouteSummaryGrids.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels(): CaseProofDemoPacketHandoffRouteSummaryPanelItem[] {
  return syntheticPacketHandoffRouteSummaryPanels.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts(): CaseProofDemoPacketHandoffRouteSummaryLayoutItem[] {
  return syntheticPacketHandoffRouteSummaryLayouts.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks(): CaseProofDemoPacketHandoffRouteSummaryStackItem[] {
  return syntheticPacketHandoffRouteSummaryStacks.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists(): CaseProofDemoPacketHandoffRouteSummaryListItem[] {
  return syntheticPacketHandoffRouteSummaryLists.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables(): CaseProofDemoPacketHandoffRouteSummaryTableItem[] {
  return syntheticPacketHandoffRouteSummaryTables.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows(): CaseProofDemoPacketHandoffRouteSummaryRowItem[] {
  return syntheticPacketHandoffRouteSummaryRows.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns(): CaseProofDemoPacketHandoffRouteSummaryColumnItem[] {
  return syntheticPacketHandoffRouteSummaryColumns.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells(): CaseProofDemoPacketHandoffRouteSummaryCellItem[] {
  return syntheticPacketHandoffRouteSummaryCells.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields(): CaseProofDemoPacketHandoffRouteSummaryFieldItem[] {
  return syntheticPacketHandoffRouteSummaryFields.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues(): CaseProofDemoPacketHandoffRouteSummaryValueItem[] {
  return syntheticPacketHandoffRouteSummaryValues.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics(): CaseProofDemoPacketHandoffRouteSummaryMetricItem[] {
  return syntheticPacketHandoffRouteSummaryMetrics.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators(): CaseProofDemoPacketHandoffRouteSummaryIndicatorItem[] {
  return syntheticPacketHandoffRouteSummaryIndicators.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals(): CaseProofDemoPacketHandoffRouteSummarySignalItem[] {
  return syntheticPacketHandoffRouteSummarySignals.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers(): CaseProofDemoPacketHandoffRouteSummaryMarkerItem[] {
  return syntheticPacketHandoffRouteSummaryMarkers.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges(): CaseProofDemoPacketHandoffRouteSummaryBadgeItem[] {
  return syntheticPacketHandoffRouteSummaryBadges.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips(): CaseProofDemoPacketHandoffRouteSummaryChipItem[] {
  return syntheticPacketHandoffRouteSummaryChips.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens(): CaseProofDemoPacketHandoffRouteSummaryTokenItem[] {
  return syntheticPacketHandoffRouteSummaryTokens.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags(): CaseProofDemoPacketHandoffRouteSummaryTagItem[] {
  return syntheticPacketHandoffRouteSummaryTags.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels(): CaseProofDemoPacketHandoffRouteSummaryLabelItem[] {
  return syntheticPacketHandoffRouteSummaryLabels.map((item) => ({ ...item }));
}

export function getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills(): CaseProofDemoPacketHandoffRouteSummaryPillItem[] {
  return syntheticPacketHandoffRouteSummaryPills.map((item) => ({ ...item }));
}

export function summarizeCaseProofDemoWorkflowPreview(
  preview: CaseProofDemoWorkflowPreview
): CaseProofDemoWorkflowSummary {
  const attention = preview.steps.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: preview.steps.length,
    attention,
    ready: preview.steps.length - attention
  };
}

export function summarizeCaseProofDemoWorkflowChecklist(
  checklist: CaseProofDemoWorkflowChecklistItem[]
): CaseProofDemoWorkflowChecklistSummary {
  const ready = checklist.filter((item) => item.tone === "good").length;
  const attention = checklist.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: checklist.length,
    ready,
    attention,
    locked: checklist.length - ready - attention
  };
}

export function summarizeCaseProofDemoPacketRequirements(
  requirements: CaseProofDemoPacketRequirementRow[]
): CaseProofDemoPacketRequirementSummary {
  const ready = requirements.filter((item) => item.tone === "good").length;
  const attention = requirements.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: requirements.length,
    ready,
    attention,
    locked: requirements.length - ready - attention
  };
}

export function summarizeCaseProofDemoPacketNextSteps(
  nextSteps: CaseProofDemoPacketNextStep[]
): CaseProofDemoPacketNextStepSummary {
  const clear = nextSteps.filter((item) => item.tone === "good").length;
  const review = nextSteps.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: nextSteps.length,
    clear,
    review,
    parked: nextSteps.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketTimeline(
  timeline: CaseProofDemoPacketTimelineItem[]
): CaseProofDemoPacketTimelineSummary {
  const complete = timeline.filter((item) => item.tone === "good").length;
  const review = timeline.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: timeline.length,
    complete,
    review,
    waiting: timeline.length - complete - review
  };
}

export function summarizeCaseProofDemoPacketOverview(
  overview: CaseProofDemoPacketOverviewItem[]
): CaseProofDemoPacketOverviewSummary {
  const clear = overview.filter((item) => item.tone === "good").length;
  const review = overview.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: overview.length,
    clear,
    review,
    waiting: overview.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketReadinessRollup(
  rollup: CaseProofDemoPacketReadinessRollupItem[]
): CaseProofDemoPacketReadinessRollupSummary {
  const ready = rollup.filter((item) => item.tone === "good").length;
  const review = rollup.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: rollup.length,
    ready,
    review,
    parked: rollup.length - ready - review
  };
}

export function summarizeCaseProofDemoPacketReleaseReadiness(
  releaseReadiness: CaseProofDemoPacketReleaseReadinessItem[]
): CaseProofDemoPacketReleaseReadinessSummary {
  const clear = releaseReadiness.filter((item) => item.tone === "good").length;
  const review = releaseReadiness.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: releaseReadiness.length,
    clear,
    review,
    locked: releaseReadiness.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffBoundary(
  boundary: CaseProofDemoPacketHandoffBoundaryItem[]
): CaseProofDemoPacketHandoffBoundarySummary {
  const clear = boundary.filter((item) => item.tone === "good").length;
  const review = boundary.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: boundary.length,
    clear,
    review,
    blocked: boundary.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffGuardrails(
  guardrails: CaseProofDemoPacketHandoffGuardrailItem[]
): CaseProofDemoPacketHandoffGuardrailSummary {
  const clear = guardrails.filter((item) => item.tone === "good").length;
  const review = guardrails.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: guardrails.length,
    clear,
    review,
    blocked: guardrails.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffBlockers(
  blockers: CaseProofDemoPacketHandoffBlockerItem[]
): CaseProofDemoPacketHandoffBlockerSummary {
  const clear = blockers.filter((item) => item.tone === "good").length;
  const review = blockers.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: blockers.length,
    clear,
    review,
    blocked: blockers.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffDependencies(
  dependencies: CaseProofDemoPacketHandoffDependencyItem[]
): CaseProofDemoPacketHandoffDependencySummary {
  const clear = dependencies.filter((item) => item.tone === "good").length;
  const review = dependencies.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: dependencies.length,
    clear,
    review,
    blocked: dependencies.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffReviewStates(
  reviewStates: CaseProofDemoPacketHandoffReviewStateItem[]
): CaseProofDemoPacketHandoffReviewStateSummary {
  const clear = reviewStates.filter((item) => item.tone === "good").length;
  const review = reviewStates.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: reviewStates.length,
    clear,
    review,
    blocked: reviewStates.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffExceptions(
  exceptions: CaseProofDemoPacketHandoffExceptionItem[]
): CaseProofDemoPacketHandoffExceptionSummary {
  const clear = exceptions.filter((item) => item.tone === "good").length;
  const review = exceptions.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: exceptions.length,
    clear,
    review,
    blocked: exceptions.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffCompletions(
  completions: CaseProofDemoPacketHandoffCompletionItem[]
): CaseProofDemoPacketHandoffCompletionSummary {
  const clear = completions.filter((item) => item.tone === "good").length;
  const review = completions.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: completions.length,
    clear,
    review,
    blocked: completions.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffOutcomes(
  outcomes: CaseProofDemoPacketHandoffOutcomeItem[]
): CaseProofDemoPacketHandoffOutcomeSummary {
  const clear = outcomes.filter((item) => item.tone === "good").length;
  const review = outcomes.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: outcomes.length,
    clear,
    review,
    blocked: outcomes.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffReadinessToRoute(
  readiness: CaseProofDemoPacketHandoffReadinessToRouteItem[]
): CaseProofDemoPacketHandoffReadinessToRouteSummary {
  const clear = readiness.filter((item) => item.tone === "good").length;
  const review = readiness.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: readiness.length,
    clear,
    review,
    blocked: readiness.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteBlockers(
  blockers: CaseProofDemoPacketHandoffRouteBlockerItem[]
): CaseProofDemoPacketHandoffRouteBlockerSummary {
  const clear = blockers.filter((item) => item.tone === "good").length;
  const review = blockers.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: blockers.length,
    clear,
    review,
    blocked: blockers.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteChoices(
  choices: CaseProofDemoPacketHandoffRouteChoiceItem[]
): CaseProofDemoPacketHandoffRouteChoiceSummary {
  const clear = choices.filter((item) => item.tone === "good").length;
  const review = choices.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: choices.length,
    clear,
    review,
    blocked: choices.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteReviews(
  reviews: CaseProofDemoPacketHandoffRouteReviewItem[]
): CaseProofDemoPacketHandoffRouteReviewSummary {
  const clear = reviews.filter((item) => item.tone === "good").length;
  const review = reviews.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: reviews.length,
    clear,
    review,
    blocked: reviews.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteConfirmations(
  confirmations: CaseProofDemoPacketHandoffRouteConfirmationItem[]
): CaseProofDemoPacketHandoffRouteConfirmationSummary {
  const clear = confirmations.filter((item) => item.tone === "good").length;
  const review = confirmations.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: confirmations.length,
    clear,
    review,
    blocked: confirmations.length - clear - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteReadinessReviews(
  reviews: CaseProofDemoPacketHandoffRouteReadinessReviewItem[]
): CaseProofDemoPacketHandoffRouteReadinessReviewSummary {
  const ready = reviews.filter((item) => item.tone === "good").length;
  const review = reviews.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: reviews.length,
    ready,
    review,
    parked: reviews.length - ready - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRoutePreflights(
  preflights: CaseProofDemoPacketHandoffRoutePreflightItem[]
): CaseProofDemoPacketHandoffRoutePreflightSummary {
  const ready = preflights.filter((item) => item.tone === "good").length;
  const review = preflights.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: preflights.length,
    ready,
    review,
    parked: preflights.length - ready - review
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteFinalChecks(
  checks: CaseProofDemoPacketHandoffRouteFinalCheckItem[]
): CaseProofDemoPacketHandoffRouteFinalCheckSummary {
  const visible = checks.filter((item) => item.statusLabel === "Visible").length;
  const open = checks.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = checks.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: checks.length,
    visible,
    open,
    parked: checks.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryCards(
  cards: CaseProofDemoPacketHandoffRouteSummaryCardItem[]
): CaseProofDemoPacketHandoffRouteSummaryCardSummary {
  const visible = cards.filter((item) => item.statusLabel === "Visible").length;
  const open = cards.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = cards.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: cards.length,
    visible,
    open,
    parked: cards.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryDetails(
  details: CaseProofDemoPacketHandoffRouteSummaryDetailItem[]
): CaseProofDemoPacketHandoffRouteSummaryDetailSummary {
  const visible = details.filter((item) => item.statusLabel === "Visible").length;
  const open = details.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = details.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: details.length,
    visible,
    open,
    parked: details.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryNotes(
  notes: CaseProofDemoPacketHandoffRouteSummaryNoteItem[]
): CaseProofDemoPacketHandoffRouteSummaryNoteSummary {
  const visible = notes.filter((item) => item.statusLabel === "Visible").length;
  const open = notes.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = notes.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: notes.length,
    visible,
    open,
    parked: notes.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses(
  statuses: CaseProofDemoPacketHandoffRouteSummaryStatusItem[]
): CaseProofDemoPacketHandoffRouteSummaryStatusSummary {
  const visible = statuses.filter((item) => item.statusLabel === "Visible").length;
  const open = statuses.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = statuses.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: statuses.length,
    visible,
    open,
    parked: statuses.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts(
  verdicts: CaseProofDemoPacketHandoffRouteSummaryVerdictItem[]
): CaseProofDemoPacketHandoffRouteSummaryVerdictSummary {
  const visible = verdicts.filter((item) => item.statusLabel === "Visible").length;
  const open = verdicts.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = verdicts.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: verdicts.length,
    visible,
    open,
    parked: verdicts.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions(
  decisions: CaseProofDemoPacketHandoffRouteSummaryDecisionItem[]
): CaseProofDemoPacketHandoffRouteSummaryDecisionSummary {
  const visible = decisions.filter((item) => item.statusLabel === "Visible").length;
  const open = decisions.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = decisions.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: decisions.length,
    visible,
    open,
    parked: decisions.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews(
  staffReviews: CaseProofDemoPacketHandoffRouteSummaryStaffReviewItem[]
): CaseProofDemoPacketHandoffRouteSummaryStaffReviewSummary {
  const visible = staffReviews.filter((item) => item.statusLabel === "Visible").length;
  const open = staffReviews.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = staffReviews.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: staffReviews.length,
    visible,
    open,
    parked: staffReviews.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps(
  followUps: CaseProofDemoPacketHandoffRouteSummaryFollowUpItem[]
): CaseProofDemoPacketHandoffRouteSummaryFollowUpSummary {
  const visible = followUps.filter((item) => item.statusLabel === "Visible").length;
  const open = followUps.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = followUps.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: followUps.length,
    visible,
    open,
    parked: followUps.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists(
  watchlists: CaseProofDemoPacketHandoffRouteSummaryWatchlistItem[]
): CaseProofDemoPacketHandoffRouteSummaryWatchlistSummary {
  const visible = watchlists.filter((item) => item.statusLabel === "Visible").length;
  const open = watchlists.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = watchlists.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: watchlists.length,
    visible,
    open,
    parked: watchlists.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions(
  attentions: CaseProofDemoPacketHandoffRouteSummaryAttentionItem[]
): CaseProofDemoPacketHandoffRouteSummaryAttentionSummary {
  const visible = attentions.filter((item) => item.statusLabel === "Visible").length;
  const open = attentions.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = attentions.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: attentions.length,
    visible,
    open,
    parked: attentions.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations(
  escalations: CaseProofDemoPacketHandoffRouteSummaryEscalationItem[]
): CaseProofDemoPacketHandoffRouteSummaryEscalationSummary {
  const visible = escalations.filter((item) => item.statusLabel === "Visible").length;
  const open = escalations.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = escalations.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: escalations.length,
    visible,
    open,
    parked: escalations.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions(
  resolutions: CaseProofDemoPacketHandoffRouteSummaryResolutionItem[]
): CaseProofDemoPacketHandoffRouteSummaryResolutionSummary {
  const visible = resolutions.filter((item) => item.statusLabel === "Visible").length;
  const open = resolutions.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = resolutions.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: resolutions.length,
    visible,
    open,
    parked: resolutions.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryClosures(
  closures: CaseProofDemoPacketHandoffRouteSummaryClosureItem[]
): CaseProofDemoPacketHandoffRouteSummaryClosureSummary {
  const visible = closures.filter((item) => item.statusLabel === "Visible").length;
  const open = closures.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = closures.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: closures.length,
    visible,
    open,
    parked: closures.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps(
  recaps: CaseProofDemoPacketHandoffRouteSummaryRecapItem[]
): CaseProofDemoPacketHandoffRouteSummaryRecapSummary {
  const visible = recaps.filter((item) => item.statusLabel === "Visible").length;
  const open = recaps.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = recaps.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: recaps.length,
    visible,
    open,
    parked: recaps.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts(
  readouts: CaseProofDemoPacketHandoffRouteSummaryReadoutItem[]
): CaseProofDemoPacketHandoffRouteSummaryReadoutSummary {
  const visible = readouts.filter((item) => item.statusLabel === "Visible").length;
  const open = readouts.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = readouts.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: readouts.length,
    visible,
    open,
    parked: readouts.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs(
  briefs: CaseProofDemoPacketHandoffRouteSummaryBriefItem[]
): CaseProofDemoPacketHandoffRouteSummaryBriefSummary {
  const visible = briefs.filter((item) => item.statusLabel === "Visible").length;
  const open = briefs.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = briefs.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: briefs.length,
    visible,
    open,
    parked: briefs.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryDigests(
  digests: CaseProofDemoPacketHandoffRouteSummaryDigestItem[]
): CaseProofDemoPacketHandoffRouteSummaryDigestSummary {
  const visible = digests.filter((item) => item.statusLabel === "Visible").length;
  const open = digests.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = digests.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: digests.length,
    visible,
    open,
    parked: digests.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots(
  snapshots: CaseProofDemoPacketHandoffRouteSummarySnapshotItem[]
): CaseProofDemoPacketHandoffRouteSummarySnapshotSummary {
  const visible = snapshots.filter((item) => item.statusLabel === "Visible").length;
  const open = snapshots.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = snapshots.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: snapshots.length,
    visible,
    open,
    parked: snapshots.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews(
  overviews: CaseProofDemoPacketHandoffRouteSummaryOverviewItem[]
): CaseProofDemoPacketHandoffRouteSummaryOverviewSummary {
  const visible = overviews.filter((item) => item.statusLabel === "Visible").length;
  const open = overviews.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = overviews.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: overviews.length,
    visible,
    open,
    parked: overviews.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryStates(
  states: CaseProofDemoPacketHandoffRouteSummaryStateItem[]
): CaseProofDemoPacketHandoffRouteSummaryStateSummary {
  const visible = states.filter((item) => item.statusLabel === "Visible").length;
  const open = states.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = states.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: states.length,
    visible,
    open,
    parked: states.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryQueues(
  queues: CaseProofDemoPacketHandoffRouteSummaryQueueItem[]
): CaseProofDemoPacketHandoffRouteSummaryQueueSummary {
  const visible = queues.filter((item) => item.statusLabel === "Visible").length;
  const open = queues.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = queues.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: queues.length,
    visible,
    open,
    parked: queues.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryBoards(
  boards: CaseProofDemoPacketHandoffRouteSummaryBoardItem[]
): CaseProofDemoPacketHandoffRouteSummaryBoardSummary {
  const visible = boards.filter((item) => item.statusLabel === "Visible").length;
  const open = boards.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = boards.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: boards.length,
    visible,
    open,
    parked: boards.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryGrids(
  grids: CaseProofDemoPacketHandoffRouteSummaryGridItem[]
): CaseProofDemoPacketHandoffRouteSummaryGridSummary {
  const visible = grids.filter((item) => item.statusLabel === "Visible").length;
  const open = grids.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = grids.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: grids.length,
    visible,
    open,
    parked: grids.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryPanels(
  panels: CaseProofDemoPacketHandoffRouteSummaryPanelItem[]
): CaseProofDemoPacketHandoffRouteSummaryPanelSummary {
  const visible = panels.filter((item) => item.statusLabel === "Visible").length;
  const open = panels.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = panels.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: panels.length,
    visible,
    open,
    parked: panels.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts(
  layouts: CaseProofDemoPacketHandoffRouteSummaryLayoutItem[]
): CaseProofDemoPacketHandoffRouteSummaryLayoutSummary {
  const visible = layouts.filter((item) => item.statusLabel === "Visible").length;
  const open = layouts.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = layouts.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: layouts.length,
    visible,
    open,
    parked: layouts.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryStacks(
  stacks: CaseProofDemoPacketHandoffRouteSummaryStackItem[]
): CaseProofDemoPacketHandoffRouteSummaryStackSummary {
  const visible = stacks.filter((item) => item.statusLabel === "Visible").length;
  const open = stacks.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = stacks.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: stacks.length,
    visible,
    open,
    parked: stacks.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryLists(
  lists: CaseProofDemoPacketHandoffRouteSummaryListItem[]
): CaseProofDemoPacketHandoffRouteSummaryListSummary {
  const visible = lists.filter((item) => item.statusLabel === "Visible").length;
  const open = lists.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = lists.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: lists.length,
    visible,
    open,
    parked: lists.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryTables(
  tables: CaseProofDemoPacketHandoffRouteSummaryTableItem[]
): CaseProofDemoPacketHandoffRouteSummaryTableSummary {
  const visible = tables.filter((item) => item.statusLabel === "Visible").length;
  const open = tables.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = tables.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: tables.length,
    visible,
    open,
    parked: tables.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryRows(
  rows: CaseProofDemoPacketHandoffRouteSummaryRowItem[]
): CaseProofDemoPacketHandoffRouteSummaryRowSummary {
  const visible = rows.filter((item) => item.statusLabel === "Visible").length;
  const open = rows.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = rows.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: rows.length,
    visible,
    open,
    parked: rows.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryColumns(
  columns: CaseProofDemoPacketHandoffRouteSummaryColumnItem[]
): CaseProofDemoPacketHandoffRouteSummaryColumnSummary {
  const visible = columns.filter((item) => item.statusLabel === "Visible").length;
  const open = columns.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = columns.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: columns.length,
    visible,
    open,
    parked: columns.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryCells(
  cells: CaseProofDemoPacketHandoffRouteSummaryCellItem[]
): CaseProofDemoPacketHandoffRouteSummaryCellSummary {
  const visible = cells.filter((item) => item.statusLabel === "Visible").length;
  const open = cells.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = cells.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: cells.length,
    visible,
    open,
    parked: cells.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryFields(
  fields: CaseProofDemoPacketHandoffRouteSummaryFieldItem[]
): CaseProofDemoPacketHandoffRouteSummaryFieldSummary {
  const visible = fields.filter((item) => item.statusLabel === "Visible").length;
  const open = fields.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = fields.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: fields.length,
    visible,
    open,
    parked: fields.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryValues(
  values: CaseProofDemoPacketHandoffRouteSummaryValueItem[]
): CaseProofDemoPacketHandoffRouteSummaryValueSummary {
  const visible = values.filter((item) => item.statusLabel === "Visible").length;
  const open = values.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = values.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: values.length,
    visible,
    open,
    parked: values.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics(
  metrics: CaseProofDemoPacketHandoffRouteSummaryMetricItem[]
): CaseProofDemoPacketHandoffRouteSummaryMetricSummary {
  const visible = metrics.filter((item) => item.statusLabel === "Visible").length;
  const open = metrics.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = metrics.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: metrics.length,
    visible,
    open,
    parked: metrics.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators(
  indicators: CaseProofDemoPacketHandoffRouteSummaryIndicatorItem[]
): CaseProofDemoPacketHandoffRouteSummaryIndicatorSummary {
  const visible = indicators.filter((item) => item.statusLabel === "Visible").length;
  const open = indicators.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = indicators.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: indicators.length,
    visible,
    open,
    parked: indicators.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummarySignals(
  signals: CaseProofDemoPacketHandoffRouteSummarySignalItem[]
): CaseProofDemoPacketHandoffRouteSummarySignalSummary {
  const visible = signals.filter((item) => item.statusLabel === "Visible").length;
  const open = signals.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = signals.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: signals.length,
    visible,
    open,
    parked: signals.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers(
  markers: CaseProofDemoPacketHandoffRouteSummaryMarkerItem[]
): CaseProofDemoPacketHandoffRouteSummaryMarkerSummary {
  const visible = markers.filter((item) => item.statusLabel === "Visible").length;
  const open = markers.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = markers.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: markers.length,
    visible,
    open,
    parked: markers.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryBadges(
  badges: CaseProofDemoPacketHandoffRouteSummaryBadgeItem[]
): CaseProofDemoPacketHandoffRouteSummaryBadgeSummary {
  const visible = badges.filter((item) => item.statusLabel === "Visible").length;
  const open = badges.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = badges.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: badges.length,
    visible,
    open,
    parked: badges.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryChips(
  chips: CaseProofDemoPacketHandoffRouteSummaryChipItem[]
): CaseProofDemoPacketHandoffRouteSummaryChipSummary {
  const visible = chips.filter((item) => item.statusLabel === "Visible").length;
  const open = chips.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = chips.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: chips.length,
    visible,
    open,
    parked: chips.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryTokens(
  tokens: CaseProofDemoPacketHandoffRouteSummaryTokenItem[]
): CaseProofDemoPacketHandoffRouteSummaryTokenSummary {
  const visible = tokens.filter((item) => item.statusLabel === "Visible").length;
  const open = tokens.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = tokens.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: tokens.length,
    visible,
    open,
    parked: tokens.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryTags(
  tags: CaseProofDemoPacketHandoffRouteSummaryTagItem[]
): CaseProofDemoPacketHandoffRouteSummaryTagSummary {
  const visible = tags.filter((item) => item.statusLabel === "Visible").length;
  const open = tags.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = tags.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: tags.length,
    visible,
    open,
    parked: tags.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryLabels(
  labels: CaseProofDemoPacketHandoffRouteSummaryLabelItem[]
): CaseProofDemoPacketHandoffRouteSummaryLabelSummary {
  const visible = labels.filter((item) => item.statusLabel === "Visible").length;
  const open = labels.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = labels.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: labels.length,
    visible,
    open,
    parked: labels.length - visible - open - outsideDemo,
    outsideDemo
  };
}

export function summarizeCaseProofDemoPacketHandoffRouteSummaryPills(
  pills: CaseProofDemoPacketHandoffRouteSummaryPillItem[]
): CaseProofDemoPacketHandoffRouteSummaryPillSummary {
  const visible = pills.filter((item) => item.statusLabel === "Visible").length;
  const open = pills.filter((item) => item.statusLabel === "Open item").length;
  const outsideDemo = pills.filter((item) => item.statusLabel === "Outside demo").length;
  return {
    total: pills.length,
    visible,
    open,
    parked: pills.length - visible - open - outsideDemo,
    outsideDemo
  };
}

function step(
  key: string,
  label: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoWorkflowStep {
  return Object.freeze({
    key,
    label,
    statusLabel,
    detail,
    tone
  });
}

function packetNextStep(
  key: string,
  item: string,
  statusLabel: string,
  ownerLabel: string,
  nextStep: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketNextStep {
  return Object.freeze({
    key,
    item,
    statusLabel,
    ownerLabel,
    nextStep,
    tone
  });
}

function packetTimelineItem(
  key: string,
  milestone: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketTimelineItem {
  return Object.freeze({
    key,
    milestone,
    statusLabel,
    detail,
    tone
  });
}

function packetOverviewItem(
  key: string,
  area: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketOverviewItem {
  return Object.freeze({
    key,
    area,
    statusLabel,
    detail,
    tone
  });
}

function packetReadinessRollupItem(
  key: string,
  checkpoint: string,
  readinessLabel: string,
  reason: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketReadinessRollupItem {
  return Object.freeze({
    key,
    checkpoint,
    readinessLabel,
    reason,
    tone
  });
}

function packetReleaseReadinessItem(
  key: string,
  gate: string,
  readinessLabel: string,
  reason: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketReleaseReadinessItem {
  return Object.freeze({
    key,
    gate,
    readinessLabel,
    reason,
    tone
  });
}

function packetHandoffBoundaryItem(
  key: string,
  boundary: string,
  statusLabel: string,
  guardrail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffBoundaryItem {
  return Object.freeze({
    key,
    boundary,
    statusLabel,
    guardrail,
    tone
  });
}

function packetHandoffGuardrailItem(
  key: string,
  guardrail: string,
  statusLabel: string,
  evidence: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffGuardrailItem {
  return Object.freeze({
    key,
    guardrail,
    statusLabel,
    evidence,
    tone
  });
}

function packetHandoffBlockerItem(
  key: string,
  blocker: string,
  statusLabel: string,
  reason: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffBlockerItem {
  return Object.freeze({
    key,
    blocker,
    statusLabel,
    reason,
    tone
  });
}

function packetHandoffDependencyItem(
  key: string,
  dependency: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffDependencyItem {
  return Object.freeze({
    key,
    dependency,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffReviewStateItem(
  key: string,
  reviewArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffReviewStateItem {
  return Object.freeze({
    key,
    reviewArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffExceptionItem(
  key: string,
  exceptionArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffExceptionItem {
  return Object.freeze({
    key,
    exceptionArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffCompletionItem(
  key: string,
  completionArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffCompletionItem {
  return Object.freeze({
    key,
    completionArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffOutcomeItem(
  key: string,
  outcomeArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffOutcomeItem {
  return Object.freeze({
    key,
    outcomeArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffReadinessToRouteItem(
  key: string,
  readinessArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffReadinessToRouteItem {
  return Object.freeze({
    key,
    readinessArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteBlockerItem(
  key: string,
  blockerArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteBlockerItem {
  return Object.freeze({
    key,
    blockerArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteChoiceItem(
  key: string,
  choiceArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteChoiceItem {
  return Object.freeze({
    key,
    choiceArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteReviewItem(
  key: string,
  routeReviewArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteReviewItem {
  return Object.freeze({
    key,
    routeReviewArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteConfirmationItem(
  key: string,
  routeConfirmationArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteConfirmationItem {
  return Object.freeze({
    key,
    routeConfirmationArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteReadinessReviewItem(
  key: string,
  routeReadinessReviewArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteReadinessReviewItem {
  return Object.freeze({
    key,
    routeReadinessReviewArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRoutePreflightItem(
  key: string,
  routePreflightArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRoutePreflightItem {
  return Object.freeze({
    key,
    routePreflightArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteFinalCheckItem(
  key: string,
  routeFinalCheckArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteFinalCheckItem {
  return Object.freeze({
    key,
    routeFinalCheckArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryCardItem(
  key: string,
  routeSummaryCardArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryCardItem {
  return Object.freeze({
    key,
    routeSummaryCardArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryDetailItem(
  key: string,
  routeSummaryDetailArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryDetailItem {
  return Object.freeze({
    key,
    routeSummaryDetailArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryNoteItem(
  key: string,
  routeSummaryNoteArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryNoteItem {
  return Object.freeze({
    key,
    routeSummaryNoteArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryStatusItem(
  key: string,
  routeSummaryStatusArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryStatusItem {
  return Object.freeze({
    key,
    routeSummaryStatusArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryVerdictItem(
  key: string,
  routeSummaryVerdictArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryVerdictItem {
  return Object.freeze({
    key,
    routeSummaryVerdictArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryDecisionItem(
  key: string,
  routeSummaryDecisionArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryDecisionItem {
  return Object.freeze({
    key,
    routeSummaryDecisionArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryStaffReviewItem(
  key: string,
  routeSummaryStaffReviewArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryStaffReviewItem {
  return Object.freeze({
    key,
    routeSummaryStaffReviewArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryFollowUpItem(
  key: string,
  routeSummaryFollowUpArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryFollowUpItem {
  return Object.freeze({
    key,
    routeSummaryFollowUpArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryWatchlistItem(
  key: string,
  routeSummaryWatchlistArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryWatchlistItem {
  return Object.freeze({
    key,
    routeSummaryWatchlistArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryAttentionItem(
  key: string,
  routeSummaryAttentionArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryAttentionItem {
  return Object.freeze({
    key,
    routeSummaryAttentionArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryEscalationItem(
  key: string,
  routeSummaryEscalationArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryEscalationItem {
  return Object.freeze({
    key,
    routeSummaryEscalationArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryResolutionItem(
  key: string,
  routeSummaryResolutionArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryResolutionItem {
  return Object.freeze({
    key,
    routeSummaryResolutionArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryClosureItem(
  key: string,
  routeSummaryClosureArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryClosureItem {
  return Object.freeze({
    key,
    routeSummaryClosureArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryRecapItem(
  key: string,
  routeSummaryRecapArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryRecapItem {
  return Object.freeze({
    key,
    routeSummaryRecapArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryReadoutItem(
  key: string,
  routeSummaryReadoutArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryReadoutItem {
  return Object.freeze({
    key,
    routeSummaryReadoutArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryBriefItem(
  key: string,
  routeSummaryBriefArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryBriefItem {
  return Object.freeze({
    key,
    routeSummaryBriefArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryDigestItem(
  key: string,
  routeSummaryDigestArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryDigestItem {
  return Object.freeze({
    key,
    routeSummaryDigestArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummarySnapshotItem(
  key: string,
  routeSummarySnapshotArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummarySnapshotItem {
  return Object.freeze({
    key,
    routeSummarySnapshotArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryOverviewItem(
  key: string,
  routeSummaryOverviewArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryOverviewItem {
  return Object.freeze({
    key,
    routeSummaryOverviewArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryStateItem(
  key: string,
  routeSummaryStateArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryStateItem {
  return Object.freeze({
    key,
    routeSummaryStateArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryQueueItem(
  key: string,
  routeSummaryQueueArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryQueueItem {
  return Object.freeze({
    key,
    routeSummaryQueueArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryBoardItem(
  key: string,
  routeSummaryBoardArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryBoardItem {
  return Object.freeze({
    key,
    routeSummaryBoardArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryGridItem(
  key: string,
  routeSummaryGridArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryGridItem {
  return Object.freeze({
    key,
    routeSummaryGridArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryPanelItem(
  key: string,
  routeSummaryPanelArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryPanelItem {
  return Object.freeze({
    key,
    routeSummaryPanelArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryLayoutItem(
  key: string,
  routeSummaryLayoutArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryLayoutItem {
  return Object.freeze({
    key,
    routeSummaryLayoutArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryStackItem(
  key: string,
  routeSummaryStackArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryStackItem {
  return Object.freeze({
    key,
    routeSummaryStackArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryListItem(
  key: string,
  routeSummaryListArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryListItem {
  return Object.freeze({
    key,
    routeSummaryListArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryTableItem(
  key: string,
  routeSummaryTableArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryTableItem {
  return Object.freeze({
    key,
    routeSummaryTableArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryRowItem(
  key: string,
  routeSummaryRowArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryRowItem {
  return Object.freeze({
    key,
    routeSummaryRowArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryColumnItem(
  key: string,
  routeSummaryColumnArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryColumnItem {
  return Object.freeze({
    key,
    routeSummaryColumnArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryCellItem(
  key: string,
  routeSummaryCellArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryCellItem {
  return Object.freeze({
    key,
    routeSummaryCellArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryFieldItem(
  key: string,
  routeSummaryFieldArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryFieldItem {
  return Object.freeze({
    key,
    routeSummaryFieldArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryValueItem(
  key: string,
  routeSummaryValueArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryValueItem {
  return Object.freeze({
    key,
    routeSummaryValueArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryMetricItem(
  key: string,
  routeSummaryMetricArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryMetricItem {
  return Object.freeze({
    key,
    routeSummaryMetricArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryIndicatorItem(
  key: string,
  routeSummaryIndicatorArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryIndicatorItem {
  return Object.freeze({
    key,
    routeSummaryIndicatorArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummarySignalItem(
  key: string,
  routeSummarySignalArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummarySignalItem {
  return Object.freeze({
    key,
    routeSummarySignalArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryMarkerItem(
  key: string,
  routeSummaryMarkerArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryMarkerItem {
  return Object.freeze({
    key,
    routeSummaryMarkerArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryBadgeItem(
  key: string,
  routeSummaryBadgeArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryBadgeItem {
  return Object.freeze({
    key,
    routeSummaryBadgeArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryChipItem(
  key: string,
  routeSummaryChipArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryChipItem {
  return Object.freeze({
    key,
    routeSummaryChipArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryTokenItem(
  key: string,
  routeSummaryTokenArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryTokenItem {
  return Object.freeze({
    key,
    routeSummaryTokenArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryTagItem(
  key: string,
  routeSummaryTagArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryTagItem {
  return Object.freeze({
    key,
    routeSummaryTagArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryLabelItem(
  key: string,
  routeSummaryLabelArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryLabelItem {
  return Object.freeze({
    key,
    routeSummaryLabelArea,
    statusLabel,
    detail,
    tone
  });
}

function packetHandoffRouteSummaryPillItem(
  key: string,
  routeSummaryPillArea: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketHandoffRouteSummaryPillItem {
  return Object.freeze({
    key,
    routeSummaryPillArea,
    statusLabel,
    detail,
    tone
  });
}

function checklistItem(
  key: string,
  requirement: string,
  statusLabel: string,
  ownerLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoWorkflowChecklistItem {
  return Object.freeze({
    key,
    requirement,
    statusLabel,
    ownerLabel,
    detail,
    tone
  });
}

function packetDetail(key: string, label: string, value: string, detail: string): CaseProofDemoPacketDetailItem {
  return Object.freeze({
    key,
    label,
    value,
    detail
  });
}

function packetRequirement(
  key: string,
  requirement: string,
  statusLabel: string,
  sourceLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoPacketRequirementRow {
  return Object.freeze({
    key,
    requirement,
    statusLabel,
    sourceLabel,
    detail,
    tone
  });
}
