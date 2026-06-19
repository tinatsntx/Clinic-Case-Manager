import type { CaseProofAccountScope } from "../types";
import {
  selectCaseProofAccountScope,
  type CaseProofAccountScopeSelectionStatus
} from "./caseProofAccountScopeSelection";

export type CaseProofActiveAccountStateStatus = CaseProofAccountScopeSelectionStatus | "cleared";

export type CaseProofActiveAccountClearReason =
  | "initial"
  | "manual_clear"
  | "scope_list_changed"
  | "logout"
  | "session_expired"
  | "disabled_endpoint";

export type CaseProofActiveAccountState = Readonly<{
  status: CaseProofActiveAccountStateStatus;
  selectedScope: Readonly<CaseProofAccountScope> | null;
  clearReason: CaseProofActiveAccountClearReason | null;
}>;

function cloneScope(scope: Readonly<CaseProofAccountScope>): Readonly<CaseProofAccountScope> {
  return Object.freeze({
    accountId: scope.accountId,
    accountKind: scope.accountKind,
    userId: scope.userId,
    membershipRole: scope.membershipRole
  });
}

function state(
  status: CaseProofActiveAccountStateStatus,
  selectedScope: Readonly<CaseProofAccountScope> | null,
  clearReason: CaseProofActiveAccountClearReason | null
): CaseProofActiveAccountState {
  return Object.freeze({
    status,
    selectedScope: selectedScope ? cloneScope(selectedScope) : null,
    clearReason
  });
}

export function createEmptyCaseProofActiveAccountState(
  clearReason: CaseProofActiveAccountClearReason = "initial"
): CaseProofActiveAccountState {
  return state("no_selection_requested", null, clearReason);
}

export function selectCaseProofActiveAccountState(
  scopes: readonly unknown[],
  requestedAccountId: string | null
): CaseProofActiveAccountState {
  const selection = selectCaseProofAccountScope(scopes, requestedAccountId);
  if (selection.status !== "selected" || !selection.selectedScope) {
    return state(selection.status, null, null);
  }

  return state("selected", selection.selectedScope, null);
}

export function clearCaseProofActiveAccountState(
  clearReason: Exclude<CaseProofActiveAccountClearReason, "initial"> = "manual_clear"
): CaseProofActiveAccountState {
  return state("cleared", null, clearReason);
}

export function isCaseProofActiveAccountSelected(stateValue: CaseProofActiveAccountState): boolean {
  return stateValue.status === "selected" && stateValue.selectedScope !== null;
}
