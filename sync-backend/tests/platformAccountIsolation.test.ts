import { describe, expect, it } from "vitest";
import {
  accountScopeSchema,
  assertAccountsCanBeCompared,
  assertSameAccountAccess,
  isCommercialDoctorOfficeScope,
  isDemoAccountScope,
  validateAccountScope,
  type AccountScope
} from "../src/platform/accountIsolation";

function scope(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

describe("CaseProof account isolation contract", () => {
  it("accepts explicit synthetic account scopes for every account kind and role", () => {
    for (const accountKind of ["va_clinic", "doctor_office", "dental_lab", "demo", "platform_admin"]) {
      const parsed = accountScopeSchema.safeParse(scope({ accountKind: accountKind as AccountScope["accountKind"] }));
      expect(parsed.success, `${accountKind} should parse`).toBe(true);
    }

    for (const membershipRole of ["owner", "admin", "operator", "viewer"]) {
      const parsed = accountScopeSchema.safeParse(scope({ membershipRole: membershipRole as AccountScope["membershipRole"] }));
      expect(parsed.success, `${membershipRole} should parse`).toBe(true);
    }
  });

  it("requires account ID, user ID, explicit account kind, and explicit role", () => {
    expect(validateAccountScope({ ...scope(), accountId: "" }).allowed).toBe(false);
    expect(validateAccountScope({ ...scope(), userId: "" }).allowed).toBe(false);
    expect(validateAccountScope({ ...scope(), accountKind: undefined }).allowed).toBe(false);
    expect(validateAccountScope({ ...scope(), membershipRole: undefined }).allowed).toBe(false);
    expect(validateAccountScope({ ...scope(), accountKind: "clinic" }).allowed).toBe(false);
    expect(validateAccountScope({ ...scope(), membershipRole: "superuser" }).allowed).toBe(false);
  });

  it("keeps Tina-style VA clinic scope distinct from commercial doctor-office scope", () => {
    const vaScope = scope({ accountId: "synthetic-va-clinic", accountKind: "va_clinic" });
    const commercialScope = scope({ accountId: "synthetic-dental-office", accountKind: "doctor_office" });

    expect(isCommercialDoctorOfficeScope(vaScope)).toBe(false);
    expect(isCommercialDoctorOfficeScope(commercialScope)).toBe(true);
    expect(assertAccountsCanBeCompared(vaScope, commercialScope)).toEqual({
      allowed: false,
      code: "va_commercial_mix",
      reason: "VA clinic accounts must not be treated as commercial doctor-office accounts."
    });
  });

  it("keeps demo accounts distinguishable from production account kinds", () => {
    const demoScope = scope({ accountId: "synthetic-demo", accountKind: "demo" });
    const labScope = scope({ accountId: "synthetic-lab", accountKind: "dental_lab" });

    expect(isDemoAccountScope(demoScope)).toBe(true);
    expect(isDemoAccountScope(labScope)).toBe(false);
    expect(assertAccountsCanBeCompared(demoScope, labScope)).toEqual({
      allowed: false,
      code: "demo_production_mix",
      reason: "Demo accounts must stay distinguishable from production account kinds."
    });
  });

  it("compares account scopes without mixing demo, VA, commercial, or lab identities", () => {
    const comparablePairs: Array<[AccountScope["accountKind"], AccountScope["accountKind"]]> = [
      ["va_clinic", "va_clinic"],
      ["doctor_office", "doctor_office"],
      ["dental_lab", "dental_lab"],
      ["demo", "demo"],
      ["platform_admin", "platform_admin"],
      ["doctor_office", "dental_lab"]
    ];
    const rejectedDemoPairs: AccountScope["accountKind"][] = ["va_clinic", "doctor_office", "dental_lab"];

    for (const [sourceKind, targetKind] of comparablePairs) {
      expect(
        assertAccountsCanBeCompared(
          scope({ accountId: `source-${sourceKind}`, accountKind: sourceKind }),
          scope({ accountId: `target-${targetKind}`, accountKind: targetKind })
        ),
        `${sourceKind} -> ${targetKind}`
      ).toEqual({ allowed: true });
    }

    for (const targetKind of rejectedDemoPairs) {
      expect(
        assertAccountsCanBeCompared(
          scope({ accountId: "synthetic-demo", accountKind: "demo" }),
          scope({ accountId: `synthetic-${targetKind}`, accountKind: targetKind })
        ),
        `demo -> ${targetKind}`
      ).toMatchObject({ allowed: false, code: "demo_production_mix" });
    }
  });

  it("fails closed for cross-account resource access", () => {
    expect(assertSameAccountAccess(scope(), "synthetic-doctor-office")).toEqual({ allowed: true });
    expect(assertSameAccountAccess(scope(), "synthetic-other-office")).toEqual({
      allowed: false,
      code: "cross_account_access",
      reason: "Actor account does not match the requested resource account."
    });
    expect(assertSameAccountAccess(scope(), "")).toEqual({
      allowed: false,
      code: "invalid_account_scope",
      reason: "Resource account ID is required."
    });
  });
});
