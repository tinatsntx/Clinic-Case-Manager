import { randomUUID } from "node:crypto";
import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow
} from "./caseProofAccountStoreContract";
import {
  CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT,
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
} from "./caseProofSyntheticTrialWorkspaceStore";
import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialCaseSummaryLookupResult,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingProgressLookupResult,
  CaseProofSyntheticTrialOnboardingProgressSaveResult,
  CaseProofSyntheticTrialOnboardingStepId,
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
const REVIEW_PROGRESS_TABLE = "caseproof_synthetic_trial_review_progress";
const REPORT_BACK_TABLE = "caseproof_synthetic_trial_report_back";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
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
const REPORT_BACK_COLUMNS = [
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

export class PostgresCaseProofSyntheticTrialWorkspaceStore
  implements CaseProofSyntheticTrialWorkspaceStore
{
  constructor(
    private readonly client: CaseProofSyntheticTrialWorkspaceStoreClient,
    private readonly options: Readonly<{
      caseSummariesEnabled: boolean;
      reviewProgressEnabled?: boolean;
    }> = {
      caseSummariesEnabled: false,
      reviewProgressEnabled: false
    }
  ) {}

  async getForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceLookupResult> {
    if (!isSafeActorId(actorId)) {
      return lookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      return lookupFromRows(candidates.rows, actorId);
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

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
      if (lookup.status === "ambiguous") {
        return rollbackTransaction(createResult("ambiguous"));
      }
      if (lookup.status === "unavailable") {
        return rollbackTransaction(createResult("unavailable"));
      }
      if (lookup.status === "ready") {
        const summariesReady =
          !this.options.caseSummariesEnabled ||
          (await ensureCaseSummaries(transactionClient, lookup.workspace.workspaceId));
        return summariesReady
          ? commitTransaction(createResult("existing", lookup.workspace))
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
    if (!isSafeActorId(actorId)) {
      return resetResult("ambiguous");
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
      if (lookup.status === "ambiguous") {
        return rollbackTransaction(resetResult("ambiguous"));
      }
      if (lookup.status === "unavailable") {
        return rollbackTransaction(resetResult("unavailable"));
      }
      if (lookup.status === "not_found") {
        return rollbackTransaction(resetResult("not_found"));
      }
      if (lookup.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(resetResult("stale"));
      }

      const reportBackTableRows = await transactionClient.query(reportBackTablePresenceSql());
      const reportBackTablePresent = mapReportBackTablePresence(reportBackTableRows.rows);
      if (reportBackTablePresent === null) {
        return rollbackTransaction(resetResult("ambiguous"));
      }

      if (reportBackTablePresent) {
        const removedReportBack = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_report_back
           WHERE workspace_id = $1
             AND user_id = $2
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING workspace_id`,
          [lookup.workspace.workspaceId, actorId]
        );
        if (removedReportBack.rows.length > 1) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      const removedOnboarding = await transactionClient.query(
        `DELETE FROM caseproof_synthetic_trial_onboarding_progress
         WHERE workspace_id = $1
           AND user_id = $2
           AND account_kind = 'demo'
           AND synthetic = TRUE
         RETURNING workspace_id`,
        [lookup.workspace.workspaceId, actorId]
      );
      if (removedOnboarding.rows.length > 1) {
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

      if (reviewProgressTablePresent) {
        const removedReviewProgress = await transactionClient.query(
          `DELETE FROM caseproof_synthetic_trial_review_progress
           WHERE workspace_id = $1
             AND user_id = $2
             AND account_kind = 'demo'
             AND synthetic = TRUE
           RETURNING summary_id`,
          [lookup.workspace.workspaceId, actorId]
        );
        if (
          removedReviewProgress.rows.length > CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT ||
          new Set(removedReviewProgress.rows.map((row) => row.summary_id)).size !==
            removedReviewProgress.rows.length
        ) {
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
          [lookup.workspace.workspaceId]
        );
        if (![0, CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT].includes(revokedSummaries.rows.length)) {
          return rollbackTransaction(resetResult("ambiguous"));
        }
      }

      const revokedMembership = await transactionClient.query(
        `UPDATE caseproof_account_memberships
         SET status = 'revoked',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND account_id = $2
           AND user_id = $3
           AND account_kind = 'demo'
           AND synthetic = TRUE
           AND role = 'owner'
           AND status = 'active'
           AND deleted_at IS NULL
         RETURNING id`,
        [membershipIdFromRows(candidates.rows), lookup.workspace.workspaceId, actorId]
      );
      if (revokedMembership.rows.length !== 1) {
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
        [lookup.workspace.workspaceId]
      );
      if (disabledAccount.rows.length !== 1) {
        return rollbackTransaction(resetResult("stale"));
      }

      return commitTransaction(resetResult("reset"));
    }, resetResult("unavailable"));
  }

  async getOnboardingProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialOnboardingProgressLookupResult> {
    if (!isSafeActorId(actorId)) {
      return onboardingLookupResult("ambiguous");
    }

    try {
      const candidates = await this.client.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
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
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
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
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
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
      const lookup = lookupFromRows(candidates.rows, actorId);
      if (lookup.status !== "ready") {
        return reportBackLookupResult(lookup.status);
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (await this.client.query(reportBackPrerequisitesSql(), [lookup.workspace.workspaceId, actorId])).rows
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
      await transactionClient.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [actorId]);

      const candidates = await transactionClient.query(activeDemoWorkspaceCandidatesSql(), [actorId]);
      const lookup = lookupFromRows(candidates.rows, actorId);
      if (lookup.status !== "ready") {
        return rollbackTransaction(reportBackSaveResult(lookup.status));
      }
      if (lookup.workspace.workspaceId !== expectedWorkspaceId) {
        return rollbackTransaction(reportBackSaveResult("stale"));
      }

      const prerequisites = mapReportBackPrerequisitesRows(
        (await transactionClient.query(reportBackPrerequisitesSql(), [lookup.workspace.workspaceId, actorId])).rows
      );
      if (prerequisites === null) {
        return rollbackTransaction(reportBackSaveResult("ambiguous"));
      }
      if (!prerequisites) {
        return rollbackTransaction(reportBackSaveResult("prerequisite_required"));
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
              AND membership.role = 'owner'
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

function activeDemoWorkspaceCandidatesSql(): string {
  return `SELECT ${ACTIVE_DEMO_MEMBERSHIP_ACCOUNT_COLUMNS}
          FROM caseproof_account_memberships membership
          LEFT JOIN caseproof_accounts account
            ON membership.account_id = account.id
          WHERE membership.user_id = $1
            AND membership.account_kind = 'demo'
            AND membership.status = 'active'
            AND membership.deleted_at IS NULL
          ORDER BY membership.account_id ASC, membership.id ASC`;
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
              AND membership.role = 'owner'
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

function reviewProgressTablePresenceSql(): string {
  return `SELECT to_regclass('public.${REVIEW_PROGRESS_TABLE}') IS NOT NULL AS table_exists`;
}

function reportBackTablePresenceSql(): string {
  return `SELECT to_regclass('public.${REPORT_BACK_TABLE}') IS NOT NULL AS table_exists`;
}

function reportBackPrerequisitesSql(): string {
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
          )
          SELECT (SELECT COUNT(*)::integer FROM active_summaries) AS summary_count,
                 (SELECT COUNT(DISTINCT display_order)::integer FROM active_summaries) AS summary_order_count,
                 (SELECT MIN(display_order)::integer FROM active_summaries) AS minimum_display_order,
                 (SELECT MAX(display_order)::integer FROM active_summaries) AS maximum_display_order,
                 (SELECT COUNT(*)::integer FROM onboarding) AS onboarding_count,
                 COALESCE((SELECT bool_and(review_demo_workflow AND inspect_packet_readiness AND review_closed_actions AND identify_next_safe_action) FROM onboarding), FALSE) AS onboarding_complete,
                 (SELECT COUNT(*)::integer FROM review) AS review_count,
                 (SELECT COUNT(DISTINCT summary_id)::integer FROM review) AS review_summary_count,
                 COALESCE((SELECT bool_and(intake_reviewed AND evidence_reviewed AND missing_information_reviewed AND route_posture_reviewed AND human_ownership_reviewed) FROM review), FALSE) AS review_complete`;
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

function mapReviewProgressTablePresence(rows: readonly QueryRow[]): boolean | null {
  if (rows.length !== 1 || typeof rows[0].table_exists !== "boolean") {
    return null;
  }
  return rows[0].table_exists;
}

function mapReportBackTablePresence(rows: readonly QueryRow[]): boolean | null {
  return mapReviewProgressTablePresence(rows);
}

function mapReportBackPrerequisitesRows(rows: readonly QueryRow[]): boolean | null {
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
  return (
    row.summary_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.summary_order_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.minimum_display_order === 1 &&
    row.maximum_display_order === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.onboarding_count === 1 &&
    row.onboarding_complete === true &&
    row.review_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.review_summary_count === CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT &&
    row.review_complete === true
  );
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
  return choices === null ? null : reportBack(workspaceId, choices, row.revision);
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

function isStoredRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isValidExpectedRevision(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isTimestamp(value: unknown): boolean {
  return typeof value === "string" || value instanceof Date;
}

function lookupFromRows(
  rows: readonly QueryRow[],
  actorId: string
): CaseProofSyntheticTrialWorkspaceLookupResult {
  if (rows.length === 0) {
    return lookupResult("not_found");
  }
  if (rows.length !== 1) {
    return lookupResult("ambiguous");
  }

  const mapped = mapWorkspaceRow(rows[0], actorId);
  return mapped === null ? lookupResult("ambiguous") : lookupResult("ready", mapped);
}

function mapWorkspaceRow(row: QueryRow, actorId: string): CaseProofSyntheticTrialWorkspaceRecord | null {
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
    membership.value.role !== "owner" ||
    scope.value.accountId !== account.value.accountId ||
    scope.value.userId !== actorId ||
    scope.value.membershipRole !== "owner"
  ) {
    return null;
  }

  return workspace(account.value.accountId);
}

function membershipIdFromRows(rows: readonly QueryRow[]): string {
  const membershipId = rows[0]?.membership_id;
  return typeof membershipId === "string" ? membershipId : "";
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
  const row = rows[0];
  return (
    rows.length === 1 &&
    row?.id === membershipId &&
    row.account_id === workspaceId &&
    row.account_kind === "demo" &&
    row.synthetic === true &&
    row.user_id === actorId &&
    row.role === "owner" &&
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

function isSafeActorId(actorId: string): boolean {
  return /^[A-Za-z0-9._:-]{1,160}$/u.test(actorId);
}

function workspace(workspaceId: string): CaseProofSyntheticTrialWorkspaceRecord {
  return Object.freeze({
    workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole: "owner"
  });
}

function lookupResult(
  status: CaseProofSyntheticTrialWorkspaceLookupResult["status"],
  currentWorkspace?: CaseProofSyntheticTrialWorkspaceRecord
): CaseProofSyntheticTrialWorkspaceLookupResult {
  if (status === "ready") {
    return currentWorkspace === undefined
      ? Object.freeze({ status: "ambiguous" })
      : Object.freeze({ status: "ready", workspace: workspace(currentWorkspace.workspaceId) });
  }

  return Object.freeze({ status });
}

function createResult(
  status: CaseProofSyntheticTrialWorkspaceCreateResult["status"],
  currentWorkspace?: CaseProofSyntheticTrialWorkspaceRecord
): CaseProofSyntheticTrialWorkspaceCreateResult {
  return (status === "created" || status === "existing") && currentWorkspace !== undefined
    ? Object.freeze({ status, workspace: workspace(currentWorkspace.workspaceId) })
    : Object.freeze({ status: status === "unavailable" ? "unavailable" : "ambiguous" });
}

function resetResult(
  status: CaseProofSyntheticTrialWorkspaceResetResult["status"]
): CaseProofSyntheticTrialWorkspaceResetResult {
  return Object.freeze({ status });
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
