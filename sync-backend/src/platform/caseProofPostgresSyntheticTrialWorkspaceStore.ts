import { randomUUID } from "node:crypto";
import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow
} from "./caseProofAccountStoreContract";
import type {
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
  constructor(private readonly client: CaseProofSyntheticTrialWorkspaceStoreClient) {}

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
        return commitTransaction(createResult("existing", lookup.workspace));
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
