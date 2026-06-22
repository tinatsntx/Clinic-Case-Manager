import { z } from "zod";
import {
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeRoutePolicyResultSchema,
  type CaseProofExternalExchangeRouteOperation,
  type CaseProofExternalExchangeRoutePolicyResult
} from "./caseProofExternalExchangeRoutePolicy";

export const caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema = z.enum([
  "blocked",
  "prepared_draft_read_required",
  "terminal_transition_contract_required"
]);

export const caseProofExternalExchangeTerminalDraftTransitionReadinessControlSchema = z.enum([
  "route_policy_required",
  "request_body_schema_required",
  "existing_prepared_draft_read_required",
  "pure_terminal_transition_contract_required",
  "terminal_transition_store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "terminal_transition_route_required",
  "request_body_schema_not_allowed",
  "prepared_draft_read_required",
  "prepared_draft_read_available",
  "terminal_transition_contract_not_called",
  "terminal_transition_store_write_not_called",
  "metadata_only_terminal_transition_readiness",
  "no_phi_in_readiness",
  "raw_idempotency_key_forbidden",
  "terminal_transition_write_forbidden",
  "draft_write_forbidden",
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

export const caseProofExternalExchangeTerminalDraftTransitionReadinessResultSchema = z
  .object({
    status: caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    requestedTransition: z.union([z.literal("confirm"), z.literal("cancel")]).nullable(),
    terminalTransitionReadinessAllowed: z.boolean(),
    preparedDraftReadAvailable: z.boolean(),
    terminalTransitionContractCallAllowed: z.literal(false),
    terminalTransitionStoreCallAllowed: z.literal(false),
    terminalTransitionWriteAllowed: z.literal(false),
    metadataOnlyReadiness: z.literal(true),
    rawIdempotencyKeyIncluded: z.literal(false),
    draftWritePersistenceAllowed: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeTerminalDraftTransitionReadinessControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeTerminalDraftTransitionReadinessStatus = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionReadinessControl = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionReadinessControlSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionReadinessReasonCode = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionReadinessResult = Readonly<{
  status: CaseProofExternalExchangeTerminalDraftTransitionReadinessStatus;
  requiredRole: "operator_or_stricter";
  requestedTransition: "confirm" | "cancel" | null;
  terminalTransitionReadinessAllowed: boolean;
  preparedDraftReadAvailable: boolean;
  terminalTransitionContractCallAllowed: false;
  terminalTransitionStoreCallAllowed: false;
  terminalTransitionWriteAllowed: false;
  metadataOnlyReadiness: true;
  rawIdempotencyKeyIncluded: false;
  draftWritePersistenceAllowed: false;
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
  requiredControls: readonly CaseProofExternalExchangeTerminalDraftTransitionReadinessControl[];
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReadinessReasonCode[];
}>;

export interface CaseProofExternalExchangeTerminalDraftTransitionReadinessInput {
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  preparedDraftReadAvailable?: boolean;
}

const allowedInputKeys = Object.freeze(["preparedDraftReadAvailable", "requestBodySchemaResult", "routePolicy"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "request_body_schema_required",
  "existing_prepared_draft_read_required",
  "pure_terminal_transition_contract_required",
  "terminal_transition_store_write_not_called_by_route",
  "metadata_only_readiness",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeTerminalDraftTransitionReadinessControl[]);

const invariantReasonCodes = Object.freeze([
  "terminal_transition_contract_not_called",
  "terminal_transition_store_write_not_called",
  "metadata_only_terminal_transition_readiness",
  "no_phi_in_readiness",
  "raw_idempotency_key_forbidden",
  "terminal_transition_write_forbidden",
  "draft_write_forbidden",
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
] satisfies CaseProofExternalExchangeTerminalDraftTransitionReadinessReasonCode[]);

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
    "draftId",
    "preparedDraftId",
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

export function evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
  input: unknown
): CaseProofExternalExchangeTerminalDraftTransitionReadinessResult {
  if (!isRecord(input)) {
    return result(null, false, false, ["invalid_request", "terminal_transition_write_forbidden"]);
  }

  if (hasForbiddenBoundaryKey(input)) {
    return result(null, false, false, [
      "invalid_request",
      "raw_idempotency_key_forbidden",
      "terminal_transition_write_forbidden"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, false, false, ["invalid_request", "terminal_transition_write_forbidden"]);
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result(null, false, false, ["route_policy_not_allowed", "terminal_transition_write_forbidden"]);
  }

  const requestedTransition = transitionFromRouteOperation(routePolicy.data.operation);
  if (
    !requestedTransition ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== expectedBodyClass(routePolicy.data.operation)
  ) {
    return result(null, false, false, ["terminal_transition_route_required", "terminal_transition_write_forbidden"]);
  }

  const requestBodySchemaResult = caseProofExternalExchangeRequestBodyResultSchema.safeParse(
    input.requestBodySchemaResult
  );
  if (
    !requestBodySchemaResult.success ||
    requestBodySchemaResult.data.status !== "schema_allowed_metadata_only" ||
    requestBodySchemaResult.data.schemaVersion !== expectedSchemaVersion(routePolicy.data.operation) ||
    requestBodySchemaResult.data.bodyClass !== expectedBodyClass(routePolicy.data.operation) ||
    requestBodySchemaResult.data.requestBodySchemaAllowed !== true
  ) {
    return result(requestedTransition, false, false, [
      "request_body_schema_not_allowed",
      "terminal_transition_write_forbidden"
    ]);
  }

  const preparedDraftReadAvailable = input.preparedDraftReadAvailable === true;

  return result(requestedTransition, true, preparedDraftReadAvailable, [
    preparedDraftReadAvailable ? "prepared_draft_read_available" : "prepared_draft_read_required",
    ...invariantReasonCodes
  ]);
}

export function isSafeCaseProofExternalExchangeTerminalDraftTransitionReadinessResult(
  value: unknown
): value is CaseProofExternalExchangeTerminalDraftTransitionReadinessResult {
  return caseProofExternalExchangeTerminalDraftTransitionReadinessResultSchema.safeParse(value).success;
}

function result(
  requestedTransition: "confirm" | "cancel" | null,
  terminalTransitionReadinessAllowed: boolean,
  preparedDraftReadAvailable: boolean,
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReadinessReasonCode[]
): CaseProofExternalExchangeTerminalDraftTransitionReadinessResult {
  return Object.freeze({
    status: terminalTransitionReadinessAllowed
      ? preparedDraftReadAvailable
        ? "terminal_transition_contract_required"
        : "prepared_draft_read_required"
      : "blocked",
    requiredRole: "operator_or_stricter",
    requestedTransition,
    terminalTransitionReadinessAllowed,
    preparedDraftReadAvailable,
    terminalTransitionContractCallAllowed: false,
    terminalTransitionStoreCallAllowed: false,
    terminalTransitionWriteAllowed: false,
    metadataOnlyReadiness: true,
    rawIdempotencyKeyIncluded: false,
    draftWritePersistenceAllowed: false,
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
    requiredControls: Object.freeze(terminalTransitionReadinessAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function transitionFromRouteOperation(
  operation: CaseProofExternalExchangeRouteOperation | null
): "confirm" | "cancel" | null {
  if (operation === "confirm_draft") return "confirm";
  if (operation === "cancel_draft") return "cancel";
  return null;
}

function expectedBodyClass(operation: CaseProofExternalExchangeRouteOperation | null) {
  if (operation === "confirm_draft") return "metadata_only_staff_confirmation";
  if (operation === "cancel_draft") return "metadata_only_cancellation";
  return null;
}

function expectedSchemaVersion(operation: CaseProofExternalExchangeRouteOperation | null) {
  if (operation === "confirm_draft") return "caseproof.externalExchangeDraftConfirmation.v1";
  if (operation === "cancel_draft") return "caseproof.externalExchangeDraftCancellation.v1";
  return null;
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
