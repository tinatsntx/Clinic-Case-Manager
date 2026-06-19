import type { CaseProofAccountScope } from "../types";

export type CaseProofAccountScopeSelectionStatus =
  | "selected"
  | "no_selection_requested"
  | "requested_scope_not_found"
  | "ambiguous_scope"
  | "invalid_scope_list";

export type CaseProofAccountScopeSelectionResult = Readonly<{
  status: CaseProofAccountScopeSelectionStatus;
  selectedScope: Readonly<CaseProofAccountScope> | null;
}>;

const safeIdentifierPattern = /^[A-Za-z0-9._:-]+$/u;

function isSafeIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 160 && safeIdentifierPattern.test(value);
}

function isCaseProofAccountScope(value: unknown): value is CaseProofAccountScope {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const allowedKeys = ["accountId", "accountKind", "userId", "membershipRole"];

  return (
    Object.keys(candidate).sort().join("|") === allowedKeys.sort().join("|") &&
    isSafeIdentifier(candidate.accountId) &&
    isSafeIdentifier(candidate.accountKind) &&
    isSafeIdentifier(candidate.userId) &&
    isSafeIdentifier(candidate.membershipRole)
  );
}

function cloneScope(scope: CaseProofAccountScope): Readonly<CaseProofAccountScope> {
  return Object.freeze({
    accountId: scope.accountId,
    accountKind: scope.accountKind,
    userId: scope.userId,
    membershipRole: scope.membershipRole
  });
}

export function selectCaseProofAccountScope(
  scopes: readonly unknown[],
  requestedAccountId: string | null
): CaseProofAccountScopeSelectionResult {
  if (!Array.isArray(scopes)) {
    return Object.freeze({ status: "invalid_scope_list", selectedScope: null });
  }

  const normalizedScopes: Array<Readonly<CaseProofAccountScope>> = [];
  const seenAccountIds = new Set<string>();
  for (const scope of scopes) {
    if (!isCaseProofAccountScope(scope)) {
      return Object.freeze({ status: "invalid_scope_list", selectedScope: null });
    }
    if (seenAccountIds.has(scope.accountId)) {
      return Object.freeze({ status: "ambiguous_scope", selectedScope: null });
    }
    seenAccountIds.add(scope.accountId);
    normalizedScopes.push(cloneScope(scope));
  }

  if (requestedAccountId === null || requestedAccountId.trim().length === 0) {
    return Object.freeze({ status: "no_selection_requested", selectedScope: null });
  }
  if (!isSafeIdentifier(requestedAccountId)) {
    return Object.freeze({ status: "requested_scope_not_found", selectedScope: null });
  }

  const selectedScope = normalizedScopes.find((scope) => scope.accountId === requestedAccountId);
  if (!selectedScope) {
    return Object.freeze({ status: "requested_scope_not_found", selectedScope: null });
  }

  return Object.freeze({ status: "selected", selectedScope: cloneScope(selectedScope) });
}
