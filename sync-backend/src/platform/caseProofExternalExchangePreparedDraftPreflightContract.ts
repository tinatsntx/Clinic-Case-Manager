import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofExternalExchangeDraftPreparationCandidateSchema,
  caseProofExternalExchangeDraftPreparationResultSchema,
  type CaseProofExternalExchangeDraftPreparationCandidate,
  type CaseProofExternalExchangeDraftPreparationResult
} from "./caseProofExternalExchangeDraftPreparationContract";
import {
  caseProofExternalExchangeDraftActionClassSchema,
  caseProofExternalExchangeDraftStateSchema,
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

export const caseProofExternalExchangeDraftPreflightStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_new_prepared_draft_candidate",
  "idempotent_existing_prepared_draft"
]);

export const caseProofExternalExchangeDraftPreflightControlSchema = z.enum([
  "pure_preparation_candidate_required",
  "existing_idempotency_digest_lookup_required",
  "metadata_equivalence_required",
  "fail_closed_on_duplicate_or_ambiguous_prepared_drafts",
  "transaction_or_unique_partial_index_required_before_runtime_write",
  "metadata_only_preflight",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftPreflightReasonCodeSchema = z.enum([
  "draft_preflight_disabled",
  "disabled_before_scope",
  "invalid_request",
  "metadata_boundary_field_forbidden",
  "invalid_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "account_scope_mismatch",
  "preparation_result_not_eligible",
  "invalid_idempotency_digest_lookup",
  "ambiguous_active_prepared_drafts",
  "active_digest_match_required",
  "foreign_existing_draft_forbidden",
  "idempotency_digest_mismatch",
  "deleted_existing_draft_forbidden",
  "terminal_existing_draft_forbidden",
  "duplicate_active_prepared_drafts",
  "existing_prepared_draft_mismatch",
  "eligible_new_prepared_draft_preflight",
  "idempotent_existing_prepared_draft",
  "metadata_only_preflight",
  "no_phi_in_preflight",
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

export const caseProofExternalExchangeDraftPreflightResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftPreflightStatusSchema,
    newDraftCandidate: caseProofExternalExchangeDraftPreparationCandidateSchema.nullable(),
    existingPreparedDraft: caseProofExternalExchangeDraftPreparationCandidateSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    preparedDraftPreflightAllowed: z.boolean(),
    newPreparedDraftCandidateAllowed: z.boolean(),
    idempotentExistingDraftAllowed: z.boolean(),
    metadataOnlyPreflight: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftPreflightControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftPreflightReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftPreflightStatus = z.infer<
  typeof caseProofExternalExchangeDraftPreflightStatusSchema
>;
export type CaseProofExternalExchangeDraftPreflightControl = z.infer<
  typeof caseProofExternalExchangeDraftPreflightControlSchema
>;
export type CaseProofExternalExchangeDraftPreflightReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftPreflightReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftPreflightResult = Readonly<{
  status: CaseProofExternalExchangeDraftPreflightStatus;
  newDraftCandidate: CaseProofExternalExchangeDraftPreparationCandidate | null;
  existingPreparedDraft: CaseProofExternalExchangeDraftPreparationCandidate | null;
  requiredRole: "operator_or_stricter";
  preparedDraftPreflightAllowed: boolean;
  newPreparedDraftCandidateAllowed: boolean;
  idempotentExistingDraftAllowed: boolean;
  metadataOnlyPreflight: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftPreflightControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftPreflightReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftPreflightInput {
  draftPreflightGateEnabled: boolean;
  activeAccountScope: AccountScope;
  preparationResult: CaseProofExternalExchangeDraftPreparationResult;
  idempotencyDigestLookup: CaseProofExternalExchangePreparedDraftIdempotencyDigestLookup;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftPreflightGateEnabled",
  "idempotencyDigestLookup",
  "preparationResult"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "pure_preparation_candidate_required",
  "existing_idempotency_digest_lookup_required",
  "metadata_equivalence_required",
  "fail_closed_on_duplicate_or_ambiguous_prepared_drafts",
  "transaction_or_unique_partial_index_required_before_runtime_write",
  "metadata_only_preflight",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftPreflightControl[]);

const invariantReasonCodes = Object.freeze([
  "metadata_only_preflight",
  "no_phi_in_preflight",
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
] satisfies CaseProofExternalExchangeDraftPreflightReasonCode[]);

const existingPreparedDraftRecordSchema = z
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

export const caseProofExternalExchangePreparedDraftIdempotencyDigestLookupSchema = z
  .object({
    status: z.enum(["no_active_match", "one_active_match", "ambiguous_active_match"]),
    existingPreparedDraft: existingPreparedDraftRecordSchema.nullable()
  })
  .strict();

export type CaseProofExternalExchangePreparedDraftIdempotencyDigestLookup = Readonly<
  z.infer<typeof caseProofExternalExchangePreparedDraftIdempotencyDigestLookupSchema>
>;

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

export function evaluateCaseProofExternalExchangeDraftPreflightContract(
  input: unknown
): CaseProofExternalExchangeDraftPreflightResult {
  if (!isRecord(input) || input.draftPreflightGateEnabled !== true) {
    return result(null, null, false, false, false, [
      "draft_preflight_disabled",
      "disabled_before_scope",
      "draft_write_forbidden"
    ]);
  }

  if (hasForbiddenBoundaryKey(input)) {
    return result(null, null, false, false, false, [
      "metadata_boundary_field_forbidden",
      "draft_write_forbidden"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, null, false, false, false, ["invalid_request", "draft_write_forbidden"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(null, null, false, false, false, ["invalid_account_scope", "draft_write_forbidden"]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(null, null, false, false, false, ["operator_role_required", "draft_write_forbidden"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, null, false, false, false, ["source_account_scope_required", "draft_write_forbidden"]);
  }

  const preparationResult = caseProofExternalExchangeDraftPreparationResultSchema.safeParse(
    input.preparationResult
  );
  if (
    !preparationResult.success ||
    preparationResult.data.status !== "eligible_prepared_draft_candidate" ||
    preparationResult.data.candidate === null ||
    preparationResult.data.draftPreparationCandidateAllowed !== true
  ) {
    return result(null, null, false, false, false, [
      "preparation_result_not_eligible",
      "draft_write_forbidden"
    ]);
  }

  const candidate = freezePreparedDraft(preparationResult.data.candidate);
  if (
    candidate.sourceAccountId !== accountScope.data.accountId ||
    candidate.createdByAccountId !== accountScope.data.accountId
  ) {
    return result(null, null, false, false, false, ["account_scope_mismatch", "draft_write_forbidden"]);
  }

  const lookup = caseProofExternalExchangePreparedDraftIdempotencyDigestLookupSchema.safeParse(
    input.idempotencyDigestLookup
  );
  if (!lookup.success) {
    return result(null, null, false, false, false, [
      "invalid_idempotency_digest_lookup",
      "draft_write_forbidden"
    ]);
  }

  if (lookup.data.status === "ambiguous_active_match") {
    return result(null, null, false, false, false, [
      "ambiguous_active_prepared_drafts",
      "duplicate_active_prepared_drafts",
      "draft_write_forbidden"
    ]);
  }

  if (lookup.data.status === "no_active_match") {
    if (lookup.data.existingPreparedDraft !== null) {
      return result(null, null, false, false, false, [
        "invalid_idempotency_digest_lookup",
        "draft_write_forbidden"
      ]);
    }

    return result(candidate, null, true, true, false, [
      "eligible_new_prepared_draft_preflight",
      ...invariantReasonCodes
    ]);
  }

  if (lookup.data.existingPreparedDraft === null) {
    return result(null, null, false, false, false, [
      "active_digest_match_required",
      "draft_write_forbidden"
    ]);
  }

  const validationReason = validateExistingRecord(candidate, lookup.data.existingPreparedDraft);
  if (validationReason !== null) {
    return result(null, null, false, false, false, [validationReason, "draft_write_forbidden"]);
  }

  const existingPreparedDraft = preparedDraftFromRecord(lookup.data.existingPreparedDraft);
  if (!stableMetadataMatches(candidate, existingPreparedDraft)) {
    return result(null, null, false, false, false, [
      "existing_prepared_draft_mismatch",
      "draft_write_forbidden"
    ]);
  }

  return result(null, existingPreparedDraft, true, false, true, [
    "idempotent_existing_prepared_draft",
    ...invariantReasonCodes
  ]);
}

export function isSafeCaseProofExternalExchangeDraftPreflightResult(
  value: unknown
): value is CaseProofExternalExchangeDraftPreflightResult {
  return caseProofExternalExchangeDraftPreflightResultSchema.safeParse(value).success;
}

function validateExistingRecord(
  candidate: CaseProofExternalExchangeDraftPreparationCandidate,
  record: z.infer<typeof existingPreparedDraftRecordSchema>
): CaseProofExternalExchangeDraftPreflightReasonCode | null {
  if (
    record.sourceAccountId !== candidate.sourceAccountId ||
    record.createdByAccountId !== candidate.createdByAccountId
  ) {
    return "foreign_existing_draft_forbidden";
  }

  if (record.idempotencyKeyDigest !== candidate.idempotencyKeyDigest) {
    return "idempotency_digest_mismatch";
  }

  if (record.deleted || record.deletedAt !== null) {
    return "deleted_existing_draft_forbidden";
  }

  if (
    record.draftState !== "prepared" ||
    !record.active ||
    record.confirmedAt !== null ||
    record.cancelledAt !== null
  ) {
    return "terminal_existing_draft_forbidden";
  }

  return null;
}

function preparedDraftFromRecord(
  record: z.infer<typeof existingPreparedDraftRecordSchema>
): CaseProofExternalExchangeDraftPreparationCandidate {
  return freezePreparedDraft({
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

function stableMetadataMatches(
  candidate: CaseProofExternalExchangeDraftPreparationCandidate,
  existing: CaseProofExternalExchangeDraftPreparationCandidate
): boolean {
  return (
    existing.createdByAccountId === candidate.createdByAccountId &&
    existing.sourceAccountId === candidate.sourceAccountId &&
    existing.targetLabId === candidate.targetLabId &&
    existing.targetLabDirectoryEntryId === candidate.targetLabDirectoryEntryId &&
    existing.linkedCaseProofAccountId === candidate.linkedCaseProofAccountId &&
    existing.reviewedPacketId === candidate.reviewedPacketId &&
    existing.routingDecisionId === candidate.routingDecisionId &&
    existing.routingDecisionVersion === candidate.routingDecisionVersion &&
    existing.packetReviewVersion === candidate.packetReviewVersion &&
    existing.actionClass === candidate.actionClass &&
    existing.deliveryChannel === candidate.deliveryChannel &&
    existing.draftState === "prepared" &&
    existing.idempotencyKeyDigest === candidate.idempotencyKeyDigest &&
    existing.synthetic === true &&
    existing.confirmedAt === null &&
    existing.cancelledAt === null &&
    existing.deletedAt === null
  );
}

function result(
  newDraftCandidate: CaseProofExternalExchangeDraftPreparationCandidate | null,
  existingPreparedDraft: CaseProofExternalExchangeDraftPreparationCandidate | null,
  preparedDraftPreflightAllowed: boolean,
  newPreparedDraftCandidateAllowed: boolean,
  idempotentExistingDraftAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftPreflightReasonCode[]
): CaseProofExternalExchangeDraftPreflightResult {
  return Object.freeze({
    status: statusFor(preparedDraftPreflightAllowed, newPreparedDraftCandidateAllowed, idempotentExistingDraftAllowed, reasonCodes),
    newDraftCandidate,
    existingPreparedDraft,
    requiredRole: "operator_or_stricter",
    preparedDraftPreflightAllowed,
    newPreparedDraftCandidateAllowed,
    idempotentExistingDraftAllowed,
    metadataOnlyPreflight: true,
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
    requiredControls: Object.freeze(preparedDraftPreflightAllowed ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  preparedDraftPreflightAllowed: boolean,
  newPreparedDraftCandidateAllowed: boolean,
  idempotentExistingDraftAllowed: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftPreflightReasonCode[]
): CaseProofExternalExchangeDraftPreflightStatus {
  if (preparedDraftPreflightAllowed && newPreparedDraftCandidateAllowed) {
    return "eligible_new_prepared_draft_candidate";
  }

  if (preparedDraftPreflightAllowed && idempotentExistingDraftAllowed) {
    return "idempotent_existing_prepared_draft";
  }

  return reasonCodes.includes("draft_preflight_disabled") ? "disabled_not_available" : "blocked";
}

function freezePreparedDraft(
  candidate: CaseProofExternalExchangeDraftPreparationCandidate
): CaseProofExternalExchangeDraftPreparationCandidate {
  return Object.freeze({ ...candidate });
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
