export interface CaseProofSyntheticTrialWorkspaceRecord {
  workspaceId: string;
  accountKind: "demo";
  environment: "demo";
  synthetic: true;
  membershipRole: "owner" | "operator";
}

export const CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT = 3;

export interface CaseProofSyntheticTrialCaseSummary {
  summaryId: string;
  displayOrder: number;
  summaryLabel: string;
  caseType: string;
  workflowStatus: "needs_review" | "ready" | "completed";
  priority: "routine" | "urgent" | "rush";
  readinessStatus: "missing_information" | "ready_for_review" | "reference_complete";
}

export type CaseProofSyntheticTrialCaseSummaryLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      summaries: readonly CaseProofSyntheticTrialCaseSummary[];
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialLabRoute {
  labDirectoryEntryId: string;
  displayName: string;
  routeMode: "manual_review";
  manualPacketAllowed: true;
  seamlessExchangeEligible: false;
  synthetic: true;
}

export interface CaseProofSyntheticTrialLabRouteSummaryBinding {
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
}

export type CaseProofSyntheticTrialLabRouteLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      labRoute: CaseProofSyntheticTrialLabRoute;
      summaryBindings: readonly CaseProofSyntheticTrialLabRouteSummaryBinding[];
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialWorkspaceLookupResult =
  | { status: "not_found" }
  | { status: "ready"; workspace: CaseProofSyntheticTrialWorkspaceRecord }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialWorkspaceCreateResult =
  | { status: "created" | "existing"; workspace: CaseProofSyntheticTrialWorkspaceRecord }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialWorkspaceResetResult =
  | { status: "reset" }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_INVITATION_STATUSES = [
  "pending",
  "accepted",
  "revoked"
] as const;
export const CASEPROOF_SYNTHETIC_TRIAL_INVITATION_CLAIM_TTL_DAYS = 7;

export type CaseProofSyntheticTrialInvitationStatus =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_INVITATION_STATUSES)[number];

export interface CaseProofSyntheticTrialInvitationRecord {
  invitationId: string;
  workspaceId: string;
  status: CaseProofSyntheticTrialInvitationStatus;
  participantRole: "operator";
  delivery: "manual_code_only";
  publicLink: "disabled";
  createdAt: string;
  acceptedAt: string | null;
}

export type CaseProofSyntheticTrialInvitationLookupResult =
  | { status: "ready"; invitation: CaseProofSyntheticTrialInvitationRecord | null }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialInvitationCreateResult =
  | {
      status: "created";
      invitation: CaseProofSyntheticTrialInvitationRecord;
      claimCode: string;
    }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "already_exists" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialInvitationRevokeResult =
  | { status: "revoked" }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialInvitationReplaceResult =
  | {
      status: "replaced";
      invitation: CaseProofSyntheticTrialInvitationRecord;
      claimCode: string;
    }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialInvitationAcceptResult =
  | { status: "accepted"; workspace: CaseProofSyntheticTrialWorkspaceRecord }
  | { status: "not_found" }
  | { status: "already_active" }
  | { status: "already_accepted" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
] as const;

export type CaseProofSyntheticTrialOnboardingStepId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS)[number];

export interface CaseProofSyntheticTrialOnboardingProgress {
  workspaceId: string;
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
  revision: number;
}

export type CaseProofSyntheticTrialOnboardingProgressLookupResult =
  | { status: "not_found" }
  | { status: "ready"; progress: CaseProofSyntheticTrialOnboardingProgress }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialOnboardingProgressSaveResult =
  | { status: "saved"; progress: CaseProofSyntheticTrialOnboardingProgress }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS = [
  "intake",
  "evidence",
  "missing",
  "route",
  "review"
] as const;

export type CaseProofSyntheticTrialReviewCheckpointId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS)[number];

export interface CaseProofSyntheticTrialReviewProgress {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[];
  revision: number;
}

export type CaseProofSyntheticTrialReviewProgressLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      progress: readonly CaseProofSyntheticTrialReviewProgress[];
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialReviewProgressSaveResult =
  | { status: "saved"; progress: CaseProofSyntheticTrialReviewProgress }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialMissingInformationResolution {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  resolutionState: "recorded";
  revision: 1;
  sourceReviewRevision: number;
}

export type CaseProofSyntheticTrialMissingInformationResolutionLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      resolution: CaseProofSyntheticTrialMissingInformationResolution | null;
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialMissingInformationResolutionSaveResult =
  | {
      status: "saved" | "existing";
      resolution: CaseProofSyntheticTrialMissingInformationResolution;
    }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES = [
  "hold_for_missing_information",
  "continue_human_review"
] as const;

export type CaseProofSyntheticTrialProductionHoldChoiceValue =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES)[number];

export interface CaseProofSyntheticTrialProductionHoldChoice {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  choice: CaseProofSyntheticTrialProductionHoldChoiceValue;
  revision: number;
  sourceReviewRevision: number;
  sourceResolutionRevision: 1;
}

export type CaseProofSyntheticTrialProductionHoldChoiceLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      productionHoldChoice: CaseProofSyntheticTrialProductionHoldChoice | null;
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialProductionHoldChoiceSaveResult =
  | {
      status: "saved" | "existing";
      productionHoldChoice: CaseProofSyntheticTrialProductionHoldChoice;
    }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "invalid_transition" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES = [
  "not_started",
  "rehearsal_prepared",
  "rehearsal_recorded"
] as const;

export type CaseProofSyntheticTrialHandoffRehearsalState =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES)[number];

export interface CaseProofSyntheticTrialHandoffRehearsal {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
  state: CaseProofSyntheticTrialHandoffRehearsalState;
  followUpRequired: boolean;
  revision: number;
}

export type CaseProofSyntheticTrialHandoffRehearsalLookupResult =
  | {
      status: "ready";
      workspaceId: string;
      rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
    }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialHandoffRehearsalSaveResult =
  | { status: "saved"; rehearsal: CaseProofSyntheticTrialHandoffRehearsal }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "invalid_transition" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES = [
  "unanswered",
  "clear",
  "needs_follow_up"
] as const;

export type CaseProofSyntheticTrialReportBackChoice =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES)[number];

export interface CaseProofSyntheticTrialReportBack {
  workspaceId: string;
  workflowClarity: CaseProofSyntheticTrialReportBackChoice;
  packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
  missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
  routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
  trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
  /** Revision zero is the unsaved default and requires all five choices to be unanswered. */
  revision: number;
}

export type CaseProofSyntheticTrialReportBackLookupResult =
  | { status: "ready"; reportBack: CaseProofSyntheticTrialReportBack }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialReportBackSaveResult =
  | { status: "saved"; reportBack: CaseProofSyntheticTrialReportBack }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialEvaluationReceipt {
  workspaceId: string;
  contractVersion: 1;
  receiptType: "synthetic_trial_evaluation";
  status: "recorded";
  evaluationVersion: 1;
  synthetic: true;
  sourceReportBackRevision: number;
  recordedAt: string;
  approval: "not_granted";
  humanVerification: "not_proven";
  staging: "not_started";
  production: "closed";
  phi: "excluded";
}

export const CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES = [
  "trial_entry",
  "workspace_setup",
  "packet_review",
  "report_back",
  "readout_next_action"
] as const;

export type CaseProofSyntheticTrialObservationFrictionCategory =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES)[number];

export const CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS = [
  "unfamiliar_dental_tester_observed",
  "assisted_rehearsal"
] as const;

export type CaseProofSyntheticTrialFacilitatedSessionContext =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number];

export type CaseProofSyntheticTrialStoredFacilitatedSessionContext =
  | CaseProofSyntheticTrialFacilitatedSessionContext
  | "not_recorded";

export interface CaseProofSyntheticTrialObservationSessionConditions {
  participantControlledBrowser: true;
  visibleGuidanceOnly: true;
  syntheticDataOnly: true;
}

export interface CaseProofSyntheticTrialObservation {
  workspaceId: string;
  contractVersion: 1;
  observationVersion: 1 | 2;
  status: "recorded";
  sourceReportBackRevision: number;
  frictionCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[];
  facilitatedSessionContext: CaseProofSyntheticTrialStoredFacilitatedSessionContext;
  sessionConditions: CaseProofSyntheticTrialObservationSessionConditions;
  recordedAt: string;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
}

export type CaseProofSyntheticTrialObservationSaveResult =
  | {
      status: "saved" | "existing";
      observation: CaseProofSyntheticTrialObservation;
    }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialFollowUpRetest {
  workspaceId: string;
  contractVersion: 1;
  retestVersion: 1;
  status: "prepared";
  sourceReportBackRevision: number;
  focusCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[];
  facilitatedSessionContext: CaseProofSyntheticTrialStoredFacilitatedSessionContext;
  preparedAt: string;
  attempt: 2;
  attemptLimit: 2;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
}

export type CaseProofSyntheticTrialFollowUpRetestLookupResult =
  | { status: "ready"; followUpRetest: CaseProofSyntheticTrialFollowUpRetest | null }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialFollowUpRetestPrepareResult =
  | {
      status: "prepared" | "existing";
      followUpRetest: CaseProofSyntheticTrialFollowUpRetest;
    }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "attempt_limit_reached" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialEvaluationReceiptSaveResult =
  | { status: "saved"; evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt }
  | { status: "not_found" }
  | { status: "prerequisite_required" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STATUSES = [
  "not_invited",
  "claim_pending",
  "joined"
] as const;

export type CaseProofSyntheticTrialParticipantStatus =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STATUSES)[number];

export const CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES = [
  "not_prepared",
  "ready_for_tester",
  "joined",
  "setup",
  "review",
  "report_back",
  "readout"
] as const;

export type CaseProofSyntheticTrialParticipantStage =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES)[number];

export interface CaseProofSyntheticTrialParticipantReportBack {
  workspaceId: string;
  participantStatus: CaseProofSyntheticTrialParticipantStatus;
  stage: CaseProofSyntheticTrialParticipantStage;
  reportBack: CaseProofSyntheticTrialReportBack | null;
  evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null;
  observation: CaseProofSyntheticTrialObservation | null;
}

export type CaseProofSyntheticTrialParticipantReportBackLookupResult =
  | { status: "ready"; participantReportBack: CaseProofSyntheticTrialParticipantReportBack }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialSnapshotReportBackState = "locked" | "ready";

export interface CaseProofSyntheticTrialWorkspaceSnapshot {
  workspace: CaseProofSyntheticTrialWorkspaceRecord;
  participantStatus: CaseProofSyntheticTrialParticipantStatus;
  onboardingProgress: CaseProofSyntheticTrialOnboardingProgress;
  caseSummaries: readonly CaseProofSyntheticTrialCaseSummary[];
  labRoute: CaseProofSyntheticTrialLabRoute;
  summaryBindings: readonly CaseProofSyntheticTrialLabRouteSummaryBinding[];
  reviewProgress: readonly CaseProofSyntheticTrialReviewProgress[];
  handoffRehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
  reportBackState: CaseProofSyntheticTrialSnapshotReportBackState;
  reportBack: CaseProofSyntheticTrialReportBack | null;
  evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null;
}

export type CaseProofSyntheticTrialWorkspaceSnapshotLookupResult =
  | { status: "ready"; snapshot: CaseProofSyntheticTrialWorkspaceSnapshot }
  | { status: "not_found" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialWorkspaceStore {
  getSnapshotForActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceSnapshotLookupResult>;
  getForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceLookupResult>;
  createForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceCreateResult>;
  resetForActor(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceResetResult>;
  getInvitationForOwnerActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialInvitationLookupResult>;
  createInvitationForOwnerActor?(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialInvitationCreateResult>;
  revokeInvitationForOwnerActor?(
    actorId: string,
    expectedInvitationId: string
  ): Promise<CaseProofSyntheticTrialInvitationRevokeResult>;
  replacePendingInvitationForOwnerActor?(
    actorId: string,
    expectedInvitationId: string
  ): Promise<CaseProofSyntheticTrialInvitationReplaceResult>;
  acceptInvitationForActor?(
    actorId: string,
    claimCode: string
  ): Promise<CaseProofSyntheticTrialInvitationAcceptResult>;
  getOnboardingProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialOnboardingProgressLookupResult>;
  saveOnboardingProgressForActor(
    actorId: string,
    completedStepIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialOnboardingProgressSaveResult>;
  listCaseSummariesForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialCaseSummaryLookupResult>;
  getLabRouteForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialLabRouteLookupResult>;
  listReviewProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialReviewProgressLookupResult>;
  saveReviewProgressForActor(
    actorId: string,
    summaryId: string,
    completedCheckpointIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialReviewProgressSaveResult>;
  getMissingInformationResolutionForParticipantActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialMissingInformationResolutionLookupResult>;
  saveMissingInformationResolutionForParticipantActor?(
    actorId: string,
    summaryId: string,
    expectedWorkspaceId: string,
    expectedReviewRevision: number
  ): Promise<CaseProofSyntheticTrialMissingInformationResolutionSaveResult>;
  getProductionHoldChoiceForParticipantActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialProductionHoldChoiceLookupResult>;
  saveProductionHoldChoiceForParticipantActor?(
    actorId: string,
    summaryId: string,
    choice: CaseProofSyntheticTrialProductionHoldChoiceValue,
    expectedWorkspaceId: string,
    expectedChoiceRevision: number
  ): Promise<CaseProofSyntheticTrialProductionHoldChoiceSaveResult>;
  listHandoffRehearsalsForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialHandoffRehearsalLookupResult>;
  saveHandoffRehearsalForActor(
    actorId: string,
    summaryId: string,
    state: string,
    followUpRequired: boolean,
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialHandoffRehearsalSaveResult>;
  getReportBackForActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialReportBackLookupResult>;
  getParticipantReportBackForOwnerActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialParticipantReportBackLookupResult>;
  saveReportBackForActor?(
    actorId: string,
    choices: Readonly<{
      workflowClarity: string;
      packetEvidenceClarity: string;
      missingInformationClarity: string;
      routeOwnerClarity: string;
      trialReadoutClarity: string;
    }>,
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialReportBackSaveResult>;
  saveEvaluationReceiptForActor?(
    actorId: string,
    expectedWorkspaceId: string,
    expectedReportBackRevision: number
  ): Promise<CaseProofSyntheticTrialEvaluationReceiptSaveResult>;
  saveObservationForOwnerActor?(
    actorId: string,
    frictionCategories: readonly string[],
    facilitatedSessionContext: string,
    sessionConditions: Readonly<{
      participantControlledBrowser: boolean;
      visibleGuidanceOnly: boolean;
      syntheticDataOnly: boolean;
    }>,
    expectedWorkspaceId: string,
    expectedReportBackRevision: number
  ): Promise<CaseProofSyntheticTrialObservationSaveResult>;
  getFollowUpRetestForActor?(
    actorId: string
  ): Promise<CaseProofSyntheticTrialFollowUpRetestLookupResult>;
  prepareFollowUpRetestForOwnerActor?(
    actorId: string,
    expectedWorkspaceId: string,
    expectedReportBackRevision: number
  ): Promise<CaseProofSyntheticTrialFollowUpRetestPrepareResult>;
}

export type ClosableCaseProofSyntheticTrialWorkspaceStore = CaseProofSyntheticTrialWorkspaceStore & {
  close?: () => Promise<void>;
};
