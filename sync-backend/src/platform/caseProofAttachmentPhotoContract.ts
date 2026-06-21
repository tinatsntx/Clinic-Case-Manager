import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import { type RequirementEvidenceKind, listRequirementTemplates } from "./caseRequirementTemplates";
import { labRoutingModeSchema } from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof attachment/photo identifier.");

const MIN_MAX_SIZE_BYTES = 1;
const MAX_MAX_SIZE_BYTES = 2 * 1024 * 1024;
const MIN_RETENTION_DAYS = 1;
const MAX_RETENTION_DAYS = 30;

export const caseProofAttachmentPhotoEvidenceKindSchema = z.enum([
  "photo_expected",
  "scan_or_impression_expected",
  "document_expected"
]);

export const caseProofAttachmentPhotoStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_draft"
]);

export const caseProofAttachmentPhotoReasonCodeSchema = z.enum([
  "attachments_disabled",
  "disabled_before_scope",
  "standing_permission_required",
  "invalid_request",
  "invalid_account_scope",
  "source_account_scope_required",
  "invalid_packet_scope",
  "account_scope_blocked",
  "invalid_evidence_kind",
  "invalid_requirement_key",
  "requirement_not_attachment_evidence",
  "max_size_required",
  "max_size_out_of_range",
  "retention_required",
  "retention_out_of_range",
  "upload_not_enabled",
  "download_not_enabled",
  "storage_not_enabled",
  "public_access_forbidden",
  "metadata_only_audit_required",
  "no_phi_in_metadata",
  "exif_strip_required",
  "malware_scan_required",
  "encryption_required",
  "retention_window_required",
  "baa_posture_required",
  "staff_review_required",
  "attachment_not_stored"
]);

export const caseProofAttachmentPhotoControlSchema = z.enum([
  "max_size_cap",
  "allowlisted_evidence_kind",
  "exif_strip_before_intake",
  "malware_scan_before_acceptance",
  "encrypted_storage_required",
  "retention_window_required",
  "authenticated_download_only",
  "no_public_urls",
  "metadata_only_audit",
  "no_phi_in_metadata",
  "staff_review_before_use",
  "baa_storage_posture_required"
]);

export const caseProofAttachmentPhotoPacketScopeSchema = z
  .object({
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    routingMode: labRoutingModeSchema
  })
  .strict();

export const caseProofAttachmentPhotoContractResultSchema = z
  .object({
    status: caseProofAttachmentPhotoStatusSchema,
    evidenceKind: caseProofAttachmentPhotoEvidenceKindSchema.nullable(),
    requirementKey: boundedIdentifier.nullable(),
    maxSizeBytes: z.number().int().min(MIN_MAX_SIZE_BYTES).max(MAX_MAX_SIZE_BYTES).nullable(),
    retentionDays: z.number().int().min(MIN_RETENTION_DAYS).max(MAX_RETENTION_DAYS).nullable(),
    attachmentPhotoContractEligible: z.boolean(),
    uploadAllowed: z.literal(false),
    downloadAllowed: z.literal(false),
    storageAllowed: z.literal(false),
    previewAllowed: z.literal(false),
    persistenceAllowed: z.literal(false),
    publicAccessEnabled: z.literal(false),
    aiProcessingAllowed: z.literal(false),
    requiredControls: z.array(caseProofAttachmentPhotoControlSchema),
    reasonCodes: z.array(caseProofAttachmentPhotoReasonCodeSchema)
  })
  .strict();

export type CaseProofAttachmentPhotoEvidenceKind = z.infer<typeof caseProofAttachmentPhotoEvidenceKindSchema>;
export type CaseProofAttachmentPhotoStatus = z.infer<typeof caseProofAttachmentPhotoStatusSchema>;
export type CaseProofAttachmentPhotoReasonCode = z.infer<typeof caseProofAttachmentPhotoReasonCodeSchema>;
export type CaseProofAttachmentPhotoControl = z.infer<typeof caseProofAttachmentPhotoControlSchema>;
export type CaseProofAttachmentPhotoPacketScope = z.infer<typeof caseProofAttachmentPhotoPacketScopeSchema>;
export type CaseProofAttachmentPhotoContractResult = Readonly<{
  status: CaseProofAttachmentPhotoStatus;
  evidenceKind: CaseProofAttachmentPhotoEvidenceKind | null;
  requirementKey: string | null;
  maxSizeBytes: number | null;
  retentionDays: number | null;
  attachmentPhotoContractEligible: boolean;
  uploadAllowed: false;
  downloadAllowed: false;
  storageAllowed: false;
  previewAllowed: false;
  persistenceAllowed: false;
  publicAccessEnabled: false;
  aiProcessingAllowed: false;
  requiredControls: readonly CaseProofAttachmentPhotoControl[];
  reasonCodes: readonly CaseProofAttachmentPhotoReasonCode[];
}>;

export interface CaseProofAttachmentPhotoContractInput {
  attachmentsEnabled: boolean;
  standingPermissionConfirmed: boolean;
  accountScope: AccountScope;
  packetScope: CaseProofAttachmentPhotoPacketScope;
  evidenceKind: CaseProofAttachmentPhotoEvidenceKind;
  requirementKey: string;
  requestedMaxSizeBytes: number;
  requestedRetentionDays: number;
}

const allowedInputKeys = Object.freeze([
  "accountScope",
  "attachmentsEnabled",
  "evidenceKind",
  "packetScope",
  "requestedMaxSizeBytes",
  "requestedRetentionDays",
  "requirementKey",
  "standingPermissionConfirmed"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "max_size_cap",
  "allowlisted_evidence_kind",
  "exif_strip_before_intake",
  "malware_scan_before_acceptance",
  "encrypted_storage_required",
  "retention_window_required",
  "authenticated_download_only",
  "no_public_urls",
  "metadata_only_audit",
  "no_phi_in_metadata",
  "staff_review_before_use",
  "baa_storage_posture_required"
] satisfies CaseProofAttachmentPhotoControl[]);

const invariantReasonCodes = Object.freeze([
  "upload_not_enabled",
  "download_not_enabled",
  "storage_not_enabled",
  "public_access_forbidden",
  "metadata_only_audit_required",
  "no_phi_in_metadata",
  "exif_strip_required",
  "malware_scan_required",
  "encryption_required",
  "retention_window_required",
  "baa_posture_required",
  "staff_review_required",
  "attachment_not_stored"
] satisfies CaseProofAttachmentPhotoReasonCode[]);

export function evaluateCaseProofAttachmentPhotoContract(
  input: unknown
): CaseProofAttachmentPhotoContractResult {
  if (!isRecord(input) || input.attachmentsEnabled !== true) {
    return result("disabled_not_available", null, null, null, null, false, [
      "attachments_disabled",
      "disabled_before_scope",
      "attachment_not_stored"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result("blocked", null, null, null, null, false, ["invalid_request", "attachment_not_stored"]);
  }

  if (input.standingPermissionConfirmed !== true) {
    return result("blocked", null, null, null, null, false, [
      "standing_permission_required",
      "attachment_not_stored"
    ]);
  }

  const accountScope = accountScopeSchema.safeParse(input.accountScope);
  if (!accountScope.success) {
    return result("blocked", null, null, null, null, false, ["invalid_account_scope", "attachment_not_stored"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result("blocked", null, null, null, null, false, [
      "source_account_scope_required",
      "attachment_not_stored"
    ]);
  }

  const packetScope = caseProofAttachmentPhotoPacketScopeSchema.safeParse(input.packetScope);
  if (!packetScope.success) {
    return result("blocked", null, null, null, null, false, ["invalid_packet_scope", "attachment_not_stored"]);
  }

  if (packetScope.data.sourceAccountId !== accountScope.data.accountId) {
    return result("blocked", null, null, null, null, false, ["account_scope_blocked", "attachment_not_stored"]);
  }

  const evidenceKind = caseProofAttachmentPhotoEvidenceKindSchema.safeParse(input.evidenceKind);
  if (!evidenceKind.success) {
    return result("blocked", null, null, null, null, false, ["invalid_evidence_kind", "attachment_not_stored"]);
  }

  const requirementKey = boundedIdentifier.safeParse(input.requirementKey);
  if (!requirementKey.success) {
    return result("blocked", evidenceKind.data, null, null, null, false, [
      "invalid_requirement_key",
      "attachment_not_stored"
    ]);
  }

  if (!requirementKeyMatchesEvidenceKind(requirementKey.data, evidenceKind.data)) {
    return result("blocked", evidenceKind.data, requirementKey.data, null, null, false, [
      "requirement_not_attachment_evidence",
      "attachment_not_stored"
    ]);
  }

  const maxSize = parseMaxSizeBytes(input.requestedMaxSizeBytes);
  if (maxSize.status !== "ok") {
    return result("blocked", evidenceKind.data, requirementKey.data, null, null, false, [
      maxSize.reason,
      "attachment_not_stored"
    ]);
  }

  const retention = parseRetentionDays(input.requestedRetentionDays);
  if (retention.status !== "ok") {
    return result("blocked", evidenceKind.data, requirementKey.data, maxSize.value, null, false, [
      retention.reason,
      "attachment_not_stored"
    ]);
  }

  return result(
    "eligible_draft",
    evidenceKind.data,
    requirementKey.data,
    maxSize.value,
    retention.value,
    true,
    invariantReasonCodes
  );
}

export function isSafeCaseProofAttachmentPhotoContractResult(
  value: unknown
): value is CaseProofAttachmentPhotoContractResult {
  return caseProofAttachmentPhotoContractResultSchema.safeParse(value).success;
}

function requirementKeyMatchesEvidenceKind(
  requirementKey: string,
  evidenceKind: CaseProofAttachmentPhotoEvidenceKind
): boolean {
  return listRequirementTemplates().some((template) =>
    template.requirements.some((requirement) =>
      requirement.key === requirementKey &&
      isAttachmentEvidenceKind(requirement.evidenceKind) &&
      requirement.evidenceKind === evidenceKind
    )
  );
}

function isAttachmentEvidenceKind(evidenceKind: RequirementEvidenceKind): boolean {
  return evidenceKind === "photo_expected" ||
    evidenceKind === "scan_or_impression_expected" ||
    evidenceKind === "document_expected";
}

function parseMaxSizeBytes(value: unknown): { status: "ok"; value: number } | {
  status: "error";
  reason: "max_size_required" | "max_size_out_of_range";
} {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { status: "error", reason: "max_size_required" };
  }

  if (value < MIN_MAX_SIZE_BYTES || value > MAX_MAX_SIZE_BYTES) {
    return { status: "error", reason: "max_size_out_of_range" };
  }

  return { status: "ok", value };
}

function parseRetentionDays(value: unknown): { status: "ok"; value: number } | {
  status: "error";
  reason: "retention_required" | "retention_out_of_range";
} {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { status: "error", reason: "retention_required" };
  }

  if (value < MIN_RETENTION_DAYS || value > MAX_RETENTION_DAYS) {
    return { status: "error", reason: "retention_out_of_range" };
  }

  return { status: "ok", value };
}

function result(
  status: CaseProofAttachmentPhotoStatus,
  evidenceKind: CaseProofAttachmentPhotoEvidenceKind | null,
  requirementKey: string | null,
  maxSizeBytes: number | null,
  retentionDays: number | null,
  attachmentPhotoContractEligible: boolean,
  reasonCodes: readonly CaseProofAttachmentPhotoReasonCode[]
): CaseProofAttachmentPhotoContractResult {
  return Object.freeze({
    status,
    evidenceKind,
    requirementKey,
    maxSizeBytes,
    retentionDays,
    attachmentPhotoContractEligible,
    uploadAllowed: false,
    downloadAllowed: false,
    storageAllowed: false,
    previewAllowed: false,
    persistenceAllowed: false,
    publicAccessEnabled: false,
    aiProcessingAllowed: false,
    requiredControls: Object.freeze(attachmentPhotoContractEligible ? [...requiredControls] : []),
    reasonCodes: Object.freeze(uniqueReasonCodes(reasonCodes))
  });
}

function uniqueReasonCodes(
  reasonCodes: readonly CaseProofAttachmentPhotoReasonCode[]
): CaseProofAttachmentPhotoReasonCode[] {
  return Array.from(new Set(reasonCodes));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}
