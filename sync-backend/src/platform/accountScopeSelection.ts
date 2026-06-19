import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";

const requestedAccountIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe account identifier.");

export const accountScopeSelectionStatusSchema = z.enum([
  "selected",
  "no_selection_requested",
  "requested_scope_not_found",
  "ambiguous_scope",
  "invalid_scope_list",
  "blocked"
]);

export const accountScopeSelectionReasonCodeSchema = z.enum([
  "no_selection_requested",
  "requested_account_missing",
  "requested_account_not_available",
  "duplicate_account_scope",
  "invalid_account_scope",
  "va_scope_preserved",
  "demo_scope_separate",
  "display_name_not_identity",
  "selection_does_not_authorize_cases",
  "human_review_required_before_runtime_use"
]);

export type AccountScopeSelectionStatus = z.infer<typeof accountScopeSelectionStatusSchema>;
export type AccountScopeSelectionReasonCode = z.infer<typeof accountScopeSelectionReasonCodeSchema>;

export const accountScopeSelectionResultSchema = z
  .object({
    status: accountScopeSelectionStatusSchema,
    selectedScope: accountScopeSchema.nullable(),
    reasonCodes: z.array(accountScopeSelectionReasonCodeSchema)
  })
  .strict();

export interface AccountScopeSelectionInput {
  availableScopes: readonly unknown[];
  requestedAccountId: string | null;
}

export type AccountScopeSelectionResult = Readonly<{
  status: AccountScopeSelectionStatus;
  selectedScope: Readonly<AccountScope> | null;
  reasonCodes: readonly AccountScopeSelectionReasonCode[];
}>;

type NormalizedScopeList =
  | { ok: true; scopes: readonly Readonly<AccountScope>[] }
  | { ok: false; status: "invalid_scope_list" | "ambiguous_scope"; reasonCodes: AccountScopeSelectionReasonCode[] };

const runtimeGateReasonCodes = Object.freeze([
  "selection_does_not_authorize_cases",
  "human_review_required_before_runtime_use"
] satisfies AccountScopeSelectionReasonCode[]);

function cloneScope(scope: Readonly<AccountScope>): Readonly<AccountScope> {
  return Object.freeze({
    accountId: scope.accountId,
    accountKind: scope.accountKind,
    userId: scope.userId,
    membershipRole: scope.membershipRole
  });
}

function selectionResult(
  status: AccountScopeSelectionStatus,
  selectedScope: AccountScope | null,
  reasonCodes: readonly AccountScopeSelectionReasonCode[]
): AccountScopeSelectionResult {
  return Object.freeze({
    status,
    selectedScope: selectedScope ? cloneScope(selectedScope) : null,
    reasonCodes: Object.freeze([...reasonCodes])
  });
}

function kindReasonCodes(scope: AccountScope): AccountScopeSelectionReasonCode[] {
  if (scope.accountKind === "va_clinic") {
    return ["va_scope_preserved"];
  }
  if (scope.accountKind === "demo") {
    return ["demo_scope_separate"];
  }
  return [];
}

function normalizeScopeList(availableScopes: readonly unknown[]): NormalizedScopeList {
  if (!Array.isArray(availableScopes)) {
    return { ok: false, status: "invalid_scope_list", reasonCodes: ["invalid_account_scope"] };
  }

  const parsedScopes: Readonly<AccountScope>[] = [];
  const seenAccountIds = new Set<string>();

  for (const candidate of availableScopes) {
    const parsed = accountScopeSchema.safeParse(candidate);
    if (!parsed.success) {
      return { ok: false, status: "invalid_scope_list", reasonCodes: ["invalid_account_scope"] };
    }
    if (seenAccountIds.has(parsed.data.accountId)) {
      return { ok: false, status: "ambiguous_scope", reasonCodes: ["duplicate_account_scope"] };
    }
    seenAccountIds.add(parsed.data.accountId);
    parsedScopes.push(cloneScope(parsed.data));
  }

  return { ok: true, scopes: Object.freeze(parsedScopes) };
}

export function selectAccountScope(
  availableScopes: readonly unknown[],
  requestedAccountId: string | null
): AccountScopeSelectionResult {
  const normalized = normalizeScopeList(availableScopes);
  if (!normalized.ok) {
    return selectionResult(normalized.status, null, normalized.reasonCodes);
  }

  if (requestedAccountId === null || (typeof requestedAccountId === "string" && requestedAccountId.trim().length === 0)) {
    return selectionResult("no_selection_requested", null, [
      "no_selection_requested",
      "requested_account_missing",
      ...runtimeGateReasonCodes
    ]);
  }

  const requested = requestedAccountIdSchema.safeParse(requestedAccountId);
  if (!requested.success) {
    return selectionResult("requested_scope_not_found", null, [
      "requested_account_not_available",
      ...runtimeGateReasonCodes
    ]);
  }

  const matchingScope = normalized.scopes.find((scope) => scope.accountId === requested.data);
  if (!matchingScope) {
    return selectionResult("requested_scope_not_found", null, [
      "requested_account_not_available",
      ...runtimeGateReasonCodes
    ]);
  }

  return selectionResult("selected", matchingScope, [
    "display_name_not_identity",
    ...kindReasonCodes(matchingScope),
    ...runtimeGateReasonCodes
  ]);
}

export function listSelectableAccountScopes(availableScopes: readonly unknown[]): readonly Readonly<AccountScope>[] {
  const normalized = normalizeScopeList(availableScopes);
  if (!normalized.ok) {
    return Object.freeze([]);
  }

  return Object.freeze(normalized.scopes.map((scope) => cloneScope(scope)));
}

export function assertSelectedScopeMatchesAvailableScope(
  selectedScope: unknown,
  availableScopes: readonly unknown[]
): AccountScopeSelectionResult {
  const parsedSelectedScope = accountScopeSchema.safeParse(selectedScope);
  if (!parsedSelectedScope.success) {
    return selectionResult("invalid_scope_list", null, ["invalid_account_scope"]);
  }

  const selected = cloneScope(parsedSelectedScope.data);
  const result = selectAccountScope(availableScopes, selected.accountId);
  if (result.status !== "selected" || !result.selectedScope) {
    return result;
  }

  if (
    result.selectedScope.accountKind !== selected.accountKind ||
    result.selectedScope.userId !== selected.userId ||
    result.selectedScope.membershipRole !== selected.membershipRole
  ) {
    return selectionResult("blocked", null, [
      "requested_account_not_available",
      ...runtimeGateReasonCodes
    ]);
  }

  return result;
}

export function isAccountSelectionSafeForDisplay(result: unknown): boolean {
  return accountScopeSelectionResultSchema.safeParse(result).success;
}
