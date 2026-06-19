import { describe, expect, it } from "vitest";
import {
  assertAccountKindStable,
  isActiveMembershipRow,
  isDeletedAccountRow,
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow,
  type CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";

const now = "2026-06-18T00:00:00.000Z";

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
    id: "mem_synthetic",
    account_id: "acct_va_synthetic",
    account_kind: "va_clinic",
    synthetic: true,
    user_id: "user_synthetic",
    role: "operator",
    status: "active",
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

describe("CaseProof account store contract", () => {
  it("defines a read-only store interface without write methods", async () => {
    const account = mapCaseProofAccountRow(accountRow());
    const membership = mapCaseProofMembershipRow(membershipRow());
    if (!account.ok || !membership.ok) throw new Error("fixtures should map");

    const store: CaseProofAccountStore = {
      getAccountById: async () => account.value,
      listMembershipsForUser: async () => [membership.value],
      getMembership: async () => membership.value,
      getMembershipForUser: async () => membership.value
    };

    expect(Object.keys(store).sort()).toEqual([
      "getAccountById",
      "getMembership",
      "getMembershipForUser",
      "listMembershipsForUser"
    ]);
    await expect(store.getAccountById("acct_va_synthetic")).resolves.toMatchObject({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic"
    });
  });

  it("maps account rows into copy-safe records without exposing raw rows", () => {
    const row = accountRow();
    const before = JSON.stringify(row);
    const mapped = mapCaseProofAccountRow(row);

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;

    expect(mapped.value).toEqual({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic",
      accountStatus: "active",
      displayName: "Synthetic VA Clinic",
      synthetic: true,
      createdAt: now,
      updatedAt: now,
      environment: "test",
      deletedAt: null,
      deleted: false,
      active: true
    });
    expect(Object.isFrozen(mapped.value)).toBe(true);
    expect(Object.keys(mapped.value).sort()).toEqual([
      "accountId",
      "accountKind",
      "accountStatus",
      "active",
      "createdAt",
      "deleted",
      "deletedAt",
      "displayName",
      "environment",
      "synthetic",
      "updatedAt"
    ]);
    expect(JSON.stringify(row)).toBe(before);

    row.kind = "doctor_office";
    expect(mapped.value.accountKind).toBe("va_clinic");
  });

  it("maps membership rows into copy-safe records and active-state helpers", () => {
    const row = membershipRow();
    const before = JSON.stringify(row);
    const mapped = mapCaseProofMembershipRow(row);

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;

    expect(mapped.value).toMatchObject({
      membershipId: "mem_synthetic",
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic",
      userId: "user_synthetic",
      role: "operator",
      membershipStatus: "active",
      synthetic: true,
      active: true,
      deleted: false
    });
    expect(Object.keys(mapped.value).sort()).toEqual([
      "accountId",
      "accountKind",
      "active",
      "createdAt",
      "deleted",
      "deletedAt",
      "membershipId",
      "membershipStatus",
      "role",
      "synthetic",
      "updatedAt",
      "userId"
    ]);
    expect(JSON.stringify(row)).toBe(before);
    expect(isActiveMembershipRow(membershipRow())).toBe(true);
    expect(isActiveMembershipRow(membershipRow({ status: "revoked" }))).toBe(false);
    expect(isActiveMembershipRow(membershipRow({ deleted_at: now }))).toBe(false);
  });

  it("treats soft-deleted and inactive accounts as unusable account scopes", () => {
    const deleted = mapCaseProofAccountRow(accountRow({ deleted_at: now }));
    expect(deleted.ok).toBe(true);
    expect(deleted.ok && deleted.value.active).toBe(false);
    expect(deleted.ok && deleted.value.accountStatus).toBe("active");
    expect(deleted.ok && deleted.value.deleted).toBe(true);
    expect(isDeletedAccountRow(accountRow({ deleted_at: now }))).toBe(true);

    const inactive = mapCaseProofAccountRow(accountRow({ status: "inactive" }));
    expect(inactive).toMatchObject({
      ok: true,
      value: { accountStatus: "inactive", deleted: false, active: false }
    });

    const disabled = mapCaseProofAccountRow(accountRow({ status: "disabled" }));
    expect(disabled).toMatchObject({
      ok: true,
      value: { accountStatus: "disabled", deleted: false, active: false }
    });

    expect(mapAccountRowsToAccountScope(accountRow({ deleted_at: now }), membershipRow())).toMatchObject({
      ok: false,
      code: "deleted_account"
    });
    expect(mapAccountRowsToAccountScope(accountRow({ status: "inactive" }), membershipRow())).toMatchObject({
      ok: false,
      code: "inactive_account"
    });
  });

  it("requires account and membership boundaries to match before producing AccountScope", () => {
    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow())).toEqual({
      ok: true,
      value: {
        accountId: "acct_va_synthetic",
        accountKind: "va_clinic",
        userId: "user_synthetic",
        membershipRole: "operator"
      }
    });

    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow({ account_id: "acct_other" }))).toMatchObject({
      ok: false,
      code: "account_id_mismatch"
    });
    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow({ account_kind: "doctor_office" }))).toMatchObject({
      ok: false,
      code: "account_kind_reclassification"
    });
    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow({ synthetic: false }))).toMatchObject({
      ok: false,
      code: "synthetic_reclassification"
    });
    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow({ status: "inactive" }))).toMatchObject({
      ok: false,
      code: "inactive_membership"
    });
    expect(mapAccountRowsToAccountScope(accountRow(), membershipRow({ deleted_at: now }))).toMatchObject({
      ok: false,
      code: "deleted_membership"
    });
  });

  it("fails closed for unknown enums, bad timestamps, and denied extra fields", () => {
    expect(mapCaseProofAccountRow(accountRow({ kind: "commercial" }))).toMatchObject({
      ok: false,
      code: "invalid_account_row"
    });
    expect(mapCaseProofAccountRow(accountRow({ created_at: "not-a-date" }))).toMatchObject({
      ok: false,
      code: "invalid_account_row"
    });
    expect(mapCaseProofMembershipRow(membershipRow({ role: "superadmin" }))).toMatchObject({
      ok: false,
      code: "invalid_membership_row"
    });
    expect(mapCaseProofAccountRow(accountRow({ patient_name: "excluded" }))).toMatchObject({
      ok: false,
      code: "invalid_account_row"
    });
    expect(mapCaseProofMembershipRow(membershipRow({ access_token: true }))).toMatchObject({
      ok: false,
      code: "invalid_membership_row"
    });
  });

  it("does not infer identity from display names or allow VA kind downgrades", () => {
    const displayLabel = mapCaseProofAccountRow(accountRow({ display_name: "Commercial Doctor Office Demo" }));

    expect(displayLabel).toMatchObject({
      ok: true,
      value: { accountKind: "va_clinic", synthetic: true }
    });
    expect(assertAccountKindStable("va_clinic", "va_clinic")).toEqual({
      ok: true,
      value: { accountKind: "va_clinic" }
    });
    expect(assertAccountKindStable("va_clinic", "doctor_office")).toMatchObject({
      ok: false,
      code: "account_kind_reclassification"
    });
    expect(assertAccountKindStable("unknown", "doctor_office")).toMatchObject({
      ok: false,
      code: "invalid_account_kind"
    });
  });

  it("keeps mapper outputs free of denylisted PHI and payload fields", () => {
    const account = mapCaseProofAccountRow(accountRow());
    const membership = mapCaseProofMembershipRow(membershipRow());
    if (!account.ok || !membership.ok) throw new Error("fixtures should map");

    const serialized = JSON.stringify([account.value, membership.value]);
    for (const denied of [
      "patientName",
      "patient_identifier",
      "dateOfBirth",
      "phone",
      "email",
      "physicalAddress",
      "rawOcr",
      "ocrText",
      "payload",
      "credentialedUrl",
      "accessToken",
      "refreshToken",
      "password"
    ]) {
      expect(serialized).not.toContain(denied);
    }
  });
});
