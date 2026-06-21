import { z } from "zod";
import {
  caseProofExternalExchangeRoutePolicyResultSchema,
  type CaseProofExternalExchangeRoutePolicyResult
} from "./caseProofExternalExchangeRoutePolicy";
import {
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";

export const caseProofExternalExchangeDraftWriteReadinessStatusSchema = z.enum([
  "blocked",
  "server_context_required"
]);

export const caseProofExternalExchangeDraftWriteReadinessControlSchema = z.enum([
  "route_policy_required",
  "request_body_schema_required",
  "server_derived_draft_context_required",
  "pure_preparation_contract_required",
  "prepared_draft_preflight_required",
  "store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftWriteReadinessReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "request_body_schema_not_allowed",
  "server_context_required",
  "draft_preparation_required",
  "prepared_draft_preflight_required",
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

export const caseProofExternalExchangeDraftWriteReadinessResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftWriteReadinessStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    draftWriteReadinessAllowed: z.boolean(),
    serverDerivedDraftContextComplete: z.literal(false),
    preparedDraftCandidateAvailable: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeDraftWriteReadinessControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftWriteReadinessReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftWriteReadinessStatus = z.infer<
  typeof caseProofExternalExchangeDraftWriteReadinessStatusSchema
>;
export type CaseProofExternalExchangeDraftWriteReadinessControl = z.infer<
  typeof caseProofExternalExchangeDraftWriteReadinessControlSchema
>;
export type CaseProofExternalExchangeDraftWriteReadinessReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftWriteReadinessReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftWriteReadinessResult = Readonly<{
  status: CaseProofExternalExchangeDraftWriteReadinessStatus;
  requiredRole: "operator_or_stricter";
  draftWriteReadinessAllowed: boolean;
  serverDerivedDraftContextComplete: false;
  preparedDraftCandidateAvailable: false;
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
  requiredControls: readonly CaseProofExternalExchangeDraftWriteReadinessControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftWriteReadinessReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftWriteReadinessInput {
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
}

const allowedInputKeys = Object.freeze(["requestBodySchemaResult", "routePolicy"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "request_body_schema_required",
  "server_derived_draft_context_required",
  "pure_preparation_contract_required",
  "prepared_draft_preflight_required",
  "store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftWriteReadinessControl[]);

const invariantReasonCodes = Object.freeze([
  "server_context_required",
  "draft_preparation_required",
  "prepared_draft_preflight_required",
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
] satisfies CaseProofExternalExchangeDraftWriteReadinessReasonCode[]);

const forbiddenBoundaryKeys = new Set(
  [
    "accountId",
    "sourceAccountId",
    "createdByAccountId",
    "targetLabId",
    "targetLabDirectoryEntryId",
    "linkedCaseProofAccountId",
    "userId",
    "actorId",
    "role",
    "membership",
    "reviewedPacketId",
    "routingDecisionId",
    "idempotencyKey",
    "rawIdempotencyKey",
    "idempotencyKeyDigest",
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
    "writeStatusEvent",
    "rawPayload",
    "rawRequestBody",
    "rawResponse",
    "providerPayload",
    "fileBytes",
    "imageBase64",
    "accessToken",
    "refreshToken",
    "signedUrl",
    "storageRef",
    "storageUri",
    "attachmentBytes",
    "rawAiResponse",
    "modelOutput"
  ].map((key) => key.toLowerCase())
);

export function evaluateCaseProofExternalExchangeDraftWriteReadinessContract(
  input: unknown
): CaseProofExternalExchangeDraftWriteReadinessResult {
  if (!isRecord(input)) {
    return result(false, ["invalid_request", "draft_write_forbidden"]);
  }

  if (hasForbiddenBoundaryKey(input)) {
    return result(false, ["invalid_request", "raw_idempotency_key_forbidden", "draft_write_forbidden"]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(false, ["invalid_request", "draft_write_forbidden"]);
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result(false, ["route_policy_not_allowed", "draft_write_forbidden"]);
  }

  if (
    routePolicy.data.operation !== "create_draft" ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== "metadata_only_draft_request"
  ) {
    return result(false, ["create_draft_route_required", "draft_write_forbidden"]);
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
    return result(false, ["request_body_schema_not_allowed", "draft_write_forbidden"]);
  }

  return result(true, invariantReasonCodes);
}

export function isSafeCaseProofExternalExchangeDraftWriteReadinessResult(
  value: unknown
): value is CaseProofExternalExchangeDraftWriteReadinessResult {
  return caseProofExternalExchangeDraftWriteReadinessResultSchema.safeParse(value).success;
}

function result(
  draftWriteReadinessAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftWriteReadinessReasonCode[]
): CaseProofExternalExchangeDraftWriteReadinessResult {
  return Object.freeze({
    status: draftWriteReadinessAllowed ? "server_context_required" : "blocked",
    requiredRole: "operator_or_stricter",
    draftWriteReadinessAllowed,
    serverDerivedDraftContextComplete: false,
    preparedDraftCandidateAvailable: false,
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
    requiredControls: Object.freeze(draftWriteReadinessAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasForbiddenBoundaryKey(input: unknown, seen = new Set<object>()): boolean {
  if (input === null || typeof input !== "object") return false;
  if (seen.has(input)) return false;
  seen.add(input);

  if (Array.isArray(input)) {
    return input.some((value) => hasForbiddenBoundaryKey(value, seen));
  }

  return Object.entries(input).some(([key, value]) => {
    return forbiddenBoundaryKeys.has(key.toLowerCase()) || hasForbiddenBoundaryKey(value, seen);
  });
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
