import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";

const boundedLabDirectoryEntryId = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe lab-directory entry identifier.");

export const caseProofLabDirectoryApiOperationSchema = z.enum(["list", "detail"]);

export const caseProofLabDirectoryApiPolicyStatusSchema = z.enum([
  "disabled_not_found",
  "unauthenticated",
  "active_account_required",
  "invalid_request",
  "allowed"
]);

export const caseProofLabDirectoryApiPolicyReasonCodeSchema = z.enum([
  "lab_directory_disabled",
  "disabled_before_auth",
  "authentication_required",
  "active_account_scope_required",
  "active_account_scope_invalid",
  "invalid_operation",
  "entry_id_required",
  "entry_id_not_allowed_for_list",
  "entry_id_invalid",
  "client_supplied_account_boundary_forbidden",
  "read_only_internal_api_only",
  "active_account_id_is_boundary",
  "display_name_not_identity",
  "allowed_does_not_authorize_lab_exchange",
  "allowed_does_not_authorize_writes",
  "phi_access_not_authorized"
]);

export const caseProofLabDirectoryApiPolicyResultSchema = z
  .object({
    status: caseProofLabDirectoryApiPolicyStatusSchema,
    httpStatus: z.union([
      z.literal(200),
      z.literal(400),
      z.literal(401),
      z.literal(403),
      z.literal(404),
      z.literal(409)
    ]),
    reasonCodes: z.array(caseProofLabDirectoryApiPolicyReasonCodeSchema)
  })
  .strict();

export type CaseProofLabDirectoryApiOperation = z.infer<typeof caseProofLabDirectoryApiOperationSchema>;
export type CaseProofLabDirectoryApiPolicyStatus = z.infer<typeof caseProofLabDirectoryApiPolicyStatusSchema>;
export type CaseProofLabDirectoryApiPolicyReasonCode = z.infer<
  typeof caseProofLabDirectoryApiPolicyReasonCodeSchema
>;

export interface CaseProofLabDirectoryApiPolicyInput {
  labDirectoryEnabled: boolean;
  authenticated: boolean;
  activeAccountScope: AccountScope | null;
  operation: CaseProofLabDirectoryApiOperation;
  requestedEntryId?: string | null;
}

export type CaseProofLabDirectoryApiPolicyResult = Readonly<{
  status: CaseProofLabDirectoryApiPolicyStatus;
  httpStatus: 200 | 400 | 401 | 403 | 404 | 409;
  reasonCodes: readonly CaseProofLabDirectoryApiPolicyReasonCode[];
}>;

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "authenticated",
  "labDirectoryEnabled",
  "operation",
  "requestedEntryId"
]);

const clientBoundaryKeys = Object.freeze([
  "accountId",
  "activeAccountId",
  "createdByAccountId",
  "created_by_account_id",
  "userId"
]);

const allowedReasonCodes = Object.freeze([
  "read_only_internal_api_only",
  "active_account_id_is_boundary",
  "display_name_not_identity",
  "allowed_does_not_authorize_lab_exchange",
  "allowed_does_not_authorize_writes",
  "phi_access_not_authorized"
] satisfies CaseProofLabDirectoryApiPolicyReasonCode[]);

function policyResult(
  status: CaseProofLabDirectoryApiPolicyStatus,
  httpStatus: CaseProofLabDirectoryApiPolicyResult["httpStatus"],
  reasonCodes: readonly CaseProofLabDirectoryApiPolicyReasonCode[]
): CaseProofLabDirectoryApiPolicyResult {
  return Object.freeze({
    status,
    httpStatus,
    reasonCodes: Object.freeze([...reasonCodes])
  });
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasClientBoundaryKeys(input: unknown): boolean {
  if (!isRecord(input)) return false;
  return clientBoundaryKeys.some((key) => Object.prototype.hasOwnProperty.call(input, key));
}

function hasUnexpectedKeys(input: unknown): boolean {
  if (!isRecord(input)) return true;
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function boolField(input: unknown, key: "authenticated" | "labDirectoryEnabled"): boolean {
  return isRecord(input) && input[key] === true;
}

function validateActiveAccountScope(input: unknown): AccountScope | null {
  if (!isRecord(input)) return null;
  const parsed = accountScopeSchema.safeParse(input.activeAccountScope);
  return parsed.success ? parsed.data : null;
}

export function evaluateCaseProofLabDirectoryApiPolicy(
  input: unknown
): CaseProofLabDirectoryApiPolicyResult {
  if (!boolField(input, "labDirectoryEnabled")) {
    return policyResult("disabled_not_found", 404, [
      "lab_directory_disabled",
      "disabled_before_auth"
    ]);
  }

  if (!boolField(input, "authenticated")) {
    return policyResult("unauthenticated", 401, ["authentication_required"]);
  }

  if (hasClientBoundaryKeys(input)) {
    return policyResult("invalid_request", 400, ["client_supplied_account_boundary_forbidden"]);
  }

  if (hasUnexpectedKeys(input)) {
    return policyResult("invalid_request", 400, ["invalid_operation"]);
  }

  const activeAccountScope = validateActiveAccountScope(input);
  if (!activeAccountScope) {
    const reasonCode =
      isRecord(input) && input.activeAccountScope == null
        ? "active_account_scope_required"
        : "active_account_scope_invalid";
    return policyResult("active_account_required", 403, [reasonCode]);
  }

  if (!isRecord(input)) {
    return policyResult("invalid_request", 400, ["invalid_operation"]);
  }

  const operation = caseProofLabDirectoryApiOperationSchema.safeParse(input.operation);
  if (!operation.success) {
    return policyResult("invalid_request", 400, ["invalid_operation"]);
  }

  const requestedEntryId = input.requestedEntryId;
  if (operation.data === "list") {
    if (typeof requestedEntryId === "string" && requestedEntryId.trim().length > 0) {
      return policyResult("invalid_request", 400, ["entry_id_not_allowed_for_list"]);
    }
    return policyResult("allowed", 200, allowedReasonCodes);
  }

  if (typeof requestedEntryId !== "string" || requestedEntryId.trim().length === 0) {
    return policyResult("invalid_request", 400, ["entry_id_required"]);
  }

  if (!boundedLabDirectoryEntryId.safeParse(requestedEntryId).success) {
    return policyResult("invalid_request", 400, ["entry_id_invalid"]);
  }

  return policyResult("allowed", 200, allowedReasonCodes);
}

export function isSafeCaseProofLabDirectoryApiPolicyResult(
  value: unknown
): value is CaseProofLabDirectoryApiPolicyResult {
  return caseProofLabDirectoryApiPolicyResultSchema.safeParse(value).success;
}
