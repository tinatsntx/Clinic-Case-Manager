import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofExternalExchangeDraftRequestBodySchema,
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeRoutePolicyResultSchema,
  type CaseProofExternalExchangeRoutePolicyResult
} from "./caseProofExternalExchangeRoutePolicy";

export const caseProofExternalExchangeDraftPreparationHandoffStatusSchema = z.enum([
  "blocked",
  "server_handoff_ready"
]);

export const caseProofExternalExchangeDraftPreparationHandoffControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_required",
  "server_draft_context_required",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_handoff",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftPreparationHandoffReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "external_exchange_send_contract_required",
  "server_draft_context_required",
  "preparation_candidate_not_available",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_handoff",
  "no_phi_in_handoff",
  "raw_idempotency_key_forbidden",
  "draft_write_forbidden",
  "draft_persistence_forbidden",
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

export const caseProofExternalExchangeDraftPreparationHandoffResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftPreparationHandoffStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    draftPreparationHandoffAllowed: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    exchangeSendContractResultAvailable: z.literal(false),
    serverDraftContextAvailable: z.literal(false),
    preparationCandidateAvailable: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlyHandoff: z.literal(true),
    rawIdempotencyKeyIncluded: z.literal(false),
    draftWritePersistenceAllowed: z.literal(false),
    draftPersistenceAllowed: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeDraftPreparationHandoffControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftPreparationHandoffReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftPreparationHandoffStatus = z.infer<
  typeof caseProofExternalExchangeDraftPreparationHandoffStatusSchema
>;
export type CaseProofExternalExchangeDraftPreparationHandoffControl = z.infer<
  typeof caseProofExternalExchangeDraftPreparationHandoffControlSchema
>;
export type CaseProofExternalExchangeDraftPreparationHandoffReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftPreparationHandoffReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftPreparationHandoffResult = Readonly<{
  status: CaseProofExternalExchangeDraftPreparationHandoffStatus;
  requiredRole: "operator_or_stricter";
  draftPreparationHandoffAllowed: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  exchangeSendContractResultAvailable: false;
  serverDraftContextAvailable: false;
  preparationCandidateAvailable: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlyHandoff: true;
  rawIdempotencyKeyIncluded: false;
  draftWritePersistenceAllowed: false;
  draftPersistenceAllowed: false;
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
  requiredControls: readonly CaseProofExternalExchangeDraftPreparationHandoffControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftPreparationHandoffReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftPreparationHandoffInput {
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftRequestBody",
  "requestBodySchemaResult",
  "routePolicy"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_required",
  "server_draft_context_required",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_handoff",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftPreparationHandoffControl[]);

const invariantReasonCodes = Object.freeze([
  "external_exchange_send_contract_required",
  "server_draft_context_required",
  "preparation_candidate_not_available",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_handoff",
  "no_phi_in_handoff",
  "raw_idempotency_key_forbidden",
  "draft_write_forbidden",
  "draft_persistence_forbidden",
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
] satisfies CaseProofExternalExchangeDraftPreparationHandoffReasonCode[]);

const forbiddenTopLevelKeys = new Set(
  [
    "exchangeSendContractResult",
    "serverDraftContext",
    "preparationResult",
    "idempotencyDigestLookup",
    "draftStore",
    "draftWriteStore",
    "createPreparedDraftIfAbsent",
    "rawIdempotencyKey",
    "idempotencyKeyDigest",
    "rawPayload",
    "rawRequestBody",
    "rawResponse",
    "providerPayload",
    "patient",
    "patientName",
    "patientIdentifier",
    "caseNote",
    "notes",
    "ocrText",
    "image",
    "photo",
    "file",
    "attachment",
    "publicLink",
    "publicUrl",
    "token",
    "credentialedUrl",
    "prompt",
    "modelResponse",
    "deliveryPayload",
    "labResponse",
    "sendNow",
    "dispatch",
    "acceptLabCase",
    "holdLabCase",
    "writeStatusEvent"
  ].map((key) => key.toLowerCase())
);

export function evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(
  input: unknown
): CaseProofExternalExchangeDraftPreparationHandoffResult {
  if (!isRecord(input)) {
    return result(false, false, false, ["invalid_request", "draft_write_forbidden"]);
  }

  if (hasForbiddenTopLevelKey(input) || hasUnexpectedKeys(input)) {
    return result(false, false, false, ["invalid_request", "draft_write_forbidden"]);
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result(false, false, false, ["route_policy_not_allowed", "draft_write_forbidden"]);
  }

  if (
    routePolicy.data.operation !== "create_draft" ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== "metadata_only_draft_request"
  ) {
    return result(false, false, false, ["create_draft_route_required", "draft_write_forbidden"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(false, false, false, ["invalid_active_account_scope", "draft_write_forbidden"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(false, false, false, ["operator_role_required", "draft_write_forbidden"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(false, false, false, ["source_account_scope_required", "draft_write_forbidden"]);
  }

  const requestBodySchemaResult = caseProofExternalExchangeRequestBodyResultSchema.safeParse(
    input.requestBodySchemaResult
  );
  if (
    !requestBodySchemaResult.success ||
    requestBodySchemaResult.data.status !== "schema_allowed_metadata_only" ||
    requestBodySchemaResult.data.schemaVersion !== "caseproof.externalExchangeDraftRequest.v1" ||
    requestBodySchemaResult.data.bodyClass !== "metadata_only_draft_request" ||
    requestBodySchemaResult.data.requestBodySchemaAllowed !== true
  ) {
    return result(true, false, false, ["request_body_schema_not_allowed", "draft_write_forbidden"]);
  }

  const draftRequestBody = caseProofExternalExchangeDraftRequestBodySchema.safeParse(input.draftRequestBody);
  if (!draftRequestBody.success) {
    return result(true, false, false, ["draft_request_body_required", "draft_write_forbidden"]);
  }

  return result(true, true, true, invariantReasonCodes);
}

export function isSafeCaseProofExternalExchangeDraftPreparationHandoffResult(
  value: unknown
): value is CaseProofExternalExchangeDraftPreparationHandoffResult {
  return caseProofExternalExchangeDraftPreparationHandoffResultSchema.safeParse(value).success;
}

function result(
  serverDerivedActiveAccountScopeAvailable: boolean,
  draftRequestBodyAccepted: boolean,
  draftPreparationHandoffAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftPreparationHandoffReasonCode[]
): CaseProofExternalExchangeDraftPreparationHandoffResult {
  return Object.freeze({
    status: draftPreparationHandoffAllowed ? "server_handoff_ready" : "blocked",
    requiredRole: "operator_or_stricter",
    draftPreparationHandoffAllowed,
    serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted,
    exchangeSendContractResultAvailable: false,
    serverDraftContextAvailable: false,
    preparationCandidateAvailable: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlyHandoff: true,
    rawIdempotencyKeyIncluded: false,
    draftWritePersistenceAllowed: false,
    draftPersistenceAllowed: false,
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
    requiredControls: Object.freeze(draftPreparationHandoffAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasForbiddenTopLevelKey(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => forbiddenTopLevelKeys.has(key.toLowerCase()));
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
