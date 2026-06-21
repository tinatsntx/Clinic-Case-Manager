import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofExternalExchangeDraftActionClassSchema,
  mapCaseProofExternalExchangeDraftRow,
  type CaseProofExternalExchangeDraftActionClass,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "./caseProofExternalExchangeDraftPersistenceContract";
import {
  caseProofExternalExchangeDraftRequestBodySchema,
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeSendContractResultSchema,
  caseProofExternalExchangeSendDeliveryChannelSchema,
  type CaseProofExternalExchangeSendContractResult
} from "./caseProofExternalExchangeSendContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof external-exchange draft identifier.");

const timestampSchema = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  });

export const caseProofExternalExchangeDraftPreparationStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_prepared_draft_candidate"
]);

export const caseProofExternalExchangeDraftPreparationControlSchema = z.enum([
  "server_derived_account_scope",
  "request_body_schema_required",
  "draft_request_body_required",
  "exchange_send_contract_required",
  "server_derived_draft_context_required",
  "draft_persistence_mapper_reused",
  "idempotency_digest_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "metadata_only_candidate",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftPreparationReasonCodeSchema = z.enum([
  "draft_preparation_disabled",
  "disabled_before_scope",
  "invalid_request",
  "metadata_boundary_field_forbidden",
  "invalid_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "send_contract_not_eligible",
  "action_not_draft_preparable",
  "action_class_mismatch",
  "delivery_channel_mismatch",
  "account_scope_blocked",
  "target_lab_mismatch",
  "target_lab_directory_entry_mismatch",
  "linked_caseproof_account_required",
  "linked_caseproof_account_forbidden",
  "idempotency_digest_required",
  "invalid_draft_id",
  "invalid_timestamp",
  "synthetic_required",
  "invalid_prepared_draft_candidate",
  "metadata_only_candidate",
  "no_phi_in_candidate",
  "raw_idempotency_key_forbidden",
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

export const caseProofExternalExchangeDraftPreparationCandidateSchema = z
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
    actionClass: caseProofExternalExchangeDraftActionClassSchema,
    deliveryChannel: caseProofExternalExchangeSendDeliveryChannelSchema,
    draftState: z.literal("prepared"),
    idempotencyKeyDigest: boundedIdentifier,
    synthetic: z.literal(true),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    confirmedAt: z.null(),
    cancelledAt: z.null(),
    deletedAt: z.null()
  })
  .strict();

export const caseProofExternalExchangeDraftPreparationResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftPreparationStatusSchema,
    candidate: caseProofExternalExchangeDraftPreparationCandidateSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    draftPreparationCandidateAllowed: z.boolean(),
    metadataOnlyCandidate: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftPreparationControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftPreparationReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftPreparationStatus = z.infer<
  typeof caseProofExternalExchangeDraftPreparationStatusSchema
>;
export type CaseProofExternalExchangeDraftPreparationControl = z.infer<
  typeof caseProofExternalExchangeDraftPreparationControlSchema
>;
export type CaseProofExternalExchangeDraftPreparationReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftPreparationReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftPreparationCandidate = Readonly<
  z.infer<typeof caseProofExternalExchangeDraftPreparationCandidateSchema>
>;
export type CaseProofExternalExchangeDraftPreparationResult = Readonly<{
  status: CaseProofExternalExchangeDraftPreparationStatus;
  candidate: CaseProofExternalExchangeDraftPreparationCandidate | null;
  requiredRole: "operator_or_stricter";
  draftPreparationCandidateAllowed: boolean;
  metadataOnlyCandidate: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftPreparationControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftPreparationReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftPreparationInput {
  draftPreparationGateEnabled: boolean;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
  exchangeSendContractResult: CaseProofExternalExchangeSendContractResult;
  serverDraftContext: {
    draftId: string;
    targetLabDirectoryEntryId: string;
    linkedCaseProofAccountId: string | null;
    idempotencyKeyDigest: string;
    synthetic: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftPreparationGateEnabled",
  "draftRequestBody",
  "exchangeSendContractResult",
  "requestBodySchemaResult",
  "serverDraftContext"
]);

const allowedServerDraftContextKeys = Object.freeze([
  "createdAt",
  "draftId",
  "idempotencyKeyDigest",
  "linkedCaseProofAccountId",
  "synthetic",
  "targetLabDirectoryEntryId",
  "updatedAt"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "server_derived_account_scope",
  "request_body_schema_required",
  "draft_request_body_required",
  "exchange_send_contract_required",
  "server_derived_draft_context_required",
  "draft_persistence_mapper_reused",
  "idempotency_digest_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "metadata_only_candidate",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftPreparationControl[]);

const invariantReasonCodes = Object.freeze([
  "metadata_only_candidate",
  "no_phi_in_candidate",
  "raw_idempotency_key_forbidden",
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
] satisfies CaseProofExternalExchangeDraftPreparationReasonCode[]);

const forbiddenBoundaryKeys = new Set(
  [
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

export function evaluateCaseProofExternalExchangeDraftPreparationContract(
  input: unknown
): CaseProofExternalExchangeDraftPreparationResult {
  if (!isRecord(input) || input.draftPreparationGateEnabled !== true) {
    return result(null, false, [
      "draft_preparation_disabled",
      "disabled_before_scope",
      "draft_write_forbidden"
    ]);
  }

  if (hasForbiddenBoundaryKey(input)) {
    return result(null, false, ["metadata_boundary_field_forbidden", "draft_write_forbidden"]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, false, ["invalid_request", "draft_write_forbidden"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(null, false, ["invalid_account_scope", "draft_write_forbidden"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(null, false, ["operator_role_required", "draft_write_forbidden"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, false, ["source_account_scope_required", "draft_write_forbidden"]);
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
    return result(null, false, ["request_body_schema_not_allowed", "draft_write_forbidden"]);
  }

  const draftRequestBody = caseProofExternalExchangeDraftRequestBodySchema.safeParse(input.draftRequestBody);
  if (!draftRequestBody.success) {
    return result(null, false, ["draft_request_body_required", "draft_write_forbidden"]);
  }

  const exchangeSendResult = caseProofExternalExchangeSendContractResultSchema.safeParse(
    input.exchangeSendContractResult
  );
  if (
    !exchangeSendResult.success ||
    exchangeSendResult.data.status !== "eligible_draft" ||
    exchangeSendResult.data.exchangeSendContractEligible !== true
  ) {
    return result(null, false, ["send_contract_not_eligible", "draft_write_forbidden"]);
  }

  const serverContext = parseServerDraftContext(input.serverDraftContext, draftRequestBody.data.idempotencyKey);
  if (!serverContext.ok) {
    return result(null, false, [serverContext.reasonCode, "draft_write_forbidden"]);
  }

  const draftActionClass = caseProofExternalExchangeDraftActionClassSchema.safeParse(
    draftRequestBody.data.actionClass
  );
  if (!draftActionClass.success) {
    return result(null, false, ["action_not_draft_preparable", "draft_write_forbidden"]);
  }

  if (exchangeSendResult.data.actionClass !== draftRequestBody.data.actionClass) {
    return result(null, false, ["action_class_mismatch", "draft_write_forbidden"]);
  }

  if (exchangeSendResult.data.deliveryChannel !== draftRequestBody.data.deliveryChannel) {
    return result(null, false, ["delivery_channel_mismatch", "draft_write_forbidden"]);
  }

  if (exchangeSendResult.data.sourceAccountId !== accountScope.data.accountId) {
    return result(null, false, ["account_scope_blocked", "draft_write_forbidden"]);
  }

  const targetLabId = boundedIdentifier.safeParse(exchangeSendResult.data.targetLabId);
  if (!targetLabId.success) {
    return result(null, false, ["target_lab_mismatch", "draft_write_forbidden"]);
  }

  if (serverContext.value.targetLabDirectoryEntryId !== draftRequestBody.data.targetLabDirectoryEntryId) {
    return result(null, false, ["target_lab_directory_entry_mismatch", "draft_write_forbidden"]);
  }

  const linkReason = linkedAccountReasonCode(
    draftActionClass.data,
    serverContext.value.linkedCaseProofAccountId
  );
  if (linkReason !== null) {
    return result(null, false, [linkReason, "draft_write_forbidden"]);
  }

  const mapped = mapCaseProofExternalExchangeDraftRow({
    id: serverContext.value.draftId,
    created_by_account_id: accountScope.data.accountId,
    source_account_id: accountScope.data.accountId,
    target_lab_id: targetLabId.data,
    target_lab_directory_entry_id: serverContext.value.targetLabDirectoryEntryId,
    linked_caseproof_account_id: serverContext.value.linkedCaseProofAccountId,
    reviewed_packet_id: draftRequestBody.data.reviewedPacketId,
    routing_decision_id: draftRequestBody.data.routingDecisionId,
    routing_decision_version: draftRequestBody.data.routingDecisionVersion,
    packet_review_version: draftRequestBody.data.packetReviewVersion,
    action_class: draftActionClass.data,
    delivery_channel: draftRequestBody.data.deliveryChannel,
    draft_state: "prepared",
    idempotency_key_digest: serverContext.value.idempotencyKeyDigest,
    synthetic: true,
    created_at: serverContext.value.createdAt,
    updated_at: serverContext.value.updatedAt,
    confirmed_at: null,
    cancelled_at: null,
    deleted_at: null
  });

  if (!mapped.ok || !mapped.value.active) {
    return result(null, false, ["invalid_prepared_draft_candidate", "draft_write_forbidden"]);
  }

  return result(candidateFromRecord(mapped.value), true, invariantReasonCodes);
}

export function isSafeCaseProofExternalExchangeDraftPreparationResult(
  value: unknown
): value is CaseProofExternalExchangeDraftPreparationResult {
  return caseProofExternalExchangeDraftPreparationResultSchema.safeParse(value).success;
}

function parseServerDraftContext(
  input: unknown,
  rawIdempotencyKey: string
):
  | {
      ok: true;
      value: {
        draftId: string;
        targetLabDirectoryEntryId: string;
        linkedCaseProofAccountId: string | null;
        idempotencyKeyDigest: string;
        createdAt: string;
        updatedAt: string;
      };
    }
  | { ok: false; reasonCode: CaseProofExternalExchangeDraftPreparationReasonCode } {
  if (!isRecord(input) || hasUnexpectedServerContextKeys(input)) {
    return { ok: false, reasonCode: "invalid_request" };
  }

  const draftId = boundedIdentifier.safeParse(input.draftId);
  if (!draftId.success) {
    return { ok: false, reasonCode: "invalid_draft_id" };
  }

  const targetLabDirectoryEntryId = boundedIdentifier.safeParse(input.targetLabDirectoryEntryId);
  const linkedCaseProofAccountId = input.linkedCaseProofAccountId === null
    ? { success: true as const, data: null }
    : boundedIdentifier.safeParse(input.linkedCaseProofAccountId);
  if (!targetLabDirectoryEntryId.success || !linkedCaseProofAccountId.success) {
    return { ok: false, reasonCode: "invalid_request" };
  }

  const idempotencyKeyDigest = boundedIdentifier.safeParse(input.idempotencyKeyDigest);
  if (!idempotencyKeyDigest.success || idempotencyKeyDigest.data === rawIdempotencyKey) {
    return { ok: false, reasonCode: "idempotency_digest_required" };
  }

  if (input.synthetic !== true) {
    return { ok: false, reasonCode: "synthetic_required" };
  }

  const createdAt = timestampSchema.safeParse(input.createdAt);
  const updatedAt = timestampSchema.safeParse(input.updatedAt);
  if (!createdAt.success || !updatedAt.success) {
    return { ok: false, reasonCode: "invalid_timestamp" };
  }

  return {
    ok: true,
    value: {
      draftId: draftId.data,
      targetLabDirectoryEntryId: targetLabDirectoryEntryId.data,
      linkedCaseProofAccountId: linkedCaseProofAccountId.data,
      idempotencyKeyDigest: idempotencyKeyDigest.data,
      createdAt: createdAt.data,
      updatedAt: updatedAt.data
    }
  };
}

function linkedAccountReasonCode(
  actionClass: CaseProofExternalExchangeDraftActionClass,
  linkedCaseProofAccountId: string | null
): CaseProofExternalExchangeDraftPreparationReasonCode | null {
  if (actionClass.startsWith("caseproof_") && linkedCaseProofAccountId === null) {
    return "linked_caseproof_account_required";
  }

  if (!actionClass.startsWith("caseproof_") && linkedCaseProofAccountId !== null) {
    return "linked_caseproof_account_forbidden";
  }

  return null;
}

function candidateFromRecord(
  record: CaseProofExternalExchangeDraftPersistenceRecord
): CaseProofExternalExchangeDraftPreparationCandidate {
  return Object.freeze({
    draftId: record.draftId,
    createdByAccountId: record.createdByAccountId,
    sourceAccountId: record.sourceAccountId,
    targetLabId: record.targetLabId,
    targetLabDirectoryEntryId: record.targetLabDirectoryEntryId,
    linkedCaseProofAccountId: record.linkedCaseProofAccountId,
    reviewedPacketId: record.reviewedPacketId,
    routingDecisionId: record.routingDecisionId,
    routingDecisionVersion: record.routingDecisionVersion,
    packetReviewVersion: record.packetReviewVersion,
    actionClass: record.actionClass,
    deliveryChannel: record.deliveryChannel,
    draftState: "prepared",
    idempotencyKeyDigest: record.idempotencyKeyDigest,
    synthetic: true,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    confirmedAt: null,
    cancelledAt: null,
    deletedAt: null
  });
}

function result(
  candidate: CaseProofExternalExchangeDraftPreparationCandidate | null,
  draftPreparationCandidateAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftPreparationReasonCode[]
): CaseProofExternalExchangeDraftPreparationResult {
  return Object.freeze({
    status: statusFor(draftPreparationCandidateAllowed, reasonCodes),
    candidate,
    requiredRole: "operator_or_stricter",
    draftPreparationCandidateAllowed,
    metadataOnlyCandidate: true,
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
    requiredControls: Object.freeze(draftPreparationCandidateAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  draftPreparationCandidateAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftPreparationReasonCode[]
): CaseProofExternalExchangeDraftPreparationStatus {
  if (draftPreparationCandidateAllowed) return "eligible_prepared_draft_candidate";
  return reasonCodes.includes("draft_preparation_disabled") ? "disabled_not_available" : "blocked";
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasUnexpectedServerContextKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedServerDraftContextKeys.includes(key));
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
