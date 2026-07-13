import { randomUUID } from "node:crypto";
import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow
} from "./caseProofAccountStoreContract";
import {
  CASEPROOF_SYNTHETIC_TRIAL_CASE_SUMMARY_COUNT,
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS
} from "./caseProofSyntheticTrialWorkspaceStore";
import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialCaseSummaryLookupResult,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingProgressLookupResult,
  CaseProofSyntheticTrialOnboardingProgressSaveResult,
  CaseProofSyntheticTrialOnboardingStepId,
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
    private readonly options: Readonly<{ caseSummariesEnabled: boolean }> = {
      caseSummariesEnabled: false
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
