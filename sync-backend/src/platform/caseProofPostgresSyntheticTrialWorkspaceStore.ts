import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow
} from "./caseProofAccountStoreContract";
import {
  CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT,
  CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS,
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES,
  CASEPROOF_SYNTHETIC_TRIAL_INVITATION_CLAIM_TTL_DAYS,
  CASEPROOF_SYNTHETIC_TRIAL_INVITATION_STATUSES,
  CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES,
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
} from "./caseProofSyntheticTrialWorkspaceStore";
import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialCaseSummaryLookupResult,
  CaseProofSyntheticTrialEvaluationReceipt,
  CaseProofSyntheticTrialEvaluationReceiptSaveResult,
  CaseProofSyntheticTrialFollowUpRetest,
  CaseProofSyntheticTrialFacilitatedSessionContext,
  CaseProofSyntheticTrialFollowUpRetestLookupResult,
  CaseProofSyntheticTrialFollowUpRetestPrepareResult,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialHandoffRehearsalLookupResult,
  CaseProofSyntheticTrialHandoffRehearsalSaveResult,
  CaseProofSyntheticTrialHandoffRehearsalState,
  CaseProofSyntheticTrialLabRoute,
  CaseProofSyntheticTrialLabRouteLookupResult,
  CaseProofSyntheticTrialLabRouteSummaryBinding,
  CaseProofSyntheticTrialMissingInformationResolution,
  CaseProofSyntheticTrialMissingInformationResolutionLookupResult,
  CaseProofSyntheticTrialMissingInformationResolutionSaveResult,
  CaseProofSyntheticTrialInvitationAcceptResult,
  CaseProofSyntheticTrialInvitationCreateResult,
  CaseProofSyntheticTrialInvitationLookupResult,
  CaseProofSyntheticTrialInvitationRecord,
  CaseProofSyntheticTrialInvitationReplaceResult,
  CaseProofSyntheticTrialInvitationRevokeResult,
  CaseProofSyntheticTrialInvitationStatus,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingProgressLookupResult,
  CaseProofSyntheticTrialOnboardingProgressSaveResult,
  CaseProofSyntheticTrialOnboardingStepId,
  CaseProofSyntheticTrialObservation,
  CaseProofSyntheticTrialObservationFrictionCategory,
  CaseProofSyntheticTrialObservationSaveResult,
  CaseProofSyntheticTrialProductionHoldChoice,
  CaseProofSyntheticTrialProductionHoldChoiceLookupResult,
  CaseProofSyntheticTrialProductionHoldChoiceSaveResult,
  CaseProofSyntheticTrialProductionHoldChoiceValue,
  CaseProofSyntheticTrialParticipantReportBack,
  CaseProofSyntheticTrialParticipantReportBackLookupResult,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReportBackChoice,
  CaseProofSyntheticTrialReportBackLookupResult,
  CaseProofSyntheticTrialReportBackSaveResult,
  CaseProofSyntheticTrialReviewCheckpointId,
  CaseProofSyntheticTrialReviewProgress,
  CaseProofSyntheticTrialReviewProgressLookupResult,
  CaseProofSyntheticTrialReviewProgressSaveResult,
  CaseProofSyntheticTrialWorkspaceCreateResult,
  CaseProofSyntheticTrialWorkspaceLookupResult,
  CaseProofSyntheticTrialWorkspaceRecord,
  CaseProofSyntheticTrialWorkspaceResetResult,
  CaseProofSyntheticTrialWorkspaceSnapshot,
  CaseProofSyntheticTrialWorkspaceSnapshotLookupResult,
  CaseProofSyntheticTrialWorkspaceStore
} from "./caseProofSyntheticTrialWorkspaceStore";

type QueryRow = Record<string, unknown>;

export interface CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

export interface CaseProofSyntheticTrialWorkspaceStoreTransactionClient
  extends CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  release(): void;
}

export interface CaseProofSyntheticTrialWorkspaceStoreConnectionProvider
  extends CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  connect(): Promise<CaseProofSyntheticTrialWorkspaceStoreTransactionClient>;
}

type CaseProofSyntheticTrialWorkspaceStoreClient =
  | CaseProofSyntheticTrialWorkspaceStoreQueryClient
  | CaseProofSyntheticTrialWorkspaceStoreConnectionProvider;

const DEMO_ACCOUNT_DISPLAY_NAME = "CaseProof Trial Workspace";
const SYNTHETIC_LAB_DISPLAY_NAME = "Synthetic Review Lab";
const INVITATION_TABLE = "caseproof_synthetic_trial_invitations";
const HANDOFF_REHEARSAL_TABLE = "caseproof_synthetic_trial_handoff_rehearsals";
const REVIEW_PROGRESS_TABLE = "caseproof_synthetic_trial_review_progress";
const MISSING_INFORMATION_RESOLUTION_TABLE =
  "caseproof_synthetic_trial_missing_information_resolutions";
const PRODUCTION_HOLD_CHOICE_TABLE = "caseproof_synthetic_trial_production_hold_choices";
const REPORT_BACK_TABLE = "caseproof_synthetic_trial_report_back";
const EVALUATION_RECEIPT_TABLE = "caseproof_synthetic_trial_evaluation_receipts";
const OBSERVATION_TABLE = "caseproof_synthetic_trial_observations";
const FOLLOW_UP_RETEST_TABLE = "caseproof_synthetic_trial_follow_up_retests";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const INVITATION_CLAIM_CODE_PATTERN = /^CPTRIAL-[A-Z2-9]{24}$/u;
const INVITATION_CLAIM_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789";
const CASE_SUMMARY_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "summary_id",
  "display_order",
  "summary_label",
  "case_type",
  "workflow_status",
  "priority",
  "readiness_status",
  "summary_status",
  "created_at",
  "updated_at",
  "deleted_at"
].join(", ");
const CASE_SUMMARY_FIXTURES = Object.freeze([
  Object.freeze({
    displayOrder: 1,
    summaryLabel: "Demo crown readiness review",
    caseType: "Crown",
    workflowStatus: "needs_review" as const,
    priority: "urgent" as const,
    readinessStatus: "missing_information" as const
  }),
  Object.freeze({
    displayOrder: 2,
    summaryLabel: "Demo bridge route review",
    caseType: "Bridge",
    workflowStatus: "ready" as const,
    priority: "routine" as const,
    readinessStatus: "ready_for_review" as const
  }),
  Object.freeze({
    displayOrder: 3,
    summaryLabel: "Completed demo reference",
    caseType: "Night guard",
    workflowStatus: "completed" as const,
    priority: "routine" as const,
    readinessStatus: "reference_complete" as const
  })
]);
const ONBOARDING_PROGRESS_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "schema_version",
  "revision",
  "review_demo_workflow",
  "inspect_packet_readiness",
  "review_closed_actions",
  "identify_next_safe_action",
  "created_at",
  "updated_at"
].join(", ");
const REVIEW_PROGRESS_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "summary_id",
  "schema_version",
  "revision",
  "intake_reviewed",
  "evidence_reviewed",
  "missing_information_reviewed",
  "route_posture_reviewed",
  "human_ownership_reviewed",
  "created_at",
  "updated_at"
].join(", ");
const MISSING_INFORMATION_RESOLUTION_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "summary_id",
  "schema_version",
  "revision",
  "resolution_state",
  "source_review_revision",
  "recorded_at"
].join(", ");
const PRODUCTION_HOLD_CHOICE_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "summary_id",
  "schema_version",
  "revision",
  "choice",
  "source_review_revision",
  "source_resolution_revision",
  "recorded_at",
  "updated_at"
].join(", ");
const HANDOFF_REHEARSAL_COLUMNS = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "summary_id",
  "lab_directory_entry_id",
  "schema_version",
  "revision",
  "state",
  "follow_up_required",
  "created_at",
  "updated_at"
].join(", ");
const REPORT_BACK_COLUMN_NAMES = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "schema_version",
  "revision",
  "workflow_clarity",
  "packet_evidence_clarity",
  "missing_information_clarity",
  "route_owner_clarity",
  "trial_readout_clarity",
  "created_at",
  "updated_at"
];
const REPORT_BACK_COLUMNS = REPORT_BACK_COLUMN_NAMES.join(", ");
const EVALUATION_RECEIPT_COLUMN_NAMES = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "user_id",
  "schema_version",
  "evaluation_version",
  "status",
  "source_report_back_revision",
  "recorded_at"
];
const EVALUATION_RECEIPT_COLUMNS = EVALUATION_RECEIPT_COLUMN_NAMES.join(", ");
const OBSERVATION_COLUMN_NAMES = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "schema_version",
  "observation_version",
  "status",
  "source_report_back_revision",
  "facilitated_session_context",
  "trial_entry_friction",
  "workspace_setup_friction",
  "packet_review_friction",
  "report_back_friction",
  "readout_next_action_friction",
  "participant_controlled_browser",
  "visible_guidance_only",
  "synthetic_data_only",
  "observation_scope",
  "independent_human_identity",
  "outside_lab_validation",
  "approval",
  "production",
  "phi",
  "recorded_at"
];
const OBSERVATION_COLUMNS = OBSERVATION_COLUMN_NAMES.join(", ");
const FOLLOW_UP_RETEST_COLUMN_NAMES = [
  "workspace_id",
  "account_kind",
  "synthetic",
  "schema_version",
  "retest_version",
  "status",
  "source_observation_version",
  "source_report_back_revision",
  "facilitated_session_context",
  "trial_entry_focus",
  "workspace_setup_focus",
  "packet_review_focus",
  "report_back_focus",
  "readout_next_action_focus",
  "attempt",
  "attempt_limit",
  "observation_scope",
  "independent_human_identity",
  "outside_lab_validation",
  "approval",
  "production",
  "phi",
  "prepared_at",
  "completed_at"
];
const FOLLOW_UP_RETEST_COLUMNS = FOLLOW_UP_RETEST_COLUMN_NAMES.join(", ");
const INVITATION_COLUMNS = [
  "id",
  "workspace_id",
  "account_kind",
  "synthetic",
  "claim_code_sha256",
  "invitation_status",
  "participant_role",
  "delivery",
  "public_link",
  "created_by_user_id",
  "accepted_by_user_id",
  "created_at",
  "updated_at",
  "accepted_at"
].join(", ");

const ACTIVE_DEMO_MEMBERSHIP_ACCOUNT_COLUMNS = [
  "membership.id AS membership_id",
  "membership.account_id AS membership_account_id",
  "membership.account_kind AS membership_account_kind",
  "membership.synthetic AS membership_synthetic",
  "membership.user_id AS membership_user_id",
  "membership.role AS membership_role",
  "membership.status AS membership_status",
  "membership.created_at AS membership_created_at",
  "membership.updated_at AS membership_updated_at",
  "membership.deleted_at AS membership_deleted_at",
  "account.id AS account_id",
  "account.kind AS account_kind",
  "account.display_name AS account_display_name",
  "account.environment AS account_environment",
  "account.synthetic AS account_synthetic",
  "account.status AS account_status",
  "account.created_at AS account_created_at",
  "account.updated_at AS account_updated_at",
  "account.deleted_at AS account_deleted_at"
].join(", ");

type SyntheticTrialMembershipRole = CaseProofSyntheticTrialWorkspaceRecord["membershipRole"];

type ActorWorkspaceAccessResult =
  | { kind: "none" }
  | { kind: "ready"; workspace: CaseProofSyntheticTrialWorkspaceRecord; membershipId: string }
  | { kind: "role_mismatch" }
  | { kind: "ambiguous" };

export class PostgresCaseProofSyntheticTrialWorkspaceStore
  implements CaseProofSyntheticTrialWorkspaceStore
{
  constructor(
    private readonly client: CaseProofSyntheticTrialWorkspaceStoreClient,
    private readonly options: Readonly<{
      caseSummariesEnabled: boolean;
      handoffRehearsalEnabled?: boolean;
      reviewProgressEnabled?: boolean;
      missingInformationResolutionEnabled?: boolean;
      productionHoldChoiceEnabled?: boolean;
      syntheticLabRouteEnabled?: boolean;
      evaluationReceiptEnabled?: boolean;
      observationEnabled?: boolean;
      generateInvitationClaimCode?: () => string;
    }> = {
      caseSummariesEnabled: false,
      handoffRehearsalEnabled: false,
      reviewProgressEnabled: false,
      missingInformationResolutionEnabled: false,
      productionHoldChoiceEnabled: false
    }
  ) {}

  async getSnapshotForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceSnapshotLookupResult> {
    if (
      !this.options.caseSummariesEnabled ||
      !this.options.reviewProgressEnabled ||
      !this.options.syntheticLabRouteEnabled ||
      !this.options.handoffRehearsalEnabled
    ) {
      return snapshotLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return snapshotLookupResult("ambiguous");
    }
    if (!hasConnectionProvider(this.client)) {
      return snapshotLookupResult("unavailable");
    }

    return withRepeatableReadOnlyTransaction(
      this.client,
      async (transactionClient) => {
        const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
        const access = actorWorkspaceAccessFromRows(candidates.rows, actorId, ["owner", "operator"]);
        if (access.kind === "none") {
          return rollbackTransaction(snapshotLookupResult("not_found"));
        }
        if (access.kind !== "ready") {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }
        const workspaceId = access.workspace.workspaceId;

        const summaries = mapCaseSummaryRows(
          (await transactionClient.query(caseSummarySelectSql(), [workspaceId])).rows,
          workspaceId
        );
        if (summaries === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        const labRoute = mapSelectedSyntheticLabRouteRows(
          (await transactionClient.query(syntheticLabRouteSelectSql(), [workspaceId])).rows,
          workspaceId
        );
        if (labRoute === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }
        const summaryBindings = summaries.map((summary) =>
          Object.freeze({
            summaryId: summary.summaryId,
            displayOrder: summary.displayOrder,
            labDirectoryEntryId: labRoute.labDirectoryEntryId
          })
        );

        const onboardingProgress = mapOnboardingProgressRows(
          (await transactionClient.query(onboardingProgressSelectSql(), [workspaceId, actorId])).rows,
          workspaceId,
          actorId
        );
        if (onboardingProgress === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        const reviewResult = mapReviewProgressLookupRows(
          (await transactionClient.query(reviewProgressActorScopeSql(), [actorId])).rows,
          actorId
        );
        if (reviewResult.status !== "ready" || reviewResult.workspaceId !== workspaceId) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }
        const reviewProgress = reviewResult.progress;
        if (!matchesSummaryProjection(summaries, reviewProgress)) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        const handoffRehearsals = mapHandoffRehearsalRows(
          (await transactionClient.query(handoffRehearsalSelectSql(), [workspaceId, actorId])).rows,
          workspaceId,
          actorId,
          summaries,
          labRoute.labDirectoryEntryId
        );
        if (
          handoffRehearsals === null ||
          !matchesSummaryProjection(summaries, handoffRehearsals) ||
          handoffRehearsals.some(
            (rehearsal) => rehearsal.labDirectoryEntryId !== labRoute.labDirectoryEntryId
          )
        ) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        const invitationRows = (
          await transactionClient.query(ownerInvitationSelectSql(), [workspaceId])
        ).rows;
        const currentInvitation = mapOwnerInvitationRows(invitationRows, workspaceId);
        const membershipSet = mapWorkspaceResetMembershipRows(
          (await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [workspaceId])).rows,
          workspaceId
        );
        const participantStatus = participantStatusForSnapshot(
          access.workspace,
          actorId,
          invitationRows,
          currentInvitation,
          membershipSet
        );
        if (participantStatus === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        const prerequisites = mapReportBackPrerequisitesRows(
          (
            await transactionClient.query(reportBackPrerequisitesSql(true), [workspaceId, actorId])
          ).rows,
          true
        );
        if (prerequisites === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }
        const reportBackRows = (
          await transactionClient.query(reportBackSelectSql(), [workspaceId, actorId])
        ).rows;
        if (!prerequisites && reportBackRows.length > 0) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }
        const currentReportBack = prerequisites
          ? mapReportBackRows(reportBackRows, workspaceId, actorId)
          : null;
        if (prerequisites && currentReportBack === null) {
          return rollbackTransaction(snapshotLookupResult("ambiguous"));
        }

        let currentEvaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null = null;
        if (this.options.evaluationReceiptEnabled) {
          const receiptRows = mapEvaluationReceiptRows(
            (
              await transactionClient.query(evaluationReceiptSelectSql(), [workspaceId, actorId])
            ).rows,
            workspaceId,
            actorId
          );
          if (receiptRows.status === "ambiguous") {
            return rollbackTransaction(snapshotLookupResult("ambiguous"));
          }
          if (receiptRows.status === "ready") {
            if (
              currentReportBack === null ||
              receiptRows.evaluationReceipt.sourceReportBackRevision > currentReportBack.revision ||
              (receiptRows.evaluationReceipt.sourceReportBackRevision === currentReportBack.revision &&
                !reportBackIsFullyAnswered(currentReportBack))
            ) {
              return rollbackTransaction(snapshotLookupResult("ambiguous"));
            }
            if (
              receiptRows.evaluationReceipt.sourceReportBackRevision === currentReportBack.revision
            ) {
              currentEvaluationReceipt = receiptRows.evaluationReceipt;
            }
          }
        }

        return commitTransaction(
          snapshotLookupResult(
            "ready",
            workspaceSnapshot(
              access.workspace,
              participantStatus,
              onboardingProgress,
              summaries,
              labRoute,
              summaryBindings,
              reviewProgress,
              handoffRehearsals,
              prerequisites ? "ready" : "locked",
              currentReportBack,
              currentEvaluationReceipt
            )
          )
        );
      },
      snapshotLookupResult("unavailable")
    );
  }

  async getForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceLookupResult> {
    if (!isSafeActorId(actorId)) {
      return lookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      return lookupForActorFromRows(candidates.rows, actorId);
    } catch {
      return lookupResult("unavailable");
    }
  }

  async createForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceCreateResult> {
    if (!isSafeActorId(actorId)) {
      return createResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const access = actorWorkspaceAccessFromRows(candidates.rows, actorId, ["owner", "operator"]);
      if (access.kind === "ambiguous" || access.kind === "role_mismatch") {
        return rollbackTransaction(createResult("ambiguous"));
      }
      if (access.kind === "ready") {
        if (access.workspace.membershipRole !== "owner") {
          return rollbackTransaction(createResult("ambiguous"));
        }
        const summariesReady =
          !this.options.caseSummariesEnabled ||
          (await ensureCaseSummaries(transactionClient, access.workspace.workspaceId));
        const labRouteReady =
          !this.options.syntheticLabRouteEnabled ||
          (await ensureSyntheticLabRoute(transactionClient, access.workspace.workspaceId));
        return summariesReady && labRouteReady
          ? commitTransaction(createResult("existing", access.workspace))
          : rollbackTransaction(createResult("ambiguous"));
      }

      const workspaceId = randomUUID();
      const membershipId = randomUUID();
      const insertedAccount = await transactionClient.query(
        `INSERT INTO caseproof_accounts (
           id,
           kind,
           display_name,
           environment,
           synthetic,
           status,
           created_at,
           updated_at,
           deleted_at
         ) VALUES (
           $1, 'demo', $2, 'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
         )
         RETURNING id, kind, environment, synthetic, status, deleted_at`,
        [workspaceId, DEMO_ACCOUNT_DISPLAY_NAME]
      );
      if (!isInsertedDemoAccount(insertedAccount.rows, workspaceId)) {
        return rollbackTransaction(createResult("ambiguous"));
      }

      const insertedMembership = await transactionClient.query(
        `INSERT INTO caseproof_account_memberships (
           id,
           account_id,
           account_kind,
           synthetic,
           user_id,
           role,
           status,
           created_at,
           updated_at,
           deleted_at
         ) VALUES (
           $1, $2, 'demo', TRUE, $3, 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
         )
         RETURNING id, account_id, account_kind, synthetic, user_id, role, status, deleted_at`,
        [membershipId, workspaceId, actorId]
      );
      if (!isInsertedOwnerMembership(insertedMembership.rows, membershipId, workspaceId, actorId)) {
        return rollbackTransaction(createResult("ambiguous"));
      }

      if (
        this.options.syntheticLabRouteEnabled &&
        !(await ensureSyntheticLabRoute(transactionClient, workspaceId))
      ) {
        return rollbackTransaction(createResult("ambiguous"));
      }

      if (
        this.options.caseSummariesEnabled &&
        !(await insertCaseSummaries(transactionClient, workspaceId))
      ) {
        return rollbackTransaction(createResult("ambiguous"));
      }

      return commitTransaction(createResult("created", workspace(workspaceId)));
    }, createResult("unavailable"));
  }

  async resetForActor(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceResetResult> {
    if (!isSafeActorId(actorId) || !UUID_PATTERN.test(expectedWorkspaceId)) {
      return resetResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      if (
        this.options.observationEnabled ||
        this.options.missingInformationResolutionEnabled
      ) {
        await acquireActorWorkspaceLocksSequentially(
          transactionClient,
          actorId,
          expectedWorkspaceId
        );
      } else {
        await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);
      }

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(resetResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(resetResult("not_found"));
      }
      if (ownerAccess.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(resetResult("stale"));
      }

      let membershipSet: ReturnType<typeof mapWorkspaceResetMembershipRows> = null;
      if (this.options.handoffRehearsalEnabled) {
        const activeMemberships = await transactionClient.query(
          workspaceActiveSyntheticMembershipsSql(),
          [ownerAccess.workspace.workspaceId]
        );
        membershipSet = mapWorkspaceResetMembershipRows(
          activeMemberships.rows,
          ownerAccess.workspace.workspaceId
        );
        if (membershipSet === null) {
          return rollbackTransaction(resetResult("ambiguous"));
        }

        const handoffTableRows = await transactionClient.query(
          handoffRehearsalTablePresenceSql()
        );
        const handoffTablePresent = mapHandoffRehearsalTablePresence(handoffTableRows.rows);
        if (handoffTablePresent !== true) {
          return rollbackTransaction(resetResult("ambiguous"));
        }

        const removedHandoffRehearsals = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_handoff_rehearsals
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id, summary_id, lab_directory_entry_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (
          !matchesWorkspaceScopedHandoffRows(
            removedHandoffRehearsals.rows,
            membershipSet.userIds
          )
        ) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (this.options.syntheticLabRouteEnabled) {
        const labRows = await transactionClient.query(
          syntheticLabRouteSelectSql(),
          [ownerAccess.workspace.workspaceId]
        );
        if (!isExactActiveSyntheticLabRoute(labRows.rows, ownerAccess.workspace.workspaceId)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }

        const retiredLab = await transactionClient.query(
          syntheticLabRouteRetireSql(),
          [ownerAccess.workspace.workspaceId]
        );
        if (!isRetiredSyntheticLabRoute(retiredLab.rows, labRows.rows[0]?.id)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (membershipSet === null) {
        const activeMemberships = await transactionClient.query(
          workspaceActiveSyntheticMembershipsSql(),
          [ownerAccess.workspace.workspaceId]
        );
        membershipSet = mapWorkspaceResetMembershipRows(
          activeMemberships.rows,
          ownerAccess.workspace.workspaceId
        );
        if (membershipSet === null) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      const invitationTableRows = await transactionClient.query(invitationTablePresenceSql());
      const invitationTablePresent = mapInvitationTablePresence(invitationTableRows.rows);
      if (invitationTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      const reportBackTableRows = await transactionClient.query(reportBackTablePresenceSql());
      const reportBackTablePresent = mapReportBackTablePresence(reportBackTableRows.rows);
      if (reportBackTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      if (this.options.evaluationReceiptEnabled) {
        if (this.options.observationEnabled) {
          const removedFollowUpRetests = await transactionClient.query(
            `DELETE FROM caseproof_synthetic_trial_follow_up_retests
             WHERE workspace_id = $1
               AND account_kind = 'demo'
               AND synthetic = TRUE
             RETURNING workspace_id`,
            [ownerAccess.workspace.workspaceId]
          );
          if (
            removedFollowUpRetests.rows.length > 1 ||
            removedFollowUpRetests.rows.some(
              (row) => row.workspace_id !== ownerAccess.workspace.workspaceId
            )
          ) {
            return rollbackTransaction(resetResult("ambiguous"));
          }
          const removedObservations = await transactionClient.query(
            `DELETE FROM caseproof_synthetic_trial_observations
             WHERE workspace_id = $1
               AND account_kind = 'demo'
               AND synthetic = TRUE
             RETURNING workspace_id`,
            [ownerAccess.workspace.workspaceId]
          );
          if (
            removedObservations.rows.length > 1 ||
            removedObservations.rows.some(
              (row) => row.workspace_id !== ownerAccess.workspace.workspaceId
            )
          ) {
            return rollbackTransaction(resetResult("ambiguous"));
          }
        }
        const receiptTableRows = await transactionClient.query(
          evaluationReceiptTablePresenceSql()
        );
        const receiptTablePresent = mapEvaluationReceiptTablePresence(receiptTableRows.rows);
        if (receiptTablePresent !== true) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
        const removedReceipts = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_evaluation_receipts
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (!matchesWorkspaceScopedUserRows(removedReceipts.rows, membershipSet.userIds)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (reportBackTablePresent) {
        const removedReportBack = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_report_back
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (!matchesWorkspaceScopedUserRows(removedReportBack.rows, membershipSet.userIds)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      const removedOnboarding = await transactionClient.query(
        `DELETE FROM caseproof_synthetic_trial_onboarding_progress
         WHERE workspace_id = $1
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id`,
        [ownerAccess.workspace.workspaceId]
      );
      if (!matchesWorkspaceScopedUserRows(removedOnboarding.rows, membershipSet.userIds)) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      const reviewProgressTableRows = await transactionClient.query(
        reviewProgressTablePresenceSql()
      );
      const reviewProgressTablePresent = mapReviewProgressTablePresence(
        reviewProgressTableRows.rows
      );
      if (reviewProgressTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      const resolutionTableRows = await transactionClient.query(
        missingInformationResolutionTablePresenceSql()
      );
      const resolutionTablePresent = mapMissingInformationResolutionTablePresence(
        resolutionTableRows.rows
      );
      if (resolutionTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      const productionHoldTableRows = await transactionClient.query(
        productionHoldChoiceTablePresenceSql()
      );
      const productionHoldTablePresent = mapProductionHoldChoiceTablePresence(
        productionHoldTableRows.rows
      );
      if (productionHoldTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      if (productionHoldTablePresent) {
        const removedProductionHoldChoices = await transactionClient.query(
          `DELETE FROM ${PRODUCTION_HOLD_CHOICE_TABLE}
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id, summary_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (
          !matchesWorkspaceScopedReviewRows(
            removedProductionHoldChoices.rows,
            membershipSet.userIds
          )
        ) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (resolutionTablePresent) {
        const removedResolutions = await transactionClient.query(
          `DELETE FROM ${MISSING_INFORMATION_RESOLUTION_TABLE}
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id, summary_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (!matchesWorkspaceScopedReviewRows(removedResolutions.rows, membershipSet.userIds)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (reviewProgressTablePresent) {
        const removedReviewProgress = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_review_progress
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING user_id, summary_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (!matchesWorkspaceScopedReviewRows(removedReviewProgress.rows, membershipSet.userIds)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (this.options.caseSummariesEnabled) {
        const revokedSummaries = await transactionClient.query(
          `UPDATE caseproof_synthetic_trial_case_summaries
           SET summary_status = 'revoked',
               updated_at = CURRENT_TIMESTAMP,
               deleted_at = CURRENT_TIMESTAMP
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
             AND summary_status = 'active'
             AND deleted_at IS NULL
           RETURNING summary_id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (![0, CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT].includes(revokedSummaries.rows.length)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      if (invitationTablePresent) {
        const revokedInvitation = await transactionClient.query(
          `UPDATE caseproof_synthetic_trial_invitations
           SET invitation_status = 'revoked',
               accepted_by_user_id = NULL,
               accepted_at = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE workspace_id = $1
             AND account_kind = 'demo'
             AND synthetic = TRUE
             AND invitation_status IN ('pending', 'accepted')
           RETURNING id`,
          [ownerAccess.workspace.workspaceId]
        );
        if (
          revokedInvitation.rows.length > 1 ||
          revokedInvitation.rows.some((row) => !UUID_PATTERN.test(String(row.id ?? "")))
        ) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      const revokedMemberships = await transactionClient.query(
        `UPDATE caseproof_account_memberships
         SET status = 'revoked',
             updated_at = CURRENT_TIMESTAMP
         WHERE account_id = $1
           AND account_kind = 'demo'
           AND synthetic = TRUE
           AND role IN ('owner', 'operator')
           AND status = 'active'
           AND deleted_at IS NULL
         RETURNING id, user_id, role`,
        [ownerAccess.workspace.workspaceId]
      );
      if (!matchesRevokedWorkspaceMembershipRows(revokedMemberships.rows, membershipSet)) {
        return rollbackTransaction(resetResult("stale"));
      }

      const disabledAccount = await transactionClient.query(
        `UPDATE caseproof_accounts
         SET status = 'disabled',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND kind = 'demo'
           AND environment = 'demo'
           AND synthetic = TRUE
           AND status = 'active'
           AND deleted_at IS NULL
         RETURNING id`,
        [ownerAccess.workspace.workspaceId]
      );
      if (disabledAccount.rows.length !== 1) {
        return rollbackTransaction(resetResult("stale"));
      }

      return commitTransaction(resetResult("reset"));
    }, resetResult("unavailable"));
  }

  async getInvitationForOwnerActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialInvitationLookupResult> {
    if (!isSafeActorId(actorId)) {
      return invitationLookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return invitationLookupResult("ambiguous");
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return invitationLookupResult("not_found");
      }

      const invitation = mapOwnerInvitationRows(
        (await this.client.query(ownerInvitationSelectSql(), [ownerAccess.workspace.workspaceId]))
          .rows,
        ownerAccess.workspace.workspaceId
      );
      return invitation === "ambiguous"
        ? invitationLookupResult("ambiguous")
        : invitationLookupResult("ready", invitation);
    } catch {
      return invitationLookupResult("unavailable");
    }
  }

  async createInvitationForOwnerActor(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialInvitationCreateResult> {
    if (!isSafeActorId(actorId) || !UUID_PATTERN.test(expectedWorkspaceId)) {
      return invitationCreateResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(invitationCreateResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(invitationCreateResult("not_found"));
      }
      if (ownerAccess.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(invitationCreateResult("stale"));
      }

      const existingInvitation = mapOwnerInvitationRows(
        (await transactionClient.query(ownerInvitationSelectSql(), [ownerAccess.workspace.workspaceId]))
          .rows,
        ownerAccess.workspace.workspaceId
      );
      if (existingInvitation === "ambiguous") {
        return rollbackTransaction(invitationCreateResult("ambiguous"));
      }
      if (existingInvitation !== null) {
        return rollbackTransaction(invitationCreateResult("already_exists"));
      }

      const claimCode =
        this.options.generateInvitationClaimCode?.() ?? generateSyntheticTrialInvitationClaimCode();
      if (!INVITATION_CLAIM_CODE_PATTERN.test(claimCode)) {
        return rollbackTransaction(invitationCreateResult("ambiguous"));
      }
      const inserted = mapInsertedInvitationRows(
        (
          await transactionClient.query(invitationInsertSql(), [
            randomUUID(),
            ownerAccess.workspace.workspaceId,
            hashInvitationClaimCode(claimCode),
            actorId
          ])
        ).rows,
        ownerAccess.workspace.workspaceId
      );
      return inserted === null
        ? rollbackTransaction(invitationCreateResult("ambiguous"))
        : commitTransaction(invitationCreateResult("created", inserted, claimCode));
    }, invitationCreateResult("unavailable"));
  }

  async revokeInvitationForOwnerActor(
    actorId: string,
    expectedInvitationId: string
  ): Promise<CaseProofSyntheticTrialInvitationRevokeResult> {
    if (!isSafeActorId(actorId) || !UUID_PATTERN.test(expectedInvitationId)) {
      return invitationRevokeResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(invitationRevokeResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(invitationRevokeResult("not_found"));
      }

      const existingInvitation = mapOwnerInvitationRows(
        (await transactionClient.query(ownerInvitationSelectSql(), [ownerAccess.workspace.workspaceId]))
          .rows,
        ownerAccess.workspace.workspaceId
      );
      if (existingInvitation === "ambiguous") {
        return rollbackTransaction(invitationRevokeResult("ambiguous"));
      }
      if (existingInvitation === null) {
        return rollbackTransaction(invitationRevokeResult("not_found"));
      }
      if (existingInvitation.invitationId !== expectedInvitationId || existingInvitation.status !== "pending") {
        return rollbackTransaction(invitationRevokeResult("stale"));
      }

      const revoked = await transactionClient.query(
        `UPDATE caseproof_synthetic_trial_invitations
         SET invitation_status = 'revoked',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND workspace_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
           AND invitation_status = 'pending'
           AND accepted_by_user_id IS NULL
           AND accepted_at IS NULL
         RETURNING id`,
        [expectedInvitationId, ownerAccess.workspace.workspaceId]
      );
      if (revoked.rows.length !== 1 || revoked.rows[0]?.id !== expectedInvitationId) {
        return rollbackTransaction(invitationRevokeResult("stale"));
      }

      return commitTransaction(invitationRevokeResult("revoked"));
    }, invitationRevokeResult("unavailable"));
  }

  async replacePendingInvitationForOwnerActor(
    actorId: string,
    expectedInvitationId: string
  ): Promise<CaseProofSyntheticTrialInvitationReplaceResult> {
    if (!isSafeActorId(actorId) || !UUID_PATTERN.test(expectedInvitationId)) {
      return invitationReplaceResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(invitationReplaceResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(invitationReplaceResult("not_found"));
      }

      const invitationRows = (
        await transactionClient.query(ownerInvitationSelectSql(), [ownerAccess.workspace.workspaceId])
      ).rows;
      const existingInvitation = mapOwnerInvitationRows(
        invitationRows,
        ownerAccess.workspace.workspaceId
      );
      if (existingInvitation === "ambiguous") {
        return rollbackTransaction(invitationReplaceResult("ambiguous"));
      }
      if (existingInvitation === null) {
        return rollbackTransaction(invitationReplaceResult("not_found"));
      }
      if (
        existingInvitation.invitationId !== expectedInvitationId ||
        existingInvitation.status !== "pending"
      ) {
        return rollbackTransaction(invitationReplaceResult("stale"));
      }

      const membershipSet = mapWorkspaceResetMembershipRows(
        (
          await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [
            ownerAccess.workspace.workspaceId
          ])
        ).rows,
        ownerAccess.workspace.workspaceId
      );
      if (membershipSet === null) {
        return rollbackTransaction(invitationReplaceResult("ambiguous"));
      }
      const memberships = [...membershipSet.byId.values()];
      const owners = memberships.filter((membership) => membership.role === "owner");
      const operators = memberships.filter((membership) => membership.role === "operator");
      if (
        owners.length !== 1 ||
        owners[0]?.userId !== actorId ||
        operators.length !== 0 ||
        invitationRows[0]?.created_by_user_id !== actorId
      ) {
        return rollbackTransaction(invitationReplaceResult("ambiguous"));
      }

      const claimCode =
        this.options.generateInvitationClaimCode?.() ?? generateSyntheticTrialInvitationClaimCode();
      if (!INVITATION_CLAIM_CODE_PATTERN.test(claimCode)) {
        return rollbackTransaction(invitationReplaceResult("ambiguous"));
      }

      const revoked = await transactionClient.query(
        `UPDATE caseproof_synthetic_trial_invitations
         SET invitation_status = 'revoked',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND workspace_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
           AND invitation_status = 'pending'
           AND created_by_user_id = $3
           AND accepted_by_user_id IS NULL
           AND accepted_at IS NULL
         RETURNING id`,
        [expectedInvitationId, ownerAccess.workspace.workspaceId, actorId]
      );
      if (revoked.rows.length !== 1 || revoked.rows[0]?.id !== expectedInvitationId) {
        return rollbackTransaction(invitationReplaceResult("stale"));
      }

      const inserted = mapInsertedInvitationRows(
        (
          await transactionClient.query(invitationInsertSql(), [
            randomUUID(),
            ownerAccess.workspace.workspaceId,
            hashInvitationClaimCode(claimCode),
            actorId
          ])
        ).rows,
        ownerAccess.workspace.workspaceId
      );
      return inserted === null
        ? rollbackTransaction(invitationReplaceResult("ambiguous"))
        : commitTransaction(invitationReplaceResult("replaced", inserted, claimCode));
    }, invitationReplaceResult("unavailable"));
  }

  async acceptInvitationForActor(
    actorId: string,
    claimCode: string
  ): Promise<CaseProofSyntheticTrialInvitationAcceptResult> {
    if (!isSafeActorId(actorId) || !INVITATION_CLAIM_CODE_PATTERN.test(claimCode)) {
      return invitationAcceptResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const activeMemberships = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const actorAccess = actorWorkspaceAccessFromRows(activeMemberships.rows, actorId, [
        "owner",
        "operator"
      ]);
      if (actorAccess.kind === "ambiguous" || actorAccess.kind === "role_mismatch") {
        return rollbackTransaction(invitationAcceptResult("ambiguous"));
      }
      if (actorAccess.kind === "ready") {
        return rollbackTransaction(invitationAcceptResult("already_active"));
      }

      const invitationClaim = mapPendingInvitationClaimRows(
        (
          await transactionClient.query(pendingInvitationClaimLookupSql(), [
            hashInvitationClaimCode(claimCode)
          ])
        ).rows
      );
      if (invitationClaim === null) {
        return rollbackTransaction(invitationAcceptResult("ambiguous"));
      }
      if (invitationClaim === undefined) {
        return rollbackTransaction(invitationAcceptResult("not_found"));
      }

      const insertedMembership = await transactionClient.query(
        `INSERT INTO caseproof_account_memberships (
           id,
           account_id,
           account_kind,
           synthetic,
           user_id,
           role,
           status,
           created_at,
           updated_at,
           deleted_at
         ) VALUES (
           $1, $2, 'demo', TRUE, $3, 'operator', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
         )
         RETURNING id, account_id, account_kind, synthetic, user_id, role, status, deleted_at`,
        [randomUUID(), invitationClaim.workspaceId, actorId]
      );
      if (
        !isInsertedMembershipForActor(
          insertedMembership.rows,
          invitationClaim.workspaceId,
          actorId,
          "operator"
        )
      ) {
        return rollbackTransaction(invitationAcceptResult("ambiguous"));
      }

      const acceptedInvitation = await transactionClient.query(
        `UPDATE caseproof_synthetic_trial_invitations
         SET invitation_status = 'accepted',
             accepted_by_user_id = $3,
             accepted_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND workspace_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
           AND invitation_status = 'pending'
           AND created_at > CURRENT_TIMESTAMP - INTERVAL '${CASEPROOF_SYNTHETIC_TRIAL_INVITATION_CLAIM_TTL_DAYS} days'
           AND accepted_by_user_id IS NULL
           AND accepted_at IS NULL
         RETURNING ${INVITATION_COLUMNS}`,
        [invitationClaim.invitationId, invitationClaim.workspaceId, actorId]
      );
      const accepted = mapInsertedInvitationRows(
        acceptedInvitation.rows,
        invitationClaim.workspaceId
      );
      if (accepted === null) {
        const conflictState = mapAcceptedInvitationConflictRows(
          (
            await transactionClient.query(invitationConflictByHashSql(), [
              hashInvitationClaimCode(claimCode)
            ])
          ).rows
        );
        if (conflictState === "accepted") {
          return rollbackTransaction(invitationAcceptResult("already_accepted"));
        }
        if (conflictState === "missing") {
          return rollbackTransaction(invitationAcceptResult("not_found"));
        }
        return rollbackTransaction(invitationAcceptResult("ambiguous"));
      }

      return commitTransaction(
        invitationAcceptResult(
          "accepted",
          workspace(invitationClaim.workspaceId, "operator")
        )
      );
    }, invitationAcceptResult("unavailable"));
  }

  async getOnboardingProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialOnboardingProgressLookupResult> {
    if (!isSafeActorId(actorId)) {
      return onboardingLookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status === "not_found") {
        return onboardingLookupResult("not_found");
      }
      if (lookup.status === "ambiguous") {
        return onboardingLookupResult("ambiguous");
      }
      if (lookup.status === "unavailable") {
        return onboardingLookupResult("unavailable");
      }

      const progressRows = await this.client.query(onboardingProgressSelectSql(), [lookup.workspace.workspaceId, actorId]);
      const progress = mapOnboardingProgressRows(progressRows.rows, lookup.workspace.workspaceId, actorId);
      return progress === null
        ? onboardingLookupResult("ambiguous")
        : onboardingLookupResult("ready", progress);
    } catch {
      return onboardingLookupResult("unavailable");
    }
  }

  async saveOnboardingProgressForActor(
    actorId: string,
    completedStepIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialOnboardingProgressSaveResult> {
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isValidExpectedRevision(expectedRevision)
    ) {
      return onboardingSaveResult("ambiguous");
    }

    const canonicalCompletedStepIds = canonicalCompletedStepIdsForSave(completedStepIds);
    if (canonicalCompletedStepIds === null) {
      return onboardingSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocks(transactionClient, actorId, expectedWorkspaceId);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status === "ambiguous") {
        return rollbackTransaction(onboardingSaveResult("ambiguous"));
      }
      if (lookup.status === "unavailable") {
        return rollbackTransaction(onboardingSaveResult("unavailable"));
      }
      if (lookup.status === "not_found") {
        return rollbackTransaction(onboardingSaveResult("not_found"));
      }
      if (lookup.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(onboardingSaveResult("stale"));
      }

      const existingRows = await transactionClient.query(onboardingProgressSelectSql(), [lookup.workspace.workspaceId, actorId]);
      const existingProgress = mapOnboardingProgressRows(existingRows.rows, lookup.workspace.workspaceId, actorId);
      if (existingProgress === null) {
        return rollbackTransaction(onboardingSaveResult("ambiguous"));
      }
      if (existingProgress.revision !== expectedRevision) {
        return rollbackTransaction(onboardingSaveResult("stale"));
      }

      const savedRows = existingRows.rows.length === 0
        ? await transactionClient.query(onboardingProgressInsertSql(), onboardingProgressValues(
          lookup.workspace.workspaceId,
          actorId,
          canonicalCompletedStepIds
        ))
        : await transactionClient.query(onboardingProgressUpdateSql(), onboardingProgressUpdateValues(
          lookup.workspace.workspaceId,
          actorId,
          expectedRevision,
          canonicalCompletedStepIds
        ));
      if (savedRows.rows.length === 0) {
        return rollbackTransaction(onboardingSaveResult(existingRows.rows.length === 0 ? "ambiguous" : "stale"));
      }
      const savedProgress = mapSavedOnboardingProgressRows(
        savedRows.rows,
        lookup.workspace.workspaceId,
        actorId,
        expectedRevision + 1
      );
      return savedProgress === null
        ? rollbackTransaction(onboardingSaveResult("ambiguous"))
        : commitTransaction(onboardingSaveResult("saved", savedProgress));
    }, onboardingSaveResult("unavailable"));
  }

  async listCaseSummariesForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialCaseSummaryLookupResult> {
    if (!this.options.caseSummariesEnabled) {
      return caseSummaryLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return caseSummaryLookupResult("ambiguous");
    }

    try {
      const result = await this.client.query(caseSummaryActorScopeSql(), [actorId]);
      return mapCaseSummaryLookupRows(result.rows);
    } catch {
      return caseSummaryLookupResult("unavailable");
    }
  }

  async getLabRouteForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialLabRouteLookupResult> {
    if (!this.options.caseSummariesEnabled || !this.options.syntheticLabRouteEnabled) {
      return labRouteLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return labRouteLookupResult("ambiguous");
    }

    try {
      const result = await this.client.query(syntheticLabRouteActorScopeSql(), [actorId]);
      return mapSyntheticLabRouteLookupRows(result.rows, actorId);
    } catch {
      return labRouteLookupResult("unavailable");
    }
  }

  async listReviewProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialReviewProgressLookupResult> {
    if (!this.options.reviewProgressEnabled) {
      return reviewProgressLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return reviewProgressLookupResult("ambiguous");
    }

    try {
      const result = await this.client.query(reviewProgressActorScopeSql(), [actorId]);
      return mapReviewProgressLookupRows(result.rows, actorId);
    } catch {
      return reviewProgressLookupResult("unavailable");
    }
  }

  async saveReviewProgressForActor(
    actorId: string,
    summaryId: string,
    completedCheckpointIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialReviewProgressSaveResult> {
    if (!this.options.reviewProgressEnabled) {
      return reviewProgressSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(summaryId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isValidExpectedRevision(expectedRevision)
    ) {
      return reviewProgressSaveResult("ambiguous");
    }
    const canonicalCheckpointIds = canonicalReviewCheckpointIdsForSave(completedCheckpointIds);
    if (canonicalCheckpointIds === null) {
      return reviewProgressSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocks(transactionClient, actorId, expectedWorkspaceId);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status === "ambiguous") {
        return rollbackTransaction(reviewProgressSaveResult("ambiguous"));
      }
      if (lookup.status === "unavailable") {
        return rollbackTransaction(reviewProgressSaveResult("unavailable"));
      }
      if (lookup.status === "not_found") {
        return rollbackTransaction(reviewProgressSaveResult("not_found"));
      }
      if (lookup.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(reviewProgressSaveResult("stale"));
      }

      const existingRows = await transactionClient.query(reviewProgressSelectSql(), [
        lookup.workspace.workspaceId,
        actorId,
        summaryId
      ]);
      if (existingRows.rows.length === 0) {
        return rollbackTransaction(reviewProgressSaveResult("not_found"));
      }
      const existingProgress = mapSingleReviewProgressRows(
        existingRows.rows,
        lookup.workspace.workspaceId,
        actorId,
        summaryId
      );
      if (existingProgress === null) {
        return rollbackTransaction(reviewProgressSaveResult("ambiguous"));
      }
      if (existingProgress.revision !== expectedRevision) {
        return rollbackTransaction(reviewProgressSaveResult("stale"));
      }
      if (
        this.options.missingInformationResolutionEnabled &&
        lookup.workspace.membershipRole === "operator" &&
        existingProgress.displayOrder === 1 &&
        (canonicalCheckpointIds.includes("route") ||
          canonicalCheckpointIds.includes("review"))
      ) {
        const summaries = mapCaseSummaryRows(
          (await transactionClient.query(caseSummarySelectSql(), [lookup.workspace.workspaceId])).rows,
          lookup.workspace.workspaceId
        );
        const missingSummary = summaries?.filter(
          (summary) => summary.readinessStatus === "missing_information"
        );
        const summary = missingSummary?.[0];
        if (
          summaries === null ||
          missingSummary?.length !== 1 ||
          !summary ||
          summary.summaryId !== summaryId
        ) {
          return rollbackTransaction(reviewProgressSaveResult("ambiguous"));
        }
        const resolution = mapMissingInformationResolutionRows(
          (
            await transactionClient.query(missingInformationResolutionSelectSql(), [
              lookup.workspace.workspaceId,
              actorId
            ])
          ).rows,
          lookup.workspace.workspaceId,
          actorId,
          summary,
          existingProgress.revision
        );
        if (resolution === undefined) {
          return rollbackTransaction(reviewProgressSaveResult("ambiguous"));
        }
        if (
          resolution === null ||
          !CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.slice(0, 3).every(
            (checkpointId, index) => canonicalCheckpointIds[index] === checkpointId
          )
        ) {
          return rollbackTransaction(reviewProgressSaveResult("prerequisite_required"));
        }
        if (this.options.productionHoldChoiceEnabled) {
          const productionHoldChoice = mapProductionHoldChoiceRows(
            (
              await transactionClient.query(productionHoldChoiceSelectSql(), [
                lookup.workspace.workspaceId,
                actorId
              ])
            ).rows,
            lookup.workspace.workspaceId,
            actorId,
            summary,
            existingProgress.revision
          );
          if (productionHoldChoice === undefined) {
            return rollbackTransaction(reviewProgressSaveResult("ambiguous"));
          }
          if (productionHoldChoice?.choice !== "continue_human_review") {
            return rollbackTransaction(reviewProgressSaveResult("prerequisite_required"));
          }
        }
      }

      const savedRows = expectedRevision === 0
        ? await transactionClient.query(
            reviewProgressInsertSql(),
            reviewProgressValues(
              lookup.workspace.workspaceId,
              actorId,
              summaryId,
              canonicalCheckpointIds
            )
          )
        : await transactionClient.query(
            reviewProgressUpdateSql(),
            reviewProgressUpdateValues(
              lookup.workspace.workspaceId,
              actorId,
              summaryId,
              expectedRevision,
              canonicalCheckpointIds
            )
          );
      const savedProgress = mapSavedReviewProgressRows(
        savedRows.rows,
        lookup.workspace.workspaceId,
        actorId,
        summaryId,
        existingProgress.displayOrder,
        expectedRevision + 1
      );
      return savedProgress === null
        ? rollbackTransaction(
            reviewProgressSaveResult(expectedRevision === 0 ? "ambiguous" : "stale")
          )
        : commitTransaction(reviewProgressSaveResult("saved", savedProgress));
    }, reviewProgressSaveResult("unavailable"));
  }

  async getMissingInformationResolutionForParticipantActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialMissingInformationResolutionLookupResult> {
    if (!this.options.missingInformationResolutionEnabled) {
      return missingInformationResolutionLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return missingInformationResolutionLookupResult("ambiguous");
    }
    if (!hasConnectionProvider(this.client)) {
      return missingInformationResolutionLookupResult("unavailable");
    }

    return withRepeatableReadOnlyTransaction(
      this.client,
      async (transactionClient) => {
        const scope = await loadParticipantMissingInformationResolutionScope(
          transactionClient,
          actorId,
          false
        );
        if (scope.status !== "ready") {
          return rollbackTransaction(missingInformationResolutionLookupResult(scope.status));
        }
        const resolution = mapMissingInformationResolutionRows(
          (
            await transactionClient.query(missingInformationResolutionSelectSql(), [
              scope.workspaceId,
              actorId
            ])
          ).rows,
          scope.workspaceId,
          actorId,
          scope.summary,
          scope.reviewProgress.revision
        );
        return resolution === undefined
          ? rollbackTransaction(missingInformationResolutionLookupResult("ambiguous"))
          : commitTransaction(
              missingInformationResolutionLookupResult(
                "ready",
                scope.workspaceId,
                resolution
              )
            );
      },
      missingInformationResolutionLookupResult("unavailable")
    );
  }

  async saveMissingInformationResolutionForParticipantActor(
    actorId: string,
    summaryId: string,
    expectedWorkspaceId: string,
    expectedReviewRevision: number
  ): Promise<CaseProofSyntheticTrialMissingInformationResolutionSaveResult> {
    if (!this.options.missingInformationResolutionEnabled) {
      return missingInformationResolutionSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(summaryId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isValidExpectedRevision(expectedReviewRevision) ||
      expectedReviewRevision === 0
    ) {
      return missingInformationResolutionSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocks(transactionClient, actorId, expectedWorkspaceId);
      const scope = await loadParticipantMissingInformationResolutionScope(
        transactionClient,
        actorId,
        true
      );
      if (scope.status !== "ready") {
        return rollbackTransaction(missingInformationResolutionSaveResult(scope.status));
      }
      if (scope.workspaceId !== expectedWorkspaceId || scope.summary.summaryId !== summaryId) {
        return rollbackTransaction(missingInformationResolutionSaveResult("stale"));
      }
      if (scope.reviewProgress.revision !== expectedReviewRevision) {
        return rollbackTransaction(missingInformationResolutionSaveResult("stale"));
      }
      if (!reviewProgressSupportsMissingInformationResolution(scope.reviewProgress)) {
        return rollbackTransaction(
          missingInformationResolutionSaveResult("prerequisite_required")
        );
      }

      const existing = mapMissingInformationResolutionRows(
        (
          await transactionClient.query(missingInformationResolutionSelectSql(), [
            scope.workspaceId,
            actorId
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summary,
        scope.reviewProgress.revision
      );
      if (existing === undefined) {
        return rollbackTransaction(missingInformationResolutionSaveResult("ambiguous"));
      }
      if (existing !== null) {
        return existing.sourceReviewRevision === expectedReviewRevision
          ? commitTransaction(missingInformationResolutionSaveResult("existing", existing))
          : rollbackTransaction(missingInformationResolutionSaveResult("stale"));
      }

      const saved = mapMissingInformationResolutionRows(
        (
          await transactionClient.query(missingInformationResolutionInsertSql(), [
            scope.workspaceId,
            actorId,
            summaryId,
            expectedReviewRevision
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summary,
        scope.reviewProgress.revision
      );
      return saved === null || saved === undefined
        ? rollbackTransaction(missingInformationResolutionSaveResult("ambiguous"))
        : commitTransaction(missingInformationResolutionSaveResult("saved", saved));
    }, missingInformationResolutionSaveResult("unavailable"));
  }

  async getProductionHoldChoiceForParticipantActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialProductionHoldChoiceLookupResult> {
    if (!this.options.productionHoldChoiceEnabled) {
      return productionHoldChoiceLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return productionHoldChoiceLookupResult("ambiguous");
    }
    if (!hasConnectionProvider(this.client)) {
      return productionHoldChoiceLookupResult("unavailable");
    }

    return withRepeatableReadOnlyTransaction(
      this.client,
      async (transactionClient) => {
        const scope = await loadParticipantMissingInformationResolutionScope(
          transactionClient,
          actorId,
          false
        );
        if (scope.status !== "ready") {
          return rollbackTransaction(productionHoldChoiceLookupResult(scope.status));
        }
        const productionHoldChoice = mapProductionHoldChoiceRows(
          (
            await transactionClient.query(productionHoldChoiceSelectSql(), [
              scope.workspaceId,
              actorId
            ])
          ).rows,
          scope.workspaceId,
          actorId,
          scope.summary,
          scope.reviewProgress.revision
        );
        return productionHoldChoice === undefined
          ? rollbackTransaction(productionHoldChoiceLookupResult("ambiguous"))
          : commitTransaction(
              productionHoldChoiceLookupResult("ready", scope.workspaceId, productionHoldChoice)
            );
      },
      productionHoldChoiceLookupResult("unavailable")
    );
  }

  async saveProductionHoldChoiceForParticipantActor(
    actorId: string,
    summaryId: string,
    choice: CaseProofSyntheticTrialProductionHoldChoiceValue,
    expectedWorkspaceId: string,
    expectedChoiceRevision: number
  ): Promise<CaseProofSyntheticTrialProductionHoldChoiceSaveResult> {
    if (!this.options.productionHoldChoiceEnabled) {
      return productionHoldChoiceSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(summaryId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES.includes(choice) ||
      !isValidExpectedRevision(expectedChoiceRevision)
    ) {
      return productionHoldChoiceSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocks(transactionClient, actorId, expectedWorkspaceId);
      const scope = await loadParticipantMissingInformationResolutionScope(
        transactionClient,
        actorId,
        true
      );
      if (scope.status !== "ready") {
        return rollbackTransaction(productionHoldChoiceSaveResult(scope.status));
      }
      if (scope.workspaceId !== expectedWorkspaceId || scope.summary.summaryId !== summaryId) {
        return rollbackTransaction(productionHoldChoiceSaveResult("stale"));
      }
      if (!reviewProgressSupportsMissingInformationResolution(scope.reviewProgress)) {
        return rollbackTransaction(productionHoldChoiceSaveResult("prerequisite_required"));
      }
      const resolution = mapMissingInformationResolutionRows(
        (
          await transactionClient.query(missingInformationResolutionSelectSql(), [
            scope.workspaceId,
            actorId
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summary,
        scope.reviewProgress.revision
      );
      if (resolution === undefined) {
        return rollbackTransaction(productionHoldChoiceSaveResult("ambiguous"));
      }
      if (resolution === null) {
        return rollbackTransaction(productionHoldChoiceSaveResult("prerequisite_required"));
      }

      const existing = mapProductionHoldChoiceRows(
        (
          await transactionClient.query(productionHoldChoiceSelectSql(), [
            scope.workspaceId,
            actorId
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summary,
        scope.reviewProgress.revision
      );
      if (existing === undefined) {
        return rollbackTransaction(productionHoldChoiceSaveResult("ambiguous"));
      }
      if (existing === null) {
        if (expectedChoiceRevision !== 0) {
          return rollbackTransaction(productionHoldChoiceSaveResult("stale"));
        }
        const saved = mapProductionHoldChoiceRows(
          (
            await transactionClient.query(productionHoldChoiceInsertSql(), [
              scope.workspaceId,
              actorId,
              summaryId,
              choice,
              scope.reviewProgress.revision
            ])
          ).rows,
          scope.workspaceId,
          actorId,
          scope.summary,
          scope.reviewProgress.revision
        );
        return saved === null || saved === undefined
          ? rollbackTransaction(productionHoldChoiceSaveResult("ambiguous"))
          : commitTransaction(productionHoldChoiceSaveResult("saved", saved));
      }
      if (existing.revision !== expectedChoiceRevision) {
        return rollbackTransaction(productionHoldChoiceSaveResult("stale"));
      }
      if (existing.choice === choice) {
        return commitTransaction(productionHoldChoiceSaveResult("existing", existing));
      }
      if (
        existing.choice !== "hold_for_missing_information" ||
        choice !== "continue_human_review"
      ) {
        return rollbackTransaction(productionHoldChoiceSaveResult("invalid_transition"));
      }
      const updated = mapProductionHoldChoiceRows(
        (
          await transactionClient.query(productionHoldChoiceUpdateSql(), [
            scope.workspaceId,
            actorId,
            summaryId,
            expectedChoiceRevision,
            choice,
            scope.reviewProgress.revision
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summary,
        scope.reviewProgress.revision
      );
      return updated === null || updated === undefined
        ? rollbackTransaction(productionHoldChoiceSaveResult("stale"))
        : commitTransaction(productionHoldChoiceSaveResult("saved", updated));
    }, productionHoldChoiceSaveResult("unavailable"));
  }

  async listHandoffRehearsalsForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialHandoffRehearsalLookupResult> {
    if (!this.options.handoffRehearsalEnabled) {
      return handoffRehearsalLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return handoffRehearsalLookupResult("ambiguous");
    }

    try {
      const scope = await loadHandoffRehearsalScope(this.client, actorId);
      if (scope.status !== "ready") {
        return handoffRehearsalLookupResult(scope.status);
      }
      const rehearsals = mapHandoffRehearsalRows(
        (
          await this.client.query(handoffRehearsalSelectSql(), [
            scope.workspaceId,
            actorId
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summaries,
        scope.labDirectoryEntryId
      );
      return rehearsals === null
        ? handoffRehearsalLookupResult("ambiguous")
        : handoffRehearsalLookupResult("ready", scope.workspaceId, rehearsals);
    } catch {
      return handoffRehearsalLookupResult("unavailable");
    }
  }

  async saveHandoffRehearsalForActor(
    actorId: string,
    summaryId: string,
    state: string,
    followUpRequired: boolean,
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialHandoffRehearsalSaveResult> {
    if (!this.options.handoffRehearsalEnabled) {
      return handoffRehearsalSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(summaryId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isValidExpectedRevision(expectedRevision) ||
      typeof followUpRequired !== "boolean"
    ) {
      return handoffRehearsalSaveResult("ambiguous");
    }
    const requestedState = canonicalPersistedHandoffRehearsalState(state);
    if (requestedState === null) {
      return handoffRehearsalSaveResult("invalid_transition");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocks(transactionClient, actorId, expectedWorkspaceId);

      const scope = await loadHandoffRehearsalScope(transactionClient, actorId, true);
      if (scope.status !== "ready") {
        return rollbackTransaction(handoffRehearsalSaveResult(scope.status));
      }
      if (scope.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(handoffRehearsalSaveResult("stale"));
      }
      const summary = scope.summaries.find((candidate) => candidate.summaryId === summaryId);
      if (!summary) {
        return rollbackTransaction(handoffRehearsalSaveResult("not_found"));
      }

      const reviewRows = await transactionClient.query(reviewProgressSelectSql(), [
        scope.workspaceId,
        actorId,
        summaryId
      ]);
      const reviewProgress = mapSingleReviewProgressRows(
        reviewRows.rows,
        scope.workspaceId,
        actorId,
        summaryId
      );
      if (reviewProgress === null) {
        return rollbackTransaction(handoffRehearsalSaveResult("ambiguous"));
      }
      if (
        !exactStringSelection(
          reviewProgress.completedCheckpointIds,
          CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        )
      ) {
        return rollbackTransaction(handoffRehearsalSaveResult("prerequisite_required"));
      }

      const rehearsals = mapHandoffRehearsalRows(
        (
          await transactionClient.query(handoffRehearsalSelectSql(), [
            scope.workspaceId,
            actorId
          ])
        ).rows,
        scope.workspaceId,
        actorId,
        scope.summaries,
        scope.labDirectoryEntryId
      );
      if (rehearsals === null) {
        return rollbackTransaction(handoffRehearsalSaveResult("ambiguous"));
      }
      const firstPending = rehearsals.find(
        (rehearsal) => rehearsal.state !== "rehearsal_recorded"
      );
      if (!firstPending || firstPending.summaryId !== summaryId) {
        return rollbackTransaction(handoffRehearsalSaveResult("invalid_transition"));
      }
      const current = rehearsals.find((rehearsal) => rehearsal.summaryId === summaryId);
      if (!current) {
        return rollbackTransaction(handoffRehearsalSaveResult("ambiguous"));
      }
      if (current.revision !== expectedRevision) {
        return rollbackTransaction(handoffRehearsalSaveResult("stale"));
      }
      if (!isAllowedHandoffRehearsalTransition(current.state, requestedState)) {
        return rollbackTransaction(handoffRehearsalSaveResult("invalid_transition"));
      }

      const nextRevision = current.revision + 1;
      const savedRows =
        current.state === "not_started"
          ? await transactionClient.query(handoffRehearsalInsertSql(), [
              scope.workspaceId,
              actorId,
              summaryId,
              scope.labDirectoryEntryId,
              requestedState,
              followUpRequired
            ])
          : await transactionClient.query(handoffRehearsalUpdateSql(), [
              scope.workspaceId,
              actorId,
              summaryId,
              scope.labDirectoryEntryId,
              current.revision,
              requestedState,
              followUpRequired
            ]);
      const saved = mapSavedHandoffRehearsalRows(
        savedRows.rows,
        scope.workspaceId,
        actorId,
        summary,
        scope.labDirectoryEntryId,
        requestedState,
        followUpRequired,
        nextRevision
      );
      if (saved === null) {
        return rollbackTransaction(
          handoffRehearsalSaveResult(current.state === "not_started" ? "ambiguous" : "stale")
        );
      }

      const eventRows = await transactionClient.query(handoffRehearsalEventInsertSql(), [
        scope.workspaceId,
        actorId,
        summaryId,
        scope.labDirectoryEntryId,
        current.state,
        requestedState,
        followUpRequired,
        nextRevision
      ]);
      if (
        !isExactHandoffRehearsalEventRow(
          eventRows.rows,
          scope.workspaceId,
          actorId,
          summaryId,
          scope.labDirectoryEntryId,
          current.state,
          requestedState,
          followUpRequired,
          nextRevision
        )
      ) {
        return rollbackTransaction(handoffRehearsalSaveResult("ambiguous"));
      }

      return commitTransaction(handoffRehearsalSaveResult("saved", saved));
    }, handoffRehearsalSaveResult("unavailable"));
  }

  async getReportBackForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialReportBackLookupResult> {
    if (!this.options.caseSummariesEnabled || !this.options.reviewProgressEnabled) {
      return reportBackLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return reportBackLookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status !== "ready") {
        return reportBackLookupResult(lookup.status);
      }

      if (
        this.options.missingInformationResolutionEnabled &&
        lookup.workspace.membershipRole === "operator"
      ) {
        const resolutionScope = await loadParticipantMissingInformationResolutionScope(
          this.client,
          actorId,
          false
        );
        if (resolutionScope.status !== "ready") {
          return reportBackLookupResult(resolutionScope.status);
        }
        const resolution = mapMissingInformationResolutionRows(
          (
            await this.client.query(missingInformationResolutionSelectSql(), [
              resolutionScope.workspaceId,
              actorId
            ])
          ).rows,
          resolutionScope.workspaceId,
          actorId,
          resolutionScope.summary,
          resolutionScope.reviewProgress.revision
        );
        if (resolution === undefined) {
          return reportBackLookupResult("ambiguous");
        }
        if (resolution === null) {
          return reportBackLookupResult("prerequisite_required");
        }
        if (this.options.productionHoldChoiceEnabled) {
          const productionHoldChoice = mapProductionHoldChoiceRows(
            (
              await this.client.query(productionHoldChoiceSelectSql(), [
                resolutionScope.workspaceId,
                actorId
              ])
            ).rows,
            resolutionScope.workspaceId,
            actorId,
            resolutionScope.summary,
            resolutionScope.reviewProgress.revision
          );
          if (productionHoldChoice === undefined) {
            return reportBackLookupResult("ambiguous");
          }
          if (productionHoldChoice?.choice !== "continue_human_review") {
            return reportBackLookupResult("prerequisite_required");
          }
        }
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (
          await this.client.query(
            reportBackPrerequisitesSql(Boolean(this.options.handoffRehearsalEnabled)),
            [lookup.workspace.workspaceId, actorId]
          )
        ).rows,
        Boolean(this.options.handoffRehearsalEnabled)
      );
      if (prerequisites === null) {
        return reportBackLookupResult("ambiguous");
      }
      if (!prerequisites) {
        return reportBackLookupResult("prerequisite_required");
      }

      const reportBack = mapReportBackRows(
        (await this.client.query(reportBackSelectSql(), [lookup.workspace.workspaceId, actorId])).rows,
        lookup.workspace.workspaceId,
        actorId
      );
      return reportBack === null
        ? reportBackLookupResult("ambiguous")
        : reportBackLookupResult("ready", reportBack);
    } catch {
      return reportBackLookupResult("unavailable");
    }
  }

  async getParticipantReportBackForOwnerActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialParticipantReportBackLookupResult> {
    if (!this.options.caseSummariesEnabled || !this.options.reviewProgressEnabled) {
      return participantReportBackLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return participantReportBackLookupResult("ambiguous");
    }
    if (!hasConnectionProvider(this.client)) {
      return participantReportBackLookupResult("unavailable");
    }

    return withRepeatableReadOnlyTransaction(
      this.client,
      async (transactionClient) => {
      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(participantReportBackLookupResult("not_found"));
      }

      const invitationRows = (
        await transactionClient.query(ownerInvitationSelectSql(), [ownerAccess.workspace.workspaceId])
      ).rows;
      const currentInvitation = mapOwnerInvitationRows(
        invitationRows,
        ownerAccess.workspace.workspaceId
      );
      if (currentInvitation === "ambiguous") {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }

      const membershipSet = mapWorkspaceResetMembershipRows(
        (
          await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [
            ownerAccess.workspace.workspaceId
          ])
        ).rows,
        ownerAccess.workspace.workspaceId
      );
      if (membershipSet === null) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      const memberships = [...membershipSet.byId.values()];
      const ownerMemberships = memberships.filter((membership) => membership.role === "owner");
      const participantMemberships = memberships.filter(
        (membership) => membership.role === "operator"
      );
      if (ownerMemberships.length !== 1 || ownerMemberships[0]?.userId !== actorId) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }

      if (currentInvitation === null) {
        return participantMemberships.length === 0
          ? commitTransaction(
              participantReportBackLookupResult(
                "ready",
                participantReportBack(
                  ownerAccess.workspace.workspaceId,
                  "not_invited",
                  "not_prepared",
                  null,
                  null,
                  null
                )
              )
            )
          : rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }

      const invitationRow = invitationRows[0];
      if (invitationRow?.created_by_user_id !== actorId) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      if (currentInvitation.status === "pending") {
        return participantMemberships.length === 0
          ? commitTransaction(
              participantReportBackLookupResult(
                "ready",
                participantReportBack(
                  ownerAccess.workspace.workspaceId,
                  "claim_pending",
                  "ready_for_tester",
                  null,
                  null,
                  null
                )
              )
            )
          : rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      if (currentInvitation.status !== "accepted" || participantMemberships.length !== 1) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }

      const participantActorId = invitationRow?.accepted_by_user_id;
      if (
        typeof participantActorId !== "string" ||
        !isSafeActorId(participantActorId) ||
        participantMemberships[0]?.userId !== participantActorId
      ) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      const participantStageRows = (
        await transactionClient.query(
          reportBackPrerequisitesSql(Boolean(this.options.handoffRehearsalEnabled)),
          [ownerAccess.workspace.workspaceId, participantActorId]
        )
      ).rows;
      let participantStage = mapParticipantStageRows(
        participantStageRows,
        Boolean(this.options.handoffRehearsalEnabled)
      );
      if (participantStage === null) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      if (
        this.options.missingInformationResolutionEnabled &&
        participantStage === "report_back"
      ) {
        const resolutionScope = await loadParticipantMissingInformationResolutionScope(
          transactionClient,
          participantActorId,
          false
        );
        if (resolutionScope.status !== "ready") {
          return rollbackTransaction(
            participantReportBackLookupResult(resolutionScope.status)
          );
        }
        const resolution = mapMissingInformationResolutionRows(
          (
            await transactionClient.query(missingInformationResolutionSelectSql(), [
              resolutionScope.workspaceId,
              participantActorId
            ])
          ).rows,
          resolutionScope.workspaceId,
          participantActorId,
          resolutionScope.summary,
          resolutionScope.reviewProgress.revision
        );
        if (resolution === undefined) {
          return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
        }
        if (resolution === null) {
          participantStage = "review";
        } else if (this.options.productionHoldChoiceEnabled) {
          const productionHoldChoice = mapProductionHoldChoiceRows(
            (
              await transactionClient.query(productionHoldChoiceSelectSql(), [
                resolutionScope.workspaceId,
                participantActorId
              ])
            ).rows,
            resolutionScope.workspaceId,
            participantActorId,
            resolutionScope.summary,
            resolutionScope.reviewProgress.revision
          );
          if (productionHoldChoice === undefined) {
            return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
          }
          if (productionHoldChoice?.choice !== "continue_human_review") {
            participantStage = "review";
          }
        }
      }
      const participantReportRows = (
        await transactionClient.query(participantReportBackSelectSql(
          this.options.evaluationReceiptEnabled === true,
          this.options.observationEnabled === true
        ), [
          ownerAccess.workspace.workspaceId,
          participantActorId
        ])
      ).rows;
      const participantReceiptRows = this.options.evaluationReceiptEnabled
        ? mapParticipantEvaluationReceiptRows(
            participantReportRows,
            ownerAccess.workspace.workspaceId,
            participantActorId
          )
        : ({ status: "absent" } as const);
      const participantObservationRows = this.options.observationEnabled
        ? mapParticipantObservationRows(
            participantReportRows,
            ownerAccess.workspace.workspaceId
          )
        : ({ status: "absent" } as const);
      if (
        participantReceiptRows.status === "ambiguous" ||
        participantObservationRows.status === "ambiguous"
      ) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      if (participantStage !== "report_back") {
        if (
          participantReportRows.length !== 0 ||
          participantReceiptRows.status === "ready" ||
          participantObservationRows.status === "ready"
        ) {
          return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
        }
        return commitTransaction(
          participantReportBackLookupResult(
            "ready",
            participantReportBack(
              ownerAccess.workspace.workspaceId,
              "joined",
              participantStage,
              null,
              null,
              null
            )
          )
        );
      }
      if (participantReportRows.length === 0) {
        if (
          participantReceiptRows.status === "ready" ||
          participantObservationRows.status === "ready"
        ) {
          return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
        }
        return commitTransaction(
          participantReportBackLookupResult(
            "ready",
            participantReportBack(
              ownerAccess.workspace.workspaceId,
              "joined",
              "report_back",
              null,
              null,
              null
            )
          )
        );
      }
      const participantReport = mapReportBackRows(
        participantReportRows,
        ownerAccess.workspace.workspaceId,
        participantActorId
      );
      if (
        participantObservationRows.status === "ready" &&
        (participantReceiptRows.status !== "ready" ||
          participantObservationRows.observation.sourceReportBackRevision !==
            participantReceiptRows.evaluationReceipt.sourceReportBackRevision)
      ) {
        return rollbackTransaction(participantReportBackLookupResult("ambiguous"));
      }
      return participantReport === null
        ? rollbackTransaction(participantReportBackLookupResult("ambiguous"))
        : participantReceiptRows.status === "ready" &&
            (participantReceiptRows.evaluationReceipt.sourceReportBackRevision >
              participantReport.revision ||
              (participantReceiptRows.evaluationReceipt.sourceReportBackRevision ===
                participantReport.revision &&
                !reportBackIsFullyAnswered(participantReport)))
          ? rollbackTransaction(participantReportBackLookupResult("ambiguous"))
        : commitTransaction(
            participantReportBackLookupResult(
              "ready",
              participantReportBack(
                ownerAccess.workspace.workspaceId,
                "joined",
                participantReceiptRows.status === "ready" &&
                  participantReceiptRows.evaluationReceipt.sourceReportBackRevision ===
                    participantReport.revision
                  ? "readout"
                  : "report_back",
                participantReport,
                participantReceiptRows.status === "ready" &&
                  participantReceiptRows.evaluationReceipt.sourceReportBackRevision ===
                    participantReport.revision
                  ? participantReceiptRows.evaluationReceipt
                  : null,
                participantObservationRows.status === "ready"
                  ? participantObservationRows.observation
                  : null
              )
            )
          );
      },
      participantReportBackLookupResult("unavailable")
    );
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
  ): Promise<CaseProofSyntheticTrialReportBackSaveResult> {
    if (!this.options.caseSummariesEnabled || !this.options.reviewProgressEnabled) {
      return reportBackSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isValidExpectedRevision(expectedRevision)
    ) {
      return reportBackSaveResult("ambiguous");
    }
    const canonicalChoices = canonicalReportBackChoices(choices);
    if (canonicalChoices === null) {
      return reportBackSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      if (this.options.observationEnabled) {
        await acquireActorWorkspaceLocksSequentially(
          transactionClient,
          actorId,
          expectedWorkspaceId
        );
      } else {
        await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);
      }

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status !== "ready") {
        return rollbackTransaction(reportBackSaveResult(lookup.status));
      }
      if (lookup.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(reportBackSaveResult("stale"));
      }

      if (
        this.options.missingInformationResolutionEnabled &&
        lookup.workspace.membershipRole === "operator"
      ) {
        const resolutionScope = await loadParticipantMissingInformationResolutionScope(
          transactionClient,
          actorId,
          true
        );
        if (resolutionScope.status !== "ready") {
          return rollbackTransaction(reportBackSaveResult(resolutionScope.status));
        }
        const resolution = mapMissingInformationResolutionRows(
          (
            await transactionClient.query(missingInformationResolutionSelectSql(), [
              resolutionScope.workspaceId,
              actorId
            ])
          ).rows,
          resolutionScope.workspaceId,
          actorId,
          resolutionScope.summary,
          resolutionScope.reviewProgress.revision
        );
        if (resolution === undefined) {
          return rollbackTransaction(reportBackSaveResult("ambiguous"));
        }
        if (resolution === null) {
          return rollbackTransaction(reportBackSaveResult("prerequisite_required"));
        }
        if (this.options.productionHoldChoiceEnabled) {
          const productionHoldChoice = mapProductionHoldChoiceRows(
            (
              await transactionClient.query(productionHoldChoiceSelectSql(), [
                resolutionScope.workspaceId,
                actorId
              ])
            ).rows,
            resolutionScope.workspaceId,
            actorId,
            resolutionScope.summary,
            resolutionScope.reviewProgress.revision
          );
          if (productionHoldChoice === undefined) {
            return rollbackTransaction(reportBackSaveResult("ambiguous"));
          }
          if (productionHoldChoice?.choice !== "continue_human_review") {
            return rollbackTransaction(reportBackSaveResult("prerequisite_required"));
          }
        }
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (
          await transactionClient.query(
            reportBackPrerequisitesSql(Boolean(this.options.handoffRehearsalEnabled)),
            [lookup.workspace.workspaceId, actorId]
          )
        ).rows,
        Boolean(this.options.handoffRehearsalEnabled)
      );
      if (prerequisites === null) {
        return rollbackTransaction(reportBackSaveResult("ambiguous"));
      }
      if (!prerequisites) {
        return rollbackTransaction(reportBackSaveResult("prerequisite_required"));
      }

      if (this.options.observationEnabled) {
        const currentObservation = mapObservationRows(
          (
            await transactionClient.query(observationSelectSql(true), [
              lookup.workspace.workspaceId
            ])
          ).rows,
          lookup.workspace.workspaceId
        );
        if (currentObservation.status === "ambiguous") {
          return rollbackTransaction(reportBackSaveResult("ambiguous"));
        }
        if (currentObservation.status === "ready") {
          return rollbackTransaction(reportBackSaveResult("prerequisite_required"));
        }
      }

      const existing = mapReportBackRows(
        (await transactionClient.query(reportBackSelectSql(), [lookup.workspace.workspaceId, actorId])).rows,
        lookup.workspace.workspaceId,
        actorId
      );
      if (existing === null) {
        return rollbackTransaction(reportBackSaveResult("ambiguous"));
      }
      if (existing.revision !== expectedRevision) {
        return rollbackTransaction(reportBackSaveResult("stale"));
      }

      const saved = mapSavedReportBackRows(
        (
          await transactionClient.query(
            expectedRevision === 0 ? reportBackInsertSql() : reportBackUpdateSql(),
            expectedRevision === 0
              ? reportBackValues(lookup.workspace.workspaceId, actorId, canonicalChoices)
              : reportBackUpdateValues(
                  lookup.workspace.workspaceId,
                  actorId,
                  expectedRevision,
                  canonicalChoices
                )
          )
        ).rows,
        lookup.workspace.workspaceId,
        actorId,
        expectedRevision + 1
      );
      return saved === null
        ? rollbackTransaction(reportBackSaveResult(expectedRevision === 0 ? "ambiguous" : "stale"))
        : commitTransaction(reportBackSaveResult("saved", saved));
    }, reportBackSaveResult("unavailable"));
  }

  async saveEvaluationReceiptForActor(
    actorId: string,
    expectedWorkspaceId: string,
    expectedReportBackRevision: number
  ): Promise<CaseProofSyntheticTrialEvaluationReceiptSaveResult> {
    if (
      !this.options.caseSummariesEnabled ||
      !this.options.reviewProgressEnabled ||
      !this.options.syntheticLabRouteEnabled ||
      !this.options.handoffRehearsalEnabled ||
      !this.options.evaluationReceiptEnabled
    ) {
      return evaluationReceiptSaveResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isStoredRevision(expectedReportBackRevision)
    ) {
      return evaluationReceiptSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      if (this.options.observationEnabled) {
        await acquireActorWorkspaceLocksSequentially(
          transactionClient,
          actorId,
          expectedWorkspaceId
        );
      } else {
        await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);
      }

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(true), [actorId]);
      const access = actorWorkspaceAccessFromRows(candidates.rows, actorId, ["owner", "operator"]);
      if (access.kind === "none") {
        return rollbackTransaction(evaluationReceiptSaveResult("not_found"));
      }
      if (access.kind !== "ready") {
        return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
      }
      if (access.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(evaluationReceiptSaveResult("stale"));
      }

      const invitationRows = (
        await transactionClient.query(ownerInvitationSelectSql(), [expectedWorkspaceId])
      ).rows;
      const currentInvitation = mapOwnerInvitationRows(invitationRows, expectedWorkspaceId);
      const membershipSet = mapWorkspaceResetMembershipRows(
        (
          await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [
            expectedWorkspaceId
          ])
        ).rows,
        expectedWorkspaceId
      );
      const participantStatus = participantStatusForSnapshot(
        access.workspace,
        actorId,
        invitationRows,
        currentInvitation,
        membershipSet
      );
      if (
        participantStatus === null ||
        (access.workspace.membershipRole === "operator" && participantStatus !== "joined")
      ) {
        return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (
          await transactionClient.query(reportBackPrerequisitesSql(true), [
            expectedWorkspaceId,
            actorId
          ])
        ).rows,
        true
      );
      if (prerequisites === null) {
        return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
      }
      if (!prerequisites) {
        return rollbackTransaction(evaluationReceiptSaveResult("prerequisite_required"));
      }

      const currentReportBack = mapReportBackRows(
        (
          await transactionClient.query(reportBackSelectSql(), [expectedWorkspaceId, actorId])
        ).rows,
        expectedWorkspaceId,
        actorId
      );
      if (currentReportBack === null) {
        return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
      }
      if (currentReportBack.revision !== expectedReportBackRevision) {
        return rollbackTransaction(evaluationReceiptSaveResult("stale"));
      }
      if (!reportBackIsFullyAnswered(currentReportBack)) {
        return rollbackTransaction(evaluationReceiptSaveResult("prerequisite_required"));
      }

      const existing = mapEvaluationReceiptRows(
        (
          await transactionClient.query(evaluationReceiptSelectSql(), [expectedWorkspaceId, actorId])
        ).rows,
        expectedWorkspaceId,
        actorId
      );
      if (existing.status === "ambiguous") {
        return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
      }
      if (existing.status === "ready") {
        if (existing.evaluationReceipt.sourceReportBackRevision > expectedReportBackRevision) {
          return rollbackTransaction(evaluationReceiptSaveResult("ambiguous"));
        }
        if (existing.evaluationReceipt.sourceReportBackRevision === expectedReportBackRevision) {
          return commitTransaction(
            evaluationReceiptSaveResult("saved", existing.evaluationReceipt)
          );
        }
      }

      const savedRows = existing.status === "absent"
        ? await transactionClient.query(evaluationReceiptInsertSql(), [
            expectedWorkspaceId,
            actorId,
            expectedReportBackRevision
          ])
        : await transactionClient.query(evaluationReceiptUpdateSql(), [
            expectedWorkspaceId,
            actorId,
            existing.evaluationReceipt.sourceReportBackRevision,
            expectedReportBackRevision
          ]);
      const saved = mapSavedEvaluationReceiptRows(
        savedRows.rows,
        expectedWorkspaceId,
        actorId,
        expectedReportBackRevision
      );
      return saved === null
        ? rollbackTransaction(evaluationReceiptSaveResult("stale"))
        : commitTransaction(evaluationReceiptSaveResult("saved", saved));
    }, evaluationReceiptSaveResult("unavailable"));
  }

  async saveObservationForOwnerActor(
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
  ): Promise<CaseProofSyntheticTrialObservationSaveResult> {
    if (
      !this.options.caseSummariesEnabled ||
      !this.options.reviewProgressEnabled ||
      !this.options.syntheticLabRouteEnabled ||
      !this.options.handoffRehearsalEnabled ||
      !this.options.evaluationReceiptEnabled ||
      !this.options.observationEnabled
    ) {
      return observationSaveResult("not_found");
    }
    const canonicalCategories = canonicalObservationFrictionCategories(frictionCategories);
    const canonicalSessionContext = canonicalFacilitatedSessionContext(
      facilitatedSessionContext
    );
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isStoredRevision(expectedReportBackRevision) ||
      canonicalCategories === null ||
      canonicalSessionContext === null ||
      sessionConditions.participantControlledBrowser !== true ||
      sessionConditions.visibleGuidanceOnly !== true ||
      sessionConditions.syntheticDataOnly !== true ||
      Object.keys(sessionConditions).length !== 3
    ) {
      return observationSaveResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocksSequentially(
        transactionClient,
        actorId,
        expectedWorkspaceId
      );

      const candidates = await transactionClient.query(
        activeDemoWorkspaceCandidatesSql(true),
        [actorId]
      );
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(observationSaveResult("not_found"));
      }
      if (ownerAccess.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(observationSaveResult("stale"));
      }

      const invitationRows = (
        await transactionClient.query(ownerInvitationSelectSql(), [expectedWorkspaceId])
      ).rows;
      const currentInvitation = mapOwnerInvitationRows(invitationRows, expectedWorkspaceId);
      const membershipSet = mapWorkspaceResetMembershipRows(
        (
          await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [
            expectedWorkspaceId
          ])
        ).rows,
        expectedWorkspaceId
      );
      if (
        currentInvitation === "ambiguous" ||
        currentInvitation === null ||
        currentInvitation.status !== "accepted" ||
        membershipSet === null
      ) {
        return rollbackTransaction(observationSaveResult("prerequisite_required"));
      }
      const memberships = [...membershipSet.byId.values()];
      const owners = memberships.filter((membership) => membership.role === "owner");
      const participants = memberships.filter((membership) => membership.role === "operator");
      const invitationRow = invitationRows[0];
      const participantActorId = invitationRow?.accepted_by_user_id;
      if (
        owners.length !== 1 ||
        owners[0]?.userId !== actorId ||
        participants.length !== 1 ||
        typeof participantActorId !== "string" ||
        !isSafeActorId(participantActorId) ||
        participantActorId === actorId ||
        participants[0]?.userId !== participantActorId ||
        invitationRow?.created_by_user_id !== actorId
      ) {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (
          await transactionClient.query(reportBackPrerequisitesSql(true), [
            expectedWorkspaceId,
            participantActorId
          ])
        ).rows,
        true
      );
      if (prerequisites === null) {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (!prerequisites) {
        return rollbackTransaction(observationSaveResult("prerequisite_required"));
      }

      const participantRows = (
        await transactionClient.query(participantReportBackSelectSql(true, false), [
          expectedWorkspaceId,
          participantActorId
        ])
      ).rows;
      const currentReportBack = mapReportBackRows(
        participantRows,
        expectedWorkspaceId,
        participantActorId
      );
      const currentReceipt = mapParticipantEvaluationReceiptRows(
        participantRows,
        expectedWorkspaceId,
        participantActorId
      );
      if (currentReportBack === null || currentReceipt.status === "ambiguous") {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (
        currentReportBack.revision !== expectedReportBackRevision ||
        (currentReceipt.status === "ready" &&
          currentReceipt.evaluationReceipt.sourceReportBackRevision !==
            expectedReportBackRevision)
      ) {
        return rollbackTransaction(observationSaveResult("stale"));
      }
      if (
        !reportBackIsFullyAnswered(currentReportBack) ||
        currentReceipt.status !== "ready"
      ) {
        return rollbackTransaction(observationSaveResult("prerequisite_required"));
      }

      const existing = mapObservationRows(
        (
          await transactionClient.query(observationSelectSql(true), [expectedWorkspaceId])
        ).rows,
        expectedWorkspaceId
      );
      if (existing.status === "ambiguous") {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (existing.status === "ready") {
        const sameCategories =
          existing.observation.sourceReportBackRevision === expectedReportBackRevision &&
          existing.observation.facilitatedSessionContext === canonicalSessionContext &&
          existing.observation.frictionCategories.length === canonicalCategories.length &&
          existing.observation.frictionCategories.every(
            (category, index) => category === canonicalCategories[index]
          );
        return sameCategories
          ? commitTransaction(observationSaveResult("existing", existing.observation))
          : rollbackTransaction(observationSaveResult("ambiguous"));
      }

      const followUpRetestState = mapFollowUpRetestRows(
        (
          await transactionClient.query(followUpRetestSelectSql(true), [expectedWorkspaceId])
        ).rows,
        expectedWorkspaceId
      );
      if (
        followUpRetestState.status === "ambiguous" ||
        (followUpRetestState.status === "ready" && followUpRetestState.completedAt !== null)
      ) {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (
        followUpRetestState.status === "ready" &&
        followUpRetestState.followUpRetest.facilitatedSessionContext !== canonicalSessionContext
      ) {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }

      const selected = new Set(canonicalCategories);
      const saved = mapObservationRows(
        (
          await transactionClient.query(observationInsertSql(), [
            expectedWorkspaceId,
            expectedReportBackRevision,
            canonicalSessionContext,
            ...CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.map((category) =>
              selected.has(category)
            )
          ])
        ).rows,
        expectedWorkspaceId
      );
      if (saved.status !== "ready") {
        return rollbackTransaction(observationSaveResult("ambiguous"));
      }
      if (followUpRetestState.status === "ready") {
        const completed = await transactionClient.query(
          followUpRetestCompleteSql(),
          [expectedWorkspaceId]
        );
        if (
          completed.rows.length !== 1 ||
          completed.rows[0]?.workspace_id !== expectedWorkspaceId ||
          timestampString(completed.rows[0]?.completed_at) === null
        ) {
          return rollbackTransaction(observationSaveResult("ambiguous"));
        }
      }
      return commitTransaction(observationSaveResult("saved", saved.observation));
    }, observationSaveResult("unavailable"));
  }

  async getFollowUpRetestForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialFollowUpRetestLookupResult> {
    if (!this.options.observationEnabled) {
      return followUpRetestLookupResult("not_found");
    }
    if (!isSafeActorId(actorId)) {
      return followUpRetestLookupResult("ambiguous");
    }

    const read = async (queryClient: CaseProofSyntheticTrialWorkspaceStoreQueryClient) => {
      const candidates = await queryClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupForActorFromRows(candidates.rows, actorId);
      if (lookup.status !== "ready") {
        return commitTransaction(followUpRetestLookupResult(lookup.status));
      }
      const mapped = mapFollowUpRetestRows(
        (
          await queryClient.query(followUpRetestSelectSql(), [lookup.workspace.workspaceId])
        ).rows,
        lookup.workspace.workspaceId
      );
      return commitTransaction(
        mapped.status === "ambiguous"
          ? followUpRetestLookupResult("ambiguous")
          : followUpRetestLookupResult(
              "ready",
              mapped.status === "ready" ? mapped.followUpRetest : null
            )
      );
    };
    if (hasConnectionProvider(this.client)) {
      return withRepeatableReadOnlyTransaction(
        this.client,
        read,
        followUpRetestLookupResult("unavailable")
      );
    }
    try {
      return (await read(this.client)).result;
    } catch {
      return followUpRetestLookupResult("unavailable");
    }
  }

  async prepareFollowUpRetestForOwnerActor(
    actorId: string,
    expectedWorkspaceId: string,
    expectedReportBackRevision: number
  ): Promise<CaseProofSyntheticTrialFollowUpRetestPrepareResult> {
    if (
      !this.options.caseSummariesEnabled ||
      !this.options.reviewProgressEnabled ||
      !this.options.syntheticLabRouteEnabled ||
      !this.options.handoffRehearsalEnabled ||
      !this.options.evaluationReceiptEnabled ||
      !this.options.observationEnabled
    ) {
      return followUpRetestPrepareResult("not_found");
    }
    if (
      !isSafeActorId(actorId) ||
      !UUID_PATTERN.test(expectedWorkspaceId) ||
      !isStoredRevision(expectedReportBackRevision)
    ) {
      return followUpRetestPrepareResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await acquireActorWorkspaceLocksSequentially(
        transactionClient,
        actorId,
        expectedWorkspaceId
      );

      const candidates = await transactionClient.query(
        activeDemoWorkspaceCandidatesSql(true),
        [actorId]
      );
      const ownerAccess = ownerWorkspaceAccessFromRows(candidates.rows, actorId);
      if (ownerAccess.kind === "ambiguous") {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }
      if (ownerAccess.kind === "none" || ownerAccess.kind === "role_mismatch") {
        return rollbackTransaction(followUpRetestPrepareResult("not_found"));
      }
      if (ownerAccess.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(followUpRetestPrepareResult("stale"));
      }

      const existing = mapFollowUpRetestRows(
        (
          await transactionClient.query(followUpRetestSelectSql(true), [expectedWorkspaceId])
        ).rows,
        expectedWorkspaceId
      );
      if (existing.status === "ambiguous") {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }
      if (existing.status === "ready") {
        if (existing.completedAt !== null) {
          return rollbackTransaction(followUpRetestPrepareResult("attempt_limit_reached"));
        }
        return existing.followUpRetest.sourceReportBackRevision === expectedReportBackRevision
          ? commitTransaction(
              followUpRetestPrepareResult("existing", existing.followUpRetest)
            )
          : rollbackTransaction(followUpRetestPrepareResult("stale"));
      }

      const sourceObservation = mapObservationRows(
        (
          await transactionClient.query(observationSelectSql(true), [expectedWorkspaceId])
        ).rows,
        expectedWorkspaceId
      );
      if (sourceObservation.status === "ambiguous") {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }
      if (
        sourceObservation.status !== "ready" ||
        sourceObservation.observation.frictionCategories.length === 0
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("prerequisite_required"));
      }
      if (
        sourceObservation.observation.observationVersion !== 2 ||
        sourceObservation.observation.facilitatedSessionContext === "not_recorded"
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }
      if (
        sourceObservation.observation.sourceReportBackRevision !== expectedReportBackRevision
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("stale"));
      }

      const invitationRows = (
        await transactionClient.query(ownerInvitationSelectSql(), [expectedWorkspaceId])
      ).rows;
      const currentInvitation = mapOwnerInvitationRows(invitationRows, expectedWorkspaceId);
      const membershipSet = mapWorkspaceResetMembershipRows(
        (
          await transactionClient.query(workspaceActiveSyntheticMembershipsSql(), [
            expectedWorkspaceId
          ])
        ).rows,
        expectedWorkspaceId
      );
      if (
        currentInvitation === "ambiguous" ||
        currentInvitation === null ||
        currentInvitation.status !== "accepted" ||
        membershipSet === null
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("prerequisite_required"));
      }
      const memberships = [...membershipSet.byId.values()];
      const owners = memberships.filter((membership) => membership.role === "owner");
      const participants = memberships.filter((membership) => membership.role === "operator");
      const invitationRow = invitationRows[0];
      const participantActorId = invitationRow?.accepted_by_user_id;
      if (
        owners.length !== 1 ||
        owners[0]?.userId !== actorId ||
        participants.length !== 1 ||
        typeof participantActorId !== "string" ||
        !isSafeActorId(participantActorId) ||
        participantActorId === actorId ||
        participants[0]?.userId !== participantActorId ||
        invitationRow?.created_by_user_id !== actorId
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (
          await transactionClient.query(reportBackPrerequisitesSql(true), [
            expectedWorkspaceId,
            participantActorId
          ])
        ).rows,
        true
      );
      const participantRows = (
        await transactionClient.query(participantReportBackSelectSql(true, false), [
          expectedWorkspaceId,
          participantActorId
        ])
      ).rows;
      const currentReportBack = mapReportBackRows(
        participantRows,
        expectedWorkspaceId,
        participantActorId
      );
      const currentReceipt = mapParticipantEvaluationReceiptRows(
        participantRows,
        expectedWorkspaceId,
        participantActorId
      );
      if (
        prerequisites === null ||
        currentReportBack === null ||
        currentReceipt.status === "ambiguous"
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }
      if (
        !prerequisites ||
        !reportBackIsFullyAnswered(currentReportBack) ||
        currentReceipt.status !== "ready"
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("prerequisite_required"));
      }
      if (
        currentReportBack.revision !== expectedReportBackRevision ||
        currentReceipt.evaluationReceipt.sourceReportBackRevision !==
          expectedReportBackRevision
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("stale"));
      }

      const selected = new Set(sourceObservation.observation.frictionCategories);
      const inserted = mapFollowUpRetestRows(
        (
          await transactionClient.query(followUpRetestInsertSql(), [
            expectedWorkspaceId,
            expectedReportBackRevision,
            sourceObservation.observation.observationVersion,
            sourceObservation.observation.facilitatedSessionContext,
            ...CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.map((category) =>
              selected.has(category)
            )
          ])
        ).rows,
        expectedWorkspaceId
      );
      if (inserted.status !== "ready") {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }

      const removedObservation = await transactionClient.query(
        `DELETE FROM ${OBSERVATION_TABLE}
         WHERE workspace_id = $1
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING workspace_id`,
        [expectedWorkspaceId]
      );
      if (
        removedObservation.rows.length !== 1 ||
        removedObservation.rows[0]?.workspace_id !== expectedWorkspaceId
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }

      const removedReceipts = await transactionClient.query(
        `DELETE FROM ${EVALUATION_RECEIPT_TABLE}
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id`,
        [expectedWorkspaceId, participantActorId]
      );
      const removedReportBack = await transactionClient.query(
        `DELETE FROM ${REPORT_BACK_TABLE}
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id`,
        [expectedWorkspaceId, participantActorId]
      );
      const removedOnboarding = await transactionClient.query(
        `DELETE FROM caseproof_synthetic_trial_onboarding_progress
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id`,
        [expectedWorkspaceId, participantActorId]
      );
      const removedProductionHoldChoices = this.options.productionHoldChoiceEnabled
        ? await transactionClient.query(
            `DELETE FROM ${PRODUCTION_HOLD_CHOICE_TABLE}
             WHERE workspace_id = $1
               AND user_id = $2
               AND account_kind = 'demo'
               AND synthetic = TRUE
             RETURNING user_id, summary_id`,
            [expectedWorkspaceId, participantActorId]
          )
        : null;
      const removedMissingInformationResolutions = this.options.missingInformationResolutionEnabled
        ? await transactionClient.query(
            `DELETE FROM ${MISSING_INFORMATION_RESOLUTION_TABLE}
             WHERE workspace_id = $1
               AND user_id = $2
               AND account_kind = 'demo'
               AND synthetic = TRUE
             RETURNING user_id, summary_id`,
            [expectedWorkspaceId, participantActorId]
          )
        : null;
      const removedReviewProgress = await transactionClient.query(
        `DELETE FROM ${REVIEW_PROGRESS_TABLE}
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id, summary_id`,
        [expectedWorkspaceId, participantActorId]
      );
      const removedHandoffRehearsals = await transactionClient.query(
        `DELETE FROM ${HANDOFF_REHEARSAL_TABLE}
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING user_id, summary_id, lab_directory_entry_id`,
        [expectedWorkspaceId, participantActorId]
      );
      const participantIds = new Set([participantActorId]);
      if (
        !matchesWorkspaceScopedUserRows(removedReceipts.rows, participantIds) ||
        !matchesWorkspaceScopedUserRows(removedReportBack.rows, participantIds) ||
        !matchesWorkspaceScopedUserRows(removedOnboarding.rows, participantIds) ||
        (removedProductionHoldChoices !== null &&
          (removedProductionHoldChoices.rows.length !== 1 ||
            !matchesWorkspaceScopedReviewRows(
              removedProductionHoldChoices.rows,
              participantIds
            ))) ||
        (removedMissingInformationResolutions !== null &&
          (removedMissingInformationResolutions.rows.length !== 1 ||
            !matchesWorkspaceScopedReviewRows(
              removedMissingInformationResolutions.rows,
              participantIds
            ))) ||
        !matchesWorkspaceScopedReviewRows(removedReviewProgress.rows, participantIds) ||
        !matchesWorkspaceScopedHandoffRows(removedHandoffRehearsals.rows, participantIds)
      ) {
        return rollbackTransaction(followUpRetestPrepareResult("ambiguous"));
      }

      return commitTransaction(
        followUpRetestPrepareResult("prepared", inserted.followUpRetest)
      );
    }, followUpRetestPrepareResult("unavailable"));
  }
}

type HandoffRehearsalScopeResult =
  | {
      status: "ready";
      workspaceId: string;
      summaries: readonly CaseProofSyntheticTrialCaseSummary[];
      labDirectoryEntryId: string;
    }
  | { status: "not_found" | "ambiguous" | "unavailable" };

type MissingInformationResolutionScopeResult =
  | {
      status: "ready";
      workspaceId: string;
      summary: CaseProofSyntheticTrialCaseSummary;
      reviewProgress: CaseProofSyntheticTrialReviewProgress;
    }
  | { status: "not_found" | "ambiguous" };

async function loadParticipantMissingInformationResolutionScope(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  actorId: string,
  forUpdate: boolean
): Promise<MissingInformationResolutionScopeResult> {
  const candidates = await client.query(activeDemoWorkspaceCandidatesSql(forUpdate), [actorId]);
  const access = actorWorkspaceAccessFromRows(candidates.rows, actorId, ["operator"], true);
  if (access.kind === "none" || access.kind === "role_mismatch") {
    return Object.freeze({ status: "not_found" });
  }
  if (access.kind !== "ready") {
    return Object.freeze({ status: "ambiguous" });
  }
  const workspaceId = access.workspace.workspaceId;

  const membershipSet = mapWorkspaceResetMembershipRows(
    (await client.query(workspaceActiveSyntheticMembershipsSql(forUpdate), [workspaceId])).rows,
    workspaceId
  );
  if (membershipSet === null) {
    return Object.freeze({ status: "ambiguous" });
  }
  const memberships = [...membershipSet.byId.values()];
  const owners = memberships.filter((membership) => membership.role === "owner");
  const operators = memberships.filter((membership) => membership.role === "operator");
  if (
    owners.length !== 1 ||
    operators.length !== 1 ||
    operators[0]?.userId !== actorId
  ) {
    return Object.freeze({ status: "ambiguous" });
  }

  const invitationRows = (
    await client.query(ownerInvitationSelectSql(forUpdate), [workspaceId])
  ).rows;
  const currentInvitation = mapOwnerInvitationRows(invitationRows, workspaceId);
  if (
    currentInvitation === null ||
    currentInvitation === "ambiguous" ||
    currentInvitation.status !== "accepted" ||
    invitationRows[0]?.created_by_user_id !== owners[0]?.userId ||
    invitationRows[0]?.accepted_by_user_id !== actorId
  ) {
    return Object.freeze({ status: "ambiguous" });
  }

  const summaries = mapCaseSummaryRows(
    (await client.query(caseSummarySelectSql(), [workspaceId])).rows,
    workspaceId
  );
  if (summaries === null) {
    return Object.freeze({ status: "ambiguous" });
  }
  const missingSummaries = summaries.filter(
    (summary) => summary.readinessStatus === "missing_information"
  );
  const summary = missingSummaries[0];
  if (missingSummaries.length !== 1 || !summary) {
    return Object.freeze({ status: "ambiguous" });
  }

  const reviewProgress = mapSingleReviewProgressRows(
    (
      await client.query(reviewProgressSelectSql(), [workspaceId, actorId, summary.summaryId])
    ).rows,
    workspaceId,
    actorId,
    summary.summaryId
  );
  if (reviewProgress === null) {
    return Object.freeze({ status: "ambiguous" });
  }
  return Object.freeze({ status: "ready", workspaceId, summary, reviewProgress });
}

function reviewProgressSupportsMissingInformationResolution(
  progress: CaseProofSyntheticTrialReviewProgress
): boolean {
  return CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.slice(0, 3).every(
    (checkpointId, index) => progress.completedCheckpointIds[index] === checkpointId
  );
}

async function loadHandoffRehearsalScope(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  actorId: string,
  forUpdate = false
): Promise<HandoffRehearsalScopeResult> {
  const candidates = await client.query(activeDemoWorkspaceCandidatesSql(forUpdate), [actorId]);
  const lookup = lookupForActorFromRows(candidates.rows, actorId);
  if (lookup.status !== "ready") {
    return Object.freeze({ status: lookup.status });
  }

  const summaries = mapCaseSummaryRows(
    (await client.query(caseSummarySelectSql(), [lookup.workspace.workspaceId])).rows,
    lookup.workspace.workspaceId
  );
  if (summaries === null) {
    return Object.freeze({ status: "ambiguous" });
  }

  const labRows = await client.query(syntheticLabRouteSelectSql(), [lookup.workspace.workspaceId]);
  if (!isExactActiveSyntheticLabRoute(labRows.rows, lookup.workspace.workspaceId)) {
    return Object.freeze({ status: "ambiguous" });
  }
  const labDirectoryEntryId = labRows.rows[0]?.id;
  if (typeof labDirectoryEntryId !== "string" || !UUID_PATTERN.test(labDirectoryEntryId)) {
    return Object.freeze({ status: "ambiguous" });
  }

  return Object.freeze({
    status: "ready",
    workspaceId: lookup.workspace.workspaceId,
    summaries,
    labDirectoryEntryId
  });
}

async function ensureCaseSummaries(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  workspaceId: string
): Promise<boolean> {
  const existing = await client.query(caseSummarySelectSql(), [workspaceId]);
  if (existing.rows.length === 0) {
    return insertCaseSummaries(client, workspaceId);
  }
  return mapCaseSummaryRows(existing.rows, workspaceId) !== null;
}

async function insertCaseSummaries(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  workspaceId: string
): Promise<boolean> {
  const inserted: QueryRow[] = [];
  for (const fixture of CASE_SUMMARY_FIXTURES) {
    const result = await client.query(caseSummaryInsertSql(), [
      workspaceId,
      randomUUID(),
      fixture.displayOrder,
      fixture.summaryLabel,
      fixture.caseType,
      fixture.workflowStatus,
      fixture.priority,
      fixture.readinessStatus
    ]);
    inserted.push(...result.rows);
  }
  return mapCaseSummaryRows(inserted, workspaceId) !== null;
}

function caseSummarySelectSql(): string {
  return `SELECT ${CASE_SUMMARY_COLUMNS}
          FROM caseproof_synthetic_trial_case_summaries
          WHERE workspace_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY display_order ASC, summary_id ASC`;
}

function caseSummaryInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_case_summaries (
            workspace_id,
            account_kind,
            synthetic,
            summary_id,
            display_order,
            summary_label,
            case_type,
            workflow_status,
            priority,
            readiness_status,
            summary_status,
            created_at,
            updated_at,
            deleted_at
          ) VALUES (
            $1, 'demo', TRUE, $2, $3, $4, $5, $6, $7, $8, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
          )
          RETURNING ${CASE_SUMMARY_COLUMNS}`;
}

function caseSummaryActorScopeSql(): string {
  return `WITH candidate_memberships AS (
            SELECT membership.id AS membership_id,
                   account.id AS workspace_id
            FROM caseproof_account_memberships membership
            INNER JOIN caseproof_accounts account
              ON membership.account_id = account.id
             AND membership.account_kind = account.kind
             AND membership.synthetic = account.synthetic
            WHERE membership.user_id = $1
              AND membership.account_kind = 'demo'
              AND membership.synthetic = TRUE
              AND membership.role IN ('owner', 'operator')
              AND membership.status = 'active'
              AND membership.deleted_at IS NULL
              AND account.kind = 'demo'
              AND account.environment = 'demo'
              AND account.synthetic = TRUE
              AND account.status = 'active'
              AND account.deleted_at IS NULL
          ), actor_scope AS (
            SELECT COUNT(DISTINCT workspace_id)::integer AS workspace_count,
                   COUNT(*)::integer AS membership_count,
                   MIN(workspace_id::text)::uuid AS workspace_id
            FROM candidate_memberships
          )
          SELECT actor_scope.workspace_count,
                 actor_scope.membership_count,
                 actor_scope.workspace_id AS scoped_workspace_id,
                 summary.workspace_id,
                 summary.account_kind,
                 summary.synthetic,
                 summary.summary_id,
                 summary.display_order,
                 summary.summary_label,
                 summary.case_type,
                 summary.workflow_status,
                 summary.priority,
                 summary.readiness_status,
                 summary.summary_status,
                 summary.created_at,
                 summary.updated_at,
                 summary.deleted_at
          FROM actor_scope
          LEFT JOIN caseproof_synthetic_trial_case_summaries summary
            ON summary.workspace_id = actor_scope.workspace_id
           AND summary.account_kind = 'demo'
           AND summary.synthetic = TRUE
           AND summary.summary_status = 'active'
           AND summary.deleted_at IS NULL
          ORDER BY summary.display_order ASC NULLS LAST, summary.summary_id ASC NULLS LAST`;
}

function syntheticLabRouteActorScopeSql(): string {
  return `WITH actor_membership_rows AS (
            SELECT ${ACTIVE_DEMO_MEMBERSHIP_ACCOUNT_COLUMNS}
            FROM caseproof_account_memberships membership
            LEFT JOIN caseproof_accounts account
              ON membership.account_id = account.id
            WHERE membership.user_id = $1
              AND membership.status = 'active'
              AND membership.deleted_at IS NULL
          ), actor_scope AS (
            SELECT COUNT(*)::integer AS membership_count,
                   COUNT(DISTINCT membership_account_id)::integer AS workspace_count
            FROM actor_membership_rows
          ), scoped_membership AS (
            SELECT actor_membership_rows.*
            FROM actor_membership_rows
            CROSS JOIN actor_scope
            WHERE actor_scope.membership_count = 1
              AND actor_scope.workspace_count = 1
          )
          SELECT actor_scope.workspace_count,
                 actor_scope.membership_count,
                 scoped_membership.membership_id,
                 scoped_membership.membership_account_id,
                 scoped_membership.membership_account_kind,
                 scoped_membership.membership_synthetic,
                 scoped_membership.membership_user_id,
                 scoped_membership.membership_role,
                 scoped_membership.membership_status,
                 scoped_membership.membership_created_at,
                 scoped_membership.membership_updated_at,
                 scoped_membership.membership_deleted_at,
                 scoped_membership.account_id,
                 scoped_membership.account_kind,
                 scoped_membership.account_display_name,
                 scoped_membership.account_environment,
                 scoped_membership.account_synthetic,
                 scoped_membership.account_status,
                 scoped_membership.account_created_at,
                 scoped_membership.account_updated_at,
                 scoped_membership.account_deleted_at,
                 summary.workspace_id AS summary_workspace_id,
                 summary.account_kind AS summary_account_kind,
                 summary.synthetic AS summary_synthetic,
                 summary.summary_id,
                 summary.display_order,
                 summary.summary_label,
                 summary.case_type,
                 summary.workflow_status,
                 summary.priority,
                 summary.readiness_status,
                 summary.summary_status,
                 summary.created_at AS summary_created_at,
                 summary.updated_at AS summary_updated_at,
                 summary.deleted_at AS summary_deleted_at,
                 lab.id AS lab_id,
                 lab.created_by_account_id AS lab_created_by_account_id,
                 lab.entry_kind AS lab_entry_kind,
                 lab.display_name AS lab_display_name,
                 lab.connection_status AS lab_connection_status,
                 lab.caseproof_verification_status AS lab_caseproof_verification_status,
                 lab.owning_account_id AS lab_owning_account_id,
                 lab.linked_caseproof_account_id AS lab_linked_caseproof_account_id,
                 lab.synthetic AS lab_synthetic,
                 lab.created_at AS lab_created_at,
                 lab.updated_at AS lab_updated_at,
                 lab.deleted_at AS lab_deleted_at
          FROM actor_scope
          LEFT JOIN scoped_membership ON TRUE
          LEFT JOIN caseproof_synthetic_trial_case_summaries summary
            ON summary.workspace_id = scoped_membership.membership_account_id
           AND summary.summary_status = 'active'
           AND summary.deleted_at IS NULL
          LEFT JOIN caseproof_lab_directory_entries lab
            ON lab.created_by_account_id = scoped_membership.membership_account_id
           AND lab.connection_status = 'active'
           AND lab.deleted_at IS NULL
          ORDER BY summary.display_order ASC NULLS LAST,
                   summary.summary_id ASC NULLS LAST,
                   lab.id ASC NULLS LAST`;
}

function activeDemoWorkspaceCandidatesSql(forUpdate = false): string {
  return `SELECT ${ACTIVE_DEMO_MEMBERSHIP_ACCOUNT_COLUMNS}
          FROM caseproof_account_memberships membership
          ${forUpdate ? "JOIN" : "LEFT JOIN"} caseproof_accounts account
            ON membership.account_id = account.id
          WHERE membership.user_id = $1
            AND membership.account_kind = 'demo'
            AND membership.status = 'active'
            AND membership.deleted_at IS NULL
          ORDER BY membership.account_id ASC, membership.id ASC${
            forUpdate ? " FOR UPDATE OF membership, account" : ""
          }`;
}

function syntheticLabRouteSelectSql(): string {
  return `SELECT id,
                 created_by_account_id,
                 entry_kind,
                 display_name,
                 connection_status,
                 caseproof_verification_status,
                 owning_account_id,
                 linked_caseproof_account_id,
                 synthetic,
                 created_at,
                 updated_at,
                 deleted_at
          FROM caseproof_lab_directory_entries
          WHERE created_by_account_id = $1
          ORDER BY id ASC`;
}

function syntheticLabRouteInsertSql(): string {
  return `INSERT INTO caseproof_lab_directory_entries (
            id,
            created_by_account_id,
            entry_kind,
            display_name,
            connection_status,
            caseproof_verification_status,
            owning_account_id,
            linked_caseproof_account_id,
            synthetic,
            created_at,
            updated_at,
            deleted_at
          ) VALUES (
            $1, $2, 'unmanaged_lab', '${SYNTHETIC_LAB_DISPLAY_NAME}', 'active',
            'not_applicable', NULL, NULL, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
          )
          RETURNING id,
                    created_by_account_id,
                    entry_kind,
                    display_name,
                    connection_status,
                    caseproof_verification_status,
                    owning_account_id,
                    linked_caseproof_account_id,
                    synthetic,
                    created_at,
                    updated_at,
                    deleted_at`;
}

function syntheticLabRouteRetireSql(): string {
  return `UPDATE caseproof_lab_directory_entries
          SET connection_status = 'inactive',
              updated_at = CURRENT_TIMESTAMP,
              deleted_at = CURRENT_TIMESTAMP
          WHERE created_by_account_id = $1
            AND entry_kind = 'unmanaged_lab'
            AND display_name = '${SYNTHETIC_LAB_DISPLAY_NAME}'
            AND connection_status = 'active'
            AND caseproof_verification_status = 'not_applicable'
            AND owning_account_id IS NULL
            AND linked_caseproof_account_id IS NULL
            AND synthetic = TRUE
            AND deleted_at IS NULL
          RETURNING id, connection_status, deleted_at`;
}

async function ensureSyntheticLabRoute(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  workspaceId: string
): Promise<boolean> {
  const existing = await client.query(syntheticLabRouteSelectSql(), [workspaceId]);
  if (existing.rows.length === 0) {
    const inserted = await client.query(syntheticLabRouteInsertSql(), [randomUUID(), workspaceId]);
    return isExactActiveSyntheticLabRoute(inserted.rows, workspaceId);
  }
  return isExactActiveSyntheticLabRoute(existing.rows, workspaceId);
}

function isExactActiveSyntheticLabRoute(rows: QueryRow[], workspaceId: string): boolean {
  if (rows.length !== 1) return false;
  const row = rows[0];
  return (
    UUID_PATTERN.test(String(row.id ?? "")) &&
    row.created_by_account_id === workspaceId &&
    row.entry_kind === "unmanaged_lab" &&
    row.display_name === SYNTHETIC_LAB_DISPLAY_NAME &&
    row.connection_status === "active" &&
    row.caseproof_verification_status === "not_applicable" &&
    row.owning_account_id === null &&
    row.linked_caseproof_account_id === null &&
    row.synthetic === true &&
    row.deleted_at === null &&
    isValidTimestamp(row.created_at) &&
    isValidTimestamp(row.updated_at)
  );
}

function isRetiredSyntheticLabRoute(rows: QueryRow[], expectedId: unknown): boolean {
  return (
    rows.length === 1 &&
    rows[0]?.id === expectedId &&
    rows[0]?.connection_status === "inactive" &&
    isValidTimestamp(rows[0]?.deleted_at)
  );
}

function isValidTimestamp(value: unknown): boolean {
  return (value instanceof Date && !Number.isNaN(value.getTime())) ||
    (typeof value === "string" && !Number.isNaN(Date.parse(value)));
}

function onboardingProgressSelectSql(): string {
  return `SELECT ${ONBOARDING_PROGRESS_COLUMNS}
          FROM caseproof_synthetic_trial_onboarding_progress
          WHERE workspace_id = $1
            AND user_id = $2
          ORDER BY workspace_id ASC, user_id ASC`;
}

function onboardingProgressInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_onboarding_progress (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            schema_version,
            revision,
            review_demo_workflow,
            inspect_packet_readiness,
            review_closed_actions,
            identify_next_safe_action,
            created_at,
            updated_at
          ) VALUES (
            $1, 'demo', TRUE, $2, 1, 1, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          )
          RETURNING ${ONBOARDING_PROGRESS_COLUMNS}`;
}

function onboardingProgressUpdateSql(): string {
  return `UPDATE caseproof_synthetic_trial_onboarding_progress
          SET revision = revision + 1,
              review_demo_workflow = $4,
              inspect_packet_readiness = $5,
              review_closed_actions = $6,
              identify_next_safe_action = $7,
              updated_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND revision = $3
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
          RETURNING ${ONBOARDING_PROGRESS_COLUMNS}`;
}

function reviewProgressActorScopeSql(): string {
  return `WITH candidate_memberships AS (
            SELECT membership.id AS membership_id,
                   account.id AS workspace_id
            FROM caseproof_account_memberships membership
            INNER JOIN caseproof_accounts account
              ON membership.account_id = account.id
             AND membership.account_kind = account.kind
             AND membership.synthetic = account.synthetic
            WHERE membership.user_id = $1
              AND membership.account_kind = 'demo'
              AND membership.synthetic = TRUE
              AND membership.role IN ('owner', 'operator')
              AND membership.status = 'active'
              AND membership.deleted_at IS NULL
              AND account.kind = 'demo'
              AND account.environment = 'demo'
              AND account.synthetic = TRUE
              AND account.status = 'active'
              AND account.deleted_at IS NULL
          ), actor_scope AS (
            SELECT COUNT(DISTINCT workspace_id)::integer AS workspace_count,
                   COUNT(*)::integer AS membership_count,
                   MIN(workspace_id::text)::uuid AS workspace_id
            FROM candidate_memberships
          )
          SELECT actor_scope.workspace_count,
                 actor_scope.membership_count,
                 actor_scope.workspace_id AS scoped_workspace_id,
                 summary.workspace_id AS summary_workspace_id,
                 summary.summary_id,
                 summary.display_order,
                 progress.workspace_id AS progress_workspace_id,
                 progress.account_kind AS progress_account_kind,
                 progress.synthetic AS progress_synthetic,
                 progress.user_id AS progress_user_id,
                 progress.schema_version AS progress_schema_version,
                 progress.revision AS progress_revision,
                 progress.intake_reviewed,
                 progress.evidence_reviewed,
                 progress.missing_information_reviewed,
                 progress.route_posture_reviewed,
                 progress.human_ownership_reviewed,
                 progress.created_at AS progress_created_at,
                 progress.updated_at AS progress_updated_at
          FROM actor_scope
          LEFT JOIN caseproof_synthetic_trial_case_summaries summary
            ON summary.workspace_id = actor_scope.workspace_id
           AND summary.account_kind = 'demo'
           AND summary.synthetic = TRUE
           AND summary.summary_status = 'active'
           AND summary.deleted_at IS NULL
          LEFT JOIN caseproof_synthetic_trial_review_progress progress
            ON progress.workspace_id = summary.workspace_id
           AND progress.summary_id = summary.summary_id
           AND progress.user_id = $1
           AND progress.account_kind = 'demo'
           AND progress.synthetic = TRUE
          ORDER BY summary.display_order ASC NULLS LAST, summary.summary_id ASC NULLS LAST`;
}

function reviewProgressSelectSql(): string {
  return `WITH active_summaries AS (
            SELECT workspace_id, summary_id, display_order
            FROM caseproof_synthetic_trial_case_summaries
            WHERE workspace_id = $1
              AND account_kind = 'demo'
              AND synthetic = TRUE
              AND summary_status = 'active'
              AND deleted_at IS NULL
          ), summary_contract AS (
            SELECT COUNT(*)::integer AS summary_count,
                   COUNT(DISTINCT display_order)::integer AS display_order_count,
                   MIN(display_order)::integer AS minimum_display_order,
                   MAX(display_order)::integer AS maximum_display_order
            FROM active_summaries
          )
          SELECT summary.workspace_id AS summary_workspace_id,
                 summary.summary_id,
                 summary.display_order,
                 summary_contract.summary_count,
                 summary_contract.display_order_count,
                 summary_contract.minimum_display_order,
                 summary_contract.maximum_display_order,
                 progress.workspace_id AS progress_workspace_id,
                 progress.account_kind AS progress_account_kind,
                 progress.synthetic AS progress_synthetic,
                 progress.user_id AS progress_user_id,
                 progress.schema_version AS progress_schema_version,
                 progress.revision AS progress_revision,
                 progress.intake_reviewed,
                 progress.evidence_reviewed,
                 progress.missing_information_reviewed,
                 progress.route_posture_reviewed,
                 progress.human_ownership_reviewed,
                 progress.created_at AS progress_created_at,
                 progress.updated_at AS progress_updated_at
          FROM active_summaries summary
          CROSS JOIN summary_contract
          LEFT JOIN caseproof_synthetic_trial_review_progress progress
            ON progress.workspace_id = summary.workspace_id
           AND progress.summary_id = summary.summary_id
           AND progress.user_id = $2
           AND progress.account_kind = 'demo'
           AND progress.synthetic = TRUE
          WHERE summary.summary_id = $3
          ORDER BY summary.display_order ASC, summary.summary_id ASC`;
}

function handoffRehearsalSelectSql(): string {
  return `SELECT ${HANDOFF_REHEARSAL_COLUMNS}
          FROM caseproof_synthetic_trial_handoff_rehearsals
          WHERE workspace_id = $1
            AND user_id = $2
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY summary_id ASC`;
}

function handoffRehearsalInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_handoff_rehearsals (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            summary_id,
            lab_directory_entry_id,
            schema_version,
            revision,
            state,
            follow_up_required,
            created_at,
            updated_at
          ) VALUES (
            $1, 'demo', TRUE, $2, $3, $4, 1, 1, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          )
          RETURNING ${HANDOFF_REHEARSAL_COLUMNS}`;
}

function handoffRehearsalUpdateSql(): string {
  return `UPDATE caseproof_synthetic_trial_handoff_rehearsals
          SET revision = revision + 1,
              state = $6,
              follow_up_required = $7,
              updated_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND summary_id = $3
            AND lab_directory_entry_id = $4
            AND revision = $5
            AND state = 'rehearsal_prepared'
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
          RETURNING ${HANDOFF_REHEARSAL_COLUMNS}`;
}

function handoffRehearsalEventInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_handoff_rehearsal_events (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            summary_id,
            lab_directory_entry_id,
            from_state,
             to_state,
             follow_up_required,
             attempt,
             revision,
             created_at
          ) SELECT
            $1, 'demo', TRUE, $2, $3, $4, $5, $6, $7,
            CASE WHEN EXISTS (
              SELECT 1
              FROM ${FOLLOW_UP_RETEST_TABLE} retest
              WHERE retest.workspace_id = $1
                AND retest.account_kind = 'demo'
                AND retest.synthetic = TRUE
                AND retest.attempt = 2
                AND retest.attempt_limit = 2
                AND retest.completed_at IS NULL
            ) THEN 2 ELSE 1 END,
            $8, CURRENT_TIMESTAMP
          RETURNING workspace_id,
                    account_kind,
                    synthetic,
                    user_id,
                    summary_id,
                    lab_directory_entry_id,
                    from_state,
                    to_state,
                    follow_up_required,
                    attempt,
                    revision,
                    created_at`;
}

function handoffRehearsalTablePresenceSql(): string {
  return `SELECT to_regclass('public.${HANDOFF_REHEARSAL_TABLE}') IS NOT NULL AS table_exists`;
}

function reviewProgressTablePresenceSql(): string {
  return `SELECT to_regclass('public.${REVIEW_PROGRESS_TABLE}') IS NOT NULL AS table_exists`;
}

function missingInformationResolutionTablePresenceSql(): string {
  return `SELECT to_regclass('public.${MISSING_INFORMATION_RESOLUTION_TABLE}') IS NOT NULL AS table_exists`;
}

function productionHoldChoiceTablePresenceSql(): string {
  return `SELECT to_regclass('public.${PRODUCTION_HOLD_CHOICE_TABLE}') IS NOT NULL AS table_exists`;
}

function invitationTablePresenceSql(): string {
  return `SELECT to_regclass('public.${INVITATION_TABLE}') IS NOT NULL AS table_exists`;
}

function reportBackTablePresenceSql(): string {
  return `SELECT to_regclass('public.${REPORT_BACK_TABLE}') IS NOT NULL AS table_exists`;
}

function evaluationReceiptTablePresenceSql(): string {
  return `SELECT to_regclass('public.${EVALUATION_RECEIPT_TABLE}') IS NOT NULL AS table_exists`;
}

function ownerInvitationSelectSql(forUpdate = false): string {
  return `SELECT ${INVITATION_COLUMNS}
          FROM caseproof_synthetic_trial_invitations
          WHERE workspace_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND invitation_status <> 'revoked'
          ORDER BY created_at DESC, id DESC${forUpdate ? " FOR UPDATE" : ""}`;
}

function invitationInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_invitations (
            id,
            workspace_id,
            account_kind,
            synthetic,
            claim_code_sha256,
            invitation_status,
            participant_role,
            delivery,
            public_link,
            created_by_user_id,
            accepted_by_user_id,
            created_at,
            updated_at,
            accepted_at
          ) VALUES (
            $1, $2, 'demo', TRUE, $3, 'pending', 'operator', 'manual_code_only', 'disabled', $4, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
          )
          RETURNING ${INVITATION_COLUMNS}`;
}

function pendingInvitationClaimLookupSql(): string {
  return `SELECT invitation.id AS invitation_id,
                 invitation.workspace_id AS invitation_workspace_id,
                 invitation.account_kind AS invitation_account_kind,
                 invitation.synthetic AS invitation_synthetic,
                 invitation.claim_code_sha256 AS invitation_claim_code_sha256,
                 invitation.invitation_status AS invitation_status,
                 invitation.participant_role AS invitation_participant_role,
                 invitation.delivery AS invitation_delivery,
                 invitation.public_link AS invitation_public_link,
                 invitation.created_by_user_id AS invitation_created_by_user_id,
                 invitation.accepted_by_user_id AS invitation_accepted_by_user_id,
                 invitation.created_at AS invitation_created_at,
                 invitation.updated_at AS invitation_updated_at,
                 invitation.accepted_at AS invitation_accepted_at,
                 account.id AS account_id,
                 account.kind AS account_kind,
                 account.environment AS account_environment,
                 account.synthetic AS account_synthetic,
                 account.status AS account_status,
                 account.created_at AS account_created_at,
                 account.updated_at AS account_updated_at,
                 account.deleted_at AS account_deleted_at,
                 membership.id AS membership_id,
                 membership.account_id AS membership_account_id,
                 membership.account_kind AS membership_account_kind,
                 membership.synthetic AS membership_synthetic,
                 membership.user_id AS membership_user_id,
                 membership.role AS membership_role,
                 membership.status AS membership_status,
                 membership.created_at AS membership_created_at,
                 membership.updated_at AS membership_updated_at,
                 membership.deleted_at AS membership_deleted_at
          FROM caseproof_synthetic_trial_invitations invitation
          INNER JOIN caseproof_accounts account
            ON invitation.workspace_id = account.id
           AND invitation.account_kind = account.kind
           AND invitation.synthetic = account.synthetic
          INNER JOIN caseproof_account_memberships membership
            ON membership.account_id = invitation.workspace_id
           AND membership.account_kind = invitation.account_kind
           AND membership.synthetic = invitation.synthetic
          WHERE invitation.claim_code_sha256 = $1
            AND invitation.account_kind = 'demo'
            AND invitation.synthetic = TRUE
            AND invitation.invitation_status = 'pending'
            AND invitation.created_at > CURRENT_TIMESTAMP - INTERVAL '${CASEPROOF_SYNTHETIC_TRIAL_INVITATION_CLAIM_TTL_DAYS} days'
            AND invitation.participant_role = 'operator'
            AND invitation.delivery = 'manual_code_only'
            AND invitation.public_link = 'disabled'
            AND invitation.accepted_by_user_id IS NULL
            AND invitation.accepted_at IS NULL
            AND account.kind = 'demo'
            AND account.environment = 'demo'
            AND account.synthetic = TRUE
            AND account.status = 'active'
            AND account.deleted_at IS NULL
            AND membership.role = 'owner'
            AND membership.status = 'active'
            AND membership.deleted_at IS NULL
          ORDER BY invitation.id ASC, membership.id ASC
          FOR UPDATE OF account`;
}

function invitationConflictByHashSql(): string {
  return `SELECT invitation_status
          FROM caseproof_synthetic_trial_invitations
          WHERE claim_code_sha256 = $1
          ORDER BY created_at DESC, id DESC`;
}

function workspaceActiveSyntheticMembershipsSql(forUpdate = false): string {
  return `SELECT id, user_id, role
          FROM caseproof_account_memberships
          WHERE account_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND status = 'active'
            AND deleted_at IS NULL
          ORDER BY role ASC, id ASC${forUpdate ? " FOR UPDATE" : ""}`;
}

function reportBackPrerequisitesSql(handoffRehearsalEnabled: boolean): string {
  const handoffCtes = handoffRehearsalEnabled
    ? `, active_lab_rows AS (
            SELECT id,
                   (
                     entry_kind = 'unmanaged_lab'
                     AND display_name = '${SYNTHETIC_LAB_DISPLAY_NAME}'
                     AND caseproof_verification_status = 'not_applicable'
                     AND owning_account_id IS NULL
                     AND linked_caseproof_account_id IS NULL
                     AND synthetic = TRUE
                   ) AS exact_manual_route
            FROM caseproof_lab_directory_entries
            WHERE created_by_account_id = $1
              AND connection_status = 'active'
              AND deleted_at IS NULL
          ), actor_handoff AS (
            SELECT summary_id,
                   lab_directory_entry_id,
                   state,
                   revision
            FROM caseproof_synthetic_trial_handoff_rehearsals
            WHERE workspace_id = $1
              AND user_id = $2
              AND account_kind = 'demo'
              AND synthetic = TRUE
              AND schema_version = 1
          ), handoff AS (
            SELECT rehearsal.summary_id,
                   rehearsal.lab_directory_entry_id,
                   rehearsal.state,
                   rehearsal.revision
            FROM actor_handoff rehearsal
             INNER JOIN active_summaries summary
               ON summary.summary_id = rehearsal.summary_id
             INNER JOIN active_lab_rows lab
               ON lab.id = rehearsal.lab_directory_entry_id
              AND lab.exact_manual_route = TRUE
           )`
    : "";
  const handoffProjection = handoffRehearsalEnabled
    ? `,
                 (SELECT COUNT(*)::integer FROM active_lab_rows) AS handoff_lab_count,
                 COALESCE((SELECT bool_and(exact_manual_route) FROM active_lab_rows), FALSE) AS handoff_lab_exact,
                 (SELECT COUNT(*)::integer FROM actor_handoff) AS actor_handoff_count,
                 (SELECT COUNT(DISTINCT summary_id)::integer FROM actor_handoff) AS actor_handoff_summary_count,
                 (SELECT COUNT(*)::integer FROM handoff) AS handoff_count,
                 (SELECT COUNT(DISTINCT summary_id)::integer FROM handoff) AS handoff_summary_count,
                 (SELECT COUNT(DISTINCT lab_directory_entry_id)::integer FROM handoff) AS handoff_bound_lab_count,
                 COALESCE((SELECT bool_and(state = 'rehearsal_recorded' AND revision = 2) FROM handoff), FALSE) AS handoff_recorded`
    : "";
  return `WITH active_summaries AS (
            SELECT summary_id, display_order
            FROM caseproof_synthetic_trial_case_summaries
            WHERE workspace_id = $1
              AND account_kind = 'demo'
              AND synthetic = TRUE
              AND summary_status = 'active'
              AND deleted_at IS NULL
          ), onboarding AS (
            SELECT review_demo_workflow,
                   inspect_packet_readiness,
                   review_closed_actions,
                   identify_next_safe_action
            FROM caseproof_synthetic_trial_onboarding_progress
            WHERE workspace_id = $1
              AND user_id = $2
              AND account_kind = 'demo'
              AND synthetic = TRUE
              AND schema_version = 1
          ), review AS (
            SELECT progress.summary_id,
                   progress.intake_reviewed,
                   progress.evidence_reviewed,
                   progress.missing_information_reviewed,
                   progress.route_posture_reviewed,
                   progress.human_ownership_reviewed
            FROM caseproof_synthetic_trial_review_progress progress
            INNER JOIN active_summaries summary
              ON summary.summary_id = progress.summary_id
            WHERE progress.workspace_id = $1
              AND progress.user_id = $2
              AND progress.account_kind = 'demo'
              AND progress.synthetic = TRUE
              AND progress.schema_version = 1
          )${handoffCtes}
          SELECT (SELECT COUNT(*)::integer FROM active_summaries) AS summary_count,
                 (SELECT COUNT(DISTINCT display_order)::integer FROM active_summaries) AS summary_order_count,
                 (SELECT MIN(display_order)::integer FROM active_summaries) AS minimum_display_order,
                 (SELECT MAX(display_order)::integer FROM active_summaries) AS maximum_display_order,
                 (SELECT COUNT(*)::integer FROM onboarding) AS onboarding_count,
                 COALESCE((SELECT bool_and(review_demo_workflow AND inspect_packet_readiness AND review_closed_actions AND identify_next_safe_action) FROM onboarding), FALSE) AS onboarding_complete,
                 (SELECT COUNT(*)::integer FROM review) AS review_count,
                 (SELECT COUNT(DISTINCT summary_id)::integer FROM review) AS review_summary_count,
                 COALESCE((SELECT bool_and(intake_reviewed AND evidence_reviewed AND missing_information_reviewed AND route_posture_reviewed AND human_ownership_reviewed) FROM review), FALSE) AS review_complete${handoffProjection}`;
}

function reportBackSelectSql(): string {
  return `SELECT ${REPORT_BACK_COLUMNS}
          FROM caseproof_synthetic_trial_report_back
          WHERE workspace_id = $1
            AND user_id = $2
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY workspace_id ASC, user_id ASC`;
}

function participantReportBackSelectSql(
  includeEvaluationReceipt: boolean,
  includeObservation = false
): string {
  if (!includeEvaluationReceipt) {
    return reportBackSelectSql();
  }
  const reportBackColumns = REPORT_BACK_COLUMN_NAMES
    .map((column) => `report_back.${column}`)
    .join(", ");
  const receiptColumns = EVALUATION_RECEIPT_COLUMN_NAMES
    .map((column) => `evaluation_receipt.${column} AS evaluation_receipt_${column}`)
    .join(", ");
  const observationColumns = includeObservation
    ? `, ${OBSERVATION_COLUMN_NAMES.map(
        (column) => `observation.${column} AS observation_${column}`
      ).join(", ")}`
    : "";
  const observationJoin = includeObservation
    ? `LEFT JOIN caseproof_synthetic_trial_observations observation
            ON observation.workspace_id = report_back.workspace_id`
    : "";
  return `SELECT ${reportBackColumns}, ${receiptColumns}${observationColumns}
          FROM caseproof_synthetic_trial_report_back report_back
          LEFT JOIN caseproof_synthetic_trial_evaluation_receipts evaluation_receipt
            ON evaluation_receipt.workspace_id = report_back.workspace_id
           AND evaluation_receipt.user_id = report_back.user_id
          ${observationJoin}
          WHERE report_back.workspace_id = $1
            AND report_back.user_id = $2
            AND report_back.account_kind = 'demo'
            AND report_back.synthetic = TRUE
          ORDER BY report_back.workspace_id ASC, report_back.user_id ASC`;
}

function reportBackInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_report_back (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            schema_version,
            revision,
            workflow_clarity,
            packet_evidence_clarity,
            missing_information_clarity,
            route_owner_clarity,
            trial_readout_clarity,
            created_at,
            updated_at
          ) VALUES (
            $1, 'demo', TRUE, $2, 1, 1, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          )
          RETURNING ${REPORT_BACK_COLUMNS}`;
}

function reportBackUpdateSql(): string {
  return `UPDATE caseproof_synthetic_trial_report_back
          SET revision = revision + 1,
              workflow_clarity = $4,
              packet_evidence_clarity = $5,
              missing_information_clarity = $6,
              route_owner_clarity = $7,
              trial_readout_clarity = $8,
              updated_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND revision = $3
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
          RETURNING ${REPORT_BACK_COLUMNS}`;
}

function evaluationReceiptSelectSql(): string {
  return `SELECT ${EVALUATION_RECEIPT_COLUMNS}
          FROM caseproof_synthetic_trial_evaluation_receipts
          WHERE workspace_id = $1
            AND user_id = $2
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY workspace_id ASC, user_id ASC`;
}

function evaluationReceiptInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_evaluation_receipts (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            schema_version,
            evaluation_version,
            status,
            source_report_back_revision,
            recorded_at
          ) VALUES (
            $1, 'demo', TRUE, $2, 1, 1, 'recorded', $3, CURRENT_TIMESTAMP
          )
          RETURNING ${EVALUATION_RECEIPT_COLUMNS}`;
}

function evaluationReceiptUpdateSql(): string {
  return `UPDATE caseproof_synthetic_trial_evaluation_receipts
          SET source_report_back_revision = $4,
              recorded_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND source_report_back_revision = $3
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
            AND evaluation_version = 1
            AND status = 'recorded'
          RETURNING ${EVALUATION_RECEIPT_COLUMNS}`;
}

function observationSelectSql(forUpdate = false): string {
  return `SELECT ${OBSERVATION_COLUMNS}
          FROM caseproof_synthetic_trial_observations
          WHERE workspace_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY workspace_id ASC${forUpdate ? " FOR UPDATE" : ""}`;
}

function observationInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_observations (
            workspace_id,
            account_kind,
            synthetic,
            schema_version,
            observation_version,
            status,
            source_report_back_revision,
            facilitated_session_context,
            trial_entry_friction,
            workspace_setup_friction,
            packet_review_friction,
            report_back_friction,
            readout_next_action_friction,
            participant_controlled_browser,
            visible_guidance_only,
            synthetic_data_only,
            observation_scope,
            independent_human_identity,
            outside_lab_validation,
            approval,
            production,
            phi,
            recorded_at
          ) VALUES (
            $1, 'demo', TRUE, 1, 2, 'recorded', $2, $3,
            $4, $5, $6, $7, $8, TRUE, TRUE, TRUE,
            'facilitated_internal_synthetic', 'not_proven', 'not_claimed',
            'not_granted', 'closed', 'excluded', CURRENT_TIMESTAMP
          )
          RETURNING ${OBSERVATION_COLUMNS}`;
}

function followUpRetestSelectSql(forUpdate = false): string {
  return `SELECT ${FOLLOW_UP_RETEST_COLUMNS}
          FROM ${FOLLOW_UP_RETEST_TABLE}
          WHERE workspace_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY workspace_id ASC${forUpdate ? " FOR UPDATE" : ""}`;
}

function followUpRetestInsertSql(): string {
  return `INSERT INTO ${FOLLOW_UP_RETEST_TABLE} (
            workspace_id,
            account_kind,
            synthetic,
            schema_version,
            retest_version,
            status,
            source_observation_version,
            source_report_back_revision,
            facilitated_session_context,
            trial_entry_focus,
            workspace_setup_focus,
            packet_review_focus,
            report_back_focus,
            readout_next_action_focus,
            attempt,
            attempt_limit,
            observation_scope,
            independent_human_identity,
            outside_lab_validation,
            approval,
            production,
            phi,
            prepared_at,
            completed_at
          ) VALUES (
            $1, 'demo', TRUE, 1, 1, 'prepared', $3, $2, $4,
            $5, $6, $7, $8, $9, 2, 2,
            'facilitated_internal_synthetic', 'not_proven', 'not_claimed',
            'not_granted', 'closed', 'excluded', CURRENT_TIMESTAMP, NULL
          )
          RETURNING ${FOLLOW_UP_RETEST_COLUMNS}`;
}

function followUpRetestCompleteSql(): string {
  return `UPDATE ${FOLLOW_UP_RETEST_TABLE}
          SET completed_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND completed_at IS NULL
          RETURNING workspace_id, completed_at`;
}

function reviewProgressInsertSql(): string {
  return `INSERT INTO caseproof_synthetic_trial_review_progress (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            summary_id,
            schema_version,
            revision,
            intake_reviewed,
            evidence_reviewed,
            missing_information_reviewed,
            route_posture_reviewed,
            human_ownership_reviewed,
            created_at,
            updated_at
          ) VALUES (
            $1, 'demo', TRUE, $2, $3, 1, 1, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          )
          RETURNING ${REVIEW_PROGRESS_COLUMNS}`;
}

function reviewProgressUpdateSql(): string {
  return `UPDATE caseproof_synthetic_trial_review_progress
          SET revision = revision + 1,
              intake_reviewed = $5,
              evidence_reviewed = $6,
              missing_information_reviewed = $7,
              route_posture_reviewed = $8,
              human_ownership_reviewed = $9,
              updated_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND summary_id = $3
            AND revision = $4
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
          RETURNING ${REVIEW_PROGRESS_COLUMNS}`;
}

function missingInformationResolutionSelectSql(): string {
  return `SELECT ${MISSING_INFORMATION_RESOLUTION_COLUMNS}
          FROM ${MISSING_INFORMATION_RESOLUTION_TABLE}
          WHERE workspace_id = $1
            AND user_id = $2
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY summary_id ASC`;
}

function missingInformationResolutionInsertSql(): string {
  return `INSERT INTO ${MISSING_INFORMATION_RESOLUTION_TABLE} (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            summary_id,
            schema_version,
            revision,
            resolution_state,
            source_review_revision,
            recorded_at
          ) VALUES ($1, 'demo', TRUE, $2, $3, 1, 1, 'recorded', $4, CURRENT_TIMESTAMP)
          ON CONFLICT (workspace_id, user_id, summary_id) DO NOTHING
          RETURNING ${MISSING_INFORMATION_RESOLUTION_COLUMNS}`;
}

function productionHoldChoiceSelectSql(): string {
  return `SELECT ${PRODUCTION_HOLD_CHOICE_COLUMNS}
          FROM ${PRODUCTION_HOLD_CHOICE_TABLE}
          WHERE workspace_id = $1
            AND user_id = $2
            AND account_kind = 'demo'
            AND synthetic = TRUE
          ORDER BY summary_id ASC`;
}

function productionHoldChoiceInsertSql(): string {
  return `INSERT INTO ${PRODUCTION_HOLD_CHOICE_TABLE} (
            workspace_id,
            account_kind,
            synthetic,
            user_id,
            summary_id,
            schema_version,
            revision,
            choice,
            source_review_revision,
            source_resolution_revision,
            recorded_at,
            updated_at
          ) VALUES ($1, 'demo', TRUE, $2, $3, 1, 1, $4, $5, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          ON CONFLICT (workspace_id, user_id, summary_id) DO NOTHING
          RETURNING ${PRODUCTION_HOLD_CHOICE_COLUMNS}`;
}

function productionHoldChoiceUpdateSql(): string {
  return `UPDATE ${PRODUCTION_HOLD_CHOICE_TABLE}
          SET choice = $5,
              revision = revision + 1,
              source_review_revision = $6,
              source_resolution_revision = 1,
              updated_at = CURRENT_TIMESTAMP
          WHERE workspace_id = $1
            AND user_id = $2
            AND summary_id = $3
            AND revision = $4
            AND account_kind = 'demo'
            AND synthetic = TRUE
            AND schema_version = 1
          RETURNING ${PRODUCTION_HOLD_CHOICE_COLUMNS}`;
}

function reviewProgressValues(
  workspaceId: string,
  actorId: string,
  summaryId: string,
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[]
): unknown[] {
  return [workspaceId, actorId, summaryId, ...reviewCheckpointColumns(completedCheckpointIds)];
}

function reviewProgressUpdateValues(
  workspaceId: string,
  actorId: string,
  summaryId: string,
  expectedRevision: number,
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[]
): unknown[] {
  return [
    workspaceId,
    actorId,
    summaryId,
    expectedRevision,
    ...reviewCheckpointColumns(completedCheckpointIds)
  ];
}

function reviewCheckpointColumns(
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[]
): [boolean, boolean, boolean, boolean, boolean] {
  const completed = new Set(completedCheckpointIds);
  return CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.map((checkpointId) =>
    completed.has(checkpointId)
  ) as [boolean, boolean, boolean, boolean, boolean];
}

function reportBackValues(
  workspaceId: string,
  actorId: string,
  choices: Readonly<{
    workflowClarity: CaseProofSyntheticTrialReportBackChoice;
    packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
    missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
    routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
    trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
  }>
): unknown[] {
  return [
    workspaceId,
    actorId,
    choices.workflowClarity,
    choices.packetEvidenceClarity,
    choices.missingInformationClarity,
    choices.routeOwnerClarity,
    choices.trialReadoutClarity
  ];
}

function reportBackUpdateValues(
  workspaceId: string,
  actorId: string,
  expectedRevision: number,
  choices: Readonly<{
    workflowClarity: CaseProofSyntheticTrialReportBackChoice;
    packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
    missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
    routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
    trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
  }>
): unknown[] {
  return [
    workspaceId,
    actorId,
    expectedRevision,
    choices.workflowClarity,
    choices.packetEvidenceClarity,
    choices.missingInformationClarity,
    choices.routeOwnerClarity,
    choices.trialReadoutClarity
  ];
}

function onboardingProgressValues(
  workspaceId: string,
  actorId: string,
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[]
): unknown[] {
  return [workspaceId, actorId, ...onboardingStepColumns(completedStepIds)];
}

function onboardingProgressUpdateValues(
  workspaceId: string,
  actorId: string,
  expectedRevision: number,
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[]
): unknown[] {
  return [workspaceId, actorId, expectedRevision, ...onboardingStepColumns(completedStepIds)];
}

function onboardingStepColumns(
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[]
): [boolean, boolean, boolean, boolean] {
  const completed = new Set(completedStepIds);
  return CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.map((stepId) => completed.has(stepId)) as [
    boolean,
    boolean,
    boolean,
    boolean
  ];
}

function mapOnboardingProgressRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string
): CaseProofSyntheticTrialOnboardingProgress | null {
  if (rows.length === 0) {
    return onboardingProgress(workspaceId, [], 0);
  }
  return rows.length === 1 ? mapOnboardingProgressRow(rows[0], workspaceId, actorId) : null;
}

function mapSavedOnboardingProgressRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  expectedRevision: number
): CaseProofSyntheticTrialOnboardingProgress | null {
  const progress = rows.length === 1 ? mapOnboardingProgressRow(rows[0], workspaceId, actorId) : null;
  return progress !== null && progress.revision === expectedRevision ? progress : null;
}

function mapOnboardingProgressRow(
  row: QueryRow,
  workspaceId: string,
  actorId: string
): CaseProofSyntheticTrialOnboardingProgress | null {
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.schema_version !== 1 ||
    !isStoredRevision(row.revision) ||
    typeof row.review_demo_workflow !== "boolean" ||
    typeof row.inspect_packet_readiness !== "boolean" ||
    typeof row.review_closed_actions !== "boolean" ||
    typeof row.identify_next_safe_action !== "boolean" ||
    !isTimestamp(row.created_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return null;
  }

  const completedStepIds = CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.filter((stepId) => {
    if (stepId === "review-demo-workflow") {
      return row.review_demo_workflow;
    }
    if (stepId === "inspect-packet-readiness") {
      return row.inspect_packet_readiness;
    }
    if (stepId === "review-closed-actions") {
      return row.review_closed_actions;
    }
    return row.identify_next_safe_action;
  });
  return onboardingProgress(workspaceId, completedStepIds, row.revision);
}

function canonicalCompletedStepIdsForSave(
  completedStepIds: readonly string[]
): readonly CaseProofSyntheticTrialOnboardingStepId[] | null {
  if (!Array.isArray(completedStepIds)) {
    return null;
  }
  const requested = new Set<string>();
  for (const stepId of completedStepIds) {
    if (
      typeof stepId !== "string" ||
      !CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.includes(
        stepId as CaseProofSyntheticTrialOnboardingStepId
      ) ||
      requested.has(stepId)
    ) {
      return null;
    }
    requested.add(stepId);
  }
  return Object.freeze(
    CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.filter((stepId) => requested.has(stepId))
  );
}

function onboardingProgress(
  workspaceId: string,
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[],
  revision: number
): CaseProofSyntheticTrialOnboardingProgress {
  return Object.freeze({
    workspaceId,
    completedStepIds: Object.freeze([...completedStepIds]),
    revision
  });
}

function mapReviewProgressLookupRows(
  rows: readonly QueryRow[],
  actorId: string
): CaseProofSyntheticTrialReviewProgressLookupResult {
  const first = rows[0];
  if (!first) {
    return reviewProgressLookupResult("ambiguous");
  }
  const workspaceCount = Number(first.workspace_count);
  const membershipCount = Number(first.membership_count);
  if (workspaceCount === 0 && membershipCount === 0 && first.scoped_workspace_id == null) {
    return reviewProgressLookupResult("not_found");
  }
  if (
    workspaceCount !== 1 ||
    membershipCount !== 1 ||
    typeof first.scoped_workspace_id !== "string" ||
    !UUID_PATTERN.test(first.scoped_workspace_id) ||
    rows.length !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT
  ) {
    return reviewProgressLookupResult("ambiguous");
  }

  const progress = rows.map((row) =>
    mapJoinedReviewProgressRow(row, first.scoped_workspace_id as string, actorId)
  );
  if (progress.some((entry) => entry === null)) {
    return reviewProgressLookupResult("ambiguous");
  }
  const mapped = progress as CaseProofSyntheticTrialReviewProgress[];
  if (
    new Set(mapped.map((entry) => entry.summaryId)).size !== mapped.length ||
    mapped.some((entry, index) => entry.displayOrder !== index + 1)
  ) {
    return reviewProgressLookupResult("ambiguous");
  }
  return reviewProgressLookupResult("ready", first.scoped_workspace_id, mapped);
}

function mapSingleReviewProgressRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summaryId: string
): CaseProofSyntheticTrialReviewProgress | null {
  if (rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  if (
    Number(row.summary_count) !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    Number(row.display_order_count) !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    Number(row.minimum_display_order) !== 1 ||
    Number(row.maximum_display_order) !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT
  ) {
    return null;
  }
  const progress = mapJoinedReviewProgressRow(row, workspaceId, actorId);
  return progress?.summaryId === summaryId ? progress : null;
}

function mapMissingInformationResolutionRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summary: CaseProofSyntheticTrialCaseSummary,
  currentReviewRevision: number
): CaseProofSyntheticTrialMissingInformationResolution | null | undefined {
  if (rows.length === 0) {
    return null;
  }
  if (rows.length !== 1) {
    return undefined;
  }
  const row = rows[0];
  if (
    summary.readinessStatus !== "missing_information" ||
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.summary_id !== summary.summaryId ||
    row.schema_version !== 1 ||
    row.revision !== 1 ||
    row.resolution_state !== "recorded" ||
    typeof row.source_review_revision !== "number" ||
    !Number.isSafeInteger(row.source_review_revision) ||
    row.source_review_revision < 1 ||
    row.source_review_revision > currentReviewRevision ||
    !isTimestamp(row.recorded_at)
  ) {
    return undefined;
  }
  return missingInformationResolution(
    workspaceId,
    summary.summaryId,
    summary.displayOrder,
    row.source_review_revision
  );
}

function mapProductionHoldChoiceRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summary: CaseProofSyntheticTrialCaseSummary,
  currentReviewRevision: number
): CaseProofSyntheticTrialProductionHoldChoice | null | undefined {
  if (rows.length === 0) {
    return null;
  }
  if (rows.length !== 1) {
    return undefined;
  }
  const row = rows[0];
  const choice = row.choice;
  if (
    summary.readinessStatus !== "missing_information" ||
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.summary_id !== summary.summaryId ||
    row.schema_version !== 1 ||
    typeof row.revision !== "number" ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    typeof choice !== "string" ||
    !CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES.includes(
      choice as CaseProofSyntheticTrialProductionHoldChoiceValue
    ) ||
    typeof row.source_review_revision !== "number" ||
    !Number.isSafeInteger(row.source_review_revision) ||
    row.source_review_revision < 1 ||
    row.source_review_revision > currentReviewRevision ||
    row.source_resolution_revision !== 1 ||
    !isTimestamp(row.recorded_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return undefined;
  }
  return productionHoldChoice(
    workspaceId,
    summary.summaryId,
    summary.displayOrder,
    choice as CaseProofSyntheticTrialProductionHoldChoiceValue,
    row.revision,
    row.source_review_revision
  );
}

function mapReviewProgressTablePresence(rows: readonly QueryRow[]): boolean | null {
  if (rows.length !== 1 || typeof rows[0].table_exists !== "boolean") {
    return null;
  }
  return rows[0].table_exists;
}

function mapHandoffRehearsalTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapMissingInformationResolutionTablePresence(
  rows: readonly QueryRow[]
): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapProductionHoldChoiceTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapReportBackTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapEvaluationReceiptTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapInvitationTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapHandoffRehearsalRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  labDirectoryEntryId: string
): readonly CaseProofSyntheticTrialHandoffRehearsal[] | null {
  if (
    summaries.length !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    rows.length > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT
  ) {
    return null;
  }

  const summaryById = new Map(summaries.map((summary) => [summary.summaryId, summary]));
  const persistedBySummaryId = new Map<string, CaseProofSyntheticTrialHandoffRehearsal>();
  for (const row of rows) {
    const summaryId = row.summary_id;
    const summary = typeof summaryId === "string" ? summaryById.get(summaryId) : undefined;
    if (!summary || persistedBySummaryId.has(summary.summaryId)) {
      return null;
    }
    const rehearsal = mapPersistedHandoffRehearsalRow(
      row,
      workspaceId,
      actorId,
      summary,
      labDirectoryEntryId
    );
    if (rehearsal === null) {
      return null;
    }
    persistedBySummaryId.set(summary.summaryId, rehearsal);
  }

  return Object.freeze(
    summaries.map(
      (summary) =>
        persistedBySummaryId.get(summary.summaryId) ??
        handoffRehearsal(
          workspaceId,
          summary.summaryId,
          summary.displayOrder,
          labDirectoryEntryId,
          "not_started",
          false,
          0
        )
    )
  );
}

function mapPersistedHandoffRehearsalRow(
  row: QueryRow,
  workspaceId: string,
  actorId: string,
  summary: CaseProofSyntheticTrialCaseSummary,
  labDirectoryEntryId: string
): CaseProofSyntheticTrialHandoffRehearsal | null {
  const state = canonicalPersistedHandoffRehearsalState(row.state);
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.summary_id !== summary.summaryId ||
    row.lab_directory_entry_id !== labDirectoryEntryId ||
    row.schema_version !== 1 ||
    state === null ||
    typeof row.revision !== "number" ||
    !Number.isSafeInteger(row.revision) ||
    !(
      (state === "rehearsal_prepared" && row.revision === 1) ||
      (state === "rehearsal_recorded" && row.revision === 2)
    ) ||
    typeof row.follow_up_required !== "boolean" ||
    !isTimestamp(row.created_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return null;
  }
  return handoffRehearsal(
    workspaceId,
    summary.summaryId,
    summary.displayOrder,
    labDirectoryEntryId,
    state,
    row.follow_up_required,
    row.revision
  );
}

function mapSavedHandoffRehearsalRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summary: CaseProofSyntheticTrialCaseSummary,
  labDirectoryEntryId: string,
  state: Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started">,
  followUpRequired: boolean,
  revision: number
): CaseProofSyntheticTrialHandoffRehearsal | null {
  const mapped =
    rows.length === 1
      ? mapPersistedHandoffRehearsalRow(
          rows[0],
          workspaceId,
          actorId,
          summary,
          labDirectoryEntryId
        )
      : null;
  return mapped !== null &&
    mapped.state === state &&
    mapped.followUpRequired === followUpRequired &&
    mapped.revision === revision
    ? mapped
    : null;
}

function isExactHandoffRehearsalEventRow(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summaryId: string,
  labDirectoryEntryId: string,
  fromState: CaseProofSyntheticTrialHandoffRehearsalState,
  toState: Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started">,
  followUpRequired: boolean,
  revision: number
): boolean {
  const row = rows[0];
  return (
    rows.length === 1 &&
    row?.workspace_id === workspaceId &&
    row.account_kind === "demo" &&
    row.synthetic === true &&
    row.user_id === actorId &&
    row.summary_id === summaryId &&
    row.lab_directory_entry_id === labDirectoryEntryId &&
    row.from_state === fromState &&
    row.to_state === toState &&
    row.follow_up_required === followUpRequired &&
    (row.attempt === 1 || row.attempt === 2) &&
    row.revision === revision &&
    isTimestamp(row.created_at)
  );
}

function mapOwnerInvitationRows(
  rows: readonly QueryRow[],
  workspaceId: string
): CaseProofSyntheticTrialInvitationRecord | null | "ambiguous" {
  if (rows.length === 0) {
    return null;
  }
  if (rows.length !== 1) {
    return "ambiguous";
  }
  return mapInvitationRow(rows[0], workspaceId) ?? "ambiguous";
}

function mapInsertedInvitationRows(
  rows: readonly QueryRow[],
  workspaceId: string
): CaseProofSyntheticTrialInvitationRecord | null {
  return rows.length === 1 ? mapInvitationRow(rows[0], workspaceId) : null;
}

function mapInvitationRow(
  row: QueryRow,
  workspaceId: string
): CaseProofSyntheticTrialInvitationRecord | null {
  const invitationId = row.id;
  const createdAt = timestampString(row.created_at);
  const acceptedAt = timestampNullableString(row.accepted_at);
  if (
    typeof invitationId !== "string" ||
    !UUID_PATTERN.test(invitationId) ||
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    typeof row.claim_code_sha256 !== "string" ||
    !/^[0-9a-f]{64}$/u.test(row.claim_code_sha256) ||
    typeof row.invitation_status !== "string" ||
    !CASEPROOF_SYNTHETIC_TRIAL_INVITATION_STATUSES.includes(
      row.invitation_status as CaseProofSyntheticTrialInvitationStatus
    ) ||
    row.participant_role !== "operator" ||
    row.delivery !== "manual_code_only" ||
    row.public_link !== "disabled" ||
    typeof row.created_by_user_id !== "string" ||
    !isSafeActorId(row.created_by_user_id) ||
    !(
      row.accepted_by_user_id === null ||
      (typeof row.accepted_by_user_id === "string" && isSafeActorId(row.accepted_by_user_id))
    ) ||
    createdAt === null ||
    !isTimestamp(row.updated_at) ||
    acceptedAt === undefined
  ) {
    return null;
  }
  if (
    (row.invitation_status === "accepted" &&
      (row.accepted_by_user_id === null || acceptedAt === null)) ||
    (row.invitation_status !== "accepted" &&
      (row.accepted_by_user_id !== null || acceptedAt !== null))
  ) {
    return null;
  }
  return invitation(
    invitationId,
    workspaceId,
    row.invitation_status as CaseProofSyntheticTrialInvitationStatus,
    createdAt,
    acceptedAt
  );
}

function mapPendingInvitationClaimRows(
  rows: readonly QueryRow[]
): Readonly<{ invitationId: string; workspaceId: string }> | null | undefined {
  if (rows.length === 0) {
    return undefined;
  }
  if (rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  const invitation = mapInvitationRow(
    {
      id: row.invitation_id,
      workspace_id: row.invitation_workspace_id,
      account_kind: row.invitation_account_kind,
      synthetic: row.invitation_synthetic,
      claim_code_sha256: row.invitation_claim_code_sha256,
      invitation_status: row.invitation_status,
      participant_role: row.invitation_participant_role,
      delivery: row.invitation_delivery,
      public_link: row.invitation_public_link,
      created_by_user_id: row.invitation_created_by_user_id,
      accepted_by_user_id: row.invitation_accepted_by_user_id,
      created_at: row.invitation_created_at,
      updated_at: row.invitation_updated_at,
      accepted_at: row.invitation_accepted_at
    },
    String(row.invitation_workspace_id ?? "")
  );
  const account = mapCaseProofAccountRow({
    id: row.account_id,
    kind: row.account_kind,
    display_name: DEMO_ACCOUNT_DISPLAY_NAME,
    environment: row.account_environment,
    synthetic: row.account_synthetic,
    status: row.account_status,
    created_at: row.account_created_at,
    updated_at: row.account_updated_at,
    deleted_at: row.account_deleted_at
  });
  const membership = mapCaseProofMembershipRow({
    id: row.membership_id,
    account_id: row.membership_account_id,
    account_kind: row.membership_account_kind,
    synthetic: row.membership_synthetic,
    user_id: row.membership_user_id,
    role: row.membership_role,
    status: row.membership_status,
    created_at: row.membership_created_at,
    updated_at: row.membership_updated_at,
    deleted_at: row.membership_deleted_at
  });
  const scope = mapAccountRowsToAccountScope(
    {
      id: row.account_id,
      kind: row.account_kind,
      display_name: DEMO_ACCOUNT_DISPLAY_NAME,
      environment: row.account_environment,
      synthetic: row.account_synthetic,
      status: row.account_status,
      created_at: row.account_created_at,
      updated_at: row.account_updated_at,
      deleted_at: row.account_deleted_at
    },
    {
      id: row.membership_id,
      account_id: row.membership_account_id,
      account_kind: row.membership_account_kind,
      synthetic: row.membership_synthetic,
      user_id: row.membership_user_id,
      role: row.membership_role,
      status: row.membership_status,
      created_at: row.membership_created_at,
      updated_at: row.membership_updated_at,
      deleted_at: row.membership_deleted_at
    }
  );
  if (
    invitation === null ||
    invitation.status !== "pending" ||
    !account.ok ||
    !membership.ok ||
    !scope.ok ||
    account.value.accountId !== invitation.workspaceId ||
    account.value.accountKind !== "demo" ||
    account.value.environment !== "demo" ||
    account.value.synthetic !== true ||
    !account.value.active ||
    membership.value.accountId !== invitation.workspaceId ||
    membership.value.accountKind !== "demo" ||
    membership.value.synthetic !== true ||
    membership.value.role !== "owner" ||
    !membership.value.active ||
    scope.value.accountId !== invitation.workspaceId ||
    scope.value.membershipRole !== "owner"
  ) {
    return null;
  }
  return Object.freeze({
    invitationId: invitation.invitationId,
    workspaceId: invitation.workspaceId
  });
}

function mapAcceptedInvitationConflictRows(
  rows: readonly QueryRow[]
): "accepted" | "missing" | "ambiguous" {
  if (rows.length === 0) {
    return "missing";
  }
  if (
    rows.length === 1 &&
    CASEPROOF_SYNTHETIC_TRIAL_INVITATION_STATUSES.includes(
      rows[0].invitation_status as CaseProofSyntheticTrialInvitationStatus
    )
  ) {
    return rows[0].invitation_status === "accepted" ? "accepted" : "missing";
  }
  return "ambiguous";
}

function mapWorkspaceResetMembershipRows(
  rows: readonly QueryRow[],
  _workspaceId: string
): Readonly<{
  byId: ReadonlyMap<string, Readonly<{ userId: string; role: SyntheticTrialMembershipRole }>>;
  userIds: ReadonlySet<string>;
}> | null {
  if (rows.length < 1 || rows.length > 2) {
    return null;
  }
  const byId = new Map<string, Readonly<{ userId: string; role: SyntheticTrialMembershipRole }>>();
  const userIds = new Set<string>();
  let ownerCount = 0;
  let operatorCount = 0;
  for (const row of rows) {
    if (
      typeof row.id !== "string" ||
      !UUID_PATTERN.test(row.id) ||
      typeof row.user_id !== "string" ||
      !isSafeActorId(row.user_id) ||
      (row.role !== "owner" && row.role !== "operator") ||
      byId.has(row.id) ||
      userIds.has(row.user_id)
    ) {
      return null;
    }
    byId.set(
      row.id,
      Object.freeze({
        userId: row.user_id,
        role: row.role as SyntheticTrialMembershipRole
      })
    );
    userIds.add(row.user_id);
    if (row.role === "owner") {
      ownerCount += 1;
    } else {
      operatorCount += 1;
    }
  }
  if (ownerCount !== 1 || operatorCount > 1) {
    return null;
  }
  return Object.freeze({
    byId,
    userIds
  });
}

function matchesWorkspaceScopedUserRows(
  rows: readonly QueryRow[],
  allowedUserIds: ReadonlySet<string>
): boolean {
  if (rows.length > allowedUserIds.size) {
    return false;
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      typeof row.user_id !== "string" ||
      !allowedUserIds.has(row.user_id) ||
      seen.has(row.user_id)
    ) {
      return false;
    }
    seen.add(row.user_id);
  }
  return true;
}

function matchesWorkspaceScopedReviewRows(
  rows: readonly QueryRow[],
  allowedUserIds: ReadonlySet<string>
): boolean {
  if (rows.length > allowedUserIds.size * CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT) {
    return false;
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      typeof row.user_id !== "string" ||
      !allowedUserIds.has(row.user_id) ||
      typeof row.summary_id !== "string" ||
      !UUID_PATTERN.test(row.summary_id)
    ) {
      return false;
    }
    const key = `${row.user_id}:${row.summary_id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
  }
  return true;
}

function matchesWorkspaceScopedHandoffRows(
  rows: readonly QueryRow[],
  allowedUserIds: ReadonlySet<string>
): boolean {
  if (rows.length > allowedUserIds.size * CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT) {
    return false;
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      typeof row.user_id !== "string" ||
      !allowedUserIds.has(row.user_id) ||
      typeof row.summary_id !== "string" ||
      !UUID_PATTERN.test(row.summary_id) ||
      typeof row.lab_directory_entry_id !== "string" ||
      !UUID_PATTERN.test(row.lab_directory_entry_id)
    ) {
      return false;
    }
    const key = `${row.user_id}:${row.summary_id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
  }
  return true;
}

function matchesRevokedWorkspaceMembershipRows(
  rows: readonly QueryRow[],
  membershipSet: Readonly<{
    byId: ReadonlyMap<string, Readonly<{ userId: string; role: SyntheticTrialMembershipRole }>>;
  }>
): boolean {
  if (rows.length !== membershipSet.byId.size) {
    return false;
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (
      typeof row.id !== "string" ||
      seen.has(row.id) ||
      typeof row.user_id !== "string" ||
      (row.role !== "owner" && row.role !== "operator")
    ) {
      return false;
    }
    const expected = membershipSet.byId.get(row.id);
    if (!expected || expected.userId !== row.user_id || expected.role !== row.role) {
      return false;
    }
    seen.add(row.id);
  }
  return true;
}

function mapReportBackPrerequisitesRows(
  rows: readonly QueryRow[],
  handoffRehearsalEnabled: boolean
): boolean | null {
  if (rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  const countValues = [
    row.summary_count,
    row.summary_order_count,
    row.onboarding_count,
    row.review_count,
    row.review_summary_count
  ];
  if (
    !countValues.every((value) => typeof value === "number" && Number.isSafeInteger(value)) ||
    typeof row.onboarding_complete !== "boolean" ||
    typeof row.review_complete !== "boolean" ||
    ![row.minimum_display_order, row.maximum_display_order].every(
      (value) => value === null || (typeof value === "number" && Number.isSafeInteger(value))
    )
  ) {
    return null;
  }
  const baseComplete =
    row.summary_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.summary_order_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.minimum_display_order === 1 &&
    row.maximum_display_order === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.onboarding_count === 1 &&
    row.onboarding_complete === true &&
    row.review_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.review_summary_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.review_complete === true;
  if (!handoffRehearsalEnabled) {
    return baseComplete;
  }

  const handoffCountValues = [
    row.handoff_lab_count,
    row.actor_handoff_count,
    row.actor_handoff_summary_count,
    row.handoff_count,
    row.handoff_summary_count,
    row.handoff_bound_lab_count
  ];
  if (
    !handoffCountValues.every(
      (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ) ||
    typeof row.handoff_lab_exact !== "boolean" ||
    typeof row.handoff_recorded !== "boolean"
  ) {
    return null;
  }

  const summaryCount = row.summary_count as number;
  const summaryOrderCount = row.summary_order_count as number;
  const minimumDisplayOrder = row.minimum_display_order as number | null;
  const maximumDisplayOrder = row.maximum_display_order as number | null;
  const onboardingCount = row.onboarding_count as number;
  const reviewCount = row.review_count as number;
  const reviewSummaryCount = row.review_summary_count as number;
  const handoffLabCount = row.handoff_lab_count as number;
  const actorHandoffCount = row.actor_handoff_count as number;
  const actorHandoffSummaryCount = row.actor_handoff_summary_count as number;
  const handoffCount = row.handoff_count as number;
  const handoffSummaryCount = row.handoff_summary_count as number;
  const handoffBoundLabCount = row.handoff_bound_lab_count as number;

  if (
    countValues.some((value) => (value as number) < 0) ||
    summaryCount > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    summaryOrderCount !== summaryCount ||
    (summaryCount === 0 && (minimumDisplayOrder !== null || maximumDisplayOrder !== null)) ||
    (summaryCount > 0 &&
      (minimumDisplayOrder === null ||
        maximumDisplayOrder === null ||
        minimumDisplayOrder < 1 ||
        maximumDisplayOrder > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
        minimumDisplayOrder > maximumDisplayOrder)) ||
    onboardingCount > 1 ||
    reviewCount > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    reviewSummaryCount !== reviewCount ||
    handoffLabCount > 1 ||
    (handoffLabCount === 0 && row.handoff_lab_exact !== false) ||
    (handoffLabCount === 1 && row.handoff_lab_exact !== true) ||
    actorHandoffCount > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    actorHandoffSummaryCount !== actorHandoffCount ||
    handoffCount !== actorHandoffCount ||
    handoffSummaryCount !== handoffCount ||
    handoffBoundLabCount > 1 ||
    (handoffCount === 0 && handoffBoundLabCount !== 0) ||
    (handoffCount > 0 && handoffBoundLabCount !== 1) ||
    (handoffCount === 0 && row.handoff_recorded !== false)
  ) {
    return null;
  }

  return (
    baseComplete &&
    handoffLabCount === 1 &&
    row.handoff_lab_exact === true &&
    actorHandoffCount === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    actorHandoffSummaryCount === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    handoffCount === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    handoffSummaryCount === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    handoffBoundLabCount === 1 &&
    row.handoff_recorded === true
  );
}

function mapParticipantStageRows(
  rows: readonly QueryRow[],
  handoffRehearsalEnabled: boolean
): "joined" | "setup" | "review" | "report_back" | null {
  const prerequisitesComplete = mapReportBackPrerequisitesRows(rows, handoffRehearsalEnabled);
  if (prerequisitesComplete === null || rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  if (
    row.summary_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    row.summary_order_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    row.minimum_display_order !== 1 ||
    row.maximum_display_order !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT
  ) {
    return null;
  }
  const reviewHasProgress = row.review_count !== 0 || row.review_summary_count !== 0;
  const handoffHasProgress =
    handoffRehearsalEnabled &&
    (row.actor_handoff_count !== 0 ||
      row.actor_handoff_summary_count !== 0 ||
      row.handoff_count !== 0 ||
      row.handoff_summary_count !== 0 ||
      row.handoff_bound_lab_count !== 0 ||
      row.handoff_recorded !== false);
  if (row.onboarding_count === 0) {
    return reviewHasProgress || handoffHasProgress ? null : "joined";
  }
  if (row.onboarding_count !== 1) {
    return null;
  }
  if (row.onboarding_complete !== true) {
    return reviewHasProgress || handoffHasProgress ? null : "setup";
  }
  if (
    row.review_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    row.review_summary_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
    row.review_complete !== true
  ) {
    return handoffHasProgress ? null : "review";
  }
  if (handoffRehearsalEnabled) {
    if (row.handoff_lab_count !== 1 || row.handoff_lab_exact !== true) {
      return null;
    }
    if (
      row.actor_handoff_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
      row.actor_handoff_summary_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
      row.handoff_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
      row.handoff_summary_count !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
      row.handoff_bound_lab_count !== 1 ||
      row.handoff_recorded !== true
    ) {
      return "review";
    }
  }
  return prerequisitesComplete ? "report_back" : null;
}

function mapReportBackRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string
): CaseProofSyntheticTrialReportBack | null {
  if (rows.length === 0) {
    return reportBack(workspaceId, unansweredReportBackChoices(), 0);
  }
  return rows.length === 1 ? mapReportBackRow(rows[0], workspaceId, actorId) : null;
}

function mapSavedReportBackRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  expectedRevision: number
): CaseProofSyntheticTrialReportBack | null {
  const mapped = rows.length === 1 ? mapReportBackRow(rows[0], workspaceId, actorId) : null;
  return mapped !== null && mapped.revision === expectedRevision ? mapped : null;
}

type EvaluationReceiptRowsResult =
  | { status: "absent" }
  | { status: "ready"; evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt }
  | { status: "ambiguous" };

function mapParticipantEvaluationReceiptRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string
): EvaluationReceiptRowsResult {
  if (rows.length === 0) {
    return Object.freeze({ status: "absent" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ status: "ambiguous" });
  }
  const projected = Object.fromEntries(
    EVALUATION_RECEIPT_COLUMN_NAMES.map((column) => [
      column,
      rows[0][`evaluation_receipt_${column}`]
    ])
  );
  if (Object.values(projected).every((value) => value === null || value === undefined)) {
    return Object.freeze({ status: "absent" });
  }
  return mapEvaluationReceiptRows([projected], workspaceId, actorId);
}

function mapEvaluationReceiptRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string
): EvaluationReceiptRowsResult {
  if (rows.length === 0) {
    return Object.freeze({ status: "absent" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ status: "ambiguous" });
  }
  const row = rows[0];
  const recordedAt = timestampString(row.recorded_at);
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.schema_version !== 1 ||
    row.evaluation_version !== 1 ||
    row.status !== "recorded" ||
    !isStoredRevision(row.source_report_back_revision) ||
    recordedAt === null
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  return Object.freeze({
    status: "ready",
    evaluationReceipt: evaluationReceipt(
      workspaceId,
      row.source_report_back_revision,
      recordedAt
    )
  });
}

function mapSavedEvaluationReceiptRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  expectedReportBackRevision: number
): CaseProofSyntheticTrialEvaluationReceipt | null {
  const mapped = mapEvaluationReceiptRows(rows, workspaceId, actorId);
  return mapped.status === "ready" &&
    mapped.evaluationReceipt.sourceReportBackRevision === expectedReportBackRevision
    ? mapped.evaluationReceipt
    : null;
}

type ObservationRowsResult =
  | { status: "absent" }
  | { status: "ready"; observation: CaseProofSyntheticTrialObservation }
  | { status: "ambiguous" };

function mapParticipantObservationRows(
  rows: readonly QueryRow[],
  workspaceId: string
): ObservationRowsResult {
  if (rows.length === 0) {
    return Object.freeze({ status: "absent" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ status: "ambiguous" });
  }
  const projected = Object.fromEntries(
    OBSERVATION_COLUMN_NAMES.map((column) => [
      column,
      rows[0][`observation_${column}`]
    ])
  );
  if (Object.values(projected).every((value) => value === null || value === undefined)) {
    return Object.freeze({ status: "absent" });
  }
  return mapObservationRows([projected], workspaceId);
}

function mapObservationRows(
  rows: readonly QueryRow[],
  workspaceId: string
): ObservationRowsResult {
  if (rows.length === 0) {
    return Object.freeze({ status: "absent" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ status: "ambiguous" });
  }
  const row = rows[0];
  const recordedAt = timestampString(row.recorded_at);
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.schema_version !== 1 ||
    ![1, 2].includes(Number(row.observation_version)) ||
    row.status !== "recorded" ||
    !isStoredRevision(row.source_report_back_revision) ||
    row.participant_controlled_browser !== true ||
    row.visible_guidance_only !== true ||
    row.synthetic_data_only !== true ||
    row.observation_scope !== "facilitated_internal_synthetic" ||
    row.independent_human_identity !== "not_proven" ||
    row.outside_lab_validation !== "not_claimed" ||
    row.approval !== "not_granted" ||
    row.production !== "closed" ||
    row.phi !== "excluded" ||
    recordedAt === null
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  const frictionColumns = [
    row.trial_entry_friction,
    row.workspace_setup_friction,
    row.packet_review_friction,
    row.report_back_friction,
    row.readout_next_action_friction
  ];
  if (!frictionColumns.every((value) => typeof value === "boolean")) {
    return Object.freeze({ status: "ambiguous" });
  }
  const frictionCategories = CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
    (_category, index) => frictionColumns[index] === true
  );
  const observationVersion = row.observation_version as 1 | 2;
  const facilitatedSessionContext = row.facilitated_session_context;
  if (
    !(
      (observationVersion === 1 && facilitatedSessionContext === "not_recorded") ||
      (observationVersion === 2 &&
        typeof facilitatedSessionContext === "string" &&
        canonicalFacilitatedSessionContext(facilitatedSessionContext) !== null)
    )
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  return Object.freeze({
    status: "ready",
    observation: observation(
      workspaceId,
      observationVersion,
      row.source_report_back_revision,
      frictionCategories,
      facilitatedSessionContext as
        | CaseProofSyntheticTrialFacilitatedSessionContext
        | "not_recorded",
      recordedAt
    )
  });
}

type FollowUpRetestRowsResult =
  | { status: "absent" }
  | {
      status: "ready";
      followUpRetest: CaseProofSyntheticTrialFollowUpRetest;
      completedAt: string | null;
    }
  | { status: "ambiguous" };

function mapFollowUpRetestRows(
  rows: readonly QueryRow[],
  workspaceId: string
): FollowUpRetestRowsResult {
  if (rows.length === 0) {
    return Object.freeze({ status: "absent" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ status: "ambiguous" });
  }
  const row = rows[0];
  const preparedAt = timestampString(row.prepared_at);
  const completedAt = row.completed_at === null ? null : timestampString(row.completed_at);
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.schema_version !== 1 ||
    row.retest_version !== 1 ||
    row.status !== "prepared" ||
    ![1, 2].includes(Number(row.source_observation_version)) ||
    !isStoredRevision(row.source_report_back_revision) ||
    row.attempt !== 2 ||
    row.attempt_limit !== 2 ||
    row.observation_scope !== "facilitated_internal_synthetic" ||
    row.independent_human_identity !== "not_proven" ||
    row.outside_lab_validation !== "not_claimed" ||
    row.approval !== "not_granted" ||
    row.production !== "closed" ||
    row.phi !== "excluded" ||
    preparedAt === null ||
    (row.completed_at !== null && completedAt === null) ||
    (completedAt !== null && Date.parse(completedAt) < Date.parse(preparedAt))
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  const focusColumns = [
    row.trial_entry_focus,
    row.workspace_setup_focus,
    row.packet_review_focus,
    row.report_back_focus,
    row.readout_next_action_focus
  ];
  if (
    !focusColumns.every((value) => typeof value === "boolean") ||
    !focusColumns.some((value) => value === true)
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  const focusCategories = CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
    (_category, index) => focusColumns[index] === true
  );
  const sourceObservationVersion = row.source_observation_version as 1 | 2;
  const facilitatedSessionContext = row.facilitated_session_context;
  if (
    !(
      (sourceObservationVersion === 1 && facilitatedSessionContext === "not_recorded") ||
      (sourceObservationVersion === 2 &&
        typeof facilitatedSessionContext === "string" &&
        canonicalFacilitatedSessionContext(facilitatedSessionContext) !== null)
    )
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  return Object.freeze({
    status: "ready",
    followUpRetest: followUpRetest(
      workspaceId,
      row.source_report_back_revision,
      focusCategories,
      facilitatedSessionContext as
        | CaseProofSyntheticTrialFacilitatedSessionContext
        | "not_recorded",
      preparedAt
    ),
    completedAt
  });
}

function canonicalObservationFrictionCategories(
  categories: readonly string[]
): readonly CaseProofSyntheticTrialObservationFrictionCategory[] | null {
  if (
    !Array.isArray(categories) ||
    categories.length > CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    new Set(categories).size !== categories.length ||
    categories.some(
      (category) =>
        !CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.includes(
          category as CaseProofSyntheticTrialObservationFrictionCategory
        )
    )
  ) {
    return null;
  }
  return Object.freeze(
    CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter((category) =>
      categories.includes(category)
    )
  );
}

function canonicalFacilitatedSessionContext(
  value: string
): CaseProofSyntheticTrialFacilitatedSessionContext | null {
  return CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
    value as CaseProofSyntheticTrialFacilitatedSessionContext
  )
    ? (value as CaseProofSyntheticTrialFacilitatedSessionContext)
    : null;
}

function mapReportBackRow(
  row: QueryRow,
  workspaceId: string,
  actorId: string
): CaseProofSyntheticTrialReportBack | null {
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.schema_version !== 1 ||
    !isStoredRevision(row.revision) ||
    !isTimestamp(row.created_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return null;
  }
  const choices = canonicalReportBackChoices({
    workflowClarity: row.workflow_clarity,
    packetEvidenceClarity: row.packet_evidence_clarity,
    missingInformationClarity: row.missing_information_clarity,
    routeOwnerClarity: row.route_owner_clarity,
    trialReadoutClarity: row.trial_readout_clarity
  });
  return choices === null ||
    (row.revision === 0 && Object.values(choices).some((choice) => choice !== "unanswered"))
    ? null
    : reportBack(workspaceId, choices, row.revision);
}

function canonicalReportBackChoices(
  choices: Readonly<{
    workflowClarity: unknown;
    packetEvidenceClarity: unknown;
    missingInformationClarity: unknown;
    routeOwnerClarity: unknown;
    trialReadoutClarity: unknown;
  }>
): Readonly<{
  workflowClarity: CaseProofSyntheticTrialReportBackChoice;
  packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
  missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
  routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
  trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
}> | null {
  const values = Object.values(choices);
  if (
    values.length !== 5 ||
    !values.every((value) =>
      CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES.includes(
        value as CaseProofSyntheticTrialReportBackChoice
      )
    )
  ) {
    return null;
  }
  return Object.freeze({
    workflowClarity: choices.workflowClarity as CaseProofSyntheticTrialReportBackChoice,
    packetEvidenceClarity: choices.packetEvidenceClarity as CaseProofSyntheticTrialReportBackChoice,
    missingInformationClarity: choices.missingInformationClarity as CaseProofSyntheticTrialReportBackChoice,
    routeOwnerClarity: choices.routeOwnerClarity as CaseProofSyntheticTrialReportBackChoice,
    trialReadoutClarity: choices.trialReadoutClarity as CaseProofSyntheticTrialReportBackChoice
  });
}

function reportBackIsFullyAnswered(currentReportBack: CaseProofSyntheticTrialReportBack): boolean {
  return (
    currentReportBack.revision >= 1 &&
    [
      currentReportBack.workflowClarity,
      currentReportBack.packetEvidenceClarity,
      currentReportBack.missingInformationClarity,
      currentReportBack.routeOwnerClarity,
      currentReportBack.trialReadoutClarity
    ].every((choice) => choice !== "unanswered")
  );
}

function unansweredReportBackChoices() {
  return Object.freeze({
    workflowClarity: "unanswered" as const,
    packetEvidenceClarity: "unanswered" as const,
    missingInformationClarity: "unanswered" as const,
    routeOwnerClarity: "unanswered" as const,
    trialReadoutClarity: "unanswered" as const
  });
}

function reportBack(
  workspaceId: string,
  choices: Readonly<{
    workflowClarity: CaseProofSyntheticTrialReportBackChoice;
    packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
    missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
    routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
    trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
  }>,
  revision: number
): CaseProofSyntheticTrialReportBack {
  return Object.freeze({ workspaceId, ...choices, revision });
}

function evaluationReceipt(
  workspaceId: string,
  sourceReportBackRevision: number,
  recordedAt: string
): CaseProofSyntheticTrialEvaluationReceipt {
  return Object.freeze({
    workspaceId,
    contractVersion: 1,
    receiptType: "synthetic_trial_evaluation",
    status: "recorded",
    evaluationVersion: 1,
    synthetic: true,
    sourceReportBackRevision,
    recordedAt,
    approval: "not_granted",
    humanVerification: "not_proven",
    staging: "not_started",
    production: "closed",
    phi: "excluded"
  });
}

function observation(
  workspaceId: string,
  observationVersion: 1 | 2,
  sourceReportBackRevision: number,
  frictionCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[],
  facilitatedSessionContext:
    | CaseProofSyntheticTrialFacilitatedSessionContext
    | "not_recorded",
  recordedAt: string
): CaseProofSyntheticTrialObservation {
  return Object.freeze({
    workspaceId,
    contractVersion: 1,
    observationVersion,
    status: "recorded",
    sourceReportBackRevision,
    frictionCategories: Object.freeze([...frictionCategories]),
    facilitatedSessionContext,
    sessionConditions: Object.freeze({
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    }),
    recordedAt,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  });
}

function followUpRetest(
  workspaceId: string,
  sourceReportBackRevision: number,
  focusCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[],
  facilitatedSessionContext:
    | CaseProofSyntheticTrialFacilitatedSessionContext
    | "not_recorded",
  preparedAt: string
): CaseProofSyntheticTrialFollowUpRetest {
  return Object.freeze({
    workspaceId,
    contractVersion: 1,
    retestVersion: 1,
    status: "prepared",
    sourceReportBackRevision,
    focusCategories: Object.freeze([...focusCategories]),
    facilitatedSessionContext,
    preparedAt,
    attempt: 2,
    attemptLimit: 2,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  });
}

function participantReportBack(
  workspaceId: string,
  participantStatus: CaseProofSyntheticTrialParticipantReportBack["participantStatus"],
  stage: CaseProofSyntheticTrialParticipantReportBack["stage"],
  currentReportBack: CaseProofSyntheticTrialReportBack | null,
  currentEvaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null,
  currentObservation: CaseProofSyntheticTrialObservation | null
): CaseProofSyntheticTrialParticipantReportBack {
  return Object.freeze({
    workspaceId,
    participantStatus,
    stage,
    reportBack:
      currentReportBack === null
        ? null
        : reportBack(workspaceId, currentReportBack, currentReportBack.revision),
    evaluationReceipt:
      currentEvaluationReceipt === null
        ? null
        : evaluationReceipt(
            workspaceId,
            currentEvaluationReceipt.sourceReportBackRevision,
            currentEvaluationReceipt.recordedAt
          ),
    observation:
      currentObservation === null
        ? null
        : observation(
            workspaceId,
            currentObservation.observationVersion,
            currentObservation.sourceReportBackRevision,
            currentObservation.frictionCategories,
            currentObservation.facilitatedSessionContext,
            currentObservation.recordedAt
          )
  });
}

function mapJoinedReviewProgressRow(
  row: QueryRow,
  workspaceId: string,
  actorId: string
): CaseProofSyntheticTrialReviewProgress | null {
  if (
    row.summary_workspace_id !== workspaceId ||
    typeof row.summary_id !== "string" ||
    !UUID_PATTERN.test(row.summary_id) ||
    typeof row.display_order !== "number" ||
    !Number.isSafeInteger(row.display_order) ||
    row.display_order < 1 ||
    row.display_order > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT
  ) {
    return null;
  }

  const persistedValues = [
    row.progress_workspace_id,
    row.progress_account_kind,
    row.progress_synthetic,
    row.progress_user_id,
    row.progress_schema_version,
    row.progress_revision,
    row.intake_reviewed,
    row.evidence_reviewed,
    row.missing_information_reviewed,
    row.route_posture_reviewed,
    row.human_ownership_reviewed,
    row.progress_created_at,
    row.progress_updated_at
  ];
  if (persistedValues.every((value) => value == null)) {
    return reviewProgress(workspaceId, row.summary_id, row.display_order, [], 0);
  }
  if (
    row.progress_workspace_id !== workspaceId ||
    row.progress_account_kind !== "demo" ||
    row.progress_synthetic !== true ||
    row.progress_user_id !== actorId ||
    row.progress_schema_version !== 1 ||
    !isStoredRevision(row.progress_revision) ||
    typeof row.intake_reviewed !== "boolean" ||
    typeof row.evidence_reviewed !== "boolean" ||
    typeof row.missing_information_reviewed !== "boolean" ||
    typeof row.route_posture_reviewed !== "boolean" ||
    typeof row.human_ownership_reviewed !== "boolean" ||
    !isTimestamp(row.progress_created_at) ||
    !isTimestamp(row.progress_updated_at)
  ) {
    return null;
  }

  return reviewProgress(
    workspaceId,
    row.summary_id,
    row.display_order,
    reviewCheckpointIdsFromRow(row),
    row.progress_revision
  );
}

function mapSavedReviewProgressRows(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  summaryId: string,
  displayOrder: number,
  expectedRevision: number
): CaseProofSyntheticTrialReviewProgress | null {
  if (rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    row.user_id !== actorId ||
    row.summary_id !== summaryId ||
    row.schema_version !== 1 ||
    row.revision !== expectedRevision ||
    typeof row.intake_reviewed !== "boolean" ||
    typeof row.evidence_reviewed !== "boolean" ||
    typeof row.missing_information_reviewed !== "boolean" ||
    typeof row.route_posture_reviewed !== "boolean" ||
    typeof row.human_ownership_reviewed !== "boolean" ||
    !isTimestamp(row.created_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return null;
  }
  return reviewProgress(
    workspaceId,
    summaryId,
    displayOrder,
    reviewCheckpointIdsFromRow(row),
    expectedRevision
  );
}

function reviewCheckpointIdsFromRow(
  row: QueryRow
): readonly CaseProofSyntheticTrialReviewCheckpointId[] {
  return CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.filter((checkpointId) => {
    if (checkpointId === "intake") return row.intake_reviewed === true;
    if (checkpointId === "evidence") return row.evidence_reviewed === true;
    if (checkpointId === "missing") return row.missing_information_reviewed === true;
    if (checkpointId === "route") return row.route_posture_reviewed === true;
    return row.human_ownership_reviewed === true;
  });
}

function canonicalReviewCheckpointIdsForSave(
  completedCheckpointIds: readonly string[]
): readonly CaseProofSyntheticTrialReviewCheckpointId[] | null {
  if (!Array.isArray(completedCheckpointIds)) {
    return null;
  }
  const requested = new Set<string>();
  for (const checkpointId of completedCheckpointIds) {
    if (
      typeof checkpointId !== "string" ||
      !CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.includes(
        checkpointId as CaseProofSyntheticTrialReviewCheckpointId
      ) ||
      requested.has(checkpointId)
    ) {
      return null;
    }
    requested.add(checkpointId);
  }
  return Object.freeze(
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.filter((checkpointId) =>
      requested.has(checkpointId)
    )
  );
}

function reviewProgress(
  workspaceId: string,
  summaryId: string,
  displayOrder: number,
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[],
  revision: number
): CaseProofSyntheticTrialReviewProgress {
  return Object.freeze({
    workspaceId,
    summaryId,
    displayOrder,
    completedCheckpointIds: Object.freeze([...completedCheckpointIds]),
    revision
  });
}

function missingInformationResolution(
  workspaceId: string,
  summaryId: string,
  displayOrder: number,
  sourceReviewRevision: number
): CaseProofSyntheticTrialMissingInformationResolution {
  return Object.freeze({
    workspaceId,
    summaryId,
    displayOrder,
    resolutionState: "recorded",
    revision: 1,
    sourceReviewRevision
  });
}

function productionHoldChoice(
  workspaceId: string,
  summaryId: string,
  displayOrder: number,
  choice: CaseProofSyntheticTrialProductionHoldChoiceValue,
  revision: number,
  sourceReviewRevision: number
): CaseProofSyntheticTrialProductionHoldChoice {
  return Object.freeze({
    workspaceId,
    summaryId,
    displayOrder,
    choice,
    revision,
    sourceReviewRevision,
    sourceResolutionRevision: 1
  });
}

function canonicalPersistedHandoffRehearsalState(
  value: unknown
): Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started"> | null {
  if (
    typeof value !== "string" ||
    value === "not_started" ||
    !CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES.includes(
      value as CaseProofSyntheticTrialHandoffRehearsalState
    )
  ) {
    return null;
  }
  return value as Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started">;
}

function isAllowedHandoffRehearsalTransition(
  current: CaseProofSyntheticTrialHandoffRehearsalState,
  requested: Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started">
): boolean {
  return (
    (current === "not_started" && requested === "rehearsal_prepared") ||
    (current === "rehearsal_prepared" && requested === "rehearsal_recorded")
  );
}

function handoffRehearsal(
  workspaceId: string,
  summaryId: string,
  displayOrder: number,
  labDirectoryEntryId: string,
  state: CaseProofSyntheticTrialHandoffRehearsalState,
  followUpRequired: boolean,
  revision: number
): CaseProofSyntheticTrialHandoffRehearsal {
  return Object.freeze({
    workspaceId,
    summaryId,
    displayOrder,
    labDirectoryEntryId,
    state,
    followUpRequired,
    revision
  });
}

function exactStringSelection(values: readonly string[], expected: readonly string[]): boolean {
  return (
    values.length === expected.length &&
    new Set(values).size === expected.length &&
    expected.every((value) => values.includes(value))
  );
}

function isStoredRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isValidExpectedRevision(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isTimestamp(value: unknown): boolean {
  return typeof value === "string" || value instanceof Date;
}

function timestampString(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return null;
}

function timestampNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return timestampString(value) ?? undefined;
}

function generateSyntheticTrialInvitationClaimCode(): string {
  let suffix = "";
  const limit =
    Math.floor(256 / INVITATION_CLAIM_CODE_ALPHABET.length) *
    INVITATION_CLAIM_CODE_ALPHABET.length;
  while (suffix.length < 24) {
    for (const byte of randomBytes(32)) {
      if (byte >= limit) {
        continue;
      }
      suffix += INVITATION_CLAIM_CODE_ALPHABET[byte % INVITATION_CLAIM_CODE_ALPHABET.length];
      if (suffix.length === 24) {
        break;
      }
    }
  }
  return `CPTRIAL-${suffix}`;
}

function hashInvitationClaimCode(claimCode: string): string {
  return createHash("sha256").update(claimCode).digest("hex");
}

function lookupForActorFromRows(
  rows: readonly QueryRow[],
  actorId: string
): CaseProofSyntheticTrialWorkspaceLookupResult {
  const access = actorWorkspaceAccessFromRows(rows, actorId, ["owner", "operator"]);
  if (access.kind === "none") {
    return lookupResult("not_found");
  }
  if (access.kind !== "ready") {
    return lookupResult("ambiguous");
  }
  return lookupResult("ready", access.workspace);
}

function ownerWorkspaceAccessFromRows(
  rows: readonly QueryRow[],
  actorId: string
): ActorWorkspaceAccessResult {
  return actorWorkspaceAccessFromRows(rows, actorId, ["owner"], true);
}

function actorWorkspaceAccessFromRows(
  rows: readonly QueryRow[],
  actorId: string,
  allowedRoles: readonly SyntheticTrialMembershipRole[],
  roleMismatchIsDistinct = false
): ActorWorkspaceAccessResult {
  if (rows.length === 0) {
    return Object.freeze({ kind: "none" });
  }
  if (rows.length !== 1) {
    return Object.freeze({ kind: "ambiguous" });
  }
  return mapActorWorkspaceRow(rows[0], actorId, new Set(allowedRoles), roleMismatchIsDistinct);
}

function mapActorWorkspaceRow(
  row: QueryRow,
  actorId: string,
  allowedRoles: ReadonlySet<SyntheticTrialMembershipRole>,
  roleMismatchIsDistinct: boolean
): ActorWorkspaceAccessResult {
  const accountRow = {
    id: row.account_id,
    kind: row.account_kind,
    display_name: row.account_display_name,
    environment: row.account_environment,
    synthetic: row.account_synthetic,
    status: row.account_status,
    created_at: row.account_created_at,
    updated_at: row.account_updated_at,
    deleted_at: row.account_deleted_at
  };
  const membershipRow = {
    id: row.membership_id,
    account_id: row.membership_account_id,
    account_kind: row.membership_account_kind,
    synthetic: row.membership_synthetic,
    user_id: row.membership_user_id,
    role: row.membership_role,
    status: row.membership_status,
    created_at: row.membership_created_at,
    updated_at: row.membership_updated_at,
    deleted_at: row.membership_deleted_at
  };
  const account = mapCaseProofAccountRow(accountRow);
  const membership = mapCaseProofMembershipRow(membershipRow);
  const scope = mapAccountRowsToAccountScope(accountRow, membershipRow);

  if (
    !account.ok ||
    !membership.ok ||
    !scope.ok ||
    account.value.accountKind !== "demo" ||
    account.value.environment !== "demo" ||
    account.value.synthetic !== true ||
    !account.value.active ||
    membership.value.accountKind !== "demo" ||
    membership.value.synthetic !== true ||
    !membership.value.active ||
    membership.value.userId !== actorId ||
    scope.value.accountId !== account.value.accountId ||
    scope.value.userId !== actorId ||
    scope.value.membershipRole !== membership.value.role
  ) {
    return Object.freeze({ kind: "ambiguous" });
  }

  if (membership.value.role !== "owner" && membership.value.role !== "operator") {
    return Object.freeze({ kind: "ambiguous" });
  }
  if (!allowedRoles.has(membership.value.role)) {
    return Object.freeze({ kind: roleMismatchIsDistinct ? "role_mismatch" : "ambiguous" });
  }

  return Object.freeze({
    kind: "ready",
    workspace: workspace(account.value.accountId, membership.value.role),
    membershipId: membership.value.membershipId
  });
}

function isInsertedDemoAccount(rows: readonly QueryRow[], workspaceId: string): boolean {
  const row = rows[0];
  return (
    rows.length === 1 &&
    row?.id === workspaceId &&
    row.kind === "demo" &&
    row.environment === "demo" &&
    row.synthetic === true &&
    row.status === "active" &&
    row.deleted_at === null
  );
}

function isInsertedOwnerMembership(
  rows: readonly QueryRow[],
  membershipId: string,
  workspaceId: string,
  actorId: string
): boolean {
  return isInsertedMembershipForActor(rows, workspaceId, actorId, "owner", membershipId);
}

function isInsertedMembershipForActor(
  rows: readonly QueryRow[],
  workspaceId: string,
  actorId: string,
  role: SyntheticTrialMembershipRole,
  expectedMembershipId?: string
): boolean {
  const row = rows[0];
  return (
    rows.length === 1 &&
    (expectedMembershipId === undefined || row?.id === expectedMembershipId) &&
    row.account_id === workspaceId &&
    row.account_kind === "demo" &&
    row.synthetic === true &&
    row.user_id === actorId &&
    row.role === role &&
    row.status === "active" &&
    row.deleted_at === null
  );
}

function mapCaseSummaryLookupRows(
  rows: readonly QueryRow[]
): CaseProofSyntheticTrialCaseSummaryLookupResult {
  const first = rows[0];
  if (!first) {
    return caseSummaryLookupResult("ambiguous");
  }
  const workspaceCount = Number(first.workspace_count);
  const membershipCount = Number(first.membership_count);
  if (workspaceCount === 0 && membershipCount === 0 && first.scoped_workspace_id == null) {
    return caseSummaryLookupResult("not_found");
  }
  if (
    workspaceCount !== 1 ||
    membershipCount !== 1 ||
    typeof first.scoped_workspace_id !== "string" ||
    !UUID_PATTERN.test(first.scoped_workspace_id)
  ) {
    return caseSummaryLookupResult("ambiguous");
  }

  const summaries = mapCaseSummaryRows(rows, first.scoped_workspace_id);
  return summaries === null
    ? caseSummaryLookupResult("ambiguous")
    : caseSummaryLookupResult("ready", first.scoped_workspace_id, summaries);
}

function mapCaseSummaryRows(
  rows: readonly QueryRow[],
  workspaceId: string
): readonly CaseProofSyntheticTrialCaseSummary[] | null {
  if (rows.length !== CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT) {
    return null;
  }

  const summaries = rows.map((row) => mapCaseSummaryRow(row, workspaceId));
  if (summaries.some((summary) => summary === null)) {
    return null;
  }
  const mapped = summaries as CaseProofSyntheticTrialCaseSummary[];
  const expectedOrders = CASE_SUMMARY_FIXTURES.map((fixture) => fixture.displayOrder);
  if (
    new Set(mapped.map((summary) => summary.summaryId)).size !== mapped.length ||
    mapped.some((summary, index) => summary.displayOrder !== expectedOrders[index])
  ) {
    return null;
  }
  return Object.freeze(mapped.map((summary) => Object.freeze({ ...summary })));
}

function mapCaseSummaryRow(
  row: QueryRow,
  workspaceId: string
): CaseProofSyntheticTrialCaseSummary | null {
  if (
    row.workspace_id !== workspaceId ||
    row.account_kind !== "demo" ||
    row.synthetic !== true ||
    typeof row.summary_id !== "string" ||
    !UUID_PATTERN.test(row.summary_id) ||
    typeof row.display_order !== "number" ||
    !Number.isSafeInteger(row.display_order) ||
    typeof row.summary_label !== "string" ||
    row.summary_label.trim() !== row.summary_label ||
    row.summary_label.length < 1 ||
    row.summary_label.length > 120 ||
    typeof row.case_type !== "string" ||
    row.case_type.trim() !== row.case_type ||
    row.case_type.length < 1 ||
    row.case_type.length > 80 ||
    !["needs_review", "ready", "completed"].includes(String(row.workflow_status)) ||
    !["routine", "urgent", "rush"].includes(String(row.priority)) ||
    !["missing_information", "ready_for_review", "reference_complete"].includes(
      String(row.readiness_status)
    ) ||
    row.summary_status !== "active" ||
    row.deleted_at !== null ||
    !isTimestamp(row.created_at) ||
    !isTimestamp(row.updated_at)
  ) {
    return null;
  }
  return Object.freeze({
    summaryId: row.summary_id,
    displayOrder: row.display_order,
    summaryLabel: row.summary_label,
    caseType: row.case_type,
    workflowStatus: row.workflow_status as CaseProofSyntheticTrialCaseSummary["workflowStatus"],
    priority: row.priority as CaseProofSyntheticTrialCaseSummary["priority"],
    readinessStatus: row.readiness_status as CaseProofSyntheticTrialCaseSummary["readinessStatus"]
  });
}

function caseSummaryLookupResult(
  status: CaseProofSyntheticTrialCaseSummaryLookupResult["status"],
  workspaceId?: string,
  summaries?: readonly CaseProofSyntheticTrialCaseSummary[]
): CaseProofSyntheticTrialCaseSummaryLookupResult {
  if (status === "ready" && workspaceId && summaries) {
    return Object.freeze({
      status,
      workspaceId,
      summaries: Object.freeze(summaries.map((summary) => Object.freeze({ ...summary })))
    });
  }
  return Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function mapSyntheticLabRouteLookupRows(
  rows: readonly QueryRow[],
  actorId: string
): CaseProofSyntheticTrialLabRouteLookupResult {
  const first = rows[0];
  if (!first) {
    return labRouteLookupResult("ambiguous");
  }
  const workspaceCount = Number(first.workspace_count);
  const membershipCount = Number(first.membership_count);
  if (workspaceCount === 0 && membershipCount === 0) {
    return labRouteLookupResult("not_found");
  }
  if (
    workspaceCount !== 1 ||
    membershipCount !== 1 ||
    rows.some(
      (row) => Number(row.workspace_count) !== workspaceCount || Number(row.membership_count) !== membershipCount
    )
  ) {
    return labRouteLookupResult("ambiguous");
  }

  const allowedRoles = new Set<SyntheticTrialMembershipRole>(["owner", "operator"]);
  const accesses = rows.map((row) => mapActorWorkspaceRow(row, actorId, allowedRoles, false));
  const access = accesses[0];
  if (
    !access ||
    access.kind !== "ready" ||
    accesses.some(
      (candidate) =>
        candidate.kind !== "ready" ||
        candidate.membershipId !== access.membershipId ||
        candidate.workspace.workspaceId !== access.workspace.workspaceId ||
        candidate.workspace.membershipRole !== access.workspace.membershipRole
    )
  ) {
    return labRouteLookupResult("ambiguous");
  }

  const workspaceId = access.workspace.workspaceId;
  const summaries = mapCaseSummaryRows(
    rows.map((row) => ({
      workspace_id: row.summary_workspace_id,
      account_kind: row.summary_account_kind,
      synthetic: row.summary_synthetic,
      summary_id: row.summary_id,
      display_order: row.display_order,
      summary_label: row.summary_label,
      case_type: row.case_type,
      workflow_status: row.workflow_status,
      priority: row.priority,
      readiness_status: row.readiness_status,
      summary_status: row.summary_status,
      created_at: row.summary_created_at,
      updated_at: row.summary_updated_at,
      deleted_at: row.summary_deleted_at
    })),
    workspaceId
  );
  if (summaries === null) {
    return labRouteLookupResult("ambiguous");
  }

  const labRoutes = rows.map((row) => mapSyntheticLabRouteRow(row, workspaceId));
  const labRoute = labRoutes[0];
  if (
    !labRoute ||
    labRoutes.some(
      (candidate) =>
        candidate === null || candidate.labDirectoryEntryId !== labRoute.labDirectoryEntryId
    )
  ) {
    return labRouteLookupResult("ambiguous");
  }

  const summaryBindings = summaries.map((summary) =>
    Object.freeze({
      summaryId: summary.summaryId,
      displayOrder: summary.displayOrder,
      labDirectoryEntryId: labRoute.labDirectoryEntryId
    })
  );
  return labRouteLookupResult("ready", workspaceId, labRoute, summaryBindings);
}

function mapSyntheticLabRouteRow(
  row: QueryRow,
  workspaceId: string
): CaseProofSyntheticTrialLabRoute | null {
  if (
    typeof row.lab_id !== "string" ||
    !UUID_PATTERN.test(row.lab_id) ||
    row.lab_created_by_account_id !== workspaceId ||
    row.lab_entry_kind !== "unmanaged_lab" ||
    row.lab_display_name !== SYNTHETIC_LAB_DISPLAY_NAME ||
    row.lab_connection_status !== "active" ||
    row.lab_caseproof_verification_status !== "not_applicable" ||
    row.lab_owning_account_id !== null ||
    row.lab_linked_caseproof_account_id !== null ||
    row.lab_synthetic !== true ||
    row.lab_deleted_at !== null ||
    !isValidTimestamp(row.lab_created_at) ||
    !isValidTimestamp(row.lab_updated_at)
  ) {
    return null;
  }
  return Object.freeze({
    labDirectoryEntryId: row.lab_id,
    displayName: SYNTHETIC_LAB_DISPLAY_NAME,
    routeMode: "manual_review",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    synthetic: true
  });
}

function labRouteLookupResult(
  status: CaseProofSyntheticTrialLabRouteLookupResult["status"],
  workspaceId?: string,
  labRoute?: CaseProofSyntheticTrialLabRoute,
  summaryBindings?: readonly CaseProofSyntheticTrialLabRouteSummaryBinding[]
): CaseProofSyntheticTrialLabRouteLookupResult {
  if (status === "ready" && workspaceId && labRoute && summaryBindings) {
    return Object.freeze({
      status,
      workspaceId,
      labRoute: Object.freeze({ ...labRoute }),
      summaryBindings: Object.freeze(summaryBindings.map((binding) => Object.freeze({ ...binding })))
    });
  }
  return Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function mapSelectedSyntheticLabRouteRows(
  rows: readonly QueryRow[],
  workspaceId: string
): CaseProofSyntheticTrialLabRoute | null {
  if (rows.length !== 1) {
    return null;
  }
  const row = rows[0];
  return mapSyntheticLabRouteRow(
    {
      lab_id: row.id,
      lab_created_by_account_id: row.created_by_account_id,
      lab_entry_kind: row.entry_kind,
      lab_display_name: row.display_name,
      lab_connection_status: row.connection_status,
      lab_caseproof_verification_status: row.caseproof_verification_status,
      lab_owning_account_id: row.owning_account_id,
      lab_linked_caseproof_account_id: row.linked_caseproof_account_id,
      lab_synthetic: row.synthetic,
      lab_created_at: row.created_at,
      lab_updated_at: row.updated_at,
      lab_deleted_at: row.deleted_at
    },
    workspaceId
  );
}

function matchesSummaryProjection(
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  projection: readonly Readonly<{ summaryId: string; displayOrder: number }>[]
): boolean {
  return (
    projection.length === summaries.length &&
    projection.every(
      (entry, index) =>
        entry.summaryId === summaries[index]?.summaryId &&
        entry.displayOrder === summaries[index]?.displayOrder
    )
  );
}

function participantStatusForSnapshot(
  actorWorkspace: CaseProofSyntheticTrialWorkspaceRecord,
  actorId: string,
  invitationRows: readonly QueryRow[],
  currentInvitation: ReturnType<typeof mapOwnerInvitationRows>,
  membershipSet: ReturnType<typeof mapWorkspaceResetMembershipRows>
): CaseProofSyntheticTrialWorkspaceSnapshot["participantStatus"] | null {
  if (currentInvitation === "ambiguous" || membershipSet === null) {
    return null;
  }
  const memberships = [...membershipSet.byId.values()];
  const owners = memberships.filter((membership) => membership.role === "owner");
  const operators = memberships.filter((membership) => membership.role === "operator");
  const owner = owners[0];
  if (
    owners.length !== 1 ||
    !owner ||
    (actorWorkspace.membershipRole === "owner" && owner.userId !== actorId) ||
    (actorWorkspace.membershipRole === "operator" && operators[0]?.userId !== actorId)
  ) {
    return null;
  }

  if (currentInvitation === null) {
    return operators.length === 0 && actorWorkspace.membershipRole === "owner"
      ? "not_invited"
      : null;
  }
  const invitationRow = invitationRows[0];
  if (!invitationRow || invitationRow.created_by_user_id !== owner.userId) {
    return null;
  }
  if (currentInvitation.status === "pending") {
    return operators.length === 0 && actorWorkspace.membershipRole === "owner"
      ? "claim_pending"
      : null;
  }
  if (currentInvitation.status !== "accepted" || operators.length !== 1) {
    return null;
  }
  const operator = operators[0];
  return operator && invitationRow.accepted_by_user_id === operator.userId ? "joined" : null;
}

function workspaceSnapshot(
  currentWorkspace: CaseProofSyntheticTrialWorkspaceRecord,
  participantStatus: CaseProofSyntheticTrialWorkspaceSnapshot["participantStatus"],
  currentOnboardingProgress: CaseProofSyntheticTrialOnboardingProgress,
  caseSummaries: readonly CaseProofSyntheticTrialCaseSummary[],
  labRoute: CaseProofSyntheticTrialLabRoute,
  summaryBindings: readonly CaseProofSyntheticTrialLabRouteSummaryBinding[],
  currentReviewProgress: readonly CaseProofSyntheticTrialReviewProgress[],
  handoffRehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[],
  reportBackState: CaseProofSyntheticTrialWorkspaceSnapshot["reportBackState"],
  currentReportBack: CaseProofSyntheticTrialReportBack | null,
  currentEvaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null
): CaseProofSyntheticTrialWorkspaceSnapshot {
  return Object.freeze({
    workspace: Object.freeze({ ...currentWorkspace }),
    participantStatus,
    onboardingProgress: onboardingProgress(
      currentOnboardingProgress.workspaceId,
      currentOnboardingProgress.completedStepIds,
      currentOnboardingProgress.revision
    ),
    caseSummaries: Object.freeze(caseSummaries.map((summary) => Object.freeze({ ...summary }))),
    labRoute: Object.freeze({ ...labRoute }),
    summaryBindings: Object.freeze(
      summaryBindings.map((binding) => Object.freeze({ ...binding }))
    ),
    reviewProgress: Object.freeze(
      currentReviewProgress.map((progress) =>
        reviewProgress(
          progress.workspaceId,
          progress.summaryId,
          progress.displayOrder,
          progress.completedCheckpointIds,
          progress.revision
        )
      )
    ),
    handoffRehearsals: Object.freeze(
      handoffRehearsals.map((rehearsal) =>
        handoffRehearsal(
          rehearsal.workspaceId,
          rehearsal.summaryId,
          rehearsal.displayOrder,
          rehearsal.labDirectoryEntryId,
          rehearsal.state,
          rehearsal.followUpRequired,
          rehearsal.revision
        )
      )
    ),
    reportBackState,
    reportBack:
      currentReportBack === null
        ? null
        : reportBack(
            currentReportBack.workspaceId,
            currentReportBack,
            currentReportBack.revision
          ),
    evaluationReceipt:
      currentEvaluationReceipt === null
        ? null
        : evaluationReceipt(
            currentEvaluationReceipt.workspaceId,
            currentEvaluationReceipt.sourceReportBackRevision,
            currentEvaluationReceipt.recordedAt
          )
  });
}

function snapshotLookupResult(
  status: CaseProofSyntheticTrialWorkspaceSnapshotLookupResult["status"],
  snapshot?: CaseProofSyntheticTrialWorkspaceSnapshot
): CaseProofSyntheticTrialWorkspaceSnapshotLookupResult {
  return status === "ready" && snapshot
    ? Object.freeze({ status, snapshot })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function isSafeActorId(actorId: string): boolean {
  return /^[A-Za-z0-9._:-]{1,160}$/u.test(actorId);
}

function workspace(
  workspaceId: string,
  membershipRole: SyntheticTrialMembershipRole = "owner"
): CaseProofSyntheticTrialWorkspaceRecord {
  return Object.freeze({
    workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole
  });
}

function invitation(
  invitationId: string,
  workspaceId: string,
  status: CaseProofSyntheticTrialInvitationStatus,
  createdAt: string,
  acceptedAt: string | null
): CaseProofSyntheticTrialInvitationRecord {
  return Object.freeze({
    invitationId,
    workspaceId,
    status,
    participantRole: "operator",
    delivery: "manual_code_only",
    publicLink: "disabled",
    createdAt,
    acceptedAt
  });
}

function lookupResult(
  status: CaseProofSyntheticTrialWorkspaceLookupResult["status"],
  currentWorkspace?: CaseProofSyntheticTrialWorkspaceRecord
): CaseProofSyntheticTrialWorkspaceLookupResult {
  if (status === "ready") {
    return currentWorkspace === undefined
      ? Object.freeze({ status: "ambiguous" })
      : Object.freeze({
          status: "ready",
          workspace: workspace(currentWorkspace.workspaceId, currentWorkspace.membershipRole)
        });
  }

  return Object.freeze({ status });
}

function createResult(
  status: CaseProofSyntheticTrialWorkspaceCreateResult["status"],
  currentWorkspace?: CaseProofSyntheticTrialWorkspaceRecord
): CaseProofSyntheticTrialWorkspaceCreateResult {
  return (status === "created" || status === "existing") && currentWorkspace !== undefined
    ? Object.freeze({
        status,
        workspace: workspace(currentWorkspace.workspaceId, currentWorkspace.membershipRole)
      })
    : Object.freeze({ status: status === "unavailable" ? "unavailable" : "ambiguous" });
}

function resetResult(
  status: CaseProofSyntheticTrialWorkspaceResetResult["status"]
): CaseProofSyntheticTrialWorkspaceResetResult {
  return Object.freeze({ status });
}

function invitationLookupResult(
  status: CaseProofSyntheticTrialInvitationLookupResult["status"],
  currentInvitation?: CaseProofSyntheticTrialInvitationRecord | null | "ambiguous"
): CaseProofSyntheticTrialInvitationLookupResult {
  if (status === "ready") {
    if (currentInvitation === "ambiguous" || currentInvitation === undefined) {
      return Object.freeze({ status: "ambiguous" });
    }
    return Object.freeze({
      status,
      invitation:
        currentInvitation === null
          ? null
          : invitation(
              currentInvitation.invitationId,
              currentInvitation.workspaceId,
              currentInvitation.status,
              currentInvitation.createdAt,
              currentInvitation.acceptedAt
            )
    });
  }
  return Object.freeze({ status });
}

function invitationCreateResult(
  status: CaseProofSyntheticTrialInvitationCreateResult["status"],
  currentInvitation?: CaseProofSyntheticTrialInvitationRecord,
  claimCode?: string
): CaseProofSyntheticTrialInvitationCreateResult {
  if (status === "created" && currentInvitation !== undefined && claimCode !== undefined) {
    return Object.freeze({
      status,
      invitation: invitation(
        currentInvitation.invitationId,
        currentInvitation.workspaceId,
        currentInvitation.status,
        currentInvitation.createdAt,
        currentInvitation.acceptedAt
      ),
      claimCode
    });
  }
  return Object.freeze({
    status:
      status === "not_found" ||
      status === "stale" ||
      status === "already_exists" ||
      status === "unavailable"
        ? status
        : "ambiguous"
  });
}

function invitationRevokeResult(
  status: CaseProofSyntheticTrialInvitationRevokeResult["status"]
): CaseProofSyntheticTrialInvitationRevokeResult {
  return Object.freeze({ status });
}

function invitationReplaceResult(
  status: CaseProofSyntheticTrialInvitationReplaceResult["status"],
  currentInvitation?: CaseProofSyntheticTrialInvitationRecord,
  claimCode?: string
): CaseProofSyntheticTrialInvitationReplaceResult {
  if (status === "replaced" && currentInvitation !== undefined && claimCode !== undefined) {
    return Object.freeze({
      status,
      invitation: invitation(
        currentInvitation.invitationId,
        currentInvitation.workspaceId,
        currentInvitation.status,
        currentInvitation.createdAt,
        currentInvitation.acceptedAt
      ),
      claimCode
    });
  }
  return Object.freeze({
    status:
      status === "not_found" || status === "stale" || status === "unavailable"
        ? status
        : "ambiguous"
  });
}

function invitationAcceptResult(
  status: CaseProofSyntheticTrialInvitationAcceptResult["status"],
  currentWorkspace?: CaseProofSyntheticTrialWorkspaceRecord
): CaseProofSyntheticTrialInvitationAcceptResult {
  if (status === "accepted") {
    return currentWorkspace === undefined
      ? Object.freeze({ status: "ambiguous" })
      : Object.freeze({
          status,
          workspace: workspace(
            currentWorkspace.workspaceId,
            currentWorkspace.membershipRole
          )
        });
  }
  return Object.freeze({
    status:
      status === "not_found" ||
      status === "already_active" ||
      status === "already_accepted" ||
      status === "unavailable"
        ? status
        : "ambiguous"
  });
}

function onboardingLookupResult(
  status: CaseProofSyntheticTrialOnboardingProgressLookupResult["status"],
  progress?: CaseProofSyntheticTrialOnboardingProgress
): CaseProofSyntheticTrialOnboardingProgressLookupResult {
  return status === "ready" && progress !== undefined
    ? Object.freeze({
        status,
        progress: onboardingProgress(progress.workspaceId, progress.completedStepIds, progress.revision)
      })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function onboardingSaveResult(
  status: CaseProofSyntheticTrialOnboardingProgressSaveResult["status"],
  progress?: CaseProofSyntheticTrialOnboardingProgress
): CaseProofSyntheticTrialOnboardingProgressSaveResult {
  return status === "saved" && progress !== undefined
    ? Object.freeze({
        status,
        progress: onboardingProgress(progress.workspaceId, progress.completedStepIds, progress.revision)
      })
    : Object.freeze({ status: status === "saved" ? "ambiguous" : status });
}

function reviewProgressLookupResult(
  status: CaseProofSyntheticTrialReviewProgressLookupResult["status"],
  workspaceId?: string,
  progress?: readonly CaseProofSyntheticTrialReviewProgress[]
): CaseProofSyntheticTrialReviewProgressLookupResult {
  if (status === "ready" && workspaceId && progress) {
    return Object.freeze({
      status,
      workspaceId,
      progress: Object.freeze(
        progress.map((entry) =>
          reviewProgress(
            entry.workspaceId,
            entry.summaryId,
            entry.displayOrder,
            entry.completedCheckpointIds,
            entry.revision
          )
        )
      )
    });
  }
  return Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function reviewProgressSaveResult(
  status: CaseProofSyntheticTrialReviewProgressSaveResult["status"],
  progress?: CaseProofSyntheticTrialReviewProgress
): CaseProofSyntheticTrialReviewProgressSaveResult {
  return status === "saved" && progress !== undefined
    ? Object.freeze({
        status,
        progress: reviewProgress(
          progress.workspaceId,
          progress.summaryId,
          progress.displayOrder,
          progress.completedCheckpointIds,
          progress.revision
        )
      })
    : Object.freeze({ status: status === "saved" ? "ambiguous" : status });
}

function missingInformationResolutionLookupResult(
  status: CaseProofSyntheticTrialMissingInformationResolutionLookupResult["status"],
  workspaceId?: string,
  resolution?: CaseProofSyntheticTrialMissingInformationResolution | null
): CaseProofSyntheticTrialMissingInformationResolutionLookupResult {
  return status === "ready" && workspaceId !== undefined && resolution !== undefined
    ? Object.freeze({
        status,
        workspaceId,
        resolution:
          resolution === null
            ? null
            : missingInformationResolution(
                resolution.workspaceId,
                resolution.summaryId,
                resolution.displayOrder,
                resolution.sourceReviewRevision
              )
      })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function missingInformationResolutionSaveResult(
  status: CaseProofSyntheticTrialMissingInformationResolutionSaveResult["status"],
  resolution?: CaseProofSyntheticTrialMissingInformationResolution
): CaseProofSyntheticTrialMissingInformationResolutionSaveResult {
  return (status === "saved" || status === "existing") && resolution !== undefined
    ? Object.freeze({
        status,
        resolution: missingInformationResolution(
          resolution.workspaceId,
          resolution.summaryId,
          resolution.displayOrder,
          resolution.sourceReviewRevision
        )
      })
    : Object.freeze({
        status: status === "saved" || status === "existing" ? "ambiguous" : status
      });
}

function productionHoldChoiceLookupResult(
  status: CaseProofSyntheticTrialProductionHoldChoiceLookupResult["status"],
  workspaceId?: string,
  productionHoldChoiceValue?: CaseProofSyntheticTrialProductionHoldChoice | null
): CaseProofSyntheticTrialProductionHoldChoiceLookupResult {
  return status === "ready" && workspaceId !== undefined && productionHoldChoiceValue !== undefined
    ? Object.freeze({
        status,
        workspaceId,
        productionHoldChoice:
          productionHoldChoiceValue === null
            ? null
            : productionHoldChoice(
                productionHoldChoiceValue.workspaceId,
                productionHoldChoiceValue.summaryId,
                productionHoldChoiceValue.displayOrder,
                productionHoldChoiceValue.choice,
                productionHoldChoiceValue.revision,
                productionHoldChoiceValue.sourceReviewRevision
              )
      })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function productionHoldChoiceSaveResult(
  status: CaseProofSyntheticTrialProductionHoldChoiceSaveResult["status"],
  recorded?: CaseProofSyntheticTrialProductionHoldChoice
): CaseProofSyntheticTrialProductionHoldChoiceSaveResult {
  return (status === "saved" || status === "existing") && recorded !== undefined
    ? Object.freeze({
        status,
        productionHoldChoice: productionHoldChoice(
          recorded.workspaceId,
          recorded.summaryId,
          recorded.displayOrder,
          recorded.choice,
          recorded.revision,
          recorded.sourceReviewRevision
        )
      })
    : Object.freeze({
        status: status === "saved" || status === "existing" ? "ambiguous" : status
      });
}

function handoffRehearsalLookupResult(
  status: CaseProofSyntheticTrialHandoffRehearsalLookupResult["status"],
  workspaceId?: string,
  rehearsals?: readonly CaseProofSyntheticTrialHandoffRehearsal[]
): CaseProofSyntheticTrialHandoffRehearsalLookupResult {
  if (status === "ready" && workspaceId && rehearsals) {
    return Object.freeze({
      status,
      workspaceId,
      rehearsals: Object.freeze(
        rehearsals.map((rehearsal) =>
          handoffRehearsal(
            rehearsal.workspaceId,
            rehearsal.summaryId,
            rehearsal.displayOrder,
            rehearsal.labDirectoryEntryId,
            rehearsal.state,
            rehearsal.followUpRequired,
            rehearsal.revision
          )
        )
      )
    });
  }
  return Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function handoffRehearsalSaveResult(
  status: CaseProofSyntheticTrialHandoffRehearsalSaveResult["status"],
  rehearsal?: CaseProofSyntheticTrialHandoffRehearsal
): CaseProofSyntheticTrialHandoffRehearsalSaveResult {
  return status === "saved" && rehearsal !== undefined
    ? Object.freeze({
        status,
        rehearsal: handoffRehearsal(
          rehearsal.workspaceId,
          rehearsal.summaryId,
          rehearsal.displayOrder,
          rehearsal.labDirectoryEntryId,
          rehearsal.state,
          rehearsal.followUpRequired,
          rehearsal.revision
        )
      })
    : Object.freeze({ status: status === "saved" ? "ambiguous" : status });
}

function reportBackLookupResult(
  status: CaseProofSyntheticTrialReportBackLookupResult["status"],
  currentReportBack?: CaseProofSyntheticTrialReportBack
): CaseProofSyntheticTrialReportBackLookupResult {
  return status === "ready" && currentReportBack !== undefined
    ? Object.freeze({
        status,
        reportBack: reportBack(
          currentReportBack.workspaceId,
          currentReportBack,
          currentReportBack.revision
        )
      })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function participantReportBackLookupResult(
  status: CaseProofSyntheticTrialParticipantReportBackLookupResult["status"],
  currentParticipantReportBack?: CaseProofSyntheticTrialParticipantReportBack
): CaseProofSyntheticTrialParticipantReportBackLookupResult {
  if (status !== "ready") {
    return Object.freeze({ status });
  }
  if (
    !currentParticipantReportBack ||
    (currentParticipantReportBack.participantStatus === "not_invited" &&
      currentParticipantReportBack.stage !== "not_prepared") ||
    (currentParticipantReportBack.participantStatus === "claim_pending" &&
      currentParticipantReportBack.stage !== "ready_for_tester") ||
    (currentParticipantReportBack.participantStatus === "joined" &&
      !["joined", "setup", "review", "report_back", "readout"].includes(
        currentParticipantReportBack.stage
      )) ||
    (currentParticipantReportBack.participantStatus !== "joined" &&
      (currentParticipantReportBack.reportBack !== null ||
        currentParticipantReportBack.evaluationReceipt !== null ||
        currentParticipantReportBack.observation !== null)) ||
    (!["report_back", "readout"].includes(currentParticipantReportBack.stage) &&
      currentParticipantReportBack.reportBack !== null) ||
    (currentParticipantReportBack.stage === "readout" &&
      currentParticipantReportBack.evaluationReceipt === null) ||
    (currentParticipantReportBack.stage !== "readout" &&
      currentParticipantReportBack.evaluationReceipt !== null) ||
    (currentParticipantReportBack.stage !== "readout" &&
      currentParticipantReportBack.observation !== null) ||
    (currentParticipantReportBack.reportBack !== null &&
      currentParticipantReportBack.reportBack.workspaceId !==
        currentParticipantReportBack.workspaceId) ||
    (currentParticipantReportBack.evaluationReceipt !== null &&
      (currentParticipantReportBack.reportBack === null ||
        currentParticipantReportBack.evaluationReceipt.workspaceId !==
          currentParticipantReportBack.workspaceId ||
        currentParticipantReportBack.evaluationReceipt.sourceReportBackRevision !==
          currentParticipantReportBack.reportBack.revision)) ||
    (currentParticipantReportBack.observation !== null &&
      (currentParticipantReportBack.evaluationReceipt === null ||
        currentParticipantReportBack.observation.workspaceId !==
          currentParticipantReportBack.workspaceId ||
        currentParticipantReportBack.observation.sourceReportBackRevision !==
          currentParticipantReportBack.evaluationReceipt.sourceReportBackRevision))
  ) {
    return Object.freeze({ status: "ambiguous" });
  }
  return Object.freeze({
    status,
    participantReportBack: participantReportBack(
      currentParticipantReportBack.workspaceId,
      currentParticipantReportBack.participantStatus,
      currentParticipantReportBack.stage,
      currentParticipantReportBack.reportBack,
      currentParticipantReportBack.evaluationReceipt,
      currentParticipantReportBack.observation
    )
  });
}

function reportBackSaveResult(
  status: CaseProofSyntheticTrialReportBackSaveResult["status"],
  currentReportBack?: CaseProofSyntheticTrialReportBack
): CaseProofSyntheticTrialReportBackSaveResult {
  return status === "saved" && currentReportBack !== undefined
    ? Object.freeze({
        status,
        reportBack: reportBack(
          currentReportBack.workspaceId,
          currentReportBack,
          currentReportBack.revision
        )
      })
    : Object.freeze({ status: status === "saved" ? "ambiguous" : status });
}

function evaluationReceiptSaveResult(
  status: CaseProofSyntheticTrialEvaluationReceiptSaveResult["status"],
  currentEvaluationReceipt?: CaseProofSyntheticTrialEvaluationReceipt
): CaseProofSyntheticTrialEvaluationReceiptSaveResult {
  return status === "saved" && currentEvaluationReceipt !== undefined
    ? Object.freeze({
        status,
        evaluationReceipt: evaluationReceipt(
          currentEvaluationReceipt.workspaceId,
          currentEvaluationReceipt.sourceReportBackRevision,
          currentEvaluationReceipt.recordedAt
        )
      })
    : Object.freeze({ status: status === "saved" ? "ambiguous" : status });
}

function observationSaveResult(
  status: CaseProofSyntheticTrialObservationSaveResult["status"],
  currentObservation?: CaseProofSyntheticTrialObservation
): CaseProofSyntheticTrialObservationSaveResult {
  return (status === "saved" || status === "existing") && currentObservation
    ? Object.freeze({
        status,
        observation: observation(
          currentObservation.workspaceId,
          currentObservation.observationVersion,
          currentObservation.sourceReportBackRevision,
          currentObservation.frictionCategories,
          currentObservation.facilitatedSessionContext,
          currentObservation.recordedAt
        )
      })
    : Object.freeze({
        status: status === "saved" || status === "existing" ? "ambiguous" : status
      });
}

function followUpRetestLookupResult(
  status: CaseProofSyntheticTrialFollowUpRetestLookupResult["status"],
  currentFollowUpRetest?: CaseProofSyntheticTrialFollowUpRetest | null
): CaseProofSyntheticTrialFollowUpRetestLookupResult {
  return status === "ready" && currentFollowUpRetest !== undefined
    ? Object.freeze({
        status,
        followUpRetest:
          currentFollowUpRetest === null
            ? null
            : followUpRetest(
                currentFollowUpRetest.workspaceId,
                currentFollowUpRetest.sourceReportBackRevision,
                currentFollowUpRetest.focusCategories,
                currentFollowUpRetest.facilitatedSessionContext,
                currentFollowUpRetest.preparedAt
              )
      })
    : Object.freeze({ status: status === "ready" ? "ambiguous" : status });
}

function followUpRetestPrepareResult(
  status: CaseProofSyntheticTrialFollowUpRetestPrepareResult["status"],
  currentFollowUpRetest?: CaseProofSyntheticTrialFollowUpRetest
): CaseProofSyntheticTrialFollowUpRetestPrepareResult {
  return (status === "prepared" || status === "existing") && currentFollowUpRetest
    ? Object.freeze({
        status,
        followUpRetest: followUpRetest(
          currentFollowUpRetest.workspaceId,
          currentFollowUpRetest.sourceReportBackRevision,
          currentFollowUpRetest.focusCategories,
          currentFollowUpRetest.facilitatedSessionContext,
          currentFollowUpRetest.preparedAt
        )
      })
    : Object.freeze({
        status: status === "prepared" || status === "existing" ? "ambiguous" : status
      });
}

type TransactionDecision<T> = Readonly<{
  action: "commit" | "rollback";
  result: T;
}>;

function commitTransaction<T>(result: T): TransactionDecision<T> {
  return Object.freeze({ action: "commit", result });
}

function rollbackTransaction<T>(result: T): TransactionDecision<T> {
  return Object.freeze({ action: "rollback", result });
}

function hasConnectionProvider(
  client: CaseProofSyntheticTrialWorkspaceStoreClient
): client is CaseProofSyntheticTrialWorkspaceStoreConnectionProvider {
  return typeof (client as { connect?: unknown }).connect === "function";
}

async function acquireActorWorkspaceLocks(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  actorId: string,
  workspaceId: string
): Promise<void> {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtext(lock_key::text))
       FROM (
         SELECT unnest($1::text[]) AS lock_key
         ORDER BY lock_key
       ) AS ordered_locks`,
    [[actorId, workspaceId].sort()]
  );
}

async function acquireActorWorkspaceLocksSequentially(
  client: CaseProofSyntheticTrialWorkspaceStoreQueryClient,
  actorId: string,
  workspaceId: string
): Promise<void> {
  for (const lockKey of [actorId, workspaceId].sort()) {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [lockKey]);
  }
}

async function withTransaction<T>(
  client: CaseProofSyntheticTrialWorkspaceStoreClient,
  work: (
    transactionClient: CaseProofSyntheticTrialWorkspaceStoreQueryClient
  ) => Promise<TransactionDecision<T>>,
  failClosedResult: T
): Promise<T> {
  let transactionClient: CaseProofSyntheticTrialWorkspaceStoreTransactionClient | null = null;
  let transactionStarted = false;

  try {
    transactionClient = hasConnectionProvider(client) ? await client.connect() : null;
    const queryClient = transactionClient ?? client;

    await queryClient.query("BEGIN");
    transactionStarted = true;

    const decision = await work(queryClient);
    await queryClient.query(decision.action === "commit" ? "COMMIT" : "ROLLBACK");
    transactionStarted = false;

    return decision.result;
  } catch {
    if (transactionStarted) {
      try {
        await (transactionClient ?? client).query("ROLLBACK");
      } catch {
        // Preserve the fail-closed result even if the transaction is already closed.
      }
    }
    return failClosedResult;
  } finally {
    transactionClient?.release();
  }
}

async function withRepeatableReadOnlyTransaction<T>(
  client: CaseProofSyntheticTrialWorkspaceStoreConnectionProvider,
  work: (
    transactionClient: CaseProofSyntheticTrialWorkspaceStoreQueryClient
  ) => Promise<TransactionDecision<T>>,
  failClosedResult: T
): Promise<T> {
  let transactionClient: CaseProofSyntheticTrialWorkspaceStoreTransactionClient | null = null;
  let transactionStarted = false;
  try {
    transactionClient = await client.connect();
    await transactionClient.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    transactionStarted = true;
    const decision = await work(transactionClient);
    await transactionClient.query(decision.action === "commit" ? "COMMIT" : "ROLLBACK");
    transactionStarted = false;
    return decision.result;
  } catch {
    if (transactionStarted && transactionClient) {
      try {
        await transactionClient.query("ROLLBACK");
      } catch {
        // Preserve the fail-closed result if the database already closed the transaction.
      }
    }
    return failClosedResult;
  } finally {
    transactionClient?.release();
  }
}
