import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofExternalExchangeRequestBodyAcknowledgedControlSchema,
  caseProofExternalExchangeRequestBodyCancellationReasonSchema,
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeDraftStateSchema,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "./caseProofExternalExchangeDraftPersistenceContract";

type CaseProofExternalExchangeRequestBodyAcknowledgedControl = z.infer<
  typeof caseProofExternalExchangeRequestBodyAcknowledgedControlSchema
>;

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof external-exchange transition identifier.");

const timestampSchema = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  });

export const caseProofExternalExchangeTerminalDraftTransitionKindSchema = z.enum([
  "confirm",
  "cancel"
]);

export const caseProofExternalExchangeTerminalDraftTransitionStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "not_found_or_ambiguous",
  "eligible_metadata_only_terminal_transition"
]);

export const caseProofExternalExchangeTerminalDraftTransitionControlSchema = z.enum([
  "existing_prepared_draft_required",
  "server_derived_account_scope_required",
  "operator_or_stricter_required",
  "request_body_schema_required",
  "safe_idempotency_digest_required",
  "metadata_equivalence_required",
  "fail_closed_on_missing_foreign_deleted_or_terminal_draft",
  "metadata_only_transition",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeTerminalDraftTransitionReasonCodeSchema = z.enum([
  "terminal_transition_disabled",
  "disabled_before_scope",
  "invalid_request",
  "metadata_boundary_field_forbidden",
  "invalid_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "invalid_requested_draft_id",
  "invalid_terminal_request",
  "request_body_schema_not_allowed",
  "request_body_class_mismatch",
  "draft_not_found_or_ambiguous",
  "invalid_draft_record",
  "draft_id_mismatch",
  "account_scope_blocked",
  "draft_deleted",
  "draft_not_prepared",
  "terminal_draft_forbidden",
  "draft_version_mismatch",
  "confirmation_controls_required",
  "cancellation_reason_required",
  "eligible_metadata_only_terminal_transition",
  "metadata_only_transition",
  "no_phi_in_transition",
  "raw_idempotency_key_forbidden",
  "terminal_write_forbidden",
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

const confirmationRequiredAcknowledgedControls = [
  "human_review_required",
  "explicit_staff_confirmation_required",
  "no_autosend",
  "metadata_only_audit_required",
  "send_dispatch_forbidden",
  "production_phi_entry_not_allowed"
] satisfies CaseProofExternalExchangeRequestBodyAcknowledgedControl[];

const confirmationRequestSchema = z
  .object({
    schemaVersion: z.literal("caseproof.externalExchangeDraftConfirmation.v1"),
    draftVersion: boundedIdentifier,
    idempotencyKeyDigest: boundedIdentifier,
    staffIntent: z.literal("confirm_draft_only"),
    acknowledgedControls: z
      .array(caseProofExternalExchangeRequestBodyAcknowledgedControlSchema)
      .min(1)
      .max(6)
  })
  .strict()
  .superRefine((request, context) => {
    const controls = new Set(request.acknowledgedControls);
    for (const requiredControl of confirmationRequiredAcknowledgedControls) {
      if (!controls.has(requiredControl)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["acknowledgedControls"],
          message: "Confirmation must acknowledge every required terminal-transition control."
        });
      }
    }
    if (controls.size !== request.acknowledgedControls.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["acknowledgedControls"],
        message: "Acknowledged controls must be unique."
      });
    }
  });

const cancellationRequestSchema = z
  .object({
    schemaVersion: z.literal("caseproof.externalExchangeDraftCancellation.v1"),
    draftVersion: boundedIdentifier,
    idempotencyKeyDigest: boundedIdentifier,
    staffIntent: z.literal("cancel_draft_only"),
    cancellationReason: caseProofExternalExchangeRequestBodyCancellationReasonSchema
  })
  .strict();

export const caseProofExternalExchangeTerminalDraftTransitionRequestSchema = z.union([
  confirmationRequestSchema,
  cancellationRequestSchema
]);

export const caseProofExternalExchangeTerminalDraftTransitionCandidateSchema = z
  .object({
    draftId: boundedIdentifier,
    requestedTransition: caseProofExternalExchangeTerminalDraftTransitionKindSchema,
    fromDraftState: z.literal("prepared"),
    toDraftState: z.union([z.literal("confirmed"), z.literal("cancelled")]),
    terminalAt: timestampSchema,
    requestBodySchemaVersion: z.union([
      z.literal("caseproof.externalExchangeDraftConfirmation.v1"),
      z.literal("caseproof.externalExchangeDraftCancellation.v1")
    ]),
    bodyClass: z.union([
      z.literal("metadata_only_staff_confirmation"),
      z.literal("metadata_only_cancellation")
    ]),
    staffIntent: z.union([z.literal("confirm_draft_only"), z.literal("cancel_draft_only")]),
    draftVersion: boundedIdentifier,
    cancellationReason: caseProofExternalExchangeRequestBodyCancellationReasonSchema.nullable(),
    acknowledgedControls: z.array(caseProofExternalExchangeRequestBodyAcknowledgedControlSchema),
    synthetic: z.boolean()
  })
  .strict();

export const caseProofExternalExchangeTerminalDraftTransitionResultSchema = z
  .object({
    status: caseProofExternalExchangeTerminalDraftTransitionStatusSchema,
    httpStatus: z.union([z.literal(200), z.literal(400), z.literal(403), z.literal(404), z.literal(409)]),
    transition: caseProofExternalExchangeTerminalDraftTransitionCandidateSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    terminalTransitionCandidateAllowed: z.boolean(),
    metadataOnlyTransition: z.literal(true),
    rawIdempotencyKeyIncluded: z.literal(false),
    terminalTransitionWriteAllowed: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeTerminalDraftTransitionControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeTerminalDraftTransitionReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeTerminalDraftTransitionKind = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionKindSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionStatus = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionStatusSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionControl = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionControlSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionReasonCode = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionReasonCodeSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionRequest = z.infer<
  typeof caseProofExternalExchangeTerminalDraftTransitionRequestSchema
>;
export type CaseProofExternalExchangeTerminalDraftTransitionCandidate = Readonly<
  z.infer<typeof caseProofExternalExchangeTerminalDraftTransitionCandidateSchema>
>;
export type CaseProofExternalExchangeTerminalDraftTransitionResult = Readonly<{
  status: CaseProofExternalExchangeTerminalDraftTransitionStatus;
  httpStatus: 200 | 400 | 403 | 404 | 409;
  transition: CaseProofExternalExchangeTerminalDraftTransitionCandidate | null;
  requiredRole: "operator_or_stricter";
  terminalTransitionCandidateAllowed: boolean;
  metadataOnlyTransition: true;
  rawIdempotencyKeyIncluded: false;
  terminalTransitionWriteAllowed: false;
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
  requiredControls: readonly CaseProofExternalExchangeTerminalDraftTransitionControl[];
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReasonCode[];
}>;

export interface CaseProofExternalExchangeTerminalDraftTransitionInput {
  terminalTransitionGateEnabled: boolean;
  activeAccountScope: AccountScope;
  requestedDraftId: string;
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  terminalRequest: CaseProofExternalExchangeTerminalDraftTransitionRequest;
  draftRecord: CaseProofExternalExchangeDraftPersistenceRecord | null;
  serverTransitionedAt: string;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftRecord",
  "requestBodySchemaResult",
  "requestedDraftId",
  "requestedTransition",
  "serverTransitionedAt",
  "terminalRequest",
  "terminalTransitionGateEnabled"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "existing_prepared_draft_required",
  "server_derived_account_scope_required",
  "operator_or_stricter_required",
  "request_body_schema_required",
  "safe_idempotency_digest_required",
  "metadata_equivalence_required",
  "fail_closed_on_missing_foreign_deleted_or_terminal_draft",
  "metadata_only_transition",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeTerminalDraftTransitionControl[]);

const invariantReasonCodes = Object.freeze([
  "metadata_only_transition",
  "no_phi_in_transition",
  "raw_idempotency_key_forbidden",
  "terminal_write_forbidden",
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
] satisfies CaseProofExternalExchangeTerminalDraftTransitionReasonCode[]);

const draftRecordInputSchema = z
  .object({
    draftId: boundedIdentifier,
    createdByAccountId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    targetLabDirectoryEntryId: boundedIdentifier,
    linkedCaseProofAccountId: boundedIdentifier.nullable(),
    reviewedPacketId: boundedIdentifier,
    routingDecisionId: boundedIdentifier,
    routingDecisionVersion: boundedIdentifier,
    packetReviewVersion: boundedIdentifier,
    actionClass: boundedIdentifier,
    deliveryChannel: boundedIdentifier,
    draftState: caseProofExternalExchangeDraftStateSchema,
    idempotencyKeyDigest: boundedIdentifier,
    synthetic: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    confirmedAt: timestampSchema.nullable(),
    cancelledAt: timestampSchema.nullable(),
    deletedAt: timestampSchema.nullable(),
    deleted: z.boolean(),
    active: z.boolean(),
    draftPersistenceAllowed: z.literal(false),
    sendDispatchAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    statusEventWriteAllowed: z.literal(false),
    labAcceptanceWriteAllowed: z.literal(false),
    writesAllowed: z.literal(false),
    publicLinkAllowed: z.literal(false),
    attachmentStorageAllowed: z.literal(false),
    aiRuntimeAllowed: z.literal(false),
    productionPhiEntryAllowed: z.literal(false)
  })
  .strict();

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
    "email",
    "sms",
    "phone",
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
    "modelOutput",
    "idempotencyKey",
    "rawIdempotencyKey"
  ].map((key) => key.toLowerCase())
);

export function evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
  input: unknown
): CaseProofExternalExchangeTerminalDraftTransitionResult {
  if (!isRecord(input) || input.terminalTransitionGateEnabled !== true) {
    return result(null, false, 404, [
      "terminal_transition_disabled",
      "disabled_before_scope",
      "terminal_write_forbidden"
    ]);
  }

  if (hasForbiddenBoundaryKey(input.terminalRequest)) {
    return result(null, false, 400, [
      "metadata_boundary_field_forbidden",
      "raw_idempotency_key_forbidden",
      "terminal_write_forbidden"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, false, 400, ["invalid_request", "terminal_write_forbidden"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(null, false, 403, ["invalid_account_scope", "terminal_write_forbidden"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(null, false, 403, ["operator_role_required", "terminal_write_forbidden"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, false, 403, ["source_account_scope_required", "terminal_write_forbidden"]);
  }

  const requestedDraftId = boundedIdentifier.safeParse(input.requestedDraftId);
  if (!requestedDraftId.success) {
    return result(null, false, 400, ["invalid_requested_draft_id", "draft_not_found_or_ambiguous"]);
  }

  const requestedTransition = caseProofExternalExchangeTerminalDraftTransitionKindSchema.safeParse(
    input.requestedTransition
  );
  if (!requestedTransition.success) {
    return result(null, false, 400, ["invalid_terminal_request", "terminal_write_forbidden"]);
  }

  const requestBodySchema = caseProofExternalExchangeRequestBodyResultSchema.safeParse(
    input.requestBodySchemaResult
  );
  if (!requestBodySchema.success || requestBodySchema.data.requestBodySchemaAllowed !== true) {
    return result(null, false, 400, ["request_body_schema_not_allowed", "terminal_write_forbidden"]);
  }

  const terminalRequest = caseProofExternalExchangeTerminalDraftTransitionRequestSchema.safeParse(
    input.terminalRequest
  );
  if (!terminalRequest.success) {
    return result(null, false, 400, ["invalid_terminal_request", "terminal_write_forbidden"]);
  }

  const expected = expectedRequestMetadata(requestedTransition.data);
  if (
    requestBodySchema.data.schemaVersion !== expected.schemaVersion ||
    requestBodySchema.data.bodyClass !== expected.bodyClass ||
    terminalRequest.data.schemaVersion !== expected.schemaVersion ||
    terminalRequest.data.staffIntent !== expected.staffIntent
  ) {
    return result(null, false, 400, ["request_body_class_mismatch", "terminal_write_forbidden"]);
  }

  const serverTransitionedAt = timestampSchema.safeParse(input.serverTransitionedAt);
  if (!serverTransitionedAt.success) {
    return result(null, false, 400, ["invalid_terminal_request", "terminal_write_forbidden"]);
  }

  if (input.draftRecord === null) {
    return result(null, false, 404, ["draft_not_found_or_ambiguous"]);
  }

  const draftRecord = draftRecordInputSchema.safeParse(input.draftRecord);
  if (!draftRecord.success) {
    return result(null, false, 404, ["invalid_draft_record", "draft_not_found_or_ambiguous"]);
  }

  if (draftRecord.data.draftId !== requestedDraftId.data) {
    return result(null, false, 404, ["draft_id_mismatch", "draft_not_found_or_ambiguous"]);
  }

  if (draftRecord.data.sourceAccountId !== accountScope.data.accountId) {
    return result(null, false, 404, ["account_scope_blocked", "draft_not_found_or_ambiguous"]);
  }

  if (draftRecord.data.deleted || draftRecord.data.deletedAt !== null) {
    return result(null, false, 404, ["draft_deleted", "draft_not_found_or_ambiguous"]);
  }

  if (
    draftRecord.data.draftState !== "prepared" ||
    !draftRecord.data.active ||
    draftRecord.data.confirmedAt !== null ||
    draftRecord.data.cancelledAt !== null
  ) {
    return result(null, false, 404, [
      "draft_not_prepared",
      "terminal_draft_forbidden",
      "draft_not_found_or_ambiguous"
    ]);
  }

  if (terminalRequest.data.draftVersion !== draftRecord.data.updatedAt) {
    return result(null, false, 409, ["draft_version_mismatch", "terminal_write_forbidden"]);
  }

  if (
    requestedTransition.data === "confirm" &&
    !("acknowledgedControls" in terminalRequest.data)
  ) {
    return result(null, false, 400, ["confirmation_controls_required", "terminal_write_forbidden"]);
  }

  if (requestedTransition.data === "cancel" && !("cancellationReason" in terminalRequest.data)) {
    return result(null, false, 400, ["cancellation_reason_required", "terminal_write_forbidden"]);
  }

  return result(
    transitionCandidateFrom({
      requestedTransition: requestedTransition.data,
      terminalRequest: terminalRequest.data,
      draftRecord: draftRecord.data,
      terminalAt: serverTransitionedAt.data,
      expected
    }),
    true,
    200,
    ["eligible_metadata_only_terminal_transition", ...invariantReasonCodes]
  );
}

export function isSafeCaseProofExternalExchangeTerminalDraftTransitionResult(
  value: unknown
): value is CaseProofExternalExchangeTerminalDraftTransitionResult {
  return caseProofExternalExchangeTerminalDraftTransitionResultSchema.safeParse(value).success;
}

function transitionCandidateFrom(input: {
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind;
  terminalRequest: CaseProofExternalExchangeTerminalDraftTransitionRequest;
  draftRecord: z.infer<typeof draftRecordInputSchema>;
  terminalAt: string;
  expected: ReturnType<typeof expectedRequestMetadata>;
}): CaseProofExternalExchangeTerminalDraftTransitionCandidate {
  return Object.freeze({
    draftId: input.draftRecord.draftId,
    requestedTransition: input.requestedTransition,
    fromDraftState: "prepared",
    toDraftState: input.requestedTransition === "confirm" ? "confirmed" : "cancelled",
    terminalAt: input.terminalAt,
    requestBodySchemaVersion: input.expected.schemaVersion,
    bodyClass: input.expected.bodyClass,
    staffIntent: input.expected.staffIntent,
    draftVersion: input.terminalRequest.draftVersion,
    cancellationReason:
      "cancellationReason" in input.terminalRequest ? input.terminalRequest.cancellationReason : null,
    acknowledgedControls:
      "acknowledgedControls" in input.terminalRequest
        ? [...input.terminalRequest.acknowledgedControls]
        : [],
    synthetic: input.draftRecord.synthetic
  });
}

function expectedRequestMetadata(requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind) {
  if (requestedTransition === "confirm") {
    return {
      schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1" as const,
      bodyClass: "metadata_only_staff_confirmation" as const,
      staffIntent: "confirm_draft_only" as const
    };
  }

  return {
    schemaVersion: "caseproof.externalExchangeDraftCancellation.v1" as const,
    bodyClass: "metadata_only_cancellation" as const,
    staffIntent: "cancel_draft_only" as const
  };
}

function result(
  transition: CaseProofExternalExchangeTerminalDraftTransitionCandidate | null,
  terminalTransitionCandidateAllowed: boolean,
  httpStatus: CaseProofExternalExchangeTerminalDraftTransitionResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReasonCode[]
): CaseProofExternalExchangeTerminalDraftTransitionResult {
  return Object.freeze({
    status: statusFor(terminalTransitionCandidateAllowed, httpStatus, reasonCodes),
    httpStatus,
    transition,
    requiredRole: "operator_or_stricter",
    terminalTransitionCandidateAllowed,
    metadataOnlyTransition: true,
    rawIdempotencyKeyIncluded: false,
    terminalTransitionWriteAllowed: false,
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
    requiredControls,
    reasonCodes: Object.freeze(uniqueReasonCodes(reasonCodes))
  });
}

function statusFor(
  terminalTransitionCandidateAllowed: boolean,
  httpStatus: CaseProofExternalExchangeTerminalDraftTransitionResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReasonCode[]
): CaseProofExternalExchangeTerminalDraftTransitionStatus {
  if (terminalTransitionCandidateAllowed) return "eligible_metadata_only_terminal_transition";
  if (reasonCodes.includes("terminal_transition_disabled")) return "disabled_not_available";
  if (httpStatus === 404) return "not_found_or_ambiguous";
  return "blocked";
}

function uniqueReasonCodes(
  reasonCodes: readonly CaseProofExternalExchangeTerminalDraftTransitionReasonCode[]
): CaseProofExternalExchangeTerminalDraftTransitionReasonCode[] {
  return Array.from(new Set(reasonCodes));
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasForbiddenBoundaryKey(input: unknown): boolean {
  if (Array.isArray(input)) {
    return input.some((entry) => hasForbiddenBoundaryKey(entry));
  }

  if (!isRecord(input)) {
    return false;
  }

  return Object.entries(input).some(
    ([key, value]) => forbiddenBoundaryKeys.has(key.toLowerCase()) || hasForbiddenBoundaryKey(value)
  );
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
