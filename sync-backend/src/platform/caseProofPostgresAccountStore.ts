import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow,
  type CaseProofAccountMembershipDbRow,
  type CaseProofAccountMembershipRecord,
  type CaseProofAccountRecord,
  type CaseProofAccountStore
} from "./caseProofAccountStoreContract";

type QueryRow = Record<string, unknown>;

export interface CaseProofAccountStoreQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

const ACCOUNT_COLUMNS = [
  "id",
  "kind",
  "display_name",
  "environment",
  "synthetic",
  "status",
  "created_at",
  "updated_at",
  "deleted_at"
].join(", ");

const JOINED_MEMBERSHIP_ACCOUNT_COLUMNS = [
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

export class PostgresCaseProofAccountStore implements CaseProofAccountStore {
  constructor(private readonly client: CaseProofAccountStoreQueryClient) {}

  async getAccountById(accountId: string): Promise<CaseProofAccountRecord | null> {
    const result = await this.client.query(
      `SELECT ${ACCOUNT_COLUMNS}
       FROM caseproof_accounts
       WHERE id = $1
         AND deleted_at IS NULL
         AND status = 'active'`,
      [accountId]
    );

    if (result.rows.length !== 1) {
      return null;
    }

    const mapped = mapCaseProofAccountRow(result.rows[0]);
    return mapped.ok && mapped.value.active ? cloneRecord(mapped.value) : null;
  }

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    const result = await this.client.query(
      `SELECT ${JOINED_MEMBERSHIP_ACCOUNT_COLUMNS}
       FROM caseproof_account_memberships membership
       INNER JOIN caseproof_accounts account
         ON membership.account_id = account.id
        AND membership.account_kind = account.kind
        AND membership.synthetic = account.synthetic
       WHERE membership.user_id = $1
         AND membership.deleted_at IS NULL
         AND membership.status = 'active'
         AND account.deleted_at IS NULL
         AND account.status = 'active'
       ORDER BY membership.account_id ASC, membership.updated_at DESC, membership.id ASC`,
      [userId]
    );

    const groupedRows = Array.from(groupRowsByMembershipAccount(result.rows).values());
    if (
      groupedRows.reduce((count, rows) => count + rows.length, 0) !== result.rows.length ||
      groupedRows.some((rows) => rows.length !== 1)
    ) {
      return [];
    }

    const memberships: CaseProofAccountMembershipRecord[] = [];
    for (const [row] of groupedRows) {
      const entry = mapJoinedMembershipRow(row);
      if (entry === null) {
        return [];
      }
      memberships.push(cloneRecord(entry.record));
    }

    return memberships.sort((left, right) => left.accountId.localeCompare(right.accountId));
  }

  async getMembership(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    const result = await this.client.query(
      `SELECT ${JOINED_MEMBERSHIP_ACCOUNT_COLUMNS}
       FROM caseproof_account_memberships membership
       INNER JOIN caseproof_accounts account
         ON membership.account_id = account.id
        AND membership.account_kind = account.kind
        AND membership.synthetic = account.synthetic
       WHERE membership.account_id = $1
         AND membership.user_id = $2
         AND membership.deleted_at IS NULL
         AND membership.status = 'active'
         AND account.deleted_at IS NULL
         AND account.status = 'active'
       ORDER BY membership.updated_at DESC, membership.id ASC`,
      [accountId, userId]
    );

    if (result.rows.length !== 1) {
      return null;
    }

    const entry = mapJoinedMembershipRow(result.rows[0]);
    return entry === null ? null : cloneRecord(entry.record);
  }

  async getMembershipForUser(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    return this.getMembership(accountId, userId);
  }
}

function mapJoinedMembershipRow(
  row: QueryRow
): { accountId: string; record: CaseProofAccountMembershipRecord } | null {
  const accountRow = joinedAccountRow(row);
  const membershipRow = joinedMembershipRow(row);
  const scope = mapAccountRowsToAccountScope(accountRow, membershipRow);
  if (!scope.ok) {
    return null;
  }

  const membership = mapCaseProofMembershipRow(membershipRow);
  if (!membership.ok || !membership.value.active) {
    return null;
  }

  return { accountId: membership.value.accountId, record: membership.value };
}

function joinedAccountRow(row: QueryRow): QueryRow {
  return {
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
}

function joinedMembershipRow(row: QueryRow): CaseProofAccountMembershipDbRow {
  return {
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
  } as CaseProofAccountMembershipDbRow;
}

function groupRowsByMembershipAccount(rows: QueryRow[]): Map<string, QueryRow[]> {
  const byAccount = new Map<string, QueryRow[]>();

  for (const row of rows) {
    const key = typeof row.membership_account_id === "string" ? row.membership_account_id : "";
    if (key === "") {
      continue;
    }
    byAccount.set(key, [...(byAccount.get(key) ?? []), row]);
  }

  return byAccount;
}

function cloneRecord<T extends object>(record: Readonly<T>): T {
  return Object.freeze({ ...record }) as T;
}
