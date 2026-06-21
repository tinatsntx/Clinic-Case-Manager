import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";

const boundedDraftId = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof external-exchange draft identifier.");

export const caseProofExternalExchangeRouteOperationSchema = z.enum([
  "create_draft",
  "read_draft",
  "confirm_draft",
  "cancel_draft"
]);

export const caseProofExternalExchangeRouteMethodSchema = z.enum(["GET", "POST"]);

export const caseProofExternalExchangeRouteBodyClassSchema = z.enum([
  "none",
  "metadata_only_draft_request",
  "metadata_only_staff_confirmation",
  "metadata_only_cancellation"
]);

export const caseProofExternalExchangeRoutePolicyStatusSchema = z.enum([
  "disabled_not_found",
  "unauthenticated",
  "active_account_required",
  "forbidden_role",
  "invalid_request",
  "allowed_metadata_only"
]);

export const caseProofExternalExchangeRoutePolicyReasonCodeSchema = z.enum([
  "external_exchange_routes_disabled",
  "disabled_before_auth",
  "disabled_before_body_parse",
  "authentication_required",
  "active_account_scope_required",
  "active_account_scope_invalid",
  "operator_role_required",
  "invalid_request",
  "invalid_operation",
  "invalid_method",
  "invalid_body_class",
  "draft_id_required",
  "draft_id_not_allowed_for_create",
  "draft_id_invalid",
  "client_supplied_account_boundary_forbidden",
  "client_supplied_actor_boundary_forbidden",
  "route_manifest_candidate_only",
  "metadata_only_body_required",
  "active_account_id_is_boundary",
  "confirm_is_not_dispatch",
  "non_dispatch_route_policy_only",
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
]);

export const caseProofExternalExchangeRoutePolicyResultSchema = z
  .object({
    status: caseProofExternalExchangeRoutePolicyStatusSchema,
    httpStatus: z.union([
      z.literal(200),
      z.literal(400),
      z.literal(401),
      z.literal(403),
      z.literal(404)
    ]),
    operation: caseProofExternalExchangeRouteOperationSchema.nullable(),
    method: caseProofExternalExchangeRouteMethodSchema.nullable(),
    routeTemplate: z.string().nullable(),
    bodyClass: caseProofExternalExchangeRouteBodyClassSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    routePolicyAllowed: z.boolean(),
    sendDispatchAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    statusEventWriteAllowed: z.literal(false),
    labAcceptanceWriteAllowed: z.literal(false),
    writesAllowed: z.literal(false),
    routeEnablementAllowed: z.literal(false),
    featureFlagEnablementAllowed: z.literal(false),
    publicLinkAllowed: z.literal(false),
    attachmentStorageAllowed: z.literal(false),
    aiRuntimeAllowed: z.literal(false),
    productionPhiEntryAllowed: z.literal(false),
    reasonCodes: z.array(caseProofExternalExchangeRoutePolicyReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeRouteOperation = z.infer<
  typeof caseProofExternalExchangeRouteOperationSchema
>;
export type CaseProofExternalExchangeRouteMethod = z.infer<
  typeof caseProofExternalExchangeRouteMethodSchema
>;
export type CaseProofExternalExchangeRouteBodyClass = z.infer<
  typeof caseProofExternalExchangeRouteBodyClassSchema
>;
export type CaseProofExternalExchangeRoutePolicyStatus = z.infer<
  typeof caseProofExternalExchangeRoutePolicyStatusSchema
>;
export type CaseProofExternalExchangeRoutePolicyReasonCode = z.infer<
  typeof caseProofExternalExchangeRoutePolicyReasonCodeSchema
>;

export interface CaseProofExternalExchangeRoutePolicyInput {
  externalExchangeRoutesEnabled: boolean;
  authenticated: boolean;
  activeAccountScope: AccountScope | null;
  operation: CaseProofExternalExchangeRouteOperation;
  method: CaseProofExternalExchangeRouteMethod;
  bodyClass: CaseProofExternalExchangeRouteBodyClass;
  requestedDraftId?: string | null;
}

export type CaseProofExternalExchangeRoutePolicyResult = Readonly<{
  status: CaseProofExternalExchangeRoutePolicyStatus;
  httpStatus: 200 | 400 | 401 | 403 | 404;
  operation: CaseProofExternalExchangeRouteOperation | null;
  method: CaseProofExternalExchangeRouteMethod | null;
  routeTemplate: string | null;
  bodyClass: CaseProofExternalExchangeRouteBodyClass | null;
  requiredRole: "operator_or_stricter";
  routePolicyAllowed: boolean;
  sendDispatchAllowed: false;
  labExchangeAllowed: false;
  statusEventWriteAllowed: false;
  labAcceptanceWriteAllowed: false;
  writesAllowed: false;
  routeEnablementAllowed: false;
  featureFlagEnablementAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  productionPhiEntryAllowed: false;
  reasonCodes: readonly CaseProofExternalExchangeRoutePolicyReasonCode[];
}>;

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "authenticated",
  "bodyClass",
  "externalExchangeRoutesEnabled",
  "method",
  "operation",
  "requestedDraftId"
]);

const accountBoundaryKeys = Object.freeze([
  "accountId",
  "activeAccountId",
  "active_account_id",
  "linkedCaseProofAccountId",
  "sourceAccountId",
  "targetAccountId",
  "targetLabId"
]);

const actorBoundaryKeys = Object.freeze(["actorId", "role", "userId"]);

const invariantReasonCodes = Object.freeze([
  "route_manifest_candidate_only",
  "active_account_id_is_boundary",
  "confirm_is_not_dispatch",
  "non_dispatch_route_policy_only",
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
] satisfies CaseProofExternalExchangeRoutePolicyReasonCode[]);

const routeManifest = Object.freeze({
  create_draft: Object.freeze({
    method: "POST",
    routeTemplate: "/v1/caseproof/external-exchange/drafts",
    bodyClass: "metadata_only_draft_request"
  }),
  read_draft: Object.freeze({
    method: "GET",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId",
    bodyClass: "none"
  }),
  confirm_draft: Object.freeze({
    method: "POST",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    bodyClass: "metadata_only_staff_confirmation"
  }),
  cancel_draft: Object.freeze({
    method: "POST",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    bodyClass: "metadata_only_cancellation"
  })
} satisfies Record<
  CaseProofExternalExchangeRouteOperation,
  Readonly<{
    method: CaseProofExternalExchangeRouteMethod;
    routeTemplate: string;
    bodyClass: CaseProofExternalExchangeRouteBodyClass;
  }>
>);

export function evaluateCaseProofExternalExchangeRoutePolicy(
  input: unknown
): CaseProofExternalExchangeRoutePolicyResult {
  if (!boolField(input, "externalExchangeRoutesEnabled")) {
    return result(null, null, null, null, false, 404, [
      "external_exchange_routes_disabled",
      "disabled_before_auth",
      "disabled_before_body_parse",
      "send_dispatch_forbidden"
    ]);
  }

  if (!boolField(input, "authenticated")) {
    return result(null, null, null, null, false, 401, ["authentication_required", "send_dispatch_forbidden"]);
  }

  if (hasAnyKey(input, accountBoundaryKeys)) {
    return result(null, null, null, null, false, 400, [
      "client_supplied_account_boundary_forbidden",
      "send_dispatch_forbidden"
    ]);
  }

  if (hasAnyKey(input, actorBoundaryKeys)) {
    return result(null, null, null, null, false, 400, [
      "client_supplied_actor_boundary_forbidden",
      "send_dispatch_forbidden"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, null, null, null, false, 400, ["invalid_request", "send_dispatch_forbidden"]);
  }

  const accountScope = validateActiveAccountScope(input);
  if (!accountScope) {
    const reasonCode =
      isRecord(input) && input.activeAccountScope == null
        ? "active_account_scope_required"
        : "active_account_scope_invalid";
    return result(null, null, null, null, false, 403, [reasonCode, "send_dispatch_forbidden"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.membershipRole)) {
    return result(null, null, null, null, false, 403, ["operator_role_required", "send_dispatch_forbidden"]);
  }

  if (!isRecord(input)) {
    return result(null, null, null, null, false, 400, ["invalid_request", "send_dispatch_forbidden"]);
  }

  const operation = caseProofExternalExchangeRouteOperationSchema.safeParse(input.operation);
  if (!operation.success) {
    return result(null, null, null, null, false, 400, ["invalid_operation", "send_dispatch_forbidden"]);
  }

  const manifest = routeManifest[operation.data];
  const method = caseProofExternalExchangeRouteMethodSchema.safeParse(input.method);
  if (!method.success || method.data !== manifest.method) {
    return result(operation.data, null, manifest.routeTemplate, null, false, 400, [
      "invalid_method",
      "send_dispatch_forbidden"
    ]);
  }

  const bodyClass = caseProofExternalExchangeRouteBodyClassSchema.safeParse(input.bodyClass);
  if (!bodyClass.success || bodyClass.data !== manifest.bodyClass) {
    return result(operation.data, method.data, manifest.routeTemplate, null, false, 400, [
      "invalid_body_class",
      "metadata_only_body_required",
      "send_dispatch_forbidden"
    ]);
  }

  const draftIdReasons = draftIdReasonCodes(operation.data, input.requestedDraftId);
  if (draftIdReasons.length > 0) {
    return result(operation.data, method.data, manifest.routeTemplate, bodyClass.data, false, 400, [
      ...draftIdReasons,
      "send_dispatch_forbidden"
    ]);
  }

  return result(operation.data, method.data, manifest.routeTemplate, bodyClass.data, true, 200, invariantReasonCodes);
}

export function isSafeCaseProofExternalExchangeRoutePolicyResult(
  value: unknown
): value is CaseProofExternalExchangeRoutePolicyResult {
  return caseProofExternalExchangeRoutePolicyResultSchema.safeParse(value).success;
}

function draftIdReasonCodes(
  operation: CaseProofExternalExchangeRouteOperation,
  requestedDraftId: unknown
): CaseProofExternalExchangeRoutePolicyReasonCode[] {
  if (operation === "create_draft") {
    return typeof requestedDraftId === "string" && requestedDraftId.trim().length > 0
      ? ["draft_id_not_allowed_for_create"]
      : [];
  }

  if (typeof requestedDraftId !== "string" || requestedDraftId.trim().length === 0) {
    return ["draft_id_required"];
  }

  return boundedDraftId.safeParse(requestedDraftId).success ? [] : ["draft_id_invalid"];
}

function result(
  operation: CaseProofExternalExchangeRouteOperation | null,
  method: CaseProofExternalExchangeRouteMethod | null,
  routeTemplate: string | null,
  bodyClass: CaseProofExternalExchangeRouteBodyClass | null,
  routePolicyAllowed: boolean,
  httpStatus: CaseProofExternalExchangeRoutePolicyResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeRoutePolicyReasonCode[]
): CaseProofExternalExchangeRoutePolicyResult {
  return Object.freeze({
    status: statusFor(routePolicyAllowed, httpStatus, reasonCodes),
    httpStatus,
    operation,
    method,
    routeTemplate,
    bodyClass,
    requiredRole: "operator_or_stricter",
    routePolicyAllowed,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    writesAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  routePolicyAllowed: boolean,
  httpStatus: CaseProofExternalExchangeRoutePolicyResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeRoutePolicyReasonCode[]
): CaseProofExternalExchangeRoutePolicyStatus {
  if (routePolicyAllowed) return "allowed_metadata_only";
  if (httpStatus === 404) return "disabled_not_found";
  if (httpStatus === 401) return "unauthenticated";
  if (reasonCodes.includes("operator_role_required")) return "forbidden_role";
  if (httpStatus === 403) return "active_account_required";
  return "invalid_request";
}

function validateActiveAccountScope(input: unknown): AccountScope | null {
  if (!isRecord(input)) return null;
  const parsed = accountScopeSchema.safeParse(input.activeAccountScope);
  return parsed.success ? parsed.data : null;
}

function boolField(input: unknown, key: "authenticated" | "externalExchangeRoutesEnabled"): boolean {
  return isRecord(input) && input[key] === true;
}

function hasAnyKey(input: unknown, keys: readonly string[]): boolean {
  if (!isRecord(input)) return false;
  return keys.some((key) => Object.prototype.hasOwnProperty.call(input, key));
}

function hasUnexpectedKeys(input: unknown): boolean {
  if (!isRecord(input)) return true;
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
