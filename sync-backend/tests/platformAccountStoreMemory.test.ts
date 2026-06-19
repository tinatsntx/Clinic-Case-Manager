import { describe, expect, it } from "vitest";
import { assertAccountsCanBeCompared, assertSameAccountAccess } from "../src/platform/accountIsolation";
import {
  deniedCaseProofPersistenceFieldNames,
  findDeniedCaseProofPersistenceFieldNames
} from "../src/platform/accountPersistenceContract";
import { MemoryCaseProofAccountStore } from "./helpers/memoryCaseProofAccountStore";

const now = "2026-06-19T00:00:00.000Z";
const later = "2026-06-19T01:00:00.000Z";

function accountRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "acct_va_synthetic",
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

function membershipRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "mem_va_operator",
    account_id: "acct_va_synthetic",
    account_kind: "va_clinic",
    synthetic: true,
    user_id: "user_tina_synthetic",
    role: "operator",
    status: "active",
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

describe("memory CaseProof account store proof", () => {
  it("behaves safely when empty or asked for unknown IDs", async () => {
    const store = new MemoryCaseProofAccountStore();

    await expect(store.getAccountById("acct_missing")).resolves.toBeNull();
    await expect(store.getMembership("acct_missing", "user_missing")).resolves.toBeNull();
    await expect(store.getMembershipForUser("acct_missing", "user_missing")).resolves.toBeNull();
    await expect(store.getAccountScope("acct_missing", "user_missing")).resolves.toBeNull();
    await expect(store.listMembershipsForUser("user_missing")).resolves.toEqual([]);
  });

  it("returns active accounts only and uses defensive copies", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [
        accountRow(),
        accountRow({ id: "acct_deleted", deleted_at: later }),
        accountRow({ id: "acct_inactive", status: "inactive" }),
        accountRow({ id: "acct_disabled", status: "disabled" })
      ]
    });

    const account = await store.getAccountById("acct_va_synthetic");
    expect(account).toMatchObject({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic",
      displayName: "Synthetic VA Clinic",
      active: true,
      deleted: false
    });
    expect(Object.isFrozen(account)).toBe(true);

    expect(() => {
      (account as { accountKind: string }).accountKind = "doctor_office";
    }).toThrow(TypeError);
    await expect(store.getAccountById("acct_va_synthetic")).resolves.toMatchObject({
      accountKind: "va_clinic"
    });
    await expect(store.getAccountById("acct_deleted")).resolves.toBeNull();
    await expect(store.getAccountById("acct_inactive")).resolves.toBeNull();
    await expect(store.getAccountById("acct_disabled")).resolves.toBeNull();
  });

  it("lists and resolves only active memberships on active matching accounts", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [
        accountRow(),
        accountRow({ id: "acct_deleted", deleted_at: later }),
        accountRow({ id: "acct_inactive", status: "inactive" })
      ],
      memberships: [
        membershipRow(),
        membershipRow({ id: "mem_deleted", account_id: "acct_va_synthetic", deleted_at: later }),
        membershipRow({ id: "mem_inactive", account_id: "acct_va_synthetic", status: "inactive" }),
        membershipRow({ id: "mem_revoked", account_id: "acct_va_synthetic", status: "revoked" }),
        membershipRow({ id: "mem_deleted_account", account_id: "acct_deleted" }),
        membershipRow({ id: "mem_inactive_account", account_id: "acct_inactive" }),
        membershipRow({ id: "mem_kind_mismatch", account_kind: "doctor_office" }),
        membershipRow({ id: "mem_synthetic_mismatch", synthetic: false })
      ]
    });

    await expect(store.listMembershipsForUser("user_tina_synthetic")).resolves.toEqual([
      expect.objectContaining({
        membershipId: "mem_va_operator",
        accountId: "acct_va_synthetic",
        active: true,
        deleted: false
      })
    ]);
    await expect(store.getMembership("acct_va_synthetic", "user_tina_synthetic")).resolves.toMatchObject({
      membershipId: "mem_va_operator"
    });
    await expect(store.getMembership("acct_deleted", "user_tina_synthetic")).resolves.toBeNull();
    await expect(store.getMembership("acct_inactive", "user_tina_synthetic")).resolves.toBeNull();
  });

  it("keeps VA, doctor-office, and dental-lab memberships separate for account switching", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [
        accountRow(),
        accountRow({
          id: "acct_doctor_synthetic",
          kind: "doctor_office",
          display_name: "Synthetic Doctor Office"
        }),
        accountRow({
          id: "acct_lab_synthetic",
          kind: "dental_lab",
          display_name: "Synthetic Dental Lab"
        })
      ],
      memberships: [
        membershipRow({ id: "mem_va_operator", role: "operator" }),
        membershipRow({
          id: "mem_doctor_admin",
          account_id: "acct_doctor_synthetic",
          account_kind: "doctor_office",
          role: "admin"
        }),
        membershipRow({
          id: "mem_lab_viewer",
          account_id: "acct_lab_synthetic",
          account_kind: "dental_lab",
          role: "viewer"
        })
      ]
    });

    const memberships = await store.listMembershipsForUser("user_tina_synthetic");
    const listCopy = await store.listMembershipsForUser("user_tina_synthetic");
    expect(memberships.map((membership) => membership.accountId)).toEqual([
      "acct_doctor_synthetic",
      "acct_lab_synthetic",
      "acct_va_synthetic"
    ]);
    expect(() => {
      memberships.push(membershipRow() as never);
    }).not.toThrow();
    expect(listCopy).toHaveLength(3);

    const vaScope = await store.getAccountScope("acct_va_synthetic", "user_tina_synthetic");
    const doctorScope = await store.getAccountScope("acct_doctor_synthetic", "user_tina_synthetic");
    const labScope = await store.getAccountScope("acct_lab_synthetic", "user_tina_synthetic");

    expect(vaScope).toEqual({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic",
      userId: "user_tina_synthetic",
      membershipRole: "operator"
    });
    expect(doctorScope).toEqual({
      accountId: "acct_doctor_synthetic",
      accountKind: "doctor_office",
      userId: "user_tina_synthetic",
      membershipRole: "admin"
    });
    expect(labScope).toEqual({
      accountId: "acct_lab_synthetic",
      accountKind: "dental_lab",
      userId: "user_tina_synthetic",
      membershipRole: "viewer"
    });
    expect(Object.keys(vaScope!).sort()).toEqual(["accountId", "accountKind", "membershipRole", "userId"]);
    expect(JSON.stringify(vaScope)).not.toContain("acct_doctor_synthetic");
    expect(JSON.stringify(vaScope)).not.toContain("acct_lab_synthetic");
    expect(assertSameAccountAccess(vaScope!, "acct_va_synthetic")).toEqual({ allowed: true });
    expect(assertSameAccountAccess(vaScope!, "acct_doctor_synthetic")).toMatchObject({
      allowed: false,
      code: "cross_account_access"
    });
    expect(assertSameAccountAccess(vaScope!, "acct_lab_synthetic")).toMatchObject({
      allowed: false,
      code: "cross_account_access"
    });
    expect(assertAccountsCanBeCompared(vaScope!, doctorScope!)).toMatchObject({
      allowed: false,
      code: "va_commercial_mix"
    });
  });

  it("keeps demo synthetic memberships distinct from production-style memberships", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [
        accountRow({
          id: "acct_demo_synthetic",
          kind: "demo",
          display_name: "Demo Account",
          environment: "demo",
          synthetic: true
        }),
        accountRow({
          id: "acct_doctor_production",
          kind: "doctor_office",
          display_name: "Doctor Office",
          environment: "production",
          synthetic: false
        }),
        accountRow({
          id: "acct_demo_invalid",
          kind: "demo",
          synthetic: false
        })
      ],
      memberships: [
        membershipRow({
          id: "mem_demo",
          account_id: "acct_demo_synthetic",
          account_kind: "demo",
          synthetic: true
        }),
        membershipRow({
          id: "mem_doctor_production",
          account_id: "acct_doctor_production",
          account_kind: "doctor_office",
          synthetic: false
        }),
        membershipRow({
          id: "mem_demo_invalid",
          account_id: "acct_demo_invalid",
          account_kind: "demo",
          synthetic: false
        })
      ]
    });

    await expect(store.listMembershipsForUser("user_tina_synthetic")).resolves.toEqual([
      expect.objectContaining({ accountId: "acct_demo_synthetic", synthetic: true }),
      expect.objectContaining({ accountId: "acct_doctor_production", synthetic: false })
    ]);
    await expect(store.getMembership("acct_demo_invalid", "user_tina_synthetic")).resolves.toBeNull();
  });

  it("fails closed for duplicate active memberships on the same account", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [accountRow()],
      memberships: [
        membershipRow({ id: "mem_later_b", role: "viewer", updated_at: later }),
        membershipRow({ id: "mem_later_a", role: "admin", updated_at: later }),
        membershipRow({ id: "mem_older", role: "operator", updated_at: now })
      ]
    });

    await expect(store.getMembership("acct_va_synthetic", "user_tina_synthetic")).resolves.toBeNull();
    await expect(store.getMembershipForUser("acct_va_synthetic", "user_tina_synthetic")).resolves.toBeNull();
    await expect(store.getAccountScope("acct_va_synthetic", "user_tina_synthetic")).resolves.toBeNull();
    await expect(store.listMembershipsForUser("user_tina_synthetic")).resolves.toEqual([]);
  });

  it("does not infer identity from display name labels", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [accountRow({ display_name: "Commercial Doctor Office Demo" })],
      memberships: [membershipRow()]
    });

    await expect(store.getAccountById("acct_va_synthetic")).resolves.toMatchObject({
      accountKind: "va_clinic",
      displayName: "Commercial Doctor Office Demo"
    });
    await expect(store.getAccountScope("acct_va_synthetic", "user_tina_synthetic")).resolves.toEqual({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic",
      userId: "user_tina_synthetic",
      membershipRole: "operator"
    });
  });

  it("does not expose denylisted PHI or payload fields from accepted outputs", async () => {
    const store = new MemoryCaseProofAccountStore({
      accounts: [
        accountRow(),
        accountRow({ id: "acct_rejected_phi", patient_name: "Not allowed" })
      ],
      memberships: [
        membershipRow(),
        membershipRow({ id: "mem_rejected_token", access_token: true })
      ]
    });

    const serialized = JSON.stringify({
      account: await store.getAccountById("acct_va_synthetic"),
      memberships: await store.listMembershipsForUser("user_tina_synthetic"),
      scope: await store.getAccountScope("acct_va_synthetic", "user_tina_synthetic")
    });

    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(serialized).not.toContain(denied);
    }
    expect(findDeniedCaseProofPersistenceFieldNames(["patient_name", "access-token"])).toEqual([
      "patient_name",
      "access-token"
    ]);
    await expect(store.getAccountById("acct_rejected_phi")).resolves.toBeNull();
    await expect(store.getMembership("acct_va_synthetic", "user_tina_synthetic")).resolves.toMatchObject({
      membershipId: "mem_va_operator"
    });
  });
});
