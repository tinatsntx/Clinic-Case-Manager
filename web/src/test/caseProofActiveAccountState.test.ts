import { describe, expect, it } from "vitest";
import {
  clearCaseProofActiveAccountState,
  createEmptyCaseProofActiveAccountState,
  isCaseProofActiveAccountSelected,
  selectCaseProofActiveAccountState
} from "../domain/caseProofActiveAccountState";
import type { CaseProofAccountScope } from "../types";

function scope(overrides: Partial<CaseProofAccountScope> = {}): CaseProofAccountScope {
  return {
    accountId: "acct-va",
    accountKind: "va_clinic",
    userId: "synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

describe("CaseProof active-account in-memory state helper", () => {
  it("starts without a selected account and without defaulting to the first scope", () => {
    const empty = createEmptyCaseProofActiveAccountState();
    const noRequestedAccount = selectCaseProofActiveAccountState([scope()], null);

    expect(empty).toEqual({
      status: "no_selection_requested",
      selectedScope: null,
      clearReason: "initial"
    });
    expect(noRequestedAccount).toEqual({
      status: "no_selection_requested",
      selectedScope: null,
      clearReason: null
    });
    expect(isCaseProofActiveAccountSelected(empty)).toBe(false);
    expect(Object.isFrozen(empty)).toBe(true);
  });

  it("selects a requested accountId into an exact four-field frozen scope copy", () => {
    const original = scope({ accountId: "acct-doctor", accountKind: "doctor_office", membershipRole: "admin" });
    const result = selectCaseProofActiveAccountState([scope(), original], "acct-doctor");

    expect(result).toEqual({
      status: "selected",
      selectedScope: {
        accountId: "acct-doctor",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "admin"
      },
      clearReason: null
    });
    expect(Object.keys(result.selectedScope ?? {}).sort()).toEqual([
      "accountId",
      "accountKind",
      "membershipRole",
      "userId"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.selectedScope)).toBe(true);
    expect(isCaseProofActiveAccountSelected(result)).toBe(true);

    original.accountKind = "dental_lab";
    expect(result.selectedScope?.accountKind).toBe("doctor_office");
  });

  it("fails closed for unknown, duplicate, invalid, or polluted scopes", () => {
    expect(selectCaseProofActiveAccountState([scope()], "acct-missing")).toEqual({
      status: "requested_scope_not_found",
      selectedScope: null,
      clearReason: null
    });
    expect(selectCaseProofActiveAccountState([scope(), scope({ membershipRole: "viewer" })], "acct-va")).toEqual({
      status: "ambiguous_scope",
      selectedScope: null,
      clearReason: null
    });
    expect(selectCaseProofActiveAccountState([{ ...scope(), accountId: "" }], "acct-va")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null,
      clearReason: null
    });
    expect(selectCaseProofActiveAccountState([{ ...scope(), displayName: "Synthetic Display" }], "acct-va")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null,
      clearReason: null
    });
  });

  it("preserves VA account kind and never emits display, case, lab, packet, or PHI-shaped fields", () => {
    const result = selectCaseProofActiveAccountState([scope()], "acct-va");

    expect(result.selectedScope?.accountKind).toBe("va_clinic");
    expect(JSON.stringify(result)).not.toMatch(
      /displayName|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi/iu
    );
  });

  it("clears safely for logout, session expiration, disabled endpoints, and scope changes", () => {
    expect(clearCaseProofActiveAccountState("logout")).toEqual({
      status: "cleared",
      selectedScope: null,
      clearReason: "logout"
    });
    expect(clearCaseProofActiveAccountState("session_expired")).toEqual({
      status: "cleared",
      selectedScope: null,
      clearReason: "session_expired"
    });
    expect(clearCaseProofActiveAccountState("disabled_endpoint")).toEqual({
      status: "cleared",
      selectedScope: null,
      clearReason: "disabled_endpoint"
    });
    expect(clearCaseProofActiveAccountState("scope_list_changed")).toEqual({
      status: "cleared",
      selectedScope: null,
      clearReason: "scope_list_changed"
    });
  });
});
