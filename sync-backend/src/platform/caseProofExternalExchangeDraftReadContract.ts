import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofExternalExchangeDraftActionClassSchema,
  caseProofExternalExchangeDraftStateSchema,
  type CaseProofExternalExchangeDraftActionClass,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "./caseProofExternalExchangeDraftPersistenceContract";
import { caseProofExternalExchangeSendDeliveryChannelSchema } from "./caseProofExternalExchangeSendContract";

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

export const caseProofExternalExchangeDraftReadStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "not_found_or_ambiguous",
  "metadata_only_draft"
]);

export const caseProofExternalExchangeDraftReadReasonCodeSchema = z.enum([
  "draft_read_disabled",
  "disabled_before_scope",
  "invalid_request",
  "invalid_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "invalid_requested_draft_id",
  "draft_not_found_or_ambiguous",
  "invalid_draft_record",
  "draft_id_mismatch",
  "account_scope_blocked",
  "draft_not_prepared",
  "draft_deleted",
  "terminal_draft_forbidden",
  "metadata_only_response",
  "no_phi_in_response",
  "raw_payload_forbidden",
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

export const caseProofExternalExchangeDraftReadDtoSchema = z
  .object({
    draftId: boundedIdentifier,
    actionClass: caseProofExternalExchangeDraftActionClassSchema,
    deliveryChannel: caseProofExternalExchangeSendDeliveryChannelSchema,
    draftState: z.literal("prepared"),
    synthetic: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema
  })
  .strict();

export const caseProofExternalExchangeDraftReadResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftReadStatusSchema,
    httpStatus: z.union([z.literal(200), z.literal(400), z.literal(403), z.literal(404)]),
    draft: caseProofExternalExchangeDraftReadDtoSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    draftReadResponseAllowed: z.boolean(),
    metadataOnlyResponse: z.literal(true),
    rawPayloadIncluded: z.literal(false),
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
    reasonCodes: z.array(caseProofExternalExchangeDraftReadReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftReadStatus = z.infer<
  typeof caseProofExternalExchangeDraftReadStatusSchema
>;
export type CaseProofExternalExchangeDraftReadReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftReadReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftReadDto = Readonly<
  z.infer<typeof caseProofExternalExchangeDraftReadDtoSchema>
>;
export type CaseProofExternalExchangeDraftReadResult = Readonly<{
  status: CaseProofExternalExchangeDraftReadStatus;
  httpStatus: 200 | 400 | 403 | 404;
  draft: CaseProofExternalExchangeDraftReadDto | null;
  requiredRole: "operator_or_stricter";
  draftReadResponseAllowed: boolean;
  metadataOnlyResponse: true;
  rawPayloadIncluded: false;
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
  reasonCodes: readonly CaseProofExternalExchangeDraftReadReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftReadInput {
  draftReadEnabled: boolean;
  activeAccountScope: AccountScope;
  requestedDraftId: string;
  draftRecord: CaseProofExternalExchangeDraftPersistenceRecord | null;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftReadEnabled",
  "draftRecord",
  "requestedDraftId"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const invariantReasonCodes = Object.freeze([
  "metadata_only_response",
  "no_phi_in_response",
  "raw_payload_forbidden",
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
] satisfies CaseProofExternalExchangeDraftReadReasonCode[]);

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
    actionClass: caseProofExternalExchangeDraftActionClassSchema,
    deliveryChannel: caseProofExternalExchangeSendDeliveryChannelSchema,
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

export function evaluateCaseProofExternalExchangeDraftReadContract(
  input: unknown
): CaseProofExternalExchangeDraftReadResult {
  if (!isRecord(input) || input.draftReadEnabled !== true) {
    return result(null, false, 404, [
      "draft_read_disabled",
      "disabled_before_scope",
      "draft_not_found_or_ambiguous"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, false, 400, ["invalid_request", "draft_not_found_or_ambiguous"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(null, false, 403, ["invalid_account_scope", "draft_not_found_or_ambiguous"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(null, false, 403, ["operator_role_required", "draft_not_found_or_ambiguous"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, false, 403, ["source_account_scope_required", "draft_not_found_or_ambiguous"]);
  }

  const requestedDraftId = boundedIdentifier.safeParse(input.requestedDraftId);
  if (!requestedDraftId.success) {
    return result(null, false, 400, ["invalid_requested_draft_id", "draft_not_found_or_ambiguous"]);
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

  if (draftRecord.data.draftState !== "prepared" || !draftRecord.data.active) {
    return result(null, false, 404, ["draft_not_prepared", "terminal_draft_forbidden", "draft_not_found_or_ambiguous"]);
  }

  return result(dtoFromRecord(draftRecord.data), true, 200, invariantReasonCodes);
}

export function isSafeCaseProofExternalExchangeDraftReadResult(
  value: unknown
): value is CaseProofExternalExchangeDraftReadResult {
  return caseProofExternalExchangeDraftReadResultSchema.safeParse(value).success;
}

function dtoFromRecord(
  record: z.infer<typeof draftRecordInputSchema>
): CaseProofExternalExchangeDraftReadDto {
  return Object.freeze({
    draftId: record.draftId,
    actionClass: record.actionClass as CaseProofExternalExchangeDraftActionClass,
    deliveryChannel: record.deliveryChannel,
    draftState: "prepared",
    synthetic: record.synthetic,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  });
}

function result(
  draft: CaseProofExternalExchangeDraftReadDto | null,
  draftReadResponseAllowed: boolean,
  httpStatus: CaseProofExternalExchangeDraftReadResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeDraftReadReasonCode[]
): CaseProofExternalExchangeDraftReadResult {
  return Object.freeze({
    status: statusFor(draftReadResponseAllowed, httpStatus, reasonCodes),
    httpStatus,
    draft,
    requiredRole: "operator_or_stricter",
    draftReadResponseAllowed,
    metadataOnlyResponse: true,
    rawPayloadIncluded: false,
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
    reasonCodes: Object.freeze(uniqueReasonCodes(reasonCodes))
  });
}

function statusFor(
  draftReadResponseAllowed: boolean,
  httpStatus: CaseProofExternalExchangeDraftReadResult["httpStatus"],
  reasonCodes: readonly CaseProofExternalExchangeDraftReadReasonCode[]
): CaseProofExternalExchangeDraftReadStatus {
  if (draftReadResponseAllowed) return "metadata_only_draft";
  if (reasonCodes.includes("draft_read_disabled")) return "disabled_not_available";
  if (httpStatus === 404) return "not_found_or_ambiguous";
  return "blocked";
}

function uniqueReasonCodes(
  reasonCodes: readonly CaseProofExternalExchangeDraftReadReasonCode[]
): CaseProofExternalExchangeDraftReadReasonCode[] {
  return Array.from(new Set(reasonCodes));
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
