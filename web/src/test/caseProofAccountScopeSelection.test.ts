import { describe, expect, it } from "vitest";
import type { CaseProofAccountScope } from "../types";
import { selectCaseProofAccountScope } from "../domain/caseProofAccountScopeSelection";

function scope(overrides: Partial<CaseProofAccountScope> = {}): CaseProofAccountScope {
  return {
    accountId: "acct-va",
    accountKind: "va_clinic",
    userId: "synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

describe("CaseProof account-scope web preview selection", () => {
  it("selects a requested scope by accountId only", () => {
    const result = selectCaseProofAccountScope(
      [
        scope({ accountId: "acct-doctor", accountKind: "doctor_office", membershipRole: "admin" }),
        scope()
      ],
      "acct-va"
    );

    expect(result).toEqual({
      status: "selected",
      selectedScope: {
        accountId: "acct-va",
        accountKind: "va_clinic",
        userId: "synthetic-operator",
        membershipRole: "operator"
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.selectedScope)).toBe(true);
  });

  it("does not auto-select a default scope when no account is requested", () => {
    expect(selectCaseProofAccountScope([scope()], null)).toEqual({
      status: "no_selection_requested",
      selectedScope: null
    });
    expect(selectCaseProofAccountScope([scope()], "")).toEqual({
      status: "no_selection_requested",
      selectedScope: null
    });
  });

  it("fails closed for unknown, duplicate, invalid, or polluted scopes", () => {
    expect(selectCaseProofAccountScope([scope()], "acct-missing")).toEqual({
      status: "requested_scope_not_found",
      selectedScope: null
    });
    expect(selectCaseProofAccountScope([scope(), scope({ membershipRole: "viewer" })], "acct-va")).toEqual({
      status: "ambiguous_scope",
      selectedScope: null
    });
    expect(selectCaseProofAccountScope([{ ...scope(), accountId: "" }], "acct-va")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null
    });
    expect(selectCaseProofAccountScope([{ ...scope(), displayName: "Synthetic Display" }], "acct-va")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null
    });
  });

  it("returns exact four-field defensive copies without display or PHI-shaped payload fields", () => {
    const original = scope();
    const result = selectCaseProofAccountScope([original], "acct-va");

    expect(Object.keys(result.selectedScope ?? {}).sort()).toEqual([
      "accountId",
      "accountKind",
      "membershipRole",
      "userId"
    ]);
    expect(JSON.stringify(result.selectedScope)).not.toMatch(
      /displayName|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi/iu
    );
    original.accountKind = "doctor_office";
    expect(result.selectedScope?.accountKind).toBe("va_clinic");
  });
});
