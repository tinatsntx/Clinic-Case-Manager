import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofAccountStore,
  type CaseProofAccountStoreQueryClient
} from "../src/platform/caseProofPostgresAccountStore";
import { deniedCaseProofPersistenceFieldNames } from "../src/platform/accountPersistenceContract";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const now = "2026-06-19T00:00:00.000Z";
const later = "2026-06-19T01:00:00.000Z";
const vaAccountId = "00000000-0000-0000-0000-000000000101";
const doctorAccountId = "00000000-0000-0000-0000-000000000102";
const labAccountId = "00000000-0000-0000-0000-000000000103";
const userId = "user_tina_synthetic";

class QueueingPool implements CaseProofAccountStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: this.queuedRows.shift() ?? [] };
  }
}

function accountRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: vaAccountId,
    kind: "va_clinic",
    display_name: "Synthetic VA Clinic",
    environment: "test",
    synthetic: true,
    status: "active",
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

function membershipRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "mem-va-operator",
    account_id: vaAccountId,
    account_kind: "va_clinic",
    synthetic: true,
    user_id: userId,
    role: "operator",
    status: "active",
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

function joinedRow(
  accountOverrides: Record<string, unknown> = {},
  membershipOverrides: Record<string, unknown> = {}
): Record<string, unknown> {
  const account = accountRow(accountOverrides);
  const membership = membershipRow(membershipOverrides);
  return {
    membership_id: membership.id,
    membership_account_id: membership.account_id,
    membership_account_kind: membership.account_kind,
    membership_synthetic: membership.synthetic,
    membership_user_id: membership.user_id,
    membership_role: membership.role,
    membership_status: membership.status,
    membership_created_at: membership.created_at,
    membership_updated_at: membership.updated_at,
    membership_deleted_at: membership.deleted_at,
    account_id: account.id,
    account_kind: account.kind,
    account_display_name: account.display_name,
    account_environment: account.environment,
    account_synthetic: account.synthetic,
    account_status: account.status,
    account_created_at: account.created_at,
    account_updated_at: account.updated_at,
    account_deleted_at: account.deleted_at,
    patient_name: "Should never pass through",
    raw_ocr: "Should never pass through"
  };
}

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function routeFiles(): string[] {
  return readdirSync(resolve(repoRoot, "sync-backend/src/routes"))
    .filter((entry) => entry.endsWith(".ts"))
    .map((entry) => `sync-backend/src/routes/${entry}`);
}

describe("Postgres CaseProof account store", () => {
  it("implements only the approved read-only lookup surface", () => {
    expect(Object.getOwnPropertyNames(PostgresCaseProofAccountStore.prototype).sort()).toEqual([
      "constructor",
      "getAccountById",
      "getMembership",
      "getMembershipForUser",
      "listMembershipsForUser"
    ]);
  });

  it("gets an active account by explicit column list without selecting memberships", async () => {
    const pool = new QueueingPool([[accountRow()]]);
    const store = new PostgresCaseProofAccountStore(pool);

    const account = await store.getAccountById(vaAccountId);

    expect(account).toMatchObject({
      accountId: vaAccountId,
      accountKind: "va_clinic",
      active: true,
      deleted: false
    });
    expect(Object.isFrozen(account)).toBe(true);
    expect(pool.queries).toHaveLength(1);
    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("SELECT id, kind, display_name, environment, synthetic, status, created_at, updated_at, deleted_at");
    expect(query).toContain("FROM caseproof_accounts");
    expect(query).toContain("WHERE id = $1");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).toContain("status = 'active'");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(query).not.toContain("caseproof_account_memberships");
    expect(pool.queries[0].values).toEqual([vaAccountId]);
  });

  it("fails closed for missing, inactive, deleted, invalid, or ambiguous account rows", async () => {
    const pool = new QueueingPool([
      [],
      [accountRow({ status: "inactive" })],
      [accountRow({ deleted_at: later })],
      [accountRow({ kind: "commercial" })],
      [accountRow(), accountRow({ id: doctorAccountId, kind: "doctor_office" })]
    ]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.getAccountById(vaAccountId)).resolves.toBeNull();
    await expect(store.getAccountById(vaAccountId)).resolves.toBeNull();
    await expect(store.getAccountById(vaAccountId)).resolves.toBeNull();
    await expect(store.getAccountById(vaAccountId)).resolves.toBeNull();
    await expect(store.getAccountById(vaAccountId)).resolves.toBeNull();
  });

  it("lists separate active memberships only after account boundary validation", async () => {
    const pool = new QueueingPool([
      [
        joinedRow({}, { id: "mem-va-operator", role: "operator" }),
        joinedRow(
          { id: doctorAccountId, kind: "doctor_office", display_name: "Synthetic Doctor Office" },
          { id: "mem-doctor-admin", account_id: doctorAccountId, account_kind: "doctor_office", role: "admin" }
        ),
        joinedRow(
          { id: labAccountId, kind: "dental_lab", display_name: "Synthetic Dental Lab" },
          { id: "mem-lab-viewer", account_id: labAccountId, account_kind: "dental_lab", role: "viewer" }
        )
      ]
    ]);
    const store = new PostgresCaseProofAccountStore(pool);

    const memberships = await store.listMembershipsForUser(userId);

    expect(memberships.map((membership) => [membership.accountId, membership.accountKind, membership.role])).toEqual([
      [vaAccountId, "va_clinic", "operator"],
      [doctorAccountId, "doctor_office", "admin"],
      [labAccountId, "dental_lab", "viewer"]
    ]);
    expect(memberships.every((membership) => Object.isFrozen(membership))).toBe(true);
    const serialized = JSON.stringify(memberships);
    expect(serialized).not.toContain("Synthetic VA Clinic");
    expect(serialized).not.toContain("Should never pass through");
    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(serialized).not.toContain(denied);
    }

    expect(pool.queries).toHaveLength(1);
    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_account_memberships membership INNER JOIN caseproof_accounts account");
    expect(query).toContain("membership.user_id = $1");
    expect(query).toContain("membership.deleted_at IS NULL");
    expect(query).toContain("membership.status = 'active'");
    expect(query).toContain("account.deleted_at IS NULL");
    expect(query).toContain("account.status = 'active'");
    expect(query).toContain("membership.account_id = account.id");
    expect(query).toContain("membership.account_kind = account.kind");
    expect(query).toContain("membership.synthetic = account.synthetic");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([userId]);
  });

  it("omits memberships whose account kind or synthetic boundary does not validate", async () => {
    const kindMismatch = joinedRow({}, { id: "mem-kind-mismatch", account_kind: "doctor_office" });
    const syntheticMismatch = joinedRow(
      { id: doctorAccountId, kind: "doctor_office", synthetic: true },
      {
        id: "mem-synthetic-mismatch",
        account_id: doctorAccountId,
        account_kind: "doctor_office",
        synthetic: false
      }
    );
    const pool = new QueueingPool([[kindMismatch, syntheticMismatch], [kindMismatch]]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.listMembershipsForUser(userId)).resolves.toEqual([]);
    await expect(store.getMembership(vaAccountId, userId)).resolves.toBeNull();
  });

  it("gets one membership and keeps the compatibility alias read-only", async () => {
    const pool = new QueueingPool([[joinedRow()], [joinedRow()]]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.getMembership(vaAccountId, userId)).resolves.toMatchObject({
      membershipId: "mem-va-operator",
      accountId: vaAccountId,
      userId,
      role: "operator"
    });
    await expect(store.getMembershipForUser(vaAccountId, userId)).resolves.toMatchObject({
      membershipId: "mem-va-operator"
    });

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("membership.account_id = $1");
    expect(query).toContain("membership.user_id = $2");
    expect(query).toContain("membership.deleted_at IS NULL");
    expect(query).toContain("membership.status = 'active'");
    expect(query).toContain("account.deleted_at IS NULL");
    expect(query).toContain("account.status = 'active'");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([vaAccountId, userId]);
    expect(pool.queries[1].values).toEqual([vaAccountId, userId]);
  });

  it("fails closed on duplicate active memberships instead of choosing a role", async () => {
    const duplicateRows = [
      joinedRow({}, { id: "mem-va-admin", role: "admin", updated_at: later }),
      joinedRow({}, { id: "mem-va-viewer", role: "viewer", updated_at: now })
    ];
    const pool = new QueueingPool([duplicateRows, duplicateRows]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.listMembershipsForUser(userId)).resolves.toEqual([]);
    await expect(store.getMembership(vaAccountId, userId)).resolves.toBeNull();
  });

  it("fails the entire user lookup closed when a duplicate is mixed with another valid account", async () => {
    const duplicateRows = [
      joinedRow({}, { id: "membership-duplicate-a", role: "admin" }),
      joinedRow({}, { id: "membership-duplicate-b", role: "viewer" }),
      joinedRow(
        { id: doctorAccountId, kind: "doctor_office" },
        { id: "membership-other-account", account_id: doctorAccountId, account_kind: "doctor_office" }
      )
    ];
    const pool = new QueueingPool([duplicateRows]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.listMembershipsForUser(userId)).resolves.toEqual([]);
  });

  it("fails the entire user lookup closed when a malformed active membership is mixed with a valid account", async () => {
    const rows = [
      joinedRow({}, { id: "membership-malformed", role: "unexpected-role" }),
      joinedRow(
        { id: doctorAccountId, kind: "doctor_office" },
        { id: "membership-valid", account_id: doctorAccountId, account_kind: "doctor_office" }
      )
    ];
    const pool = new QueueingPool([rows]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.listMembershipsForUser(userId)).resolves.toEqual([]);
  });

  it("fails the entire user lookup closed when an active row cannot be grouped", async () => {
    const rows = [
      joinedRow({}, { id: "membership-ungrouped", account_id: null }),
      joinedRow(
        { id: doctorAccountId, kind: "doctor_office" },
        { id: "membership-valid", account_id: doctorAccountId, account_kind: "doctor_office" }
      )
    ];
    const pool = new QueueingPool([rows]);
    const store = new PostgresCaseProofAccountStore(pool);

    await expect(store.listMembershipsForUser(userId)).resolves.toEqual([]);
  });

  it("adds only approved account-scope wiring and no write, seed, migration, or production flag enablement", () => {
    const storeSource = readRepoFile("sync-backend/src/platform/caseProofPostgresAccountStore.ts");
    const boundarySources = [
      "sync-backend/src/app.ts",
      "sync-backend/src/config.ts",
      "sync-backend/src/db/seed.ts",
      "sync-backend/src/db/seedData.ts",
      ...routeFiles()
    ].map(readRepoFile).join("\n");

    expect(storeSource).toContain("caseproof_accounts");
    expect(storeSource).toContain("caseproof_account_memberships");
    expect(storeSource).not.toMatch(/\b(INSERT|UPDATE|DELETE|UPSERT|ON CONFLICT|CREATE TABLE|ALTER TABLE)\b/iu);
    expect(boundarySources).toContain("/v1/caseproof/account-scopes");
    expect(boundarySources).not.toMatch(/caseproof\/accounts|case-proof\/accounts/iu);
    const approvedSyntheticStagingDependency =
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_ACCOUNTS_ENABLED=true.";
    expect(boundarySources.replace(approvedSyntheticStagingDependency, "")).not.toMatch(
      /CASEPROOF_ACCOUNTS_ENABLED\s*=\s*true/iu
    );
  });
});
