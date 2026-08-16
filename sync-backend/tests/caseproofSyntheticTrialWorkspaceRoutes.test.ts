import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { registerCaseProofSyntheticTrialWorkspaceRoutes } from "../src/routes/caseProofSyntheticTrialWorkspace";
import { testConfig, type AppConfig } from "../src/config";
import type { CaseProofSyntheticTrialWorkspaceStore } from "../src/platform/caseProofSyntheticTrialWorkspaceStore.js";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const invitationId = "22222222-2222-4222-8222-222222222222";
const replacementInvitationId = "44444444-4444-4444-8444-444444444444";
const actorId = "actor-from-auth";
const endpoint = "/v1/caseproof/synthetic-trial-workspace";
const invitationEndpoint = `${endpoint}/invitation`;
const invitePreviewEndpoint = `${endpoint}/invite-preview`;
const acceptInvitationEndpoint = "/v1/caseproof/synthetic-trial-invitations/accept";
const onboardingProgressEndpoint = `${endpoint}/onboarding-progress`;
const caseSummariesEndpoint = `${endpoint}/case-summaries`;
const labRouteEndpoint = `${endpoint}/lab-route`;
const reviewProgressEndpoint = `${endpoint}/review-progress`;
const missingInformationResolutionEndpoint = `${endpoint}/missing-information-resolution`;
const productionHoldChoiceEndpoint = `${endpoint}/production-hold-choice`;
const handoffRehearsalsEndpoint = `${endpoint}/handoff-rehearsals`;
const reportBackEndpoint = `${endpoint}/report-back`;
const participantReportBackEndpoint = `${endpoint}/participant-report-back`;
const evaluationReceiptEndpoint = `${endpoint}/evaluation-receipt`;
const observationEndpoint = `${endpoint}/internal-observation`;
const followUpRetestEndpoint = `${endpoint}/follow-up-retest`;
const snapshotEndpoint = `${endpoint}/snapshot`;
const completedStepIds = ["review-demo-workflow", "inspect-packet-readiness"];
const claimCode = "CPTRIAL-ABCDEFGHJKLMNPQRSTUVWX23";
const labDirectoryEntryId = "33333333-3333-4333-8333-333333333333";

const invitePreview = {
  contractVersion: 1,
  mode: "internal_synthetic_invite_simulation",
  scope: "current_actor_workspace",
  ownerReview: "required",
  landing: "caseproof_trial_start",
  recipientAccess: "none",
  delivery: "disabled",
  workspaceProvisioning: "not_provisioned",
  externalSharing: "disabled",
  production: "closed",
  phi: "excluded",
  uploads: "excluded",
  exchange: "excluded",
  aiRuntime: "excluded"
};

const workspaceRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  accountKind: "demo" as const,
  environment: "demo" as const,
  synthetic: true as const,
  membershipRole: "owner" as const,
  ...extra
});

const invitationRecord = (extra: Record<string, unknown> = {}) => ({
  invitationId,
  workspaceId,
  status: "pending" as const,
  participantRole: "operator" as const,
  delivery: "manual_code_only" as const,
  publicLink: "disabled" as const,
  createdAt: "2026-07-13T12:00:00.000Z",
  acceptedAt: null,
  ...extra
});

const onboardingProgressRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  completedStepIds,
  revision: 2,
  ...extra
});

const caseSummaryRecord = (displayOrder: number, extra: Record<string, unknown> = {}) => ({
  summaryId: `00000000-0000-4000-8000-0000000000${displayOrder.toString().padStart(2, "0")}`,
  displayOrder,
  summaryLabel: [
    "Demo crown readiness review",
    "Demo bridge route review",
    "Completed demo reference"
  ][displayOrder - 1],
  caseType: ["Crown", "Bridge", "Night guard"][displayOrder - 1],
  workflowStatus: ["needs_review", "ready", "completed"][displayOrder - 1],
  priority: displayOrder === 1 ? "urgent" : "routine",
  readinessStatus: ["missing_information", "ready_for_review", "reference_complete"][displayOrder - 1],
  ...extra
});

const caseSummaryRecords = () => [caseSummaryRecord(1), caseSummaryRecord(2), caseSummaryRecord(3)];
const labRouteRecord = (extra: Record<string, unknown> = {}) => ({
  labDirectoryEntryId,
  displayName: "Synthetic Review Lab" as const,
  routeMode: "manual_review" as const,
  manualPacketAllowed: true as const,
  seamlessExchangeEligible: false as const,
  synthetic: true as const,
  ...extra
});
const labRouteSummaryBindings = () =>
  caseSummaryRecords().map(({ summaryId, displayOrder }) => ({
    summaryId,
    displayOrder,
    labDirectoryEntryId
  }));
const reviewProgressRecord = (displayOrder: number, extra: Record<string, unknown> = {}) => ({
  workspaceId,
  summaryId: caseSummaryRecord(displayOrder).summaryId,
  displayOrder,
  completedCheckpointIds: displayOrder === 1 ? ["intake", "evidence"] : [],
  revision: displayOrder === 1 ? 2 : 0,
  ...extra
});
const reviewProgressRecords = () => [
  reviewProgressRecord(1),
  reviewProgressRecord(2),
  reviewProgressRecord(3)
];
const missingInformationResolutionRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  summaryId: caseSummaryRecord(1).summaryId,
  displayOrder: 1,
  resolutionState: "recorded" as const,
  revision: 1 as const,
  sourceReviewRevision: 3,
  ...extra
});
const productionHoldChoiceRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  summaryId: caseSummaryRecord(1).summaryId,
  displayOrder: 1,
  choice: "continue_human_review" as const,
  revision: 1,
  sourceReviewRevision: 3,
  sourceResolutionRevision: 1 as const,
  ...extra
});
const handoffRehearsalRecord = (displayOrder: number, extra: Record<string, unknown> = {}) => ({
  workspaceId,
  summaryId: caseSummaryRecord(displayOrder).summaryId,
  displayOrder,
  labDirectoryEntryId,
  state: "not_started" as const,
  followUpRequired: false,
  revision: 0,
  ...extra
});
const handoffRehearsalRecords = () => [
  handoffRehearsalRecord(1),
  handoffRehearsalRecord(2),
  handoffRehearsalRecord(3)
];
const reportBackRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  workflowClarity: "unanswered" as const,
  packetEvidenceClarity: "clear" as const,
  missingInformationClarity: "needs_follow_up" as const,
  routeOwnerClarity: "clear" as const,
  trialReadoutClarity: "unanswered" as const,
  revision: 2,
  ...extra
});
const evaluationReceiptRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  contractVersion: 1 as const,
  receiptType: "synthetic_trial_evaluation" as const,
  status: "recorded" as const,
  evaluationVersion: 1 as const,
  synthetic: true as const,
  sourceReportBackRevision: 2,
  recordedAt: "2026-07-15T12:00:00.000Z",
  approval: "not_granted" as const,
  humanVerification: "not_proven" as const,
  staging: "not_started" as const,
  production: "closed" as const,
  phi: "excluded" as const,
  ...extra
});
const observationRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  contractVersion: 1 as const,
  observationVersion: 2 as const,
  status: "recorded" as const,
  sourceReportBackRevision: 2,
  frictionCategories: ["trial_entry", "readout_next_action"] as const,
  facilitatedSessionContext: "assisted_rehearsal" as const,
  sessionConditions: {
    participantControlledBrowser: true as const,
    visibleGuidanceOnly: true as const,
    syntheticDataOnly: true as const
  },
  recordedAt: "2026-07-15T12:05:00.000Z",
  observationScope: "facilitated_internal_synthetic" as const,
  independentHumanIdentity: "not_proven" as const,
  outsideLabValidation: "not_claimed" as const,
  approval: "not_granted" as const,
  production: "closed" as const,
  phi: "excluded" as const,
  ...extra
});
const followUpRetestRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  contractVersion: 1 as const,
  retestVersion: 1 as const,
  status: "prepared" as const,
  sourceReportBackRevision: 2,
  focusCategories: ["trial_entry", "readout_next_action"] as const,
  facilitatedSessionContext: "assisted_rehearsal" as const,
  preparedAt: "2026-07-15T12:10:00.000Z",
  attempt: 2 as const,
  attemptLimit: 2 as const,
  observationScope: "facilitated_internal_synthetic" as const,
  independentHumanIdentity: "not_proven" as const,
  outsideLabValidation: "not_claimed" as const,
  approval: "not_granted" as const,
  production: "closed" as const,
  phi: "excluded" as const,
  ...extra
});
const participantReportBackRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  participantStatus: "joined" as const,
  stage: "report_back" as const,
  reportBack: reportBackRecord(),
  evaluationReceipt: null,
  observation: null,
  ...extra
});
const snapshotRecord = (extra: Record<string, unknown> = {}) => ({
  workspace: workspaceRecord(),
  participantStatus: "joined" as const,
  onboardingProgress: onboardingProgressRecord(),
  caseSummaries: caseSummaryRecords(),
  labRoute: labRouteRecord(),
  summaryBindings: labRouteSummaryBindings(),
  reviewProgress: reviewProgressRecords(),
  handoffRehearsals: handoffRehearsalRecords(),
  reportBackState: "locked" as const,
  reportBack: null,
  evaluationReceipt: null,
  ...extra
});
const readySnapshotRecord = (extra: Record<string, unknown> = {}) =>
  snapshotRecord({
    onboardingProgress: onboardingProgressRecord({
      completedStepIds: [
        "review-demo-workflow",
        "inspect-packet-readiness",
        "review-closed-actions",
        "identify-next-safe-action"
      ],
      revision: 4
    }),
    reviewProgress: [1, 2, 3].map((displayOrder) =>
      reviewProgressRecord(displayOrder, {
        completedCheckpointIds: ["intake", "evidence", "missing", "route", "review"],
        revision: 5
      })
    ),
    handoffRehearsals: [1, 2, 3].map((displayOrder) =>
      handoffRehearsalRecord(displayOrder, {
        state: "rehearsal_recorded",
        revision: 2
      })
    ),
    reportBackState: "ready",
    reportBack: reportBackRecord(),
    ...extra
  });

class FakeStore implements CaseProofSyntheticTrialWorkspaceStore {
  readonly calls: Array<{
    method: string;
    actorId: string;
    expectedWorkspaceId?: string;
    expectedInvitationId?: string;
    expectedRevision?: number;
    completedStepIds?: string[];
    summaryId?: string;
    completedCheckpointIds?: string[];
    state?: string;
    followUpRequired?: boolean;
    choices?: Record<string, string>;
    claimCode?: string;
  }> = [];
  lookupResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getForActor"]>> = { status: "not_found" };
  snapshotLookupResult: Awaited<
    ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getSnapshotForActor"]>>
  > = { status: "ready", snapshot: snapshotRecord() as never };
  createResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["createForActor"]>> = {
    status: "created",
    workspace: workspaceRecord()
  };
  resetResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["resetForActor"]>> = { status: "reset" };
  invitationLookupResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getInvitationForOwnerActor"]>>>
  > = { status: "ready", invitation: null };
  invitationCreateResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["createInvitationForOwnerActor"]>>>
  > = { status: "created", invitation: invitationRecord() as never, claimCode };
  invitationRevokeResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["revokeInvitationForOwnerActor"]>>>
  > = { status: "revoked" };
  invitationReplaceResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["replacePendingInvitationForOwnerActor"]>
      >
    >
  > = {
    status: "replaced",
    invitation: invitationRecord({ invitationId: replacementInvitationId }) as never,
    claimCode
  };
  invitationAcceptResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["acceptInvitationForActor"]>>>
  > = {
    status: "accepted",
    workspace: workspaceRecord({ membershipRole: "operator" }) as never
  };
  onboardingProgressLookupResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["getOnboardingProgressForActor"]>
  > = { status: "not_found" };
  onboardingProgressSaveResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveOnboardingProgressForActor"]>
  > = { status: "saved", progress: onboardingProgressRecord() };
  caseSummaryLookupResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["listCaseSummariesForActor"]>
  > = { status: "ready", workspaceId, summaries: caseSummaryRecords() as never };
  labRouteLookupResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["getLabRouteForActor"]>
  > = {
    status: "ready",
    workspaceId,
    labRoute: labRouteRecord(),
    summaryBindings: labRouteSummaryBindings()
  };
  reviewProgressLookupResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["listReviewProgressForActor"]>
  > = { status: "ready", workspaceId, progress: reviewProgressRecords() as never };
  reviewProgressSaveResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveReviewProgressForActor"]>
  > = { status: "saved", progress: reviewProgressRecord(1, { revision: 3 }) as never };
  missingInformationResolutionLookupResult: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["getMissingInformationResolutionForParticipantActor"]
      >
    >
  > = { status: "ready", workspaceId, resolution: null };
  missingInformationResolutionSaveResult: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["saveMissingInformationResolutionForParticipantActor"]
      >
    >
  > = {
    status: "saved",
    resolution: missingInformationResolutionRecord()
  };
  productionHoldChoiceLookupResult: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["getProductionHoldChoiceForParticipantActor"]
      >
    >
  > = { status: "ready", workspaceId, productionHoldChoice: null };
  productionHoldChoiceSaveResult: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["saveProductionHoldChoiceForParticipantActor"]
      >
    >
  > = {
    status: "saved",
    productionHoldChoice: productionHoldChoiceRecord()
  };
  handoffRehearsalLookupResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["listHandoffRehearsalsForActor"]>
  > = { status: "ready", workspaceId, rehearsals: handoffRehearsalRecords() as never };
  handoffRehearsalSaveResult: Awaited<
    ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveHandoffRehearsalForActor"]>
  > = {
    status: "saved",
    rehearsal: handoffRehearsalRecord(1, {
      state: "rehearsal_prepared",
      followUpRequired: true,
      revision: 1
    }) as never
  };
  reportBackLookupResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getReportBackForActor"]>>>
  > = { status: "ready", reportBack: reportBackRecord() as never };
  participantReportBackLookupResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["getParticipantReportBackForOwnerActor"]>
      >
    >
  > = {
    status: "ready",
    participantReportBack: participantReportBackRecord() as never
  };
  reportBackSaveResult: NonNullable<
    Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveReportBackForActor"]>>>
  > = { status: "saved", reportBack: reportBackRecord({ revision: 3 }) as never };
  evaluationReceiptSaveResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveEvaluationReceiptForActor"]>
      >
    >
  > = { status: "saved", evaluationReceipt: evaluationReceiptRecord() };
  observationSaveResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveObservationForOwnerActor"]>
      >
    >
  > = { status: "saved", observation: observationRecord() };
  followUpRetestLookupResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["getFollowUpRetestForActor"]>
      >
    >
  > = { status: "ready", followUpRetest: null };
  followUpRetestPrepareResult: NonNullable<
    Awaited<
      ReturnType<
        NonNullable<CaseProofSyntheticTrialWorkspaceStore["prepareFollowUpRetestForOwnerActor"]>
      >
    >
  > = { status: "prepared", followUpRetest: followUpRetestRecord() };

  async getSnapshotForActor(actorId: string) {
    this.calls.push({ method: "get-snapshot", actorId });
    return this.snapshotLookupResult;
  }

  async getForActor(actorId: string) {
    this.calls.push({ method: "get", actorId });
    return this.lookupResult;
  }

  async createForActor(actorId: string) {
    this.calls.push({ method: "create", actorId });
    return this.createResult;
  }

  async resetForActor(actorId: string, expectedWorkspaceId: string) {
    this.calls.push({ method: "reset", actorId, expectedWorkspaceId });
    return this.resetResult;
  }

  async getInvitationForOwnerActor(actorId: string) {
    this.calls.push({ method: "get-invitation", actorId });
    return this.invitationLookupResult;
  }

  async createInvitationForOwnerActor(actorId: string, expectedWorkspaceId: string) {
    this.calls.push({ method: "create-invitation", actorId, expectedWorkspaceId });
    return this.invitationCreateResult;
  }

  async revokeInvitationForOwnerActor(actorId: string, expectedInvitationId: string) {
    this.calls.push({ method: "revoke-invitation", actorId, expectedInvitationId });
    return this.invitationRevokeResult;
  }

  async replacePendingInvitationForOwnerActor(actorId: string, expectedInvitationId: string) {
    this.calls.push({ method: "replace-invitation", actorId, expectedInvitationId });
    return this.invitationReplaceResult;
  }

  async acceptInvitationForActor(actorId: string, acceptedClaimCode: string) {
    this.calls.push({
      method: "accept-invitation",
      actorId,
      claimCode: acceptedClaimCode
    });
    return this.invitationAcceptResult;
  }

  async getOnboardingProgressForActor(actorId: string) {
    this.calls.push({ method: "get-onboarding-progress", actorId });
    return this.onboardingProgressLookupResult;
  }

  async saveOnboardingProgressForActor(
    actorId: string,
    requestedCompletedStepIds: string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-onboarding-progress",
      actorId,
      completedStepIds: requestedCompletedStepIds,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.onboardingProgressSaveResult;
  }

  async listCaseSummariesForActor(actorId: string) {
    this.calls.push({ method: "list-case-summaries", actorId });
    return this.caseSummaryLookupResult;
  }

  async getLabRouteForActor(actorId: string) {
    this.calls.push({ method: "get-lab-route", actorId });
    return this.labRouteLookupResult;
  }

  async listReviewProgressForActor(actorId: string) {
    this.calls.push({ method: "list-review-progress", actorId });
    return this.reviewProgressLookupResult;
  }

  async saveReviewProgressForActor(
    actorId: string,
    summaryId: string,
    completedCheckpointIds: string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-review-progress",
      actorId,
      summaryId,
      completedCheckpointIds,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.reviewProgressSaveResult;
  }

  async getMissingInformationResolutionForParticipantActor(actorId: string) {
    this.calls.push({ method: "get-missing-information-resolution", actorId });
    return this.missingInformationResolutionLookupResult;
  }

  async saveMissingInformationResolutionForParticipantActor(
    actorId: string,
    summaryId: string,
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-missing-information-resolution",
      actorId,
      summaryId,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.missingInformationResolutionSaveResult;
  }

  async getProductionHoldChoiceForParticipantActor(actorId: string) {
    this.calls.push({ method: "get-production-hold-choice", actorId });
    return this.productionHoldChoiceLookupResult;
  }

  async saveProductionHoldChoiceForParticipantActor(
    actorId: string,
    summaryId: string,
    choice: string,
    expectedWorkspaceId: string,
    expectedChoiceRevision: number
  ) {
    this.calls.push({
      method: "save-production-hold-choice",
      actorId,
      summaryId,
      choice,
      expectedWorkspaceId,
      expectedChoiceRevision
    });
    return this.productionHoldChoiceSaveResult;
  }

  async listHandoffRehearsalsForActor(actorId: string) {
    this.calls.push({ method: "list-handoff-rehearsals", actorId });
    return this.handoffRehearsalLookupResult;
  }

  async saveHandoffRehearsalForActor(
    actorId: string,
    summaryId: string,
    state: string,
    followUpRequired: boolean,
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-handoff-rehearsal",
      actorId,
      summaryId,
      state,
      followUpRequired,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.handoffRehearsalSaveResult;
  }

  async getReportBackForActor(actorId: string) {
    this.calls.push({ method: "get-report-back", actorId });
    return this.reportBackLookupResult;
  }

  async getParticipantReportBackForOwnerActor(actorId: string) {
    this.calls.push({ method: "get-participant-report-back", actorId });
    return this.participantReportBackLookupResult;
  }

  async saveReportBackForActor(
    actorId: string,
    choices: {
      workflowClarity: string;
      packetEvidenceClarity: string;
      missingInformationClarity: string;
      routeOwnerClarity: string;
      trialReadoutClarity: string;
    },
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({ method: "save-report-back", actorId, choices, expectedWorkspaceId, expectedRevision });
    return this.reportBackSaveResult;
  }

  async saveEvaluationReceiptForActor(
    actorId: string,
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-evaluation-receipt",
      actorId,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.evaluationReceiptSaveResult;
  }

  async saveObservationForOwnerActor(
    actorId: string,
    frictionCategories: readonly string[],
    facilitatedSessionContext: string,
    sessionConditions: {
      participantControlledBrowser: boolean;
      visibleGuidanceOnly: boolean;
      syntheticDataOnly: boolean;
    },
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "save-observation",
      actorId,
      frictionCategories,
      facilitatedSessionContext,
      sessionConditions,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.observationSaveResult;
  }

  async getFollowUpRetestForActor(actorId: string) {
    this.calls.push({ method: "get-follow-up-retest", actorId });
    return this.followUpRetestLookupResult;
  }

  async prepareFollowUpRetestForOwnerActor(
    actorId: string,
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    this.calls.push({
      method: "prepare-follow-up-retest",
      actorId,
      expectedWorkspaceId,
      expectedRevision
    });
    return this.followUpRetestPrepareResult;
  }
}

const baseConfig = (): AppConfig & {
  caseProofSyntheticTrialWorkspaceEnabled: boolean;
  caseProofSyntheticCaseSummariesEnabled: boolean;
  caseProofSyntheticTrialReviewProgressEnabled: boolean;
  caseProofSyntheticTrialHandoffRehearsalEnabled: boolean;
} => ({
  ...testConfig(),
  caseProofSyntheticTrialWorkspaceEnabled: true,
  caseProofSyntheticCaseSummariesEnabled: true,
  caseProofSyntheticTrialReviewProgressEnabled: true,
  caseProofSyntheticTrialMissingInformationResolutionEnabled: true,
  caseProofSyntheticTrialProductionHoldChoiceEnabled: true,
  caseProofSyntheticTrialHandoffRehearsalEnabled: true,
  caseProofLabDirectoryEnabled: true
});

function buildRouteApp(
  store: CaseProofSyntheticTrialWorkspaceStore | undefined,
  overrides: Partial<AppConfig> & { caseProofSyntheticTrialWorkspaceEnabled?: boolean } = {}
): FastifyInstance {
  const app = Fastify({ logger: false });
  registerCaseProofSyntheticTrialWorkspaceRoutes(app, {
    ...baseConfig(),
    ...overrides
  }, store);
  app.setErrorHandler((_error, _request, reply) => reply.code(400).send({ error: "request_failed" }));
  return app;
}

function authHeaders(role: "viewer" | "operator" | "admin" = "viewer") {
  return {
    "x-dev-user": actorId,
    "x-dev-role": role
  };
}

const apps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("CaseProof synthetic trial workspace routes", () => {
  it("returns one minimized atomic snapshot to viewer-plus with private no-store headers", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.snapshotLookupResult = {
        status: "ready",
        snapshot: readySnapshotRecord({
          actorId: "hidden",
          caseSummaries: caseSummaryRecords().map((summary) => ({ ...summary, patientName: "hidden" })),
          reportBack: reportBackRecord({ note: "hidden" })
        }) as never
      };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: snapshotEndpoint,
        headers: authHeaders(role)
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(readySnapshotRecord());
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(String(response.headers.vary).split(/,\s*/u)).toEqual(
        expect.arrayContaining(["Authorization", "X-Dev-User", "X-Dev-Role"])
      );
      expect(JSON.stringify(response.json())).not.toMatch(/actorId|patientName|note/iu);
      expect(store.calls).toEqual([{ method: "get-snapshot", actorId }]);
    }
  });

  it("keeps the snapshot disabled before auth and rejects query or body input before store access", async () => {
    for (const overrides of [
      { caseProofSyntheticTrialWorkspaceEnabled: false },
      { caseProofSyntheticCaseSummariesEnabled: false },
      { caseProofSyntheticTrialReviewProgressEnabled: false },
      { caseProofLabDirectoryEnabled: false },
      { caseProofSyntheticTrialHandoffRehearsalEnabled: false }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store, { ...overrides, devAuthEnabled: false });
      apps.push(app);
      const response = await app.inject({ method: "GET", url: snapshotEndpoint });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(store.calls).toEqual([]);
    }

    const unauthenticatedStore = new FakeStore();
    const unauthenticatedApp = buildRouteApp(unauthenticatedStore, { devAuthEnabled: false });
    apps.push(unauthenticatedApp);
    const unauthenticated = await unauthenticatedApp.inject({ method: "GET", url: snapshotEndpoint });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.headers["cache-control"]).toBe("no-store, private");
    expect(unauthenticatedStore.calls).toEqual([]);

    for (const request of [
      { url: `${snapshotEndpoint}?workspaceId=${workspaceId}` },
      {
        url: snapshotEndpoint,
        headers: { "content-type": "application/json", "content-length": "21" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "GET",
        headers: { ...authHeaders(), ...request.headers },
        url: request.url,
        payload: request.payload
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }
  });

  it("maps snapshot not-found, conflict, malformed, and unavailable outcomes", async () => {
    for (const [result, statusCode, body] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_snapshot_store_unavailable" }]
    ] as const) {
      const store = new FakeStore();
      store.snapshotLookupResult = result;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "GET", url: snapshotEndpoint, headers: authHeaders() });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toEqual(body);
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(String(response.headers.vary).split(/,\s*/u)).toEqual(
        expect.arrayContaining(["Authorization", "X-Dev-User", "X-Dev-Role"])
      );
    }

    const malformedStore = new FakeStore();
    malformedStore.snapshotLookupResult = {
      status: "ready",
      snapshot: snapshotRecord({
        summaryBindings: labRouteSummaryBindings().map((binding, index) =>
          index === 0 ? { ...binding, summaryId: caseSummaryRecord(2).summaryId } : binding
        )
      }) as never
    };
    const malformedApp = buildRouteApp(malformedStore);
    apps.push(malformedApp);
    const malformed = await malformedApp.inject({
      method: "GET",
      url: snapshotEndpoint,
      headers: authHeaders()
    });
    expect(malformed.statusCode).toBe(409);
    expect(malformed.json()).toEqual({ error: "conflict" });

    for (const contradictorySnapshot of [
      snapshotRecord({
        workspace: workspaceRecord({ membershipRole: "operator" }),
        participantStatus: "not_invited"
      }),
      snapshotRecord({ reportBackState: "ready", reportBack: reportBackRecord() }),
      readySnapshotRecord({ reportBackState: "locked", reportBack: null }),
      readySnapshotRecord({ reportBack: reportBackRecord({ revision: 0 }) }),
      snapshotRecord({
        handoffRehearsals: [
          handoffRehearsalRecord(1, { followUpRequired: true }),
          handoffRehearsalRecord(2),
          handoffRehearsalRecord(3)
        ]
      })
    ]) {
      const contradictoryStore = new FakeStore();
      contradictoryStore.snapshotLookupResult = {
        status: "ready",
        snapshot: contradictorySnapshot as never
      };
      const contradictoryApp = buildRouteApp(contradictoryStore);
      apps.push(contradictoryApp);
      const contradictory = await contradictoryApp.inject({
        method: "GET",
        url: snapshotEndpoint,
        headers: authHeaders()
      });
      expect(contradictory.statusCode).toBe(409);
      expect(contradictory.json()).toEqual({ error: "conflict" });
    }

    const missingStoreApp = buildRouteApp({
      ...new FakeStore(),
      getSnapshotForActor: undefined
    } as never);
    apps.push(missingStoreApp);
    const missingStore = await missingStoreApp.inject({
      method: "GET",
      url: snapshotEndpoint,
      headers: authHeaders()
    });
    expect(missingStore.statusCode).toBe(503);
  });

  it("registers lifecycle, onboarding, and lab-route reads through the application", async () => {
    const store = new FakeStore();
    store.lookupResult = { status: "ready", workspace: workspaceRecord() };
    store.onboardingProgressLookupResult = { status: "ready", progress: onboardingProgressRecord() };
    const app = buildApp({
      config: testConfig({
        caseProofAccountsEnabled: true,
        caseProofLabDirectoryEnabled: true,
        caseProofSyntheticTrialWorkspaceEnabled: true,
        caseProofSyntheticCaseSummariesEnabled: true
      }),
      caseProofSyntheticTrialWorkspaceStore: store
    });
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers: authHeaders("viewer")
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ workspace: workspaceRecord() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(response.headers.vary).toContain("Authorization");
    expect(response.headers.vary).toContain("X-Dev-User");
    expect(response.headers.vary).toContain("X-Dev-Role");

    const onboardingProgress = await app.inject({
      method: "GET",
      url: onboardingProgressEndpoint,
      headers: authHeaders("viewer")
    });
    expect(onboardingProgress.statusCode).toBe(200);
    expect(onboardingProgress.json()).toEqual({ progress: onboardingProgressRecord() });
    expect(onboardingProgress.headers.etag).toBe(`"${workspaceId}:2"`);

    const labRoute = await app.inject({
      method: "GET",
      url: labRouteEndpoint,
      headers: authHeaders("viewer")
    });
    expect(labRoute.statusCode).toBe(200);
    expect(labRoute.json()).toEqual({
      workspaceId,
      labRoute: labRouteRecord(),
      summaryBindings: labRouteSummaryBindings()
    });

    const preflight = await app.inject({
      method: "OPTIONS",
      url: onboardingProgressEndpoint,
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "PUT",
        "access-control-request-headers": "if-match,x-dev-user,x-dev-role"
      }
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-headers"]).toContain("If-Match");
  });

  it("reads and saves only fixed report-back choices for the authenticated actor", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const read = await app.inject({
      method: "GET",
      url: reportBackEndpoint,
      headers: { ...authHeaders("viewer"), "x-caseproof-actor-id": "spoofed" }
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({ reportBack: reportBackRecord() });
    expect(read.headers.etag).toBe(`"${workspaceId}:2"`);
    expect(read.headers["cache-control"]).toBe("no-store, private");

    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "needs_follow_up",
      routeOwnerClarity: "unanswered",
      trialReadoutClarity: "clear"
    };
    const saved = await app.inject({
      method: "PUT",
      url: reportBackEndpoint,
      headers: {
        ...authHeaders("admin"),
        "content-type": "application/json",
        "if-match": `"${workspaceId}:2"`
      },
      payload: choices
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ reportBack: reportBackRecord({ revision: 3 }) });
    expect(saved.headers.etag).toBe(`"${workspaceId}:3"`);
    expect(store.calls).toEqual([
      { method: "get-report-back", actorId },
      {
        method: "save-report-back",
        actorId,
        choices,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);
  });

  it("rejects contradictory revision-zero report-back results from reads and saves", async () => {
    const contradictory = reportBackRecord({ revision: 0 });

    const readStore = new FakeStore();
    readStore.reportBackLookupResult = { status: "ready", reportBack: contradictory };
    const readApp = buildRouteApp(readStore);
    apps.push(readApp);
    const read = await readApp.inject({
      method: "GET",
      url: reportBackEndpoint,
      headers: authHeaders("operator")
    });
    expect(read.statusCode).toBe(409);
    expect(read.json()).toEqual({ error: "conflict" });

    const saveStore = new FakeStore();
    saveStore.reportBackSaveResult = { status: "saved", reportBack: contradictory };
    const saveApp = buildRouteApp(saveStore);
    apps.push(saveApp);
    const saved = await saveApp.inject({
      method: "PUT",
      url: reportBackEndpoint,
      headers: {
        ...authHeaders("operator"),
        "content-type": "application/json",
        "if-match": `"${workspaceId}:0"`
      },
      payload: {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      }
    });
    expect(saved.statusCode).toBe(409);
    expect(saved.json()).toEqual({ error: "conflict" });
  });

  it("records one minimized synthetic evaluation receipt with no request payload", async () => {
    const store = new FakeStore();
    store.evaluationReceiptSaveResult = {
      status: "saved",
      evaluationReceipt: evaluationReceiptRecord({
        actorId: "hidden",
        note: "hidden",
        approved: true
      }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "PUT",
      url: evaluationReceiptEndpoint,
      headers: { ...authHeaders("admin"), "if-match": `"${workspaceId}:2"` }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ evaluationReceipt: evaluationReceiptRecord() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(response.json())).not.toMatch(/actorId|note|approved/iu);
    expect(store.calls).toEqual([
      {
        method: "save-evaluation-receipt",
        actorId,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);

    const viewer = await app.inject({
      method: "PUT",
      url: evaluationReceiptEndpoint,
      headers: { ...authHeaders("viewer"), "if-match": `"${workspaceId}:2"` }
    });
    expect(viewer.statusCode).toBe(403);

    for (const request of [
      { url: `${evaluationReceiptEndpoint}?workspaceId=${workspaceId}` },
      {
        url: evaluationReceiptEndpoint,
        headers: { "content-type": "application/json" },
        payload: { workspaceId }
      }
    ]) {
      const invalid = await app.inject({
        method: "PUT",
        ...request,
        headers: {
          ...authHeaders("operator"),
          "if-match": `"${workspaceId}:2"`,
          ...(request.headers ?? {})
        }
      });
      expect(invalid.statusCode).toBe(400);
    }

    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialHandoffRehearsalEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "PUT",
      url: evaluationReceiptEndpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"` }
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);
  });

  it("maps evaluation receipt failures without widening the response", async () => {
    for (const [result, statusCode, body] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [
        { status: "prerequisite_required" },
        409,
        { error: "evaluation_receipt_prerequisite_required" }
      ],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [
        { status: "unavailable" },
        503,
        { error: "synthetic_trial_evaluation_receipt_store_unavailable" }
      ]
    ] as const) {
      const store = new FakeStore();
      store.evaluationReceiptSaveResult = result;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: evaluationReceiptEndpoint,
        headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"` }
      });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toEqual(body);
      expect(response.headers["cache-control"]).toBe("no-store, private");
    }
  });

  it("records one minimized owner observation after the synthetic readout", async () => {
    const store = new FakeStore();
    store.observationSaveResult = {
      status: "saved",
      observation: observationRecord({
        participantId: "hidden-participant",
        actorId: "hidden-owner",
        claimCode: "hidden-code",
        note: "hidden"
      }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);
    const payload = {
      frictionCategories: ["readout_next_action", "trial_entry"],
      facilitatedSessionContext: "assisted_rehearsal",
      sessionConditions: {
        participantControlledBrowser: true,
        visibleGuidanceOnly: true,
        syntheticDataOnly: true
      }
    };

    const response = await app.inject({
      method: "PUT",
      url: observationEndpoint,
      headers: {
        ...authHeaders("admin"),
        "content-type": "application/json",
        "if-match": `"${workspaceId}:2"`
      },
      payload
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ observation: observationRecord() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(response.json())).not.toMatch(/participantId|actorId|claimCode|note/iu);
    expect(store.calls).toEqual([
      {
        method: "save-observation",
        actorId,
        frictionCategories: ["trial_entry", "readout_next_action"],
        facilitatedSessionContext: "assisted_rehearsal",
        sessionConditions: payload.sessionConditions,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);

    store.calls.length = 0;
    store.observationSaveResult = {
      status: "existing",
      observation: observationRecord()
    };
    const retry = await app.inject({
      method: "PUT",
      url: observationEndpoint,
      headers: {
        ...authHeaders("operator"),
        "content-type": "application/json",
        "if-match": `"${workspaceId}:2"`
      },
      payload
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toEqual({ observation: observationRecord() });
  });

  it("rejects unsafe observation input and maps fail-closed store outcomes", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);
    const validPayload = {
      frictionCategories: ["trial_entry"],
      facilitatedSessionContext: "unfamiliar_dental_tester_observed",
      sessionConditions: {
        participantControlledBrowser: true,
        visibleGuidanceOnly: true,
        syntheticDataOnly: true
      }
    };

    const viewer = await app.inject({
      method: "PUT",
      url: observationEndpoint,
      headers: {
        ...authHeaders("viewer"),
        "content-type": "application/json",
        "if-match": `"${workspaceId}:2"`
      },
      payload: validPayload
    });
    expect(viewer.statusCode).toBe(403);

    const missingPrecondition = await app.inject({
      method: "PUT",
      url: observationEndpoint,
      headers: { ...authHeaders("operator"), "content-type": "application/json" },
      payload: validPayload
    });
    expect(missingPrecondition.statusCode).toBe(428);

    for (const request of [
      {
        url: `${observationEndpoint}?workspaceId=${workspaceId}`,
        payload: validPayload,
        etag: `"${workspaceId}:2"`
      },
      {
        url: observationEndpoint,
        payload: { ...validPayload, note: "not permitted" },
        etag: `"${workspaceId}:2"`
      },
      {
        url: observationEndpoint,
        payload: { ...validPayload, frictionCategories: ["trial_entry", "trial_entry"] },
        etag: `"${workspaceId}:2"`
      },
      {
        url: observationEndpoint,
        payload: { ...validPayload, facilitatedSessionContext: "not_recorded" },
        etag: `"${workspaceId}:2"`
      },
      {
        url: observationEndpoint,
        payload: {
          frictionCategories: validPayload.frictionCategories,
          sessionConditions: validPayload.sessionConditions
        },
        etag: `"${workspaceId}:2"`
      },
      {
        url: observationEndpoint,
        payload: {
          ...validPayload,
          sessionConditions: { ...validPayload.sessionConditions, syntheticDataOnly: false }
        },
        etag: `"${workspaceId}:2"`
      },
      { url: observationEndpoint, payload: validPayload, etag: "malformed" }
    ]) {
      const invalid = await app.inject({
        method: "PUT",
        url: request.url,
        headers: {
          ...authHeaders("operator"),
          "content-type": "application/json",
          "if-match": request.etag
        },
        payload: request.payload
      });
      expect(invalid.statusCode).toBe(400);
    }

    for (const [result, statusCode, body] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [
        { status: "prerequisite_required" },
        409,
        { error: "synthetic_trial_observation_prerequisite_required" }
      ],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [
        { status: "unavailable" },
        503,
        { error: "synthetic_trial_observation_store_unavailable" }
      ]
    ] as const) {
      const outcomeStore = new FakeStore();
      outcomeStore.observationSaveResult = result;
      const outcomeApp = buildRouteApp(outcomeStore);
      apps.push(outcomeApp);
      const response = await outcomeApp.inject({
        method: "PUT",
        url: observationEndpoint,
        headers: {
          ...authHeaders("operator"),
          "content-type": "application/json",
          "if-match": `"${workspaceId}:2"`
        },
        payload: validPayload
      });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toEqual(body);
    }
  });

  it("reads and prepares one minimized bodyless follow-up retest", async () => {
    const store = new FakeStore();
    store.followUpRetestLookupResult = {
      status: "ready",
      followUpRetest: followUpRetestRecord({
        participantId: "hidden-participant",
        actorId: "hidden-owner",
        claimCode: "hidden-code",
        note: "hidden"
      }) as never
    };
    store.followUpRetestPrepareResult = {
      status: "prepared",
      followUpRetest: followUpRetestRecord({ actorId: "hidden-owner" }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const read = await app.inject({
      method: "GET",
      url: followUpRetestEndpoint,
      headers: authHeaders("viewer")
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({ followUpRetest: followUpRetestRecord() });
    expect(JSON.stringify(read.json())).not.toMatch(/participantId|actorId|claimCode|note/iu);
    expect(read.headers["cache-control"]).toBe("no-store, private");

    const prepared = await app.inject({
      method: "PUT",
      url: followUpRetestEndpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"` }
    });
    expect(prepared.statusCode).toBe(201);
    expect(prepared.json()).toEqual({ followUpRetest: followUpRetestRecord() });
    expect(prepared.headers.etag).toBe(`"${workspaceId}:2:1"`);
    expect(store.calls).toEqual([
      { method: "get-follow-up-retest", actorId },
      {
        method: "prepare-follow-up-retest",
        actorId,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);

    store.calls.length = 0;
    store.followUpRetestPrepareResult = {
      status: "existing",
      followUpRetest: followUpRetestRecord()
    };
    const retry = await app.inject({
      method: "PUT",
      url: followUpRetestEndpoint,
      headers: { ...authHeaders("admin"), "if-match": `"${workspaceId}:2"` }
    });
    expect(retry.statusCode).toBe(200);
  });

  it("rejects follow-up retest input and maps fail-closed outcomes", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const viewer = await app.inject({
      method: "PUT",
      url: followUpRetestEndpoint,
      headers: { ...authHeaders("viewer"), "if-match": `"${workspaceId}:2"` }
    });
    expect(viewer.statusCode).toBe(403);

    const missingPrecondition = await app.inject({
      method: "PUT",
      url: followUpRetestEndpoint,
      headers: authHeaders("operator")
    });
    expect(missingPrecondition.statusCode).toBe(428);

    for (const request of [
      { method: "GET" as const, url: `${followUpRetestEndpoint}?workspaceId=${workspaceId}` },
      {
        method: "GET" as const,
        url: followUpRetestEndpoint,
        headers: { "content-type": "application/json" },
        payload: { actorId: "spoofed" }
      },
      {
        method: "PUT" as const,
        url: followUpRetestEndpoint,
        headers: { "content-type": "application/json", "if-match": `"${workspaceId}:2"` },
        payload: {}
      },
      {
        method: "PUT" as const,
        url: followUpRetestEndpoint,
        headers: { "if-match": "malformed" }
      }
    ]) {
      const invalid = await app.inject({
        method: request.method,
        url: request.url,
        headers: { ...authHeaders("operator"), ...request.headers },
        payload: request.payload
      });
      expect(invalid.statusCode).toBe(400);
    }

    for (const [result, statusCode, body] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [
        { status: "prerequisite_required" },
        409,
        { error: "synthetic_trial_follow_up_retest_prerequisite_required" }
      ],
      [
        { status: "attempt_limit_reached" },
        409,
        { error: "synthetic_trial_follow_up_retest_attempt_limit_reached" }
      ],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [
        { status: "unavailable" },
        503,
        { error: "synthetic_trial_follow_up_retest_store_unavailable" }
      ]
    ] as const) {
      const outcomeStore = new FakeStore();
      outcomeStore.followUpRetestPrepareResult = result;
      const outcomeApp = buildRouteApp(outcomeStore);
      apps.push(outcomeApp);
      const response = await outcomeApp.inject({
        method: "PUT",
        url: followUpRetestEndpoint,
        headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"` }
      });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toEqual(body);
    }
  });

  it("returns only the owner-visible participant status and bounded report-back", async () => {
    const store = new FakeStore();
    store.participantReportBackLookupResult = {
      status: "ready",
      participantReportBack: participantReportBackRecord({
        participantId: "hidden-participant",
        claimCode: "hidden-code",
        reportBack: reportBackRecord({ actorId: "hidden-participant", note: "hidden" })
      }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: participantReportBackEndpoint,
      headers: { ...authHeaders("viewer"), "x-caseproof-actor-id": "spoofed" }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(participantReportBackRecord());
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(response.json())).not.toMatch(/participantId|claimCode|actorId|note/iu);
    expect(store.calls).toEqual([{ method: "get-participant-report-back", actorId }]);
  });

  it("returns an identity-free participant evaluation receipt only for matching answered feedback", async () => {
    const answeredReportBack = reportBackRecord({
      workflowClarity: "clear",
      packetEvidenceClarity: "needs_follow_up",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    });
    const store = new FakeStore();
    store.participantReportBackLookupResult = {
      status: "ready",
      participantReportBack: participantReportBackRecord({
        reportBack: answeredReportBack,
        stage: "readout",
        evaluationReceipt: evaluationReceiptRecord({ participantId: "hidden" })
      }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: participantReportBackEndpoint,
      headers: authHeaders("viewer")
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      participantReportBackRecord({
        reportBack: answeredReportBack,
        stage: "readout",
        evaluationReceipt: evaluationReceiptRecord()
      })
    );
    expect(JSON.stringify(response.json())).not.toContain("participantId");
  });

  it("keeps participant report-back read-only and fails closed for gated or ambiguous state", async () => {
    const pendingStore = new FakeStore();
    pendingStore.participantReportBackLookupResult = {
      status: "ready",
      participantReportBack: participantReportBackRecord({
        participantStatus: "claim_pending",
        stage: "ready_for_tester",
        reportBack: null
      }) as never
    };
    const pendingApp = buildRouteApp(pendingStore);
    apps.push(pendingApp);
    const pending = await pendingApp.inject({
      method: "GET",
      url: participantReportBackEndpoint,
      headers: authHeaders("viewer")
    });
    expect(pending.statusCode).toBe(200);
    expect(pending.json()).toEqual({
      workspaceId,
      participantStatus: "claim_pending",
      stage: "ready_for_tester",
      reportBack: null,
      evaluationReceipt: null,
      observation: null
    });

    const joinedPendingStore = new FakeStore();
    joinedPendingStore.participantReportBackLookupResult = {
      status: "ready",
      participantReportBack: participantReportBackRecord({ stage: "joined", reportBack: null }) as never
    };
    const joinedPendingApp = buildRouteApp(joinedPendingStore);
    apps.push(joinedPendingApp);
    const joinedPending = await joinedPendingApp.inject({
      method: "GET",
      url: participantReportBackEndpoint,
      headers: authHeaders("viewer")
    });
    expect(joinedPending.statusCode).toBe(200);
    expect(joinedPending.json()).toEqual({
      workspaceId,
      participantStatus: "joined",
      stage: "joined",
      reportBack: null,
      evaluationReceipt: null,
      observation: null
    });

    for (const [result, expectedCode] of [
      [{ status: "not_found" }, 404],
      [{ status: "ambiguous" }, 409],
      [{ status: "unavailable" }, 503]
    ] as const) {
      const store = new FakeStore();
      store.participantReportBackLookupResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "GET",
        url: participantReportBackEndpoint,
        headers: authHeaders("viewer")
      });
      expect(response.statusCode).toBe(expectedCode);
    }

    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialReviewProgressEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "GET",
      url: participantReportBackEndpoint,
      headers: authHeaders("viewer")
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);

    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const response = await pendingApp.inject({
        method,
        url: participantReportBackEndpoint,
        headers: authHeaders("admin")
      });
      expect(response.statusCode).toBe(404);
    }
  });

  it("rejects report-back free text, missing or malformed preconditions, and incomplete gates", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);
    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    };

    const viewerWrite = await app.inject({ method: "PUT", url: reportBackEndpoint, headers: authHeaders("viewer") });
    expect(viewerWrite.statusCode).toBe(403);

    const missingPrecondition = await app.inject({
      method: "PUT",
      url: reportBackEndpoint,
      headers: { ...authHeaders("operator"), "content-type": "application/json" },
      payload: choices
    });
    expect(missingPrecondition.statusCode).toBe(428);

    const malformed = await app.inject({
      method: "PUT",
      url: reportBackEndpoint,
      headers: { ...authHeaders("operator"), "content-type": "application/json", "if-match": `"${workspaceId}:2"` },
      payload: { ...choices, note: "not permitted" }
    });
    expect(malformed.statusCode).toBe(400);

    store.reportBackLookupResult = { status: "prerequisite_required" };
    const incomplete = await app.inject({ method: "GET", url: reportBackEndpoint, headers: authHeaders() });
    expect(incomplete.statusCode).toBe(409);
    expect(incomplete.json()).toEqual({ error: "report_back_prerequisite_required" });

    store.reportBackSaveResult = { status: "stale" };
    const stale = await app.inject({
      method: "PUT",
      url: reportBackEndpoint,
      headers: { ...authHeaders("operator"), "content-type": "application/json", "if-match": `"${workspaceId}:2"` },
      payload: choices
    });
    expect(stale.statusCode).toBe(412);
    expect(store.calls.map((call) => call.method)).toEqual(["get-report-back", "save-report-back"]);
  });

  it("returns 404 before auth or store access when disabled", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { caseProofSyntheticTrialWorkspaceEnabled: false, devAuthEnabled: false });
    apps.push(app);

    const response = await app.inject({ method: "GET", url: endpoint });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "not_found" });
    expect(store.calls).toEqual([]);
  });

  it("keeps case summaries default-closed before auth and store access", async () => {
    for (const overrides of [
      { caseProofSyntheticCaseSummariesEnabled: false },
      { caseProofSyntheticTrialWorkspaceEnabled: false }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store, { ...overrides, devAuthEnabled: false });
      apps.push(app);

      const response = await app.inject({ method: "GET", url: caseSummariesEndpoint });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(store.calls).toEqual([]);
    }
  });

  it("requires authentication before reading enabled case summaries", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { devAuthEnabled: false });
    apps.push(app);

    const response = await app.inject({ method: "GET", url: caseSummariesEndpoint });

    expect(response.statusCode).toBe(401);
    expect(store.calls).toEqual([]);
  });

  it("returns only minimized actor-scoped synthetic case summaries to viewer+", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.caseSummaryLookupResult = {
        status: "ready",
        workspaceId,
        summaries: caseSummaryRecords().map((summary) => ({ ...summary, patientIdentifier: "do-not-return" })) as never
      };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: caseSummariesEndpoint,
        headers: { ...authHeaders(role), "x-caseproof-account-id": "spoofed" }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ workspaceId, summaries: caseSummaryRecords() });
      expect(JSON.stringify(response.json())).not.toContain("patientIdentifier");
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(store.calls).toEqual([{ method: "list-case-summaries", actorId }]);
    }
  });

  it("rejects case-summary input and hides missing, ambiguous, or malformed scope", async () => {
    for (const request of [
      { url: `${caseSummariesEndpoint}?workspaceId=${workspaceId}` },
      {
        url: caseSummariesEndpoint,
        headers: { "content-type": "application/json", "content-length": "21" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "GET",
        url: request.url,
        headers: { ...authHeaders(), ...request.headers },
        payload: request.payload
      });
      expect(response.statusCode).toBe(400);
      expect(store.calls).toEqual([]);
    }

    for (const result of [
      { status: "not_found" },
      { status: "ambiguous" },
      { status: "ready", workspaceId, summaries: [caseSummaryRecord(1)] }
    ] as const) {
      const store = new FakeStore();
      store.caseSummaryLookupResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "GET", url: caseSummariesEndpoint, headers: authHeaders() });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }

    const unavailableStore = new FakeStore();
    unavailableStore.caseSummaryLookupResult = { status: "unavailable" };
    const unavailableApp = buildRouteApp(unavailableStore);
    apps.push(unavailableApp);
    const unavailable = await unavailableApp.inject({ method: "GET", url: caseSummariesEndpoint, headers: authHeaders() });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_case_summary_store_unavailable" });
  });

  it("keeps the synthetic lab route closed before auth and store access unless every read gate is enabled", async () => {
    for (const overrides of [
      { caseProofSyntheticTrialWorkspaceEnabled: false },
      { caseProofSyntheticCaseSummariesEnabled: false },
      { caseProofLabDirectoryEnabled: false }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store, { ...overrides, devAuthEnabled: false });
      apps.push(app);

      const response = await app.inject({ method: "GET", url: labRouteEndpoint });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(store.calls).toEqual([]);
    }
  });

  it("returns one minimized actor-scoped manual lab route and three stable bindings to viewer+", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.labRouteLookupResult = {
        status: "ready",
        workspaceId,
        labRoute: labRouteRecord({ patientIdentifier: "do-not-return" }) as never,
        summaryBindings: labRouteSummaryBindings().map((binding) => ({
          ...binding,
          providerName: "do-not-return"
        })) as never
      };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: labRouteEndpoint,
        headers: { ...authHeaders(role), "x-caseproof-account-id": "spoofed" }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        workspaceId,
        labRoute: labRouteRecord(),
        summaryBindings: labRouteSummaryBindings()
      });
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(String(response.headers.vary).split(/,\s*/u)).toEqual(
        expect.arrayContaining(["Authorization", "X-Dev-User", "X-Dev-Role"])
      );
      expect(JSON.stringify(response.json())).not.toMatch(/patient|provider|actor/iu);
      expect(store.calls).toEqual([{ method: "get-lab-route", actorId }]);
    }
  });

  it("requires viewer authentication and rejects lab-route query or body input before store access", async () => {
    const unauthenticatedStore = new FakeStore();
    const unauthenticatedApp = buildRouteApp(unauthenticatedStore, { devAuthEnabled: false });
    apps.push(unauthenticatedApp);
    const unauthenticated = await unauthenticatedApp.inject({ method: "GET", url: labRouteEndpoint });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticatedStore.calls).toEqual([]);

    for (const request of [
      { url: `${labRouteEndpoint}?workspaceId=${workspaceId}` },
      {
        url: labRouteEndpoint,
        headers: { "content-type": "application/json", "content-length": "21" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "GET",
        url: request.url,
        headers: { ...authHeaders(), ...request.headers },
        payload: request.payload
      });
      expect(response.statusCode).toBe(400);
      expect(store.calls).toEqual([]);
    }
  });

  it("hides missing, ambiguous, or malformed lab-route projections and exposes no write method", async () => {
    for (const result of [
      { status: "not_found" },
      { status: "ambiguous" },
      {
        status: "ready",
        workspaceId,
        labRoute: labRouteRecord(),
        summaryBindings: [labRouteSummaryBindings()[0]]
      },
      {
        status: "ready",
        workspaceId,
        labRoute: labRouteRecord({ seamlessExchangeEligible: true }),
        summaryBindings: labRouteSummaryBindings()
      }
    ] as const) {
      const store = new FakeStore();
      store.labRouteLookupResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "GET", url: labRouteEndpoint, headers: authHeaders() });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }

    const unavailableStore = new FakeStore();
    unavailableStore.labRouteLookupResult = { status: "unavailable" };
    const unavailableApp = buildRouteApp(unavailableStore);
    apps.push(unavailableApp);
    const unavailable = await unavailableApp.inject({ method: "GET", url: labRouteEndpoint, headers: authHeaders() });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_lab_route_store_unavailable" });

    const missingStoreApp = buildRouteApp(undefined);
    apps.push(missingStoreApp);
    const missingStore = await missingStoreApp.inject({ method: "GET", url: labRouteEndpoint, headers: authHeaders() });
    expect(missingStore.statusCode).toBe(503);

    const closedStore = new FakeStore();
    const closedApp = buildRouteApp(closedStore);
    apps.push(closedApp);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const response = await closedApp.inject({ method, url: labRouteEndpoint, headers: authHeaders("admin") });
      expect(response.statusCode).toBe(404);
    }
    expect(closedStore.calls).toEqual([]);
  });

  it("returns 404 for invite preview before auth or store access when disabled", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { caseProofSyntheticTrialWorkspaceEnabled: false, devAuthEnabled: false });
    apps.push(app);

    const response = await app.inject({ method: "GET", url: invitePreviewEndpoint });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "not_found" });
    expect(store.calls).toEqual([]);
  });

  it("requires auth, accepts viewer+, derives the exact actor, and returns only the invite preview contract", async () => {
    const unauthenticatedStore = new FakeStore();
    const unauthenticatedApp = buildRouteApp(unauthenticatedStore, { devAuthEnabled: false });
    apps.push(unauthenticatedApp);
    const unauthenticated = await unauthenticatedApp.inject({ method: "GET", url: invitePreviewEndpoint });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.json()).toEqual({ error: "authentication_required" });
    expect(unauthenticatedStore.calls).toEqual([]);

    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.lookupResult = { status: "ready", workspace: workspaceRecord({ phi: "do-not-return" }) };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: invitePreviewEndpoint,
        headers: { ...authHeaders(role), "x-caseproof-actor-id": "spoofed-header" }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ workspaceId, preview: invitePreview });
      expect(Object.keys(response.json())).toEqual(["workspaceId", "preview"]);
      expect(Object.keys(response.json().preview)).toEqual(Object.keys(invitePreview));
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(response.headers.vary).toContain("Authorization");
      expect(response.headers.vary).toContain("X-Dev-User");
      expect(response.headers.vary).toContain("X-Dev-Role");
      expect(store.calls).toEqual([{ method: "get", actorId }]);
    }
  });

  it("rejects invite preview query and body input before store access", async () => {
    for (const request of [
      { url: `${invitePreviewEndpoint}?workspaceId=${workspaceId}` },
      {
        url: invitePreviewEndpoint,
        headers: { "content-type": "application/json", "content-length": "22" },
        payload: JSON.stringify({ recipient: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: request.url,
        headers: { ...authHeaders(), ...request.headers },
        payload: request.payload
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "does not expose a %s invite preview write path",
    async (method) => {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method,
        url: invitePreviewEndpoint,
        headers: authHeaders()
      });

      expect(response.statusCode).toBe(404);
      expect(store.calls).toEqual([]);
    }
  );

  it("requires one exact active actor-owned workspace for invite preview and fails closed", async () => {
    for (const [result, expectedCode, expectedBody] of [
      [{ status: "not_found" }, 409, { error: "workspace_required" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_workspace_store_unavailable" }],
      [
        { status: "ready", workspace: workspaceRecord({ workspaceId: "unsafe-workspace-id" }) },
        409,
        { error: "conflict" }
      ]
    ] as const) {
      const store = new FakeStore();
      store.lookupResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({ method: "GET", url: invitePreviewEndpoint, headers: authHeaders() });

      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
      expect(store.calls).toEqual([{ method: "get", actorId }]);
    }

    const missingStoreApp = buildRouteApp(undefined);
    apps.push(missingStoreApp);
    const missingStore = await missingStoreApp.inject({
      method: "GET",
      url: invitePreviewEndpoint,
      headers: authHeaders()
    });
    expect(missingStore.statusCode).toBe(503);
    expect(missingStore.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });
  });

  it("keeps invitation owner routes and accept fail-closed before auth or store access when disabled", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { caseProofSyntheticTrialWorkspaceEnabled: false, devAuthEnabled: false });
    apps.push(app);

    for (const request of [
      { method: "GET" as const, url: invitationEndpoint },
      { method: "POST" as const, url: invitationEndpoint, headers: { "if-match": `"${workspaceId}"` } },
      { method: "DELETE" as const, url: invitationEndpoint, headers: { "if-match": `"${invitationId}"` } },
      { method: "PUT" as const, url: invitationEndpoint, headers: { "if-match": `"${invitationId}"` } },
      {
        method: "POST" as const,
        url: acceptInvitationEndpoint,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ claimCode })
      }
    ]) {
      const response = await app.inject(request);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
    expect(store.calls).toEqual([]);
  });

  it("reads invitation owner status with bounded metadata and strict actor scoping", async () => {
    const store = new FakeStore();
    store.invitationLookupResult = {
      status: "ready",
      invitation: invitationRecord({ hidden: "do-not-return" }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: invitationEndpoint,
      headers: { ...authHeaders("viewer"), "x-caseproof-actor-id": "spoofed-header" }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ invitation: invitationRecord() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(store.calls).toEqual([{ method: "get-invitation", actorId }]);

    store.invitationLookupResult = { status: "ready", invitation: null };
    const noInvitation = await app.inject({
      method: "GET",
      url: invitationEndpoint,
      headers: authHeaders("viewer")
    });
    expect(noInvitation.statusCode).toBe(200);
    expect(noInvitation.json()).toEqual({ invitation: null });
  });

  it("creates, atomically replaces, and revokes owner invitations through strict If-Match preconditions", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const created = await app.inject({
      method: "POST",
      url: invitationEndpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}"` }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ invitation: invitationRecord(), claimCode });

    const replaced = await app.inject({
      method: "PUT",
      url: invitationEndpoint,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${invitationId}"`,
        "x-caseproof-actor-id": "spoofed-header"
      }
    });
    expect(replaced.statusCode).toBe(200);
    expect(replaced.json()).toEqual({
      invitation: invitationRecord({ invitationId: replacementInvitationId }),
      claimCode
    });

    const revoked = await app.inject({
      method: "DELETE",
      url: invitationEndpoint,
      headers: { ...authHeaders("admin"), "if-match": `"${invitationId}"` }
    });
    expect(revoked.statusCode).toBe(204);
    expect(revoked.body).toBe("");
    expect(store.calls).toEqual([
      { method: "create-invitation", actorId, expectedWorkspaceId: workspaceId },
      { method: "replace-invitation", actorId, expectedInvitationId: invitationId },
      { method: "revoke-invitation", actorId, expectedInvitationId: invitationId }
    ]);

    for (const request of [
      { method: "POST" as const, url: invitationEndpoint, headers: authHeaders("viewer") },
      {
        method: "POST" as const,
        url: invitationEndpoint,
        headers: { ...authHeaders("operator"), "content-type": "application/json" },
        payload: JSON.stringify({ workspaceId })
      },
      { method: "POST" as const, url: invitationEndpoint, headers: { ...authHeaders("operator"), "if-match": workspaceId } },
      { method: "DELETE" as const, url: invitationEndpoint, headers: authHeaders("viewer") },
      {
        method: "DELETE" as const,
        url: invitationEndpoint,
        headers: { ...authHeaders("operator"), "if-match": `W/"${invitationId}"` }
      },
      { method: "PUT" as const, url: invitationEndpoint, headers: authHeaders("viewer") },
      {
        method: "PUT" as const,
        url: invitationEndpoint,
        headers: { ...authHeaders("operator"), "content-type": "application/json", "if-match": `"${invitationId}"` },
        payload: JSON.stringify({ invitationId })
      },
      {
        method: "PUT" as const,
        url: invitationEndpoint,
        headers: { ...authHeaders("operator"), "if-match": invitationId }
      }
    ]) {
      const isolatedStore = new FakeStore();
      const isolatedApp = buildRouteApp(isolatedStore);
      apps.push(isolatedApp);
      const response = await isolatedApp.inject(request);
      expect(response.statusCode).toBe(
        request.headers["x-dev-role"] === "viewer"
          ? 403
          : request.method === "DELETE" || request.method === "POST" || request.method === "PUT"
            ? 400
            : 400
      );
      expect(isolatedStore.calls).toEqual([]);
    }
  });

  it("maps atomic invitation replacement failures without widening the response", async () => {
    for (const [result, statusCode, body] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_invitation_store_unavailable" }]
    ] as const) {
      const store = new FakeStore();
      store.invitationReplaceResult = result;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: invitationEndpoint,
        headers: { ...authHeaders("operator"), "if-match": `"${invitationId}"` }
      });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toEqual(body);
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(store.calls).toEqual([
        { method: "replace-invitation", actorId, expectedInvitationId: invitationId }
      ]);
    }

    const malformedStore = new FakeStore();
    malformedStore.invitationReplaceResult = {
      status: "replaced",
      invitation: invitationRecord({ workspaceId: "not-a-workspace" }) as never,
      claimCode
    };
    const malformedApp = buildRouteApp(malformedStore);
    apps.push(malformedApp);
    const malformed = await malformedApp.inject({
      method: "PUT",
      url: invitationEndpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${invitationId}"` }
    });
    expect(malformed.statusCode).toBe(409);
    expect(malformed.json()).toEqual({ error: "conflict" });
  });

  it("accepts only exact claim-code bodies and returns the operator workspace", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const accepted = await app.inject({
      method: "POST",
      url: acceptInvitationEndpoint,
      headers: { ...authHeaders("operator"), "content-type": "application/json" },
      payload: JSON.stringify({ claimCode })
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "operator"
      }
    });
    expect(store.calls).toEqual([{ method: "accept-invitation", actorId, claimCode }]);

    for (const request of [
      { headers: authHeaders("viewer"), payload: { claimCode } },
      { headers: authHeaders("operator"), payload: { claimCode, workspaceId } },
      { headers: authHeaders("operator"), payload: { claimCode: "not-a-claim-code" } }
    ]) {
      const isolatedStore = new FakeStore();
      const isolatedApp = buildRouteApp(isolatedStore);
      apps.push(isolatedApp);
      const response = await isolatedApp.inject({
        method: "POST",
        url: acceptInvitationEndpoint,
        headers: { ...request.headers, "content-type": "application/json" },
        payload: JSON.stringify(request.payload)
      });
      expect(response.statusCode).toBe(request.headers["x-dev-role"] === "viewer" ? 403 : 400);
      expect(isolatedStore.calls).toEqual([]);
    }
  });

  it("allows viewer, operator, and admin GET access and uses the authenticated actor id", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.lookupResult = { status: "ready", workspace: workspaceRecord({ phi: "do-not-return" }) };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: endpoint,
        headers: { ...authHeaders(role), "x-caseproof-actor-id": "spoofed-header" }
      });

      expect(response.statusCode).toBe(200);
      expect(store.calls).toEqual([{ method: "get", actorId }]);
    }

    const store = new FakeStore();
    store.lookupResult = { status: "ready", workspace: workspaceRecord({ phi: "do-not-return" }) };
    const app = buildRouteApp(store);
    apps.push(app);
    const response = await app.inject({ method: "GET", url: endpoint, headers: authHeaders("viewer") });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(store.calls).toEqual([{ method: "get", actorId }]);
  });

  it("returns not found, ambiguous, and store-unavailable GET outcomes", async () => {
    const notFoundStore = new FakeStore();
    const notFoundApp = buildRouteApp(notFoundStore);
    apps.push(notFoundApp);
    expect((await notFoundApp.inject({ method: "GET", url: endpoint, headers: authHeaders() })).json()).toEqual({
      workspace: null
    });

    const ambiguousStore = new FakeStore();
    ambiguousStore.lookupResult = { status: "ambiguous" };
    const ambiguousApp = buildRouteApp(ambiguousStore);
    apps.push(ambiguousApp);
    const ambiguousResponse = await ambiguousApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(ambiguousResponse.statusCode).toBe(409);
    expect(ambiguousResponse.json()).toEqual({ error: "conflict" });

    const failedStore = new FakeStore();
    failedStore.lookupResult = { status: "unavailable" };
    const failedApp = buildRouteApp(failedStore);
    apps.push(failedApp);
    const failedResponse = await failedApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(failedResponse.statusCode).toBe(503);
    expect(failedResponse.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });

    const unavailableApp = buildRouteApp(undefined);
    apps.push(unavailableApp);
    const unavailableResponse = await unavailableApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(unavailableResponse.statusCode).toBe(503);
    expect(unavailableResponse.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });

    const malformedStore = new FakeStore();
    malformedStore.lookupResult = {
      status: "ready",
      workspace: { ...workspaceRecord(), workspaceId: "unsafe-workspace-id" }
    } as never;
    const malformedApp = buildRouteApp(malformedStore);
    apps.push(malformedApp);
    const malformedResponse = await malformedApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(malformedResponse.statusCode).toBe(409);
    expect(malformedResponse.json()).toEqual({ error: "conflict" });

    const unavailablePost = await unavailableApp.inject({
      method: "POST",
      url: endpoint,
      headers: authHeaders("operator")
    });
    expect(unavailablePost.statusCode).toBe(503);

    const unavailableDelete = await unavailableApp.inject({
      method: "DELETE",
      url: endpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}"` }
    });
    expect(unavailableDelete.statusCode).toBe(503);
  });

  it("requires operator+ for POST and maps created, existing, ambiguous, and unavailable outcomes", async () => {
    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const forbidden = await viewerApp.inject({ method: "POST", url: endpoint, headers: authHeaders("viewer") });
    expect(forbidden.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    const createdStore = new FakeStore();
    const createdApp = buildRouteApp(createdStore);
    apps.push(createdApp);
    const created = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      },
      created: true
    });

    createdStore.createResult = { status: "existing", workspace: workspaceRecord() };
    const existing = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("admin") });
    expect(existing.statusCode).toBe(200);
    expect(existing.json()).toEqual({ workspace: workspaceRecord(), created: false });

    createdStore.createResult = { status: "ambiguous" };
    const ambiguous = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(ambiguous.statusCode).toBe(409);
    expect(ambiguous.json()).toEqual({ error: "conflict" });

    createdStore.createResult = { status: "unavailable" };
    const unavailable = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });
    expect(createdStore.calls.map(({ method, actorId: id }) => ({ method, actorId: id }))).toEqual([
      { method: "create", actorId },
      { method: "create", actorId },
      { method: "create", actorId },
      { method: "create", actorId }
    ]);
  });

  it("rejects query and body identity surfaces without store access", async () => {
    for (const request of [
      { method: "GET" as const, url: `${endpoint}?userId=spoofed` },
      {
        method: "POST" as const,
        url: endpoint,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ workspaceId: "spoofed" })
      },
      {
        method: "DELETE" as const,
        url: endpoint,
        headers: { "if-match": `"${workspaceId}"`, "content-type": "application/json" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ ...request, headers: { ...authHeaders("operator"), ...request.headers } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }
  });

  it("requires operator+ for DELETE and validates quoted UUID If-Match preconditions", async () => {
    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const forbidden = await viewerApp.inject({ method: "DELETE", url: endpoint, headers: authHeaders("viewer") });
    expect(forbidden.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    for (const headers of [
      authHeaders("operator"),
      { ...authHeaders("operator"), "if-match": workspaceId },
      { ...authHeaders("operator"), "if-match": `W/"${workspaceId}"` },
      { ...authHeaders("operator"), "if-match": '"not-a-uuid"' }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "DELETE", url: endpoint, headers });
      expect(response.statusCode).toBe(headers["if-match"] ? 400 : 428);
      expect(store.calls).toEqual([]);
    }
  });

  it("maps reset, stale, not-found, ambiguous, and unavailable results and forwards only auth actor plus ETag UUID", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const reset = await app.inject({
      method: "DELETE",
      url: endpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}"` }
    });
    expect(reset.statusCode).toBe(204);
    expect(reset.body).toBe("");
    expect(store.calls).toEqual([{ method: "reset", actorId, expectedWorkspaceId: workspaceId }]);

    for (const [status, expectedCode, expectedBody] of [
      ["stale", 412, { error: "precondition_failed" }],
      ["not_found", 404, { error: "not_found" }],
      ["ambiguous", 409, { error: "conflict" }],
      ["unavailable", 503, { error: "synthetic_trial_workspace_store_unavailable" }]
    ] as const) {
      store.resetResult = { status } as never;
      const response = await app.inject({
        method: "DELETE",
        url: endpoint,
        headers: { ...authHeaders("admin"), "if-match": `"${workspaceId}"` }
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }
  });

  it("returns onboarding progress to viewer+ with cache protection, a revision ETag, and only the authenticated actor", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.onboardingProgressLookupResult = {
        status: "ready",
        progress: onboardingProgressRecord({ phi: "do-not-return" })
      };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: onboardingProgressEndpoint,
        headers: { ...authHeaders(role), "x-caseproof-actor-id": "spoofed-header" }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ progress: onboardingProgressRecord() });
      expect(response.headers.etag).toBe(`"${workspaceId}:2"`);
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(response.headers.vary).toContain("Authorization");
      expect(response.headers.vary).toContain("X-Dev-User");
      expect(response.headers.vary).toContain("X-Dev-Role");
      expect(store.calls).toEqual([{ method: "get-onboarding-progress", actorId }]);
    }
  });

  it("returns null or maps safe onboarding progress lookup outcomes", async () => {
    const notFoundStore = new FakeStore();
    const notFoundApp = buildRouteApp(notFoundStore);
    apps.push(notFoundApp);
    const notFound = await notFoundApp.inject({
      method: "GET",
      url: onboardingProgressEndpoint,
      headers: authHeaders()
    });
    expect(notFound.statusCode).toBe(200);
    expect(notFound.json()).toEqual({ progress: null });
    expect(notFound.headers.etag).toBeUndefined();

    for (const request of [
      { url: `${onboardingProgressEndpoint}?workspaceId=${workspaceId}` },
      {
        url: onboardingProgressEndpoint,
        headers: { "content-type": "application/json", "content-length": "22" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "GET",
        url: request.url,
        headers: { ...authHeaders(), ...request.headers },
        payload: request.payload
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }

    for (const [result, expectedCode, expectedBody] of [
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_workspace_store_unavailable" }],
      [
        { status: "ready", progress: onboardingProgressRecord({ completedStepIds: ["unknown-step"] }) },
        409,
        { error: "conflict" }
      ]
    ] as const) {
      const store = new FakeStore();
      store.onboardingProgressLookupResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "GET", url: onboardingProgressEndpoint, headers: authHeaders() });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }

    const unavailableApp = buildRouteApp(undefined);
    apps.push(unavailableApp);
    const unavailable = await unavailableApp.inject({
      method: "GET",
      url: onboardingProgressEndpoint,
      headers: authHeaders()
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });
  });

  it("uses the fail-closed onboarding gate before authentication or store access", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { caseProofSyntheticTrialWorkspaceEnabled: false, devAuthEnabled: false });
    apps.push(app);

    for (const request of [
      { method: "GET" as const, url: onboardingProgressEndpoint },
      {
        method: "PUT" as const,
        url: onboardingProgressEndpoint,
        headers: { "if-match": `"${workspaceId}:2"`, "content-type": "application/json" },
        payload: JSON.stringify({ completedStepIds })
      }
    ]) {
      const response = await app.inject(request);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
    expect(store.calls).toEqual([]);
  });

  it("requires operator+ and rejects onboarding query, spoofing, and non-exact body shapes before store access", async () => {
    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const forbidden = await viewerApp.inject({
      method: "PUT",
      url: onboardingProgressEndpoint,
      headers: { ...authHeaders("viewer"), "if-match": `"${workspaceId}:2"`, "content-type": "application/json" },
      payload: JSON.stringify({ completedStepIds })
    });
    expect(forbidden.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    for (const request of [
      { url: `${onboardingProgressEndpoint}?workspaceId=${workspaceId}`, payload: { completedStepIds } },
      { url: onboardingProgressEndpoint, payload: { actorId: "spoofed", completedStepIds } },
      { url: onboardingProgressEndpoint, payload: { workspaceId, completedStepIds } },
      { url: onboardingProgressEndpoint, payload: { completedStepIds, revision: 2 } },
      { url: onboardingProgressEndpoint, payload: { completedStepIds: "review-demo-workflow" } },
      { url: onboardingProgressEndpoint, payload: { completedStepIds: ["unknown-step"] } },
      { url: onboardingProgressEndpoint, payload: { completedStepIds: ["review-demo-workflow", "review-demo-workflow"] } }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: request.url,
        headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"`, "content-type": "application/json" },
        payload: JSON.stringify(request.payload)
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }
  });

  it("requires a strict quoted revision ETag for onboarding writes", async () => {
    for (const ifMatch of [
      undefined,
      workspaceId,
      `"${workspaceId}"`,
      `"${workspaceId}:"`,
      `"${workspaceId}:-1"`,
      `"${workspaceId}:02"`,
      `W/"${workspaceId}:2"`,
      '"not-a-uuid:2"',
      `"${workspaceId}:9007199254740992"`
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: onboardingProgressEndpoint,
        headers: {
          ...authHeaders("operator"),
          ...(ifMatch ? { "if-match": ifMatch } : {}),
          "content-type": "application/json"
        },
        payload: JSON.stringify({ completedStepIds })
      });
      expect(response.statusCode).toBe(ifMatch === undefined ? 428 : 400);
      expect(store.calls).toEqual([]);
    }
  });

  it("saves onboarding progress with only authenticated actor, completed steps, and ETag precondition", async () => {
    const store = new FakeStore();
    store.onboardingProgressSaveResult = {
      status: "saved",
      progress: onboardingProgressRecord({ completedStepIds: ["review-demo-workflow"], revision: 3, phi: "do-not-return" })
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "PUT",
      url: onboardingProgressEndpoint,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:2"`,
        "content-type": "application/json",
        "x-caseproof-actor-id": "spoofed-header"
      },
      payload: JSON.stringify({ completedStepIds: ["review-demo-workflow"] })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      progress: onboardingProgressRecord({ completedStepIds: ["review-demo-workflow"], revision: 3 })
    });
    expect(response.headers.etag).toBe(`"${workspaceId}:3"`);
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(store.calls).toEqual([
      {
        method: "save-onboarding-progress",
        actorId,
        completedStepIds: ["review-demo-workflow"],
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);
  });

  it("maps onboarding save status and malformed progress outcomes", async () => {
    for (const [result, expectedCode, expectedBody] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_workspace_store_unavailable" }],
      [
        { status: "saved", progress: onboardingProgressRecord({ revision: -1 }) },
        409,
        { error: "conflict" }
      ]
    ] as const) {
      const store = new FakeStore();
      store.onboardingProgressSaveResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: onboardingProgressEndpoint,
        headers: { ...authHeaders("admin"), "if-match": `"${workspaceId}:2"`, "content-type": "application/json" },
        payload: JSON.stringify({ completedStepIds })
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }

    const unavailableApp = buildRouteApp(undefined);
    apps.push(unavailableApp);
    const unavailable = await unavailableApp.inject({
      method: "PUT",
      url: onboardingProgressEndpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}:2"`, "content-type": "application/json" },
      payload: JSON.stringify({ completedStepIds })
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });
  });

  it("returns exactly three minimized actor-scoped packet review records", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: reviewProgressEndpoint,
      headers: authHeaders("viewer")
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ workspaceId, progress: reviewProgressRecords() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(response.json())).not.toMatch(/actor|patient|provider|note|approval/iu);
    expect(store.calls).toEqual([{ method: "list-review-progress", actorId }]);
  });

  it("saves one bounded packet checkpoint set with actor auth and exact ETag scope", async () => {
    const store = new FakeStore();
    const summaryId = String(caseSummaryRecord(1).summaryId);
    store.reviewProgressSaveResult = {
      status: "saved",
      progress: reviewProgressRecord(1, {
        completedCheckpointIds: ["intake", "evidence", "missing"],
        revision: 3,
        patientIdentifier: "do-not-return"
      }) as never
    };
    const app = buildRouteApp(store);
    apps.push(app);

    const response = await app.inject({
      method: "PUT",
      url: `${reviewProgressEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:2"`,
        "content-type": "application/json",
        "x-caseproof-actor-id": "spoofed"
      },
      payload: JSON.stringify({ completedCheckpointIds: ["intake", "evidence", "missing"] })
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      progress: reviewProgressRecord(1, {
        completedCheckpointIds: ["intake", "evidence", "missing"],
        revision: 3
      })
    });
    expect(response.headers.etag).toBe(`"${workspaceId}:${summaryId}:3"`);
    expect(store.calls).toEqual([
      {
        method: "save-review-progress",
        actorId,
        summaryId,
        completedCheckpointIds: ["intake", "evidence", "missing"],
        expectedWorkspaceId: workspaceId,
        expectedRevision: 2
      }
    ]);
  });

  it("fails review progress closed for disabled, viewer-write, malformed, and stale requests", async () => {
    const summaryId = String(caseSummaryRecord(1).summaryId);
    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialReviewProgressEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "GET",
      url: reviewProgressEndpoint,
      headers: authHeaders("viewer")
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);

    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const viewerWrite = await viewerApp.inject({
      method: "PUT",
      url: `${reviewProgressEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("viewer"),
        "if-match": `"${workspaceId}:${summaryId}:2"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ completedCheckpointIds: ["intake"] })
    });
    expect(viewerWrite.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    for (const [header, payload] of [
      [undefined, { completedCheckpointIds: ["intake"] }],
      [`"${workspaceId}:${caseSummaryRecord(2).summaryId}:2"`, { completedCheckpointIds: ["intake"] }],
      [`"${workspaceId}:${summaryId}:2"`, { completedCheckpointIds: ["notes"] }],
      [`"${workspaceId}:${summaryId}:2"`, { completedCheckpointIds: ["intake"], notes: "free text" }]
    ] as const) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: `${reviewProgressEndpoint}/${summaryId}`,
        headers: {
          ...authHeaders("operator"),
          ...(header ? { "if-match": header } : {}),
          "content-type": "application/json"
        },
        payload: JSON.stringify(payload)
      });
      expect(response.statusCode).toBe(header === undefined ? 428 : 400);
      expect(store.calls).toEqual([]);
    }

    const staleStore = new FakeStore();
    staleStore.reviewProgressSaveResult = { status: "stale" };
    const staleApp = buildRouteApp(staleStore);
    apps.push(staleApp);
    const stale = await staleApp.inject({
      method: "PUT",
      url: `${reviewProgressEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("admin"),
        "if-match": `"${workspaceId}:${summaryId}:2"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ completedCheckpointIds: ["intake"] })
    });
    expect(stale.statusCode).toBe(412);
    expect(stale.json()).toEqual({ error: "precondition_failed" });
  });

  it("reads only the participant synthetic resolution projection", async () => {
    const emptyStore = new FakeStore();
    const emptyApp = buildRouteApp(emptyStore);
    apps.push(emptyApp);
    const empty = await emptyApp.inject({
      method: "GET",
      url: missingInformationResolutionEndpoint,
      headers: authHeaders("operator")
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ workspaceId, resolution: null });

    const recordedStore = new FakeStore();
    recordedStore.missingInformationResolutionLookupResult = {
      status: "ready",
      workspaceId,
      resolution: missingInformationResolutionRecord({ actorId: "hidden", note: "hidden" }) as never
    };
    const recordedApp = buildRouteApp(recordedStore);
    apps.push(recordedApp);
    const recorded = await recordedApp.inject({
      method: "GET",
      url: missingInformationResolutionEndpoint,
      headers: authHeaders("operator")
    });
    expect(recorded.statusCode).toBe(200);
    expect(recorded.json()).toEqual({
      workspaceId,
      resolution: missingInformationResolutionRecord()
    });
    expect(recorded.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(recorded.json())).not.toMatch(/actor|note|claim|patient|free.?text/iu);
  });

  it("records the participant synthetic resolution with a bodyless ETag request", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);
    const summaryId = String(caseSummaryRecord(1).summaryId);

    const response = await app.inject({
      method: "PUT",
      url: `${missingInformationResolutionEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:3"`,
        "x-caseproof-actor-id": "spoofed"
      }
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ resolution: missingInformationResolutionRecord() });
    expect(store.calls).toEqual([
      {
        method: "save-missing-information-resolution",
        actorId,
        summaryId,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 3
      }
    ]);
  });

  it("fails synthetic resolution closed for disabled, viewer, body, ETag, and store conflicts", async () => {
    const summaryId = String(caseSummaryRecord(1).summaryId);
    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialMissingInformationResolutionEnabled: false,
      devAuthEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "GET",
      url: missingInformationResolutionEndpoint
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);

    for (const [role, ifMatch, payload, expectedCode] of [
      ["viewer", `"${workspaceId}:${summaryId}:3"`, undefined, 403],
      ["operator", undefined, undefined, 428],
      ["operator", `"${workspaceId}:${caseSummaryRecord(2).summaryId}:3"`, undefined, 400],
      ["operator", `"${workspaceId}:${summaryId}:3"`, "{}", 400]
    ] as const) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: `${missingInformationResolutionEndpoint}/${summaryId}`,
        headers: {
          ...authHeaders(role),
          ...(ifMatch ? { "if-match": ifMatch } : {}),
          ...(payload ? { "content-type": "application/json" } : {})
        },
        ...(payload ? { payload } : {})
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(store.calls).toEqual([]);
    }

    for (const [result, expectedCode, expectedBody] of [
      [{ status: "not_found" }, 404, { error: "not_found" }],
      [{ status: "prerequisite_required" }, 409, { error: "prerequisite_required" }],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [
        { status: "unavailable" },
        503,
        { error: "synthetic_trial_missing_information_resolution_store_unavailable" }
      ]
    ] as const) {
      const store = new FakeStore();
      store.missingInformationResolutionSaveResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: `${missingInformationResolutionEndpoint}/${summaryId}`,
        headers: {
          ...authHeaders("operator"),
          "if-match": `"${workspaceId}:${summaryId}:3"`
        }
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }
  });

  it("reads only the participant synthetic production-hold projection", async () => {
    const emptyStore = new FakeStore();
    const emptyApp = buildRouteApp(emptyStore);
    apps.push(emptyApp);
    const empty = await emptyApp.inject({
      method: "GET",
      url: productionHoldChoiceEndpoint,
      headers: authHeaders("operator")
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ workspaceId, productionHoldChoice: null });

    const recordedStore = new FakeStore();
    recordedStore.productionHoldChoiceLookupResult = {
      status: "ready",
      workspaceId,
      productionHoldChoice: productionHoldChoiceRecord({
        actorId: "hidden",
        note: "hidden"
      }) as never
    };
    const recordedApp = buildRouteApp(recordedStore);
    apps.push(recordedApp);
    const recorded = await recordedApp.inject({
      method: "GET",
      url: productionHoldChoiceEndpoint,
      headers: authHeaders("operator")
    });
    expect(recorded.statusCode).toBe(200);
    expect(recorded.json()).toEqual({
      workspaceId,
      productionHoldChoice: productionHoldChoiceRecord()
    });
    expect(recorded.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(recorded.json())).not.toMatch(/actor|note|claim|patient|free.?text/iu);
  });

  it("records the participant synthetic continue choice with a constrained body and choice ETag", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);
    const summaryId = String(caseSummaryRecord(1).summaryId);

    const response = await app.inject({
      method: "PUT",
      url: `${productionHoldChoiceEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:0"`,
        "content-type": "application/json",
        "x-caseproof-actor-id": "spoofed"
      },
      payload: JSON.stringify({ choice: "continue_human_review" })
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ productionHoldChoice: productionHoldChoiceRecord() });
    expect(response.headers.etag).toBe(`"${workspaceId}:${summaryId}:1"`);
    expect(store.calls).toEqual([
      {
        method: "save-production-hold-choice",
        actorId,
        summaryId,
        choice: "continue_human_review",
        expectedWorkspaceId: workspaceId,
        expectedChoiceRevision: 0
      }
    ]);
  });

  it("fails synthetic production-hold closed for disabled, viewer, extra body, and reverse transitions", async () => {
    const summaryId = String(caseSummaryRecord(1).summaryId);
    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialProductionHoldChoiceEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "GET",
      url: productionHoldChoiceEndpoint,
      headers: authHeaders("operator")
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);

    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const viewerWrite = await viewerApp.inject({
      method: "PUT",
      url: `${productionHoldChoiceEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("viewer"),
        "if-match": `"${workspaceId}:${summaryId}:0"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ choice: "continue_human_review" })
    });
    expect(viewerWrite.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    const invalidStore = new FakeStore();
    const invalidApp = buildRouteApp(invalidStore);
    apps.push(invalidApp);
    const extraBody = await invalidApp.inject({
      method: "PUT",
      url: `${productionHoldChoiceEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:0"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ choice: "continue_human_review", note: "no" })
    });
    expect(extraBody.statusCode).toBe(400);
    expect(invalidStore.calls).toEqual([]);

    const reverseStore = new FakeStore();
    reverseStore.productionHoldChoiceSaveResult = { status: "invalid_transition" };
    const reverseApp = buildRouteApp(reverseStore);
    apps.push(reverseApp);
    const reverse = await reverseApp.inject({
      method: "PUT",
      url: `${productionHoldChoiceEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:1"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ choice: "hold_for_missing_information" })
    });
    expect(reverse.statusCode).toBe(409);
    expect(reverse.json()).toEqual({ error: "invalid_transition" });
  });

  it("reads exactly three minimized handoff rehearsals and saves one exact transition", async () => {
    const store = new FakeStore();
    store.handoffRehearsalLookupResult = {
      status: "ready",
      workspaceId,
      rehearsals: handoffRehearsalRecords().map((rehearsal) => ({
        ...rehearsal,
        recipient: "must-not-return"
      })) as never
    };
    const summaryId = String(caseSummaryRecord(1).summaryId);
    const app = buildRouteApp(store);
    apps.push(app);

    const read = await app.inject({
      method: "GET",
      url: handoffRehearsalsEndpoint,
      headers: authHeaders("viewer")
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({ workspaceId, rehearsals: handoffRehearsalRecords() });
    expect(read.headers["cache-control"]).toBe("no-store, private");
    expect(JSON.stringify(read.json())).not.toMatch(/recipient|address|delivery|approval|payload/iu);

    const saved = await app.inject({
      method: "PUT",
      url: `${handoffRehearsalsEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("operator"),
        "if-match": `"${workspaceId}:${summaryId}:0"`,
        "content-type": "application/json",
        "x-caseproof-actor-id": "spoofed"
      },
      payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: true })
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({
      rehearsal: handoffRehearsalRecord(1, {
        state: "rehearsal_prepared",
        followUpRequired: true,
        revision: 1
      })
    });
    expect(saved.headers.etag).toBe(`"${workspaceId}:${summaryId}:1"`);
    expect(store.calls).toEqual([
      { method: "list-handoff-rehearsals", actorId },
      {
        method: "save-handoff-rehearsal",
        actorId,
        summaryId,
        state: "rehearsal_prepared",
        followUpRequired: true,
        expectedWorkspaceId: workspaceId,
        expectedRevision: 0
      }
    ]);
  });

  it("fails handoff rehearsal closed for gates, viewer writes, malformed input, and store outcomes", async () => {
    const summaryId = String(caseSummaryRecord(1).summaryId);
    const disabledStore = new FakeStore();
    const disabledApp = buildRouteApp(disabledStore, {
      caseProofSyntheticTrialHandoffRehearsalEnabled: false
    });
    apps.push(disabledApp);
    const disabled = await disabledApp.inject({
      method: "GET",
      url: handoffRehearsalsEndpoint,
      headers: authHeaders("viewer")
    });
    expect(disabled.statusCode).toBe(404);
    expect(disabledStore.calls).toEqual([]);

    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const viewerWrite = await viewerApp.inject({
      method: "PUT",
      url: `${handoffRehearsalsEndpoint}/${summaryId}`,
      headers: {
        ...authHeaders("viewer"),
        "if-match": `"${workspaceId}:${summaryId}:0"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: false })
    });
    expect(viewerWrite.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    for (const [header, payload] of [
      [undefined, { state: "rehearsal_prepared", followUpRequired: false }],
      [`"${workspaceId}:${caseSummaryRecord(2).summaryId}:0"`, { state: "rehearsal_prepared", followUpRequired: false }],
      [`"${workspaceId}:${summaryId}:0"`, { state: "sent", followUpRequired: false }],
      [`"${workspaceId}:${summaryId}:0"`, { state: "rehearsal_prepared", followUpRequired: "yes" }],
      [`"${workspaceId}:${summaryId}:0"`, { state: "rehearsal_prepared", followUpRequired: false, notes: "no" }]
    ] as const) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: `${handoffRehearsalsEndpoint}/${summaryId}`,
        headers: {
          ...authHeaders("operator"),
          ...(header ? { "if-match": header } : {}),
          "content-type": "application/json"
        },
        payload: JSON.stringify(payload)
      });
      expect(response.statusCode).toBe(header === undefined ? 428 : 400);
      expect(store.calls).toEqual([]);
    }

    for (const [result, expectedCode, expectedBody] of [
      [{ status: "prerequisite_required" }, 409, { error: "handoff_rehearsal_prerequisite_required" }],
      [{ status: "invalid_transition" }, 409, { error: "handoff_rehearsal_transition_invalid" }],
      [{ status: "stale" }, 412, { error: "precondition_failed" }],
      [{ status: "ambiguous" }, 409, { error: "conflict" }],
      [{ status: "unavailable" }, 503, { error: "synthetic_trial_handoff_rehearsal_store_unavailable" }]
    ] as const) {
      const store = new FakeStore();
      store.handoffRehearsalSaveResult = result as never;
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({
        method: "PUT",
        url: `${handoffRehearsalsEndpoint}/${summaryId}`,
        headers: {
          ...authHeaders("operator"),
          "if-match": `"${workspaceId}:${summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: false })
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }
  });
});
