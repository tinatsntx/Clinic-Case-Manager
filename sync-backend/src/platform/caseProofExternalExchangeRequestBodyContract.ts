import { z } from "zod";
import { caseProofExternalExchangeRouteBodyClassSchema } from "./caseProofExternalExchangeRoutePolicy";
import {
  caseProofExternalExchangeSendActionClassSchema,
  caseProofExternalExchangeSendDeliveryChannelSchema
} from "./caseProofExternalExchangeSendContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof external-exchange body identifier.");

export const caseProofExternalExchangeRequestBodySchemaVersionSchema = z.enum([
  "caseproof.externalExchangeDraftRequest.v1",
  "caseproof.externalExchangeDraftConfirmation.v1",
  "caseproof.externalExchangeDraftCancellation.v1"
]);

export const caseProofExternalExchangeRequestBodyBodyClassSchema =
  caseProofExternalExchangeRouteBodyClassSchema;

export const caseProofExternalExchangeRequestBodyStaffIntentSchema = z.enum([
  "prepare_draft_only",
  "confirm_draft_only",
  "cancel_draft_only"
]);

export const caseProofExternalExchangeRequestBodyAcknowledgedControlSchema = z.enum([
  "human_review_required",
  "explicit_staff_confirmation_required",
  "no_autosend",
  "metadata_only_audit_required",
  "send_dispatch_forbidden",
  "production_phi_entry_not_allowed"
]);

export const caseProofExternalExchangeRequestBodyCancellationReasonSchema = z.enum([
  "stale_review",
  "wrong_lab",
  "missing_required_info",
  "staff_cancelled",
  "superseded_by_new_review"
]);

export const caseProofExternalExchangeRequestBodyStatusSchema = z.enum([
  "schema_unknown",
  "schema_rejected",
  "schema_allowed_metadata_only"
]);

export const caseProofExternalExchangeRequestBodyControlSchema = z.enum([
  "strict_schema_allowlist_required",
  "server_derived_boundaries_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "idempotency_required",
  "metadata_only_audit_required",
  "no_autosend",
  "route_body_parser_separate",
  "send_dispatch_forbidden",
  "production_phi_entry_not_allowed"
]);

export const caseProofExternalExchangeRequestBodyReasonCodeSchema = z.enum([
  "no_request_body_required",
  "metadata_only_schema_allowed",
  "metadata_only_schema_required",
  "schema_unknown",
  "invalid_request",
  "client_boundary_field_forbidden",
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_body_parsing_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "draft_persistence_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
]);

const acknowledgedControlsSchema = z
  .array(caseProofExternalExchangeRequestBodyAcknowledgedControlSchema)
  .min(1)
  .max(6)
  .superRefine((values, context) => {
    if (new Set(values).size !== values.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Acknowledged controls must be unique."
      });
    }
  });

export const caseProofExternalExchangeDraftRequestBodySchema = z
  .object({
    schemaVersion: z.literal("caseproof.externalExchangeDraftRequest.v1"),
    actionClass: caseProofExternalExchangeSendActionClassSchema,
    deliveryChannel: caseProofExternalExchangeSendDeliveryChannelSchema,
    reviewedPacketId: boundedIdentifier,
    routingDecisionId: boundedIdentifier,
    routingDecisionVersion: boundedIdentifier,
    packetReviewVersion: boundedIdentifier,
    targetLabDirectoryEntryId: boundedIdentifier,
    idempotencyKey: boundedIdentifier,
    staffIntent: z.literal("prepare_draft_only"),
    clientDisplayVersion: boundedIdentifier.optional()
  })
  .strict();

export const caseProofExternalExchangeDraftConfirmationBodySchema = z
  .object({
    schemaVersion: z.literal("caseproof.externalExchangeDraftConfirmation.v1"),
    draftVersion: boundedIdentifier,
    idempotencyKey: boundedIdentifier,
    staffIntent: z.literal("confirm_draft_only"),
    acknowledgedControls: acknowledgedControlsSchema
  })
  .strict();

export const caseProofExternalExchangeDraftCancellationBodySchema = z
  .object({
    schemaVersion: z.literal("caseproof.externalExchangeDraftCancellation.v1"),
    draftVersion: boundedIdentifier,
    idempotencyKey: boundedIdentifier,
    staffIntent: z.literal("cancel_draft_only"),
    cancellationReason: caseProofExternalExchangeRequestBodyCancellationReasonSchema
  })
  .strict();

export const caseProofExternalExchangeRequestBodySchema = z.discriminatedUnion("schemaVersion", [
  caseProofExternalExchangeDraftRequestBodySchema,
  caseProofExternalExchangeDraftConfirmationBodySchema,
  caseProofExternalExchangeDraftCancellationBodySchema
]);

export const caseProofExternalExchangeRequestBodyResultSchema = z
  .object({
    status: caseProofExternalExchangeRequestBodyStatusSchema,
    schemaVersion: caseProofExternalExchangeRequestBodySchemaVersionSchema.nullable(),
    bodyClass: caseProofExternalExchangeRequestBodyBodyClassSchema.nullable(),
    requestBodySchemaAllowed: z.boolean(),
    routeBodyParsingAllowed: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeRequestBodyControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeRequestBodyReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeRequestBodySchemaVersion = z.infer<
  typeof caseProofExternalExchangeRequestBodySchemaVersionSchema
>;
export type CaseProofExternalExchangeRequestBodyBodyClass = z.infer<
  typeof caseProofExternalExchangeRequestBodyBodyClassSchema
>;
export type CaseProofExternalExchangeRequestBodyStatus = z.infer<
  typeof caseProofExternalExchangeRequestBodyStatusSchema
>;
export type CaseProofExternalExchangeRequestBodyControl = z.infer<
  typeof caseProofExternalExchangeRequestBodyControlSchema
>;
export type CaseProofExternalExchangeRequestBodyReasonCode = z.infer<
  typeof caseProofExternalExchangeRequestBodyReasonCodeSchema
>;
export type CaseProofExternalExchangeRequestBody = z.infer<
  typeof caseProofExternalExchangeRequestBodySchema
>;

export type CaseProofExternalExchangeRequestBodyResult = Readonly<{
  status: CaseProofExternalExchangeRequestBodyStatus;
  schemaVersion: CaseProofExternalExchangeRequestBodySchemaVersion | null;
  bodyClass: CaseProofExternalExchangeRequestBodyBodyClass | null;
  requestBodySchemaAllowed: boolean;
  routeBodyParsingAllowed: false;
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
  requiredControls: readonly CaseProofExternalExchangeRequestBodyControl[];
  reasonCodes: readonly CaseProofExternalExchangeRequestBodyReasonCode[];
}>;

const requiredControls = Object.freeze([
  "strict_schema_allowlist_required",
  "server_derived_boundaries_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "idempotency_required",
  "metadata_only_audit_required",
  "no_autosend",
  "route_body_parser_separate",
  "send_dispatch_forbidden",
  "production_phi_entry_not_allowed"
] satisfies CaseProofExternalExchangeRequestBodyControl[]);

const invariantReasonCodes = Object.freeze([
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_body_parsing_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "draft_persistence_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
] satisfies CaseProofExternalExchangeRequestBodyReasonCode[]);

const forbiddenBoundaryKeys = new Set(
  [
    "accountId",
    "sourceAccountId",
    "targetLabId",
    "linkedCaseProofAccountId",
    "userId",
    "actorId",
    "role",
    "membership",
    "patient",
    "patientName",
    "patientIdentifier",
    "caseNote",
    "notes",
    "ocrText",
    "image",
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
    "email",
    "sms",
    "phone",
    "sendNow",
    "dispatch",
    "acceptLabCase",
    "holdLabCase",
    "writeStatusEvent",
    "rawPayload",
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

export function evaluateCaseProofExternalExchangeRequestBodySchema(
  input: unknown
): CaseProofExternalExchangeRequestBodyResult {
  if (input == null) {
    return result(
      "schema_allowed_metadata_only",
      null,
      "none",
      true,
      ["no_request_body_required"]
    );
  }

  const schemaVersion = schemaVersionFrom(input);
  const bodyClass = bodyClassForSchemaVersion(schemaVersion);

  if (!isRecord(input)) {
    return result("schema_rejected", schemaVersion, bodyClass, false, ["invalid_request"]);
  }

  if (hasForbiddenBoundaryKey(input)) {
    return result("schema_rejected", schemaVersion, bodyClass, false, [
      "client_boundary_field_forbidden"
    ]);
  }

  const parsed = caseProofExternalExchangeRequestBodySchema.safeParse(input);
  if (!parsed.success) {
    return result(
      schemaVersion === null ? "schema_unknown" : "schema_rejected",
      schemaVersion,
      bodyClass,
      false,
      [schemaVersion === null ? "schema_unknown" : "invalid_request", "metadata_only_schema_required"]
    );
  }

  return result(
    "schema_allowed_metadata_only",
    parsed.data.schemaVersion,
    bodyClassForSchemaVersion(parsed.data.schemaVersion),
    true,
    ["metadata_only_schema_allowed"]
  );
}

export function isSafeCaseProofExternalExchangeRequestBodyResult(
  value: unknown
): value is CaseProofExternalExchangeRequestBodyResult {
  return caseProofExternalExchangeRequestBodyResultSchema.safeParse(value).success;
}

function result(
  status: CaseProofExternalExchangeRequestBodyStatus,
  schemaVersion: CaseProofExternalExchangeRequestBodySchemaVersion | null,
  bodyClass: CaseProofExternalExchangeRequestBodyBodyClass | null,
  requestBodySchemaAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeRequestBodyReasonCode[]
): CaseProofExternalExchangeRequestBodyResult {
  return Object.freeze({
    status,
    schemaVersion,
    bodyClass,
    requestBodySchemaAllowed,
    routeBodyParsingAllowed: false,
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
    requiredControls: Object.freeze(requestBodySchemaAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique([...reasonCodes, ...invariantReasonCodes]))
  });
}

function schemaVersionFrom(input: unknown): CaseProofExternalExchangeRequestBodySchemaVersion | null {
  if (!isRecord(input)) return null;
  const parsed = caseProofExternalExchangeRequestBodySchemaVersionSchema.safeParse(input.schemaVersion);
  return parsed.success ? parsed.data : null;
}

function bodyClassForSchemaVersion(
  schemaVersion: CaseProofExternalExchangeRequestBodySchemaVersion | null
): CaseProofExternalExchangeRequestBodyBodyClass | null {
  switch (schemaVersion) {
    case "caseproof.externalExchangeDraftRequest.v1":
      return "metadata_only_draft_request";
    case "caseproof.externalExchangeDraftConfirmation.v1":
      return "metadata_only_staff_confirmation";
    case "caseproof.externalExchangeDraftCancellation.v1":
      return "metadata_only_cancellation";
    case null:
      return null;
  }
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
