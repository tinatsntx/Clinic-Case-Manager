import { buildApp } from "../app";
import { testConfig } from "../config";
import { MemoryCaseStore } from "../db/memoryStore";
import { syntheticSeedCases } from "../db/seedData";
import {
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES,
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialCaseSummary,
  type CaseProofSyntheticTrialHandoffRehearsal,
  type CaseProofSyntheticTrialHandoffRehearsalState,
  type CaseProofSyntheticTrialOnboardingProgress,
  type CaseProofSyntheticTrialOnboardingStepId,
  type CaseProofSyntheticTrialReportBack,
  type CaseProofSyntheticTrialReportBackChoice,
  type CaseProofSyntheticTrialReviewCheckpointId,
  type CaseProofSyntheticTrialReviewProgress,
  type CaseProofSyntheticTrialWorkspaceRecord,
  type CaseProofSyntheticTrialWorkspaceStore
} from "../platform/caseProofSyntheticTrialWorkspaceStore.js";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";

const WORKSPACE_ROUTE = "/v1/caseproof/synthetic-trial-workspace";
const INVITE_PREVIEW_ROUTE = `${WORKSPACE_ROUTE}/invite-preview`;
const ONBOARDING_ROUTE = `${WORKSPACE_ROUTE}/onboarding-progress`;
const CASE_SUMMARIES_ROUTE = `${WORKSPACE_ROUTE}/case-summaries`;
const LAB_ROUTE = `${WORKSPACE_ROUTE}/lab-route`;
const REVIEW_PROGRESS_ROUTE = `${WORKSPACE_ROUTE}/review-progress`;
const HANDOFF_REHEARSALS_ROUTE = `${WORKSPACE_ROUTE}/handoff-rehearsals`;
const REPORT_BACK_ROUTE = `${WORKSPACE_ROUTE}/report-back`;
const ACTOR_A = "caseproof-rehearsal-operator-a";
const ACTOR_B = "caseproof-rehearsal-operator-b";
const ACTOR_VIEWER = "caseproof-rehearsal-viewer";
const WORKSPACE_A = "00000000-0000-4000-8000-0000000000a1";
const WORKSPACE_B = "00000000-0000-4000-8000-0000000000b2";
const LAB_ROUTE_BY_ACTOR = new Map([
  [ACTOR_A, "00000000-0000-4000-8000-0000000000d4"],
  [ACTOR_B, "00000000-0000-4000-8000-0000000000e5"]
]);
const CLONED_CASE_ID = "00000000-0000-4000-8000-0000000000c3";

type TrialReportBackChoices = Readonly<
  Omit<CaseProofSyntheticTrialReportBack, "workspaceId" | "revision">
>;

const UNANSWERED_REPORT_BACK_CHOICES = Object.freeze({
  workflowClarity: "unanswered",
  packetEvidenceClarity: "unanswered",
  missingInformationClarity: "unanswered",
  routeOwnerClarity: "unanswered",
  trialReadoutClarity: "unanswered"
} satisfies TrialReportBackChoices);

const REHEARSAL_REPORT_BACK_CHOICES = Object.freeze({
  workflowClarity: "clear",
  packetEvidenceClarity: "needs_follow_up",
  missingInformationClarity: "clear",
  routeOwnerClarity: "needs_follow_up",
  trialReadoutClarity: "clear"
} satisfies TrialReportBackChoices);

const INVITE_PREVIEW = Object.freeze({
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
});

const RECORD_FIELD_NAMES = Object.freeze([
  "caseDate",
  "direction",
  "status",
  "providerName",
  "patientIdentifier",
  "caseType",
  "priority",
  "labName",
  "doctorCaseId",
  "digitalCase",
  "deliveryMode",
  "product",
  "tooth",
  "shade",
  "shipDate",
  "estimatedArrivalAtCdl",
  "requestedReturnDate",
  "nextWalkoverDate",
  "sentToCdlAt",
  "receivedFromCdlAt",
  "completedAt",
  "cdlLastStatusRequestSentAt",
  "cdlFollowUpResponseSummary",
  "cdlPromisedReturnDate",
  "cdlFollowUpAfterDate",
  "cdlFollowUpRecordedAt",
  "cdlPartialReturnRecords",
  "needsReview"
]);

type CheckpointStatus = "passed";

export interface CaseProofSyntheticStagingRehearsalEvidence {
  readonly status: "passed";
  readonly mode: "in_memory_synthetic_staging_rehearsal";
  readonly evidenceScope: "local_in_memory_only_not_hosted_staging_readiness";
  readonly environmentLabel: string;
  readonly counts: Readonly<{
    seededCases: 3;
    createdWorkspaces: 2;
    onboardingStepsCompleted: 4;
    clonedCasesCreated: 1;
    metadataOnlyAuditEvents: 1;
    syntheticCaseSummariesRead: 6;
    syntheticLabRoutesRead: 3;
    packetReviewRecordsRead: 6;
    packetReviewCheckpointsCompleted: 15;
    handoffRehearsalRecordsRead: 6;
    handoffRehearsalTransitionsPersisted: 6;
    handoffRehearsalAuditEventsRetained: 6;
    trialReportBackFixedChoicesPersisted: 5;
  }>;
  readonly checkpoints: Readonly<{
    health: CheckpointStatus;
    syntheticSeedCases: CheckpointStatus;
    viewerWorkspaceCreateDenied: CheckpointStatus;
    multiActorWorkspaceIsolation: CheckpointStatus;
    actorScopedOnboarding: CheckpointStatus;
    actorScopedCaseSummaries: CheckpointStatus;
    actorScopedLabRoute: CheckpointStatus;
    labRouteWriteMethodsBlocked: CheckpointStatus;
    invitePreviewClosed: CheckpointStatus;
    inviteWriteMethodsBlocked: CheckpointStatus;
    persistedPacketReview: CheckpointStatus;
    stalePacketReviewWriteRejected: CheckpointStatus;
    viewerPacketReviewWriteDenied: CheckpointStatus;
    actorScopedPacketReview: CheckpointStatus;
    handoffRehearsalPrerequisiteFailure: CheckpointStatus;
    invalidHandoffRehearsalTransitionRejected: CheckpointStatus;
    persistedHandoffRehearsal: CheckpointStatus;
    staleHandoffRehearsalWriteRejected: CheckpointStatus;
    viewerHandoffRehearsalWriteDenied: CheckpointStatus;
    actorScopedHandoffRehearsal: CheckpointStatus;
    reportBackBlockedUntilHandoffRecorded: CheckpointStatus;
    handoffRehearsalResetCleanup: CheckpointStatus;
    handoffRehearsalAuditRetention: CheckpointStatus;
    trialReportBackPrerequisiteFailure: CheckpointStatus;
    exactTrialCompletion: CheckpointStatus;
    defaultTrialReportBack: CheckpointStatus;
    operatorTrialReportBackPersisted: CheckpointStatus;
    staleTrialReportBackWriteRejected: CheckpointStatus;
    viewerTrialReportBackReadPersisted: CheckpointStatus;
    viewerTrialReportBackWriteDenied: CheckpointStatus;
    actorScopedTrialReportBack: CheckpointStatus;
    syntheticCaseMetadataAudit: CheckpointStatus;
    actorScopedReset: CheckpointStatus;
    labRouteResetCleanup: CheckpointStatus;
    trialReportBackResetCleanup: CheckpointStatus;
  }>;
  readonly roleMfaPosture: Readonly<{
    roleEnforcement: "dev_header_role_denial_passed";
    mfa: "required_not_exercised_for_future_oidc_staging";
  }>;
  readonly backupRestoreStatus: "delegated_to_separate_drill";
  readonly monitoringPosture: "local_health_and_fail_closed_checkpoint_evidence_only";
  readonly supportRole: "generic_support_placeholder_not_hosted_on_call";
  readonly rollbackPosture: "close_app_and_discard_in_memory_state";
  readonly killCriteria: readonly [
    "unsafe_rehearsal_environment",
    "health_check_failure",
    "unexpected_http_response",
    "non_synthetic_seed_data",
    "actor_scope_isolation_failure",
    "lab_route_scope_isolation_failure",
    "lab_route_write_method_exposed",
    "lab_route_reset_cleanup_failure",
    "closed_invite_action_exposed",
    "stale_review_write_accepted",
    "viewer_review_write_allowed",
    "review_scope_isolation_failure",
    "review_reset_cleanup_failure",
    "handoff_rehearsal_prerequisite_bypassed",
    "invalid_handoff_rehearsal_transition_accepted",
    "stale_handoff_rehearsal_write_accepted",
    "viewer_handoff_rehearsal_write_allowed",
    "handoff_rehearsal_scope_isolation_failure",
    "handoff_rehearsal_reset_cleanup_failure",
    "handoff_rehearsal_audit_retention_failure",
    "report_back_prerequisite_bypassed",
    "inexact_trial_completion_accepted",
    "non_fixed_report_back_choice_accepted",
    "report_back_default_mismatch",
    "report_back_persistence_failure",
    "stale_report_back_write_accepted",
    "viewer_report_back_write_allowed",
    "report_back_scope_isolation_failure",
    "report_back_reset_cleanup_failure",
    "audit_value_exposure",
    "backup_restore_mismatch",
    "support_ownership_unavailable"
  ];
}

class RehearsalFailure extends Error {
  constructor(checkpoint: string) {
    super(`CaseProof synthetic staging rehearsal failed at ${checkpoint}.`);
    this.name = "RehearsalFailure";
  }
}

type WorkspaceEntry = {
  workspace: CaseProofSyntheticTrialWorkspaceRecord;
  progress: CaseProofSyntheticTrialOnboardingProgress;
  reviewProgress: CaseProofSyntheticTrialReviewProgress[];
  handoffRehearsals: CaseProofSyntheticTrialHandoffRehearsal[];
  reportBack: CaseProofSyntheticTrialReportBack;
};

type HandoffRehearsalEvent = Readonly<{
  workspaceId: string;
  accountKind: "demo";
  synthetic: true;
  userId: string;
  summaryId: string;
  labDirectoryEntryId: string;
  fromState: "not_started" | "rehearsal_prepared";
  toState: "rehearsal_prepared" | "rehearsal_recorded";
  followUpRequired: boolean;
  revision: 1 | 2;
  createdAt: string;
}>;

class RehearsalWorkspaceStore implements CaseProofSyntheticTrialWorkspaceStore {
  private readonly entries = new Map<string, WorkspaceEntry>();
  private readonly handoffEvents: HandoffRehearsalEvent[] = [];
  private readonly workspaceByActor = new Map([
    [ACTOR_A, WORKSPACE_A],
    [ACTOR_B, WORKSPACE_B]
  ]);

  async getForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    return entry ? { status: "ready" as const, workspace: cloneWorkspace(entry.workspace) } : { status: "not_found" as const };
  }

  async createForActor(actorId: string) {
    const workspaceId = this.workspaceByActor.get(actorId);
    const labDirectoryEntryId = LAB_ROUTE_BY_ACTOR.get(actorId);
    if (!workspaceId || !labDirectoryEntryId) return { status: "unavailable" as const };

    const existing = this.entries.get(actorId);
    if (existing) return { status: "existing" as const, workspace: cloneWorkspace(existing.workspace) };

    const workspace: CaseProofSyntheticTrialWorkspaceRecord = {
      workspaceId,
      accountKind: "demo",
      environment: "demo",
      synthetic: true,
      membershipRole: "owner"
    };
    const summaries = rehearsalCaseSummaries(actorId);
    this.entries.set(actorId, {
      workspace,
      progress: { workspaceId, completedStepIds: [], revision: 0 },
      reviewProgress: summaries.map((summary) => ({
        workspaceId,
        summaryId: summary.summaryId,
        displayOrder: summary.displayOrder,
        completedCheckpointIds: [],
        revision: 0
      })),
      handoffRehearsals: summaries.map((summary) => ({
        workspaceId,
        summaryId: summary.summaryId,
        displayOrder: summary.displayOrder,
        labDirectoryEntryId,
        state: "not_started",
        followUpRequired: false,
        revision: 0
      })),
      reportBack: trialReportBack(workspaceId, UNANSWERED_REPORT_BACK_CHOICES, 0)
    });
    return { status: "created" as const, workspace: cloneWorkspace(workspace) };
  }

  async resetForActor(actorId: string, expectedWorkspaceId: string) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    if (entry.workspace.workspaceId !== expectedWorkspaceId) return { status: "stale" as const };
    this.entries.delete(actorId);
    return { status: "reset" as const };
  }

  async getOnboardingProgressForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    return entry ? { status: "ready" as const, progress: cloneProgress(entry.progress) } : { status: "not_found" as const };
  }

  async saveOnboardingProgressForActor(
    actorId: string,
    completedStepIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    if (
      entry.workspace.workspaceId !== expectedWorkspaceId ||
      entry.progress.revision !== expectedRevision ||
      !isCanonicalStepSelection(completedStepIds)
    ) {
      return { status: "stale" as const };
    }
    entry.progress = {
      workspaceId: entry.workspace.workspaceId,
      completedStepIds: [...completedStepIds] as CaseProofSyntheticTrialOnboardingProgress["completedStepIds"],
      revision: entry.progress.revision + 1
    };
    return { status: "saved" as const, progress: cloneProgress(entry.progress) };
  }

  async listCaseSummariesForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    return {
      status: "ready" as const,
      workspaceId: entry.workspace.workspaceId,
      summaries: rehearsalCaseSummaries(actorId)
    };
  }

  async getLabRouteForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    const labDirectoryEntryId = LAB_ROUTE_BY_ACTOR.get(actorId);
    if (!entry || !labDirectoryEntryId) return { status: "not_found" as const };
    return {
      status: "ready" as const,
      workspaceId: entry.workspace.workspaceId,
      labRoute: {
        labDirectoryEntryId,
        displayName: "Synthetic Review Lab",
        routeMode: "manual_review" as const,
        manualPacketAllowed: true as const,
        seamlessExchangeEligible: false as const,
        synthetic: true as const
      },
      summaryBindings: rehearsalCaseSummaries(actorId).map((summary) => ({
        summaryId: summary.summaryId,
        displayOrder: summary.displayOrder,
        labDirectoryEntryId
      }))
    };
  }

  async listReviewProgressForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    return {
      status: "ready" as const,
      workspaceId: entry.workspace.workspaceId,
      progress: entry.reviewProgress.map(cloneReviewProgress)
    };
  }

  async saveReviewProgressForActor(
    actorId: string,
    summaryId: string,
    completedCheckpointIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    const index = entry.reviewProgress.findIndex((progress) => progress.summaryId === summaryId);
    const current = entry.reviewProgress[index];
    if (
      !current ||
      entry.workspace.workspaceId !== expectedWorkspaceId ||
      current.revision !== expectedRevision ||
      completedCheckpointIds.length > CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length ||
      new Set(completedCheckpointIds).size !== completedCheckpointIds.length ||
      !completedCheckpointIds.every((checkpointId) =>
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.includes(checkpointId as never)
      )
    ) {
      return { status: "stale" as const };
    }
    const saved: CaseProofSyntheticTrialReviewProgress = {
      ...current,
      completedCheckpointIds:
        completedCheckpointIds as CaseProofSyntheticTrialReviewProgress["completedCheckpointIds"],
      revision: current.revision + 1
    };
    entry.reviewProgress[index] = saved;
    return { status: "saved" as const, progress: cloneReviewProgress(saved) };
  }

  async listHandoffRehearsalsForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    return {
      status: "ready" as const,
      workspaceId: entry.workspace.workspaceId,
      rehearsals: entry.handoffRehearsals.map(cloneHandoffRehearsal)
    };
  }

  async saveHandoffRehearsalForActor(
    actorId: string,
    summaryId: string,
    state: string,
    followUpRequired: boolean,
    expectedWorkspaceId: string,
    expectedRevision: number
  ) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    if (entry.workspace.workspaceId !== expectedWorkspaceId) {
      return { status: "stale" as const };
    }
    const index = entry.handoffRehearsals.findIndex(
      (rehearsal) => rehearsal.summaryId === summaryId
    );
    const current = entry.handoffRehearsals[index];
    const review = entry.reviewProgress.find((progress) => progress.summaryId === summaryId);
    if (!current || !review || typeof followUpRequired !== "boolean") {
      return { status: "ambiguous" as const };
    }
    if (
      !exactSelection(
        review.completedCheckpointIds,
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
      )
    ) {
      return { status: "prerequisite_required" as const };
    }
    if (current.revision !== expectedRevision) {
      return { status: "stale" as const };
    }
    if (
      typeof state !== "string" ||
      !CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES.includes(
        state as CaseProofSyntheticTrialHandoffRehearsalState
      ) ||
      !(
        (current.state === "not_started" && state === "rehearsal_prepared") ||
        (current.state === "rehearsal_prepared" && state === "rehearsal_recorded")
      )
    ) {
      return { status: "invalid_transition" as const };
    }

    const nextRevision = (current.revision + 1) as 1 | 2;
    const saved: CaseProofSyntheticTrialHandoffRehearsal = {
      ...current,
      state: state as "rehearsal_prepared" | "rehearsal_recorded",
      followUpRequired,
      revision: nextRevision
    };
    entry.handoffRehearsals[index] = saved;
    this.handoffEvents.push(
      Object.freeze({
        workspaceId: entry.workspace.workspaceId,
        accountKind: "demo",
        synthetic: true,
        userId: actorId,
        summaryId,
        labDirectoryEntryId: current.labDirectoryEntryId,
        fromState: current.state as "not_started" | "rehearsal_prepared",
        toState: saved.state as "rehearsal_prepared" | "rehearsal_recorded",
        followUpRequired,
        revision: nextRevision,
        createdAt: new Date().toISOString()
      })
    );
    return { status: "saved" as const, rehearsal: cloneHandoffRehearsal(saved) };
  }

  handoffEventsForActor(actorId: string): readonly HandoffRehearsalEvent[] {
    return this.handoffEvents
      .filter((event) => event.userId === actorId)
      .map((event) => Object.freeze({ ...event }));
  }

  async getReportBackForActor(actorId: string) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    if (!reportBackPrerequisitesComplete(entry)) return { status: "prerequisite_required" as const };
    return { status: "ready" as const, reportBack: cloneReportBack(entry.reportBack) };
  }

  async saveReportBackForActor(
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
  ) {
    const entry = this.entries.get(actorId);
    if (!entry) return { status: "not_found" as const };
    if (entry.workspace.workspaceId !== expectedWorkspaceId) return { status: "stale" as const };

    const canonicalChoices = canonicalReportBackChoices(choices);
    if (!canonicalChoices) return { status: "ambiguous" as const };
    if (!reportBackPrerequisitesComplete(entry)) return { status: "prerequisite_required" as const };
    if (entry.reportBack.revision !== expectedRevision) return { status: "stale" as const };

    entry.reportBack = trialReportBack(
      entry.workspace.workspaceId,
      canonicalChoices,
      entry.reportBack.revision + 1
    );
    return { status: "saved" as const, reportBack: cloneReportBack(entry.reportBack) };
  }
}

function rehearsalCaseSummaries(actorId: string): readonly CaseProofSyntheticTrialCaseSummary[] {
  const actorMarker = actorId === ACTOR_A ? "a" : "b";
  return [
    {
      summaryId: `00000000-0000-4000-8001-0000000000${actorMarker}1`,
      displayOrder: 1,
      summaryLabel: "Demo crown readiness review",
      caseType: "Crown",
      workflowStatus: "needs_review",
      priority: "urgent",
      readinessStatus: "missing_information"
    },
    {
      summaryId: `00000000-0000-4000-8001-0000000000${actorMarker}2`,
      displayOrder: 2,
      summaryLabel: "Demo bridge route review",
      caseType: "Bridge",
      workflowStatus: "ready",
      priority: "routine",
      readinessStatus: "ready_for_review"
    },
    {
      summaryId: `00000000-0000-4000-8001-0000000000${actorMarker}3`,
      displayOrder: 3,
      summaryLabel: "Completed demo reference",
      caseType: "Night guard",
      workflowStatus: "completed",
      priority: "routine",
      readinessStatus: "reference_complete"
    }
  ];
}

function rehearsalLabRoute(actorId: string, workspaceId: string) {
  const labDirectoryEntryId = LAB_ROUTE_BY_ACTOR.get(actorId);
  if (!labDirectoryEntryId) throw new RehearsalFailure("lab_route_fixture");
  return {
    workspaceId,
    labRoute: {
      labDirectoryEntryId,
      displayName: "Synthetic Review Lab",
      routeMode: "manual_review",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      synthetic: true
    },
    summaryBindings: rehearsalCaseSummaries(actorId).map((summary) => ({
      summaryId: summary.summaryId,
      displayOrder: summary.displayOrder,
      labDirectoryEntryId
    }))
  };
}

function cloneWorkspace(workspace: CaseProofSyntheticTrialWorkspaceRecord): CaseProofSyntheticTrialWorkspaceRecord {
  return { ...workspace };
}

function cloneProgress(progress: CaseProofSyntheticTrialOnboardingProgress): CaseProofSyntheticTrialOnboardingProgress {
  return { ...progress, completedStepIds: [...progress.completedStepIds] };
}

function cloneReviewProgress(
  progress: CaseProofSyntheticTrialReviewProgress
): CaseProofSyntheticTrialReviewProgress {
  return { ...progress, completedCheckpointIds: [...progress.completedCheckpointIds] };
}

function cloneHandoffRehearsal(
  rehearsal: CaseProofSyntheticTrialHandoffRehearsal
): CaseProofSyntheticTrialHandoffRehearsal {
  return { ...rehearsal };
}

function cloneReportBack(reportBack: CaseProofSyntheticTrialReportBack): CaseProofSyntheticTrialReportBack {
  return { ...reportBack };
}

function exactSelection(values: readonly string[], expected: readonly string[]): boolean {
  return (
    values.length === expected.length &&
    new Set(values).size === expected.length &&
    expected.every((value) => values.includes(value))
  );
}

function reportBackPrerequisitesComplete(entry: WorkspaceEntry): boolean {
  return (
    exactSelection(entry.progress.completedStepIds, CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS) &&
    entry.reviewProgress.length === 3 &&
    entry.reviewProgress.every((progress) =>
      exactSelection(progress.completedCheckpointIds, CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS)
    ) &&
    entry.handoffRehearsals.length === 3 &&
    entry.handoffRehearsals.every(
      (rehearsal) => rehearsal.state === "rehearsal_recorded" && rehearsal.revision === 2
    )
  );
}

function canonicalReportBackChoices(
  choices: Readonly<{
    workflowClarity: string;
    packetEvidenceClarity: string;
    missingInformationClarity: string;
    routeOwnerClarity: string;
    trialReadoutClarity: string;
  }>
): TrialReportBackChoices | null {
  const values = [
    choices.workflowClarity,
    choices.packetEvidenceClarity,
    choices.missingInformationClarity,
    choices.routeOwnerClarity,
    choices.trialReadoutClarity
  ];
  if (
    !values.every((value) =>
      CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES.includes(
        value as CaseProofSyntheticTrialReportBackChoice
      )
    )
  ) {
    return null;
  }
  return {
    workflowClarity: choices.workflowClarity as CaseProofSyntheticTrialReportBackChoice,
    packetEvidenceClarity: choices.packetEvidenceClarity as CaseProofSyntheticTrialReportBackChoice,
    missingInformationClarity: choices.missingInformationClarity as CaseProofSyntheticTrialReportBackChoice,
    routeOwnerClarity: choices.routeOwnerClarity as CaseProofSyntheticTrialReportBackChoice,
    trialReadoutClarity: choices.trialReadoutClarity as CaseProofSyntheticTrialReportBackChoice
  };
}

function isCanonicalStepSelection(stepIds: readonly string[]): boolean {
  return (
    stepIds.length <= CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.length &&
    new Set(stepIds).size === stepIds.length &&
    stepIds.every((stepId) => CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.includes(stepId as never))
  );
}

function environmentLabel(env: NodeJS.ProcessEnv): string {
  if (String(env.NODE_ENV ?? "").trim().toLowerCase() === "production") {
    throw new RehearsalFailure("production_environment_rejected");
  }
  if (env.ALLOW_CASEPROOF_SYNTHETIC_STAGING_REHEARSAL !== "true") {
    throw new RehearsalFailure("explicit_rehearsal_allowance_required");
  }

  const label = String(env.CASEPROOF_REHEARSAL_ENVIRONMENT_LABEL ?? "").trim().toLowerCase();
  const labelTokens = label.split(/[._-]+/u).filter(Boolean);
  const allowedTokens = new Set(["local", "dev", "test", "staging", "synthetic", "rehearsal"]);
  const unsafeTokens = new Set(["prod", "production", "live", "public"]);
  if (
    !label ||
    label.length > 64 ||
    !/^[a-z0-9][a-z0-9._-]*$/u.test(label) ||
    labelTokens.some((token) => unsafeTokens.has(token)) ||
    !labelTokens.some((token) => allowedTokens.has(token))
  ) {
    throw new RehearsalFailure("safe_rehearsal_environment_label_required");
  }
  return label;
}

function jsonEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => jsonEqual(item, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).sort();
  const rightKeys = Object.keys(rightRecord).sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && jsonEqual(leftRecord[key], rightRecord[key]));
}

function expectResponse(
  checkpoint: string,
  response: { statusCode: number; body: string },
  expectedStatus: number,
  expectedBody: unknown
): void {
  if (response.statusCode !== expectedStatus) throw new RehearsalFailure(checkpoint);
  if (expectedBody === undefined) {
    if (response.body !== "") throw new RehearsalFailure(checkpoint);
    return;
  }
  let body: unknown;
  try {
    body = JSON.parse(response.body) as unknown;
  } catch {
    throw new RehearsalFailure(checkpoint);
  }
  if (!jsonEqual(body, expectedBody)) throw new RehearsalFailure(checkpoint);
}

function expectEtag(
  checkpoint: string,
  response: { headers: Record<string, number | string | string[] | undefined> },
  expectedEtag: string
): void {
  if (response.headers.etag !== expectedEtag) throw new RehearsalFailure(checkpoint);
}

function parsedResponse(checkpoint: string, response: { statusCode: number; body: string }, expectedStatus: number): unknown {
  if (response.statusCode !== expectedStatus) throw new RehearsalFailure(checkpoint);
  try {
    return JSON.parse(response.body) as unknown;
  } catch {
    throw new RehearsalFailure(checkpoint);
  }
}

function workspace(workspaceId: string): CaseProofSyntheticTrialWorkspaceRecord {
  return { workspaceId, accountKind: "demo", environment: "demo", synthetic: true, membershipRole: "owner" };
}

function progress(
  workspaceId: string,
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[],
  revision: number
): CaseProofSyntheticTrialOnboardingProgress {
  return { workspaceId, completedStepIds, revision };
}

function reviewProgress(
  actorId: string,
  displayOrder: number,
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[],
  revision: number
): CaseProofSyntheticTrialReviewProgress {
  const actorMarker = actorId === ACTOR_A ? "a" : "b";
  return {
    workspaceId: actorId === ACTOR_A ? WORKSPACE_A : WORKSPACE_B,
    summaryId: `00000000-0000-4000-8001-0000000000${actorMarker}${displayOrder}`,
    displayOrder,
    completedCheckpointIds,
    revision
  };
}

function handoffRehearsal(
  actorId: string,
  displayOrder: number,
  state: CaseProofSyntheticTrialHandoffRehearsalState,
  followUpRequired: boolean,
  revision: number
): CaseProofSyntheticTrialHandoffRehearsal {
  const summary = rehearsalCaseSummaries(actorId).find(
    (candidate) => candidate.displayOrder === displayOrder
  );
  const labDirectoryEntryId = LAB_ROUTE_BY_ACTOR.get(actorId);
  if (!summary || !labDirectoryEntryId) {
    throw new RehearsalFailure("handoff_rehearsal_fixture");
  }
  return {
    workspaceId: actorId === ACTOR_A ? WORKSPACE_A : WORKSPACE_B,
    summaryId: summary.summaryId,
    displayOrder,
    labDirectoryEntryId,
    state,
    followUpRequired,
    revision
  };
}

function trialReportBack(
  workspaceId: string,
  choices: TrialReportBackChoices,
  revision: number
): CaseProofSyntheticTrialReportBack {
  return { workspaceId, ...choices, revision };
}

function headers(actorId: string, role: "viewer" | "operator") {
  return { "x-dev-user": actorId, "x-dev-role": role };
}

function clonedCase(): CDLCaseSyncEnvelope {
  const cloned = JSON.parse(JSON.stringify(syntheticSeedCases[0])) as CDLCaseSyncEnvelope;
  cloned.record.id = CLONED_CASE_ID;
  cloned.record.patientIdentifier = "SYNTHETIC, S0303";
  cloned.record.doctorCaseId = "SYN-CASE-303";
  cloned.sync.stableId = CLONED_CASE_ID;
  cloned.sync.createdAt = "2026-06-01T12:00:00.000Z";
  cloned.sync.updatedAt = "2026-06-01T12:00:00.000Z";
  cloned.sync.syncVersion = 1;
  cloned.sync.baseSyncVersion = 0;
  cloned.sync.updateSource = "web";
  cloned.sync.sourceDeviceId = "caseproof-rehearsal";
  cloned.sync.updatedByUserId = null;
  cloned.sync.conflict = null;
  return cloned;
}

function assertMetadataOnlyAudit(checkpoint: string, body: unknown, cloned: CDLCaseSyncEnvelope): void {
  if (typeof body !== "object" || body === null || !jsonEqual(Object.keys(body).sort(), ["data", "nextCursor"])) {
    throw new RehearsalFailure(checkpoint);
  }
  const { data, nextCursor } = body as { data?: unknown; nextCursor?: unknown };
  if (!Array.isArray(data) || data.length !== 1 || nextCursor !== null) throw new RehearsalFailure(checkpoint);
  const event = data[0] as AuditEvent;
  const expectedKeys = ["id", "actorId", "role", "action", "recordId", "sourceClient", "timestamp", "changedFields"].sort();
  if (
    typeof event !== "object" ||
    event === null ||
    !jsonEqual(Object.keys(event as object).sort(), expectedKeys) ||
    typeof event.id !== "string" ||
    typeof event.actorId !== "string" ||
    event.actorId !== ACTOR_A ||
    event.role !== "operator" ||
    event.action !== "create" ||
    event.recordId !== CLONED_CASE_ID ||
    event.sourceClient !== "caseproof-rehearsal" ||
    typeof event.timestamp !== "string" ||
    Number.isNaN(Date.parse(event.timestamp)) ||
    !jsonEqual(event.changedFields, RECORD_FIELD_NAMES) ||
    JSON.stringify(event).includes(cloned.record.patientIdentifier)
  ) {
    throw new RehearsalFailure(checkpoint);
  }
}

function assertHandoffRehearsalAuditEvents(
  checkpoint: string,
  events: readonly HandoffRehearsalEvent[],
  rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[]
): void {
  const expectedKeys = [
    "workspaceId",
    "accountKind",
    "synthetic",
    "userId",
    "summaryId",
    "labDirectoryEntryId",
    "fromState",
    "toState",
    "followUpRequired",
    "revision",
    "createdAt"
  ].sort();
  if (events.length !== rehearsals.length * 2) {
    throw new RehearsalFailure(checkpoint);
  }
  for (const [index, rehearsal] of rehearsals.entries()) {
    const prepared = events[index * 2];
    const recorded = events[index * 2 + 1];
    for (const event of [prepared, recorded]) {
      if (
        !event ||
        !jsonEqual(Object.keys(event).sort(), expectedKeys) ||
        event.workspaceId !== WORKSPACE_A ||
        event.accountKind !== "demo" ||
        event.synthetic !== true ||
        event.userId !== ACTOR_A ||
        event.summaryId !== rehearsal.summaryId ||
        event.labDirectoryEntryId !== rehearsal.labDirectoryEntryId ||
        event.followUpRequired !== rehearsal.followUpRequired ||
        Number.isNaN(Date.parse(event.createdAt))
      ) {
        throw new RehearsalFailure(checkpoint);
      }
    }
    if (
      prepared.fromState !== "not_started" ||
      prepared.toState !== "rehearsal_prepared" ||
      prepared.revision !== 1 ||
      recorded.fromState !== "rehearsal_prepared" ||
      recorded.toState !== "rehearsal_recorded" ||
      recorded.revision !== 2
    ) {
      throw new RehearsalFailure(checkpoint);
    }
  }
}

function freezeEvidence<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) freezeEvidence(child);
    Object.freeze(value);
  }
  return value;
}

export async function runCaseProofSyntheticStagingRehearsal(
  env: NodeJS.ProcessEnv = process.env
): Promise<CaseProofSyntheticStagingRehearsalEvidence> {
  const label = environmentLabel(env);
  const rehearsalWorkspaceStore = new RehearsalWorkspaceStore();
  const app = buildApp({
    config: testConfig({
      caseProofAccountsEnabled: true,
      caseProofLabDirectoryEnabled: true,
      caseProofSyntheticTrialWorkspaceEnabled: true,
      caseProofSyntheticCaseSummariesEnabled: true,
      caseProofSyntheticTrialReviewProgressEnabled: true,
      caseProofSyntheticTrialHandoffRehearsalEnabled: true
    }),
    store: new MemoryCaseStore(syntheticSeedCases),
    caseProofSyntheticTrialWorkspaceStore: rehearsalWorkspaceStore
  });

  try {
    const health = parsedResponse("health", await app.inject({ method: "GET", url: "/health" }), 200);
    if (
      typeof health !== "object" ||
      health === null ||
      !jsonEqual(Object.keys(health).sort(), ["buildCommit", "ok", "service", "time"]) ||
      (health as { ok?: unknown }).ok !== true ||
      (health as { service?: unknown }).service !== "clinic-case-manager-sync-backend" ||
      (health as { buildCommit?: unknown }).buildCommit !== "0".repeat(40) ||
      typeof (health as { time?: unknown }).time !== "string" ||
      Number.isNaN(Date.parse((health as { time: string }).time))
    ) {
      throw new RehearsalFailure("health");
    }

    expectResponse(
      "synthetic_seed_cases",
      await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: headers(ACTOR_A, "operator") }),
      200,
      {
        data: [...syntheticSeedCases].sort((left, right) => right.sync.updatedAt.localeCompare(left.sync.updatedAt))
      }
    );

    expectResponse(
      "viewer_workspace_create_denied",
      await app.inject({ method: "POST", url: WORKSPACE_ROUTE, headers: headers(ACTOR_VIEWER, "viewer") }),
      403,
      { error: "insufficient_role" }
    );

    expectResponse(
      "actor_a_workspace_create",
      await app.inject({ method: "POST", url: WORKSPACE_ROUTE, headers: headers(ACTOR_A, "operator") }),
      201,
      { workspace: workspace(WORKSPACE_A), created: true }
    );
    expectResponse(
      "actor_b_workspace_create",
      await app.inject({ method: "POST", url: WORKSPACE_ROUTE, headers: headers(ACTOR_B, "operator") }),
      201,
      { workspace: workspace(WORKSPACE_B), created: true }
    );
    expectResponse(
      "actor_a_workspace_lookup",
      await app.inject({ method: "GET", url: WORKSPACE_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { workspace: workspace(WORKSPACE_A) }
    );
    expectResponse(
      "actor_b_workspace_lookup",
      await app.inject({ method: "GET", url: WORKSPACE_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      { workspace: workspace(WORKSPACE_B) }
    );

    expectResponse(
      "actor_a_case_summaries",
      await app.inject({ method: "GET", url: CASE_SUMMARIES_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { workspaceId: WORKSPACE_A, summaries: rehearsalCaseSummaries(ACTOR_A) }
    );
    expectResponse(
      "actor_b_case_summaries",
      await app.inject({ method: "GET", url: CASE_SUMMARIES_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      { workspaceId: WORKSPACE_B, summaries: rehearsalCaseSummaries(ACTOR_B) }
    );
    expectResponse(
      "actor_a_lab_route",
      await app.inject({ method: "GET", url: LAB_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      rehearsalLabRoute(ACTOR_A, WORKSPACE_A)
    );
    expectResponse(
      "actor_b_lab_route_isolated",
      await app.inject({ method: "GET", url: LAB_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      rehearsalLabRoute(ACTOR_B, WORKSPACE_B)
    );
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expectResponse(
        "lab_route_write_methods_blocked",
        await app.inject({ method, url: LAB_ROUTE, headers: headers(ACTOR_A, "operator") }),
        404,
        { error: "not_found" }
      );
    }

    expectResponse(
      "actor_a_onboarding_initial",
      await app.inject({ method: "GET", url: ONBOARDING_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { progress: progress(WORKSPACE_A, [], 0) }
    );
    expectResponse(
      "actor_a_onboarding_complete",
      await app.inject({
        method: "PUT",
        url: ONBOARDING_ROUTE,
        headers: { ...headers(ACTOR_A, "operator"), "if-match": `"${WORKSPACE_A}:0"`, "content-type": "application/json" },
        payload: JSON.stringify({ completedStepIds: CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS })
      }),
      200,
      { progress: progress(WORKSPACE_A, CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS, 1) }
    );
    expectResponse(
      "actor_b_onboarding_untouched",
      await app.inject({ method: "GET", url: ONBOARDING_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      { progress: progress(WORKSPACE_B, [], 0) }
    );
    expectResponse(
      "trial_report_back_prerequisite_failure",
      await app.inject({ method: "GET", url: REPORT_BACK_ROUTE, headers: headers(ACTOR_A, "operator") }),
      409,
      { error: "report_back_prerequisite_required" }
    );

    const actorAHandoffInitial = [
      handoffRehearsal(ACTOR_A, 1, "not_started", false, 0),
      handoffRehearsal(ACTOR_A, 2, "not_started", false, 0),
      handoffRehearsal(ACTOR_A, 3, "not_started", false, 0)
    ];
    expectResponse(
      "actor_a_handoff_rehearsal_initial",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_A, "viewer")
      }),
      200,
      { workspaceId: WORKSPACE_A, rehearsals: actorAHandoffInitial }
    );
    expectResponse(
      "actor_b_handoff_rehearsal_isolated",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_B, "viewer")
      }),
      200,
      {
        workspaceId: WORKSPACE_B,
        rehearsals: [
          handoffRehearsal(ACTOR_B, 1, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 2, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 3, "not_started", false, 0)
        ]
      }
    );
    expectResponse(
      "viewer_handoff_rehearsal_write_denied",
      await app.inject({
        method: "PUT",
        url: `${HANDOFF_REHEARSALS_ROUTE}/${actorAHandoffInitial[0].summaryId}`,
        headers: {
          ...headers(ACTOR_A, "viewer"),
          "if-match": `"${WORKSPACE_A}:${actorAHandoffInitial[0].summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: true })
      }),
      403,
      { error: "insufficient_role" }
    );
    expectResponse(
      "handoff_rehearsal_prerequisite_failure",
      await app.inject({
        method: "PUT",
        url: `${HANDOFF_REHEARSALS_ROUTE}/${actorAHandoffInitial[0].summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${actorAHandoffInitial[0].summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: true })
      }),
      409,
      { error: "handoff_rehearsal_prerequisite_required" }
    );

    const actorAReviewSummary = reviewProgress(ACTOR_A, 1, [], 0);
    expectResponse(
      "actor_a_packet_review_get",
      await app.inject({ method: "GET", url: REVIEW_PROGRESS_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      {
        workspaceId: WORKSPACE_A,
        progress: [
          actorAReviewSummary,
          reviewProgress(ACTOR_A, 2, [], 0),
          reviewProgress(ACTOR_A, 3, [], 0)
        ]
      }
    );
    expectResponse(
      "viewer_packet_review_write_denied",
      await app.inject({
        method: "PUT",
        url: `${REVIEW_PROGRESS_ROUTE}/${actorAReviewSummary.summaryId}`,
        headers: {
          ...headers(ACTOR_A, "viewer"),
          "if-match": `"${WORKSPACE_A}:${actorAReviewSummary.summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ completedCheckpointIds: ["intake"] })
      }),
      403,
      { error: "insufficient_role" }
    );
    expectResponse(
      "actor_a_packet_review_put",
      await app.inject({
        method: "PUT",
        url: `${REVIEW_PROGRESS_ROUTE}/${actorAReviewSummary.summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${actorAReviewSummary.summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ completedCheckpointIds: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS })
      }),
      200,
      {
        progress: reviewProgress(ACTOR_A, 1, CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS, 1)
      }
    );
    expectResponse(
      "stale_packet_review_write_rejected",
      await app.inject({
        method: "PUT",
        url: `${REVIEW_PROGRESS_ROUTE}/${actorAReviewSummary.summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${actorAReviewSummary.summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ completedCheckpointIds: ["intake", "evidence", "missing", "route"] })
      }),
      412,
      { error: "precondition_failed" }
    );
    for (const displayOrder of [2, 3] as const) {
      const current = reviewProgress(ACTOR_A, displayOrder, [], 0);
      expectResponse(
        "actor_a_packet_review_exact_completion",
        await app.inject({
          method: "PUT",
          url: `${REVIEW_PROGRESS_ROUTE}/${current.summaryId}`,
          headers: {
            ...headers(ACTOR_A, "operator"),
            "if-match": `"${WORKSPACE_A}:${current.summaryId}:0"`,
            "content-type": "application/json"
          },
          payload: JSON.stringify({ completedCheckpointIds: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS })
        }),
        200,
        {
          progress: reviewProgress(
            ACTOR_A,
            displayOrder,
            CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
            1
          )
        }
      );
    }
    expectResponse(
      "actor_a_packet_review_persisted",
      await app.inject({ method: "GET", url: REVIEW_PROGRESS_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      {
        workspaceId: WORKSPACE_A,
        progress: [
          reviewProgress(ACTOR_A, 1, CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS, 1),
          reviewProgress(ACTOR_A, 2, CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS, 1),
          reviewProgress(ACTOR_A, 3, CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS, 1)
        ]
      }
    );
    expectResponse(
      "actor_b_packet_review_isolated",
      await app.inject({ method: "GET", url: REVIEW_PROGRESS_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      {
        workspaceId: WORKSPACE_B,
        progress: [
          reviewProgress(ACTOR_B, 1, [], 0),
          reviewProgress(ACTOR_B, 2, [], 0),
          reviewProgress(ACTOR_B, 3, [], 0)
        ]
      }
    );

    expectResponse(
      "report_back_blocked_until_handoff_recorded",
      await app.inject({ method: "GET", url: REPORT_BACK_ROUTE, headers: headers(ACTOR_A, "operator") }),
      409,
      { error: "report_back_prerequisite_required" }
    );
    expectResponse(
      "invalid_handoff_rehearsal_transition_rejected",
      await app.inject({
        method: "PUT",
        url: `${HANDOFF_REHEARSALS_ROUTE}/${actorAHandoffInitial[0].summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${actorAHandoffInitial[0].summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: true })
      }),
      409,
      { error: "handoff_rehearsal_transition_invalid" }
    );

    const handoffFollowUpByOrder = new Map<number, boolean>([
      [1, true],
      [2, false],
      [3, true]
    ]);
    for (const displayOrder of [1, 2, 3] as const) {
      const initial = actorAHandoffInitial[displayOrder - 1];
      const followUpRequired = handoffFollowUpByOrder.get(displayOrder) ?? false;
      const preparedResponse = await app.inject({
        method: "PUT",
        url: `${HANDOFF_REHEARSALS_ROUTE}/${initial.summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${initial.summaryId}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_prepared", followUpRequired })
      });
      expectResponse("handoff_rehearsal_prepared", preparedResponse, 200, {
        rehearsal: handoffRehearsal(
          ACTOR_A,
          displayOrder,
          "rehearsal_prepared",
          followUpRequired,
          1
        )
      });
      expectEtag(
        "handoff_rehearsal_prepared_etag",
        preparedResponse,
        `"${WORKSPACE_A}:${initial.summaryId}:1"`
      );

      if (displayOrder === 1) {
        expectResponse(
          "stale_handoff_rehearsal_write_rejected",
          await app.inject({
            method: "PUT",
            url: `${HANDOFF_REHEARSALS_ROUTE}/${initial.summaryId}`,
            headers: {
              ...headers(ACTOR_A, "operator"),
              "if-match": `"${WORKSPACE_A}:${initial.summaryId}:0"`,
              "content-type": "application/json"
            },
            payload: JSON.stringify({ state: "rehearsal_recorded", followUpRequired })
          }),
          412,
          { error: "precondition_failed" }
        );
      }

      const recordedResponse = await app.inject({
        method: "PUT",
        url: `${HANDOFF_REHEARSALS_ROUTE}/${initial.summaryId}`,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:${initial.summaryId}:1"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({ state: "rehearsal_recorded", followUpRequired })
      });
      expectResponse("handoff_rehearsal_recorded", recordedResponse, 200, {
        rehearsal: handoffRehearsal(
          ACTOR_A,
          displayOrder,
          "rehearsal_recorded",
          followUpRequired,
          2
        )
      });
      expectEtag(
        "handoff_rehearsal_recorded_etag",
        recordedResponse,
        `"${WORKSPACE_A}:${initial.summaryId}:2"`
      );
    }
    const recordedHandoffRehearsals = [
      handoffRehearsal(ACTOR_A, 1, "rehearsal_recorded", true, 2),
      handoffRehearsal(ACTOR_A, 2, "rehearsal_recorded", false, 2),
      handoffRehearsal(ACTOR_A, 3, "rehearsal_recorded", true, 2)
    ];
    expectResponse(
      "actor_a_handoff_rehearsal_persisted",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_A, "viewer")
      }),
      200,
      { workspaceId: WORKSPACE_A, rehearsals: recordedHandoffRehearsals }
    );
    expectResponse(
      "actor_b_handoff_rehearsal_remains_isolated",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_B, "viewer")
      }),
      200,
      {
        workspaceId: WORKSPACE_B,
        rehearsals: [
          handoffRehearsal(ACTOR_B, 1, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 2, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 3, "not_started", false, 0)
        ]
      }
    );
    assertHandoffRehearsalAuditEvents(
      "handoff_rehearsal_audit_evidence",
      rehearsalWorkspaceStore.handoffEventsForActor(ACTOR_A),
      recordedHandoffRehearsals
    );

    const defaultReportBackResponse = await app.inject({
      method: "GET",
      url: REPORT_BACK_ROUTE,
      headers: headers(ACTOR_A, "operator")
    });
    expectResponse("default_trial_report_back", defaultReportBackResponse, 200, {
      reportBack: trialReportBack(WORKSPACE_A, UNANSWERED_REPORT_BACK_CHOICES, 0)
    });
    expectEtag("default_trial_report_back_etag", defaultReportBackResponse, `"${WORKSPACE_A}:0"`);

    const savedReportBackResponse = await app.inject({
      method: "PUT",
      url: REPORT_BACK_ROUTE,
      headers: {
        ...headers(ACTOR_A, "operator"),
        "if-match": `"${WORKSPACE_A}:0"`,
        "content-type": "application/json"
      },
      payload: JSON.stringify(REHEARSAL_REPORT_BACK_CHOICES)
    });
    expectResponse("operator_trial_report_back_persisted", savedReportBackResponse, 200, {
      reportBack: trialReportBack(WORKSPACE_A, REHEARSAL_REPORT_BACK_CHOICES, 1)
    });
    expectEtag("operator_trial_report_back_etag", savedReportBackResponse, `"${WORKSPACE_A}:1"`);

    expectResponse(
      "stale_trial_report_back_write_rejected",
      await app.inject({
        method: "PUT",
        url: REPORT_BACK_ROUTE,
        headers: {
          ...headers(ACTOR_A, "operator"),
          "if-match": `"${WORKSPACE_A}:0"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          ...REHEARSAL_REPORT_BACK_CHOICES,
          trialReadoutClarity: "needs_follow_up"
        } satisfies TrialReportBackChoices)
      }),
      412,
      { error: "precondition_failed" }
    );

    const viewerReportBackResponse = await app.inject({
      method: "GET",
      url: REPORT_BACK_ROUTE,
      headers: headers(ACTOR_A, "viewer")
    });
    expectResponse("viewer_trial_report_back_read_persisted", viewerReportBackResponse, 200, {
      reportBack: trialReportBack(WORKSPACE_A, REHEARSAL_REPORT_BACK_CHOICES, 1)
    });
    expectEtag("viewer_trial_report_back_etag", viewerReportBackResponse, `"${WORKSPACE_A}:1"`);
    expectResponse(
      "viewer_trial_report_back_write_denied",
      await app.inject({
        method: "PUT",
        url: REPORT_BACK_ROUTE,
        headers: {
          ...headers(ACTOR_A, "viewer"),
          "if-match": `"${WORKSPACE_A}:1"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          ...REHEARSAL_REPORT_BACK_CHOICES,
          workflowClarity: "needs_follow_up"
        } satisfies TrialReportBackChoices)
      }),
      403,
      { error: "insufficient_role" }
    );
    expectResponse(
      "actor_b_report_back_isolated",
      await app.inject({ method: "GET", url: REPORT_BACK_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      409,
      { error: "report_back_prerequisite_required" }
    );
    expectResponse(
      "actor_b_cross_actor_report_back_write_rejected",
      await app.inject({
        method: "PUT",
        url: REPORT_BACK_ROUTE,
        headers: {
          ...headers(ACTOR_B, "operator"),
          "if-match": `"${WORKSPACE_A}:1"`,
          "content-type": "application/json"
        },
        payload: JSON.stringify(REHEARSAL_REPORT_BACK_CHOICES)
      }),
      412,
      { error: "precondition_failed" }
    );

    expectResponse(
      "invite_preview_closed",
      await app.inject({ method: "GET", url: INVITE_PREVIEW_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { workspaceId: WORKSPACE_A, preview: INVITE_PREVIEW }
    );
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expectResponse(
        "invite_write_methods_blocked",
        await app.inject({ method, url: INVITE_PREVIEW_ROUTE, headers: headers(ACTOR_A, "operator") }),
        404,
        { error: "not_found" }
      );
    }

    const cloned = clonedCase();
    const created = {
      ...cloned,
      record: { ...cloned.record, cdlPartialReturnRecords: null },
      sync: { ...cloned.sync, updatedByUserId: ACTOR_A }
    };
    expectResponse(
      "synthetic_case_create",
      await app.inject({
        method: "POST",
        url: "/v1/cdl-cases",
        headers: { ...headers(ACTOR_A, "operator"), "content-type": "application/json" },
        payload: JSON.stringify(cloned)
      }),
      201,
      created
    );
    assertMetadataOnlyAudit(
      "synthetic_case_metadata_audit",
      parsedResponse(
        "synthetic_case_metadata_audit",
        await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${CLONED_CASE_ID}`, headers: headers(ACTOR_A, "viewer") }),
        200
      ),
      cloned
    );

    expectResponse(
      "actor_a_reset",
      await app.inject({
        method: "DELETE",
        url: WORKSPACE_ROUTE,
        headers: { ...headers(ACTOR_A, "operator"), "if-match": `"${WORKSPACE_A}"` }
      }),
      204,
      undefined
    );
    expectResponse(
      "actor_a_reset_workspace_empty",
      await app.inject({ method: "GET", url: WORKSPACE_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { workspace: null }
    );
    expectResponse(
      "actor_a_reset_onboarding_empty",
      await app.inject({ method: "GET", url: ONBOARDING_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      200,
      { progress: null }
    );
    expectResponse(
      "actor_a_reset_packet_review_empty",
      await app.inject({ method: "GET", url: REVIEW_PROGRESS_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      404,
      { error: "not_found" }
    );
    expectResponse(
      "actor_a_reset_handoff_rehearsal_empty",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_A, "viewer")
      }),
      404,
      { error: "not_found" }
    );
    assertHandoffRehearsalAuditEvents(
      "handoff_rehearsal_audit_retained_after_reset",
      rehearsalWorkspaceStore.handoffEventsForActor(ACTOR_A),
      recordedHandoffRehearsals
    );
    expectResponse(
      "actor_a_reset_report_back_empty",
      await app.inject({ method: "GET", url: REPORT_BACK_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      404,
      { error: "not_found" }
    );
    expectResponse(
      "actor_b_survives_actor_a_reset",
      await app.inject({ method: "GET", url: ONBOARDING_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      { progress: progress(WORKSPACE_B, [], 0) }
    );
    expectResponse(
      "actor_a_case_summaries_closed_after_reset",
      await app.inject({ method: "GET", url: CASE_SUMMARIES_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      404,
      { error: "not_found" }
    );
    expectResponse(
      "actor_b_case_summaries_survive_actor_a_reset",
      await app.inject({ method: "GET", url: CASE_SUMMARIES_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      { workspaceId: WORKSPACE_B, summaries: rehearsalCaseSummaries(ACTOR_B) }
    );
    expectResponse(
      "actor_a_lab_route_closed_after_reset",
      await app.inject({ method: "GET", url: LAB_ROUTE, headers: headers(ACTOR_A, "viewer") }),
      404,
      { error: "not_found" }
    );
    expectResponse(
      "actor_b_lab_route_survives_actor_a_reset",
      await app.inject({ method: "GET", url: LAB_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      rehearsalLabRoute(ACTOR_B, WORKSPACE_B)
    );
    expectResponse(
      "actor_b_packet_review_survives_actor_a_reset",
      await app.inject({ method: "GET", url: REVIEW_PROGRESS_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      200,
      {
        workspaceId: WORKSPACE_B,
        progress: [
          reviewProgress(ACTOR_B, 1, [], 0),
          reviewProgress(ACTOR_B, 2, [], 0),
          reviewProgress(ACTOR_B, 3, [], 0)
        ]
      }
    );
    expectResponse(
      "actor_b_handoff_rehearsal_survives_actor_a_reset",
      await app.inject({
        method: "GET",
        url: HANDOFF_REHEARSALS_ROUTE,
        headers: headers(ACTOR_B, "viewer")
      }),
      200,
      {
        workspaceId: WORKSPACE_B,
        rehearsals: [
          handoffRehearsal(ACTOR_B, 1, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 2, "not_started", false, 0),
          handoffRehearsal(ACTOR_B, 3, "not_started", false, 0)
        ]
      }
    );
    expectResponse(
      "actor_b_report_back_scope_survives_actor_a_reset",
      await app.inject({ method: "GET", url: REPORT_BACK_ROUTE, headers: headers(ACTOR_B, "viewer") }),
      409,
      { error: "report_back_prerequisite_required" }
    );

    return freezeEvidence({
      status: "passed",
      mode: "in_memory_synthetic_staging_rehearsal",
      evidenceScope: "local_in_memory_only_not_hosted_staging_readiness",
      environmentLabel: label,
      counts: {
        seededCases: 3,
        createdWorkspaces: 2,
        onboardingStepsCompleted: 4,
        clonedCasesCreated: 1,
        metadataOnlyAuditEvents: 1,
        syntheticCaseSummariesRead: 6,
        syntheticLabRoutesRead: 3,
        packetReviewRecordsRead: 6,
        packetReviewCheckpointsCompleted: 15,
        handoffRehearsalRecordsRead: 6,
        handoffRehearsalTransitionsPersisted: 6,
        handoffRehearsalAuditEventsRetained: 6,
        trialReportBackFixedChoicesPersisted: 5
      },
      checkpoints: {
        health: "passed",
        syntheticSeedCases: "passed",
        viewerWorkspaceCreateDenied: "passed",
        multiActorWorkspaceIsolation: "passed",
        actorScopedOnboarding: "passed",
        actorScopedCaseSummaries: "passed",
        actorScopedLabRoute: "passed",
        labRouteWriteMethodsBlocked: "passed",
        invitePreviewClosed: "passed",
        inviteWriteMethodsBlocked: "passed",
        persistedPacketReview: "passed",
        stalePacketReviewWriteRejected: "passed",
        viewerPacketReviewWriteDenied: "passed",
        actorScopedPacketReview: "passed",
        handoffRehearsalPrerequisiteFailure: "passed",
        invalidHandoffRehearsalTransitionRejected: "passed",
        persistedHandoffRehearsal: "passed",
        staleHandoffRehearsalWriteRejected: "passed",
        viewerHandoffRehearsalWriteDenied: "passed",
        actorScopedHandoffRehearsal: "passed",
        reportBackBlockedUntilHandoffRecorded: "passed",
        handoffRehearsalResetCleanup: "passed",
        handoffRehearsalAuditRetention: "passed",
        trialReportBackPrerequisiteFailure: "passed",
        exactTrialCompletion: "passed",
        defaultTrialReportBack: "passed",
        operatorTrialReportBackPersisted: "passed",
        staleTrialReportBackWriteRejected: "passed",
        viewerTrialReportBackReadPersisted: "passed",
        viewerTrialReportBackWriteDenied: "passed",
        actorScopedTrialReportBack: "passed",
        syntheticCaseMetadataAudit: "passed",
        actorScopedReset: "passed",
        labRouteResetCleanup: "passed",
        trialReportBackResetCleanup: "passed"
      },
      roleMfaPosture: {
        roleEnforcement: "dev_header_role_denial_passed",
        mfa: "required_not_exercised_for_future_oidc_staging"
      },
      backupRestoreStatus: "delegated_to_separate_drill",
      monitoringPosture: "local_health_and_fail_closed_checkpoint_evidence_only",
      supportRole: "generic_support_placeholder_not_hosted_on_call",
      rollbackPosture: "close_app_and_discard_in_memory_state",
      killCriteria: [
        "unsafe_rehearsal_environment",
        "health_check_failure",
        "unexpected_http_response",
        "non_synthetic_seed_data",
        "actor_scope_isolation_failure",
        "lab_route_scope_isolation_failure",
        "lab_route_write_method_exposed",
        "lab_route_reset_cleanup_failure",
        "closed_invite_action_exposed",
        "stale_review_write_accepted",
        "viewer_review_write_allowed",
        "review_scope_isolation_failure",
        "review_reset_cleanup_failure",
        "handoff_rehearsal_prerequisite_bypassed",
        "invalid_handoff_rehearsal_transition_accepted",
        "stale_handoff_rehearsal_write_accepted",
        "viewer_handoff_rehearsal_write_allowed",
        "handoff_rehearsal_scope_isolation_failure",
        "handoff_rehearsal_reset_cleanup_failure",
        "handoff_rehearsal_audit_retention_failure",
        "report_back_prerequisite_bypassed",
        "inexact_trial_completion_accepted",
        "non_fixed_report_back_choice_accepted",
        "report_back_default_mismatch",
        "report_back_persistence_failure",
        "stale_report_back_write_accepted",
        "viewer_report_back_write_allowed",
        "report_back_scope_isolation_failure",
        "report_back_reset_cleanup_failure",
        "audit_value_exposure",
        "backup_restore_mismatch",
        "support_ownership_unavailable"
      ]
    });
  } finally {
    await app.close();
  }
}
