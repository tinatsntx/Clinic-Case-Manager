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

export const caseProofExternalExchangeDraftServerFactsReadinessStatusSchema = z.enum([
  "blocked",
  "server_facts_sources_required"
]);

export const caseProofExternalExchangeDraftServerFactsReadinessSourceSchema = z.enum([
  "server_routing_decision",
  "packet_review",
  "verified_lab_lookup",
  "server_draft_context"
]);

export const caseProofExternalExchangeDraftServerFactsReadinessControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "server_routing_decision_required",
  "packet_review_required",
  "verified_lab_lookup_required",
  "server_draft_context_required",
  "draft_server_facts_contract_not_called_by_route",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftServerFactsReadinessReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "server_routing_decision_source_required",
  "packet_review_source_required",
  "verified_lab_lookup_source_required",
  "server_draft_context_source_required",
  "exchange_send_contract_result_not_available",
  "draft_server_facts_contract_not_called",
  "preparation_input_not_ready",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_readiness",
  "no_phi_in_readiness",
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

export const caseProofExternalExchangeDraftServerFactsReadinessResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftServerFactsReadinessStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    draftServerFactsReadinessAllowed: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    requiredServerFactSources: z.array(caseProofExternalExchangeDraftServerFactsReadinessSourceSchema),
    serverRoutingDecisionAvailable: z.literal(false),
    packetReviewAvailable: z.literal(false),
    verifiedLabLookupAvailable: z.literal(false),
    serverDraftContextAvailable: z.literal(false),
    exchangeSendContractResultAvailable: z.literal(false),
    serverFactsContractCallAllowed: z.literal(false),
    preparationInputReady: z.literal(false),
    purePreparationContractCallAllowed: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlyReadiness: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftServerFactsReadinessControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftServerFactsReadinessReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftServerFactsReadinessStatus = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsReadinessStatusSchema
>;
export type CaseProofExternalExchangeDraftServerFactsReadinessSource = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsReadinessSourceSchema
>;
export type CaseProofExternalExchangeDraftServerFactsReadinessControl = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsReadinessControlSchema
>;
export type CaseProofExternalExchangeDraftServerFactsReadinessReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsReadinessReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftServerFactsReadinessResult = Readonly<{
  status: CaseProofExternalExchangeDraftServerFactsReadinessStatus;
  requiredRole: "operator_or_stricter";
  draftServerFactsReadinessAllowed: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  requiredServerFactSources: readonly CaseProofExternalExchangeDraftServerFactsReadinessSource[];
  serverRoutingDecisionAvailable: false;
  packetReviewAvailable: false;
  verifiedLabLookupAvailable: false;
  serverDraftContextAvailable: false;
  exchangeSendContractResultAvailable: false;
  serverFactsContractCallAllowed: false;
  preparationInputReady: false;
  purePreparationContractCallAllowed: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlyReadiness: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftServerFactsReadinessControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactsReadinessReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftServerFactsReadinessInput {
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

const requiredServerFactSources = Object.freeze([
  "server_routing_decision",
  "packet_review",
  "verified_lab_lookup",
  "server_draft_context"
] satisfies CaseProofExternalExchangeDraftServerFactsReadinessSource[]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "server_routing_decision_required",
  "packet_review_required",
  "verified_lab_lookup_required",
  "server_draft_context_required",
  "draft_server_facts_contract_not_called_by_route",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftServerFactsReadinessControl[]);

const invariantReasonCodes = Object.freeze([
  "server_routing_decision_source_required",
  "packet_review_source_required",
  "verified_lab_lookup_source_required",
  "server_draft_context_source_required",
  "exchange_send_contract_result_not_available",
  "draft_server_facts_contract_not_called",
  "preparation_input_not_ready",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_readiness",
  "no_phi_in_readiness",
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
] satisfies CaseProofExternalExchangeDraftServerFactsReadinessReasonCode[]);

const forbiddenTopLevelKeys = new Set(
  [
    "routingDecision",
    "serverRoutingDecision",
    "packetReview",
    "verifiedLabLookup",
    "serverDraftContext",
    "exchangeSendContractResult",
    "serverFactsResult",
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

export function evaluateCaseProofExternalExchangeDraftServerFactsReadinessContract(
  input: unknown
): CaseProofExternalExchangeDraftServerFactsReadinessResult {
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

export function isSafeCaseProofExternalExchangeDraftServerFactsReadinessResult(
  value: unknown
): value is CaseProofExternalExchangeDraftServerFactsReadinessResult {
  return caseProofExternalExchangeDraftServerFactsReadinessResultSchema.safeParse(value).success;
}

function result(
  serverDerivedActiveAccountScopeAvailable: boolean,
  draftRequestBodyAccepted: boolean,
  draftServerFactsReadinessAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactsReadinessReasonCode[]
): CaseProofExternalExchangeDraftServerFactsReadinessResult {
  return Object.freeze({
    status: draftServerFactsReadinessAllowed ? "server_facts_sources_required" : "blocked",
    requiredRole: "operator_or_stricter",
    draftServerFactsReadinessAllowed,
    serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted,
    requiredServerFactSources: Object.freeze(draftServerFactsReadinessAllowed ? [...requiredServerFactSources] : []),
    serverRoutingDecisionAvailable: false,
    packetReviewAvailable: false,
    verifiedLabLookupAvailable: false,
    serverDraftContextAvailable: false,
    exchangeSendContractResultAvailable: false,
    serverFactsContractCallAllowed: false,
    preparationInputReady: false,
    purePreparationContractCallAllowed: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlyReadiness: true,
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
    requiredControls: Object.freeze(draftServerFactsReadinessAllowed ? [...requiredControls] : []),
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
