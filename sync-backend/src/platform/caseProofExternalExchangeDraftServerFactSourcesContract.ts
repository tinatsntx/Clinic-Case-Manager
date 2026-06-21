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

export const caseProofExternalExchangeDraftServerFactSourcesStatusSchema = z.enum([
  "blocked",
  "server_fact_sources_planned"
]);

export const caseProofExternalExchangeDraftServerFactSourceDerivationSchema = z.enum([
  "decide_caseproof_routing",
  "review_case_packet_with_template",
  "read_only_verified_lab_directory_lookup",
  "server_generated_draft_context"
]);

export const caseProofExternalExchangeDraftServerFactSourceInputBoundarySchema = z.enum([
  "active_account_scope_lab_directory_entry_case_packet_template",
  "case_packet_requirement_template_account_scope",
  "active_account_scope_target_lab_directory_entry",
  "server_draft_id_digest_and_timestamps"
]);

export const caseProofExternalExchangeDraftServerFactSourceSchema = z.enum([
  "server_routing_decision",
  "packet_review",
  "verified_lab_lookup",
  "server_draft_context"
]);

export const caseProofExternalExchangeDraftServerFactSourcesControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "backend_owned_fact_sources_required",
  "client_fact_submission_forbidden",
  "server_routing_decision_derivation_required",
  "packet_review_derivation_required",
  "read_only_verified_lab_lookup_required",
  "server_generated_draft_context_required",
  "route_consumer_not_enabled",
  "draft_server_facts_contract_not_called",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_source_plan",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftServerFactSourcesReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "server_routing_decision_derivation_planned",
  "packet_review_derivation_planned",
  "verified_lab_lookup_derivation_planned",
  "server_draft_context_derivation_planned",
  "client_fact_submission_forbidden",
  "route_consumer_not_enabled",
  "source_facts_not_available",
  "exchange_send_contract_result_not_available",
  "draft_server_facts_contract_not_called",
  "preparation_input_not_ready",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_source_plan",
  "no_phi_in_source_plan",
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

export const caseProofExternalExchangeDraftServerFactSourcePlanSchema = z
  .object({
    source: caseProofExternalExchangeDraftServerFactSourceSchema,
    backendOwned: z.literal(true),
    clientProvided: z.literal(false),
    derivation: caseProofExternalExchangeDraftServerFactSourceDerivationSchema,
    inputBoundary: caseProofExternalExchangeDraftServerFactSourceInputBoundarySchema,
    currentRouteAvailable: z.literal(false),
    routeConsumerAllowed: z.literal(false),
    runtimeLookupAllowed: z.literal(false),
    writeAllowed: z.literal(false),
    phiIncluded: z.literal(false)
  })
  .strict();

export const caseProofExternalExchangeDraftServerFactSourcesResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftServerFactSourcesStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    serverFactSourceDerivationAllowed: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    sourceDerivations: z.array(caseProofExternalExchangeDraftServerFactSourcePlanSchema),
    backendOwnedSourceDerivationsPlanned: z.boolean(),
    clientProvidedSourceFactsAccepted: z.literal(false),
    serverRoutingDecisionAvailable: z.literal(false),
    packetReviewAvailable: z.literal(false),
    verifiedLabLookupAvailable: z.literal(false),
    serverDraftContextAvailable: z.literal(false),
    exchangeSendContractResultAvailable: z.literal(false),
    serverFactsContractCallAllowed: z.literal(false),
    routeConsumerAllowed: z.literal(false),
    preparationInputReady: z.literal(false),
    purePreparationContractCallAllowed: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlySourcePlan: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftServerFactSourcesControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftServerFactSourcesReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftServerFactSourcesStatus = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourcesStatusSchema
>;
export type CaseProofExternalExchangeDraftServerFactSourceDerivation = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourceDerivationSchema
>;
export type CaseProofExternalExchangeDraftServerFactSourceInputBoundary = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourceInputBoundarySchema
>;
export type CaseProofExternalExchangeDraftServerFactSource = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourceSchema
>;
export type CaseProofExternalExchangeDraftServerFactSourcesControl = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourcesControlSchema
>;
export type CaseProofExternalExchangeDraftServerFactSourcesReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftServerFactSourcesReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftServerFactSourcePlan = Readonly<
  z.infer<typeof caseProofExternalExchangeDraftServerFactSourcePlanSchema>
>;
export type CaseProofExternalExchangeDraftServerFactSourcesResult = Readonly<{
  status: CaseProofExternalExchangeDraftServerFactSourcesStatus;
  requiredRole: "operator_or_stricter";
  serverFactSourceDerivationAllowed: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  sourceDerivations: readonly CaseProofExternalExchangeDraftServerFactSourcePlan[];
  backendOwnedSourceDerivationsPlanned: boolean;
  clientProvidedSourceFactsAccepted: false;
  serverRoutingDecisionAvailable: false;
  packetReviewAvailable: false;
  verifiedLabLookupAvailable: false;
  serverDraftContextAvailable: false;
  exchangeSendContractResultAvailable: false;
  serverFactsContractCallAllowed: false;
  routeConsumerAllowed: false;
  preparationInputReady: false;
  purePreparationContractCallAllowed: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlySourcePlan: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftServerFactSourcesControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactSourcesReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftServerFactSourcesInput {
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

const requiredSourceOrder = Object.freeze([
  "server_routing_decision",
  "packet_review",
  "verified_lab_lookup",
  "server_draft_context"
] satisfies CaseProofExternalExchangeDraftServerFactSource[]);

const sourceDerivationPlan = Object.freeze([
  {
    source: "server_routing_decision",
    backendOwned: true,
    clientProvided: false,
    derivation: "decide_caseproof_routing",
    inputBoundary: "active_account_scope_lab_directory_entry_case_packet_template",
    currentRouteAvailable: false,
    routeConsumerAllowed: false,
    runtimeLookupAllowed: false,
    writeAllowed: false,
    phiIncluded: false
  },
  {
    source: "packet_review",
    backendOwned: true,
    clientProvided: false,
    derivation: "review_case_packet_with_template",
    inputBoundary: "case_packet_requirement_template_account_scope",
    currentRouteAvailable: false,
    routeConsumerAllowed: false,
    runtimeLookupAllowed: false,
    writeAllowed: false,
    phiIncluded: false
  },
  {
    source: "verified_lab_lookup",
    backendOwned: true,
    clientProvided: false,
    derivation: "read_only_verified_lab_directory_lookup",
    inputBoundary: "active_account_scope_target_lab_directory_entry",
    currentRouteAvailable: false,
    routeConsumerAllowed: false,
    runtimeLookupAllowed: false,
    writeAllowed: false,
    phiIncluded: false
  },
  {
    source: "server_draft_context",
    backendOwned: true,
    clientProvided: false,
    derivation: "server_generated_draft_context",
    inputBoundary: "server_draft_id_digest_and_timestamps",
    currentRouteAvailable: false,
    routeConsumerAllowed: false,
    runtimeLookupAllowed: false,
    writeAllowed: false,
    phiIncluded: false
  }
] satisfies CaseProofExternalExchangeDraftServerFactSourcePlan[]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "backend_owned_fact_sources_required",
  "client_fact_submission_forbidden",
  "server_routing_decision_derivation_required",
  "packet_review_derivation_required",
  "read_only_verified_lab_lookup_required",
  "server_generated_draft_context_required",
  "route_consumer_not_enabled",
  "draft_server_facts_contract_not_called",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_source_plan",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftServerFactSourcesControl[]);

const invariantReasonCodes = Object.freeze([
  "server_routing_decision_derivation_planned",
  "packet_review_derivation_planned",
  "verified_lab_lookup_derivation_planned",
  "server_draft_context_derivation_planned",
  "client_fact_submission_forbidden",
  "route_consumer_not_enabled",
  "source_facts_not_available",
  "exchange_send_contract_result_not_available",
  "draft_server_facts_contract_not_called",
  "preparation_input_not_ready",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_source_plan",
  "no_phi_in_source_plan",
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
] satisfies CaseProofExternalExchangeDraftServerFactSourcesReasonCode[]);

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
    "clientProvidedSourceFacts",
    "sourceFacts",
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

export function evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(
  input: unknown
): CaseProofExternalExchangeDraftServerFactSourcesResult {
  if (!isRecord(input)) {
    return result(false, false, false, ["invalid_request", "draft_write_forbidden"]);
  }

  if (hasForbiddenTopLevelKey(input) || hasUnexpectedKeys(input)) {
    return result(false, false, false, [
      "invalid_request",
      "client_fact_submission_forbidden",
      "draft_write_forbidden"
    ]);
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

export function isSafeCaseProofExternalExchangeDraftServerFactSourcesResult(
  value: unknown
): value is CaseProofExternalExchangeDraftServerFactSourcesResult {
  return caseProofExternalExchangeDraftServerFactSourcesResultSchema.safeParse(value).success;
}

function result(
  serverDerivedActiveAccountScopeAvailable: boolean,
  draftRequestBodyAccepted: boolean,
  serverFactSourceDerivationAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactSourcesReasonCode[]
): CaseProofExternalExchangeDraftServerFactSourcesResult {
  return Object.freeze({
    status: serverFactSourceDerivationAllowed ? "server_fact_sources_planned" : "blocked",
    requiredRole: "operator_or_stricter",
    serverFactSourceDerivationAllowed,
    serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted,
    sourceDerivations: Object.freeze(
      serverFactSourceDerivationAllowed
        ? sourceDerivationPlan.map((source) => Object.freeze({ ...source }))
        : []
    ),
    backendOwnedSourceDerivationsPlanned: serverFactSourceDerivationAllowed,
    clientProvidedSourceFactsAccepted: false,
    serverRoutingDecisionAvailable: false,
    packetReviewAvailable: false,
    verifiedLabLookupAvailable: false,
    serverDraftContextAvailable: false,
    exchangeSendContractResultAvailable: false,
    serverFactsContractCallAllowed: false,
    routeConsumerAllowed: false,
    preparationInputReady: false,
    purePreparationContractCallAllowed: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlySourcePlan: true,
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
    requiredControls: Object.freeze(serverFactSourceDerivationAllowed ? [...requiredControls] : []),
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

export const caseProofExternalExchangeDraftServerFactSourceLabels = Object.freeze([...requiredSourceOrder]);
