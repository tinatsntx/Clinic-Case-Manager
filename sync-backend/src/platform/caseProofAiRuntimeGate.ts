import { z } from "zod";
import {
  caseProofAiReviewTemplateKeySchema,
  aiCaseReviewContextSchema,
  validateAiCaseReviewInputManifest
} from "./aiCasePacketReview";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof AI runtime identifier.");

const MIN_RETENTION_DAYS = 1;
const MAX_RETENTION_DAYS = 7;

export const caseProofAiRuntimeGateStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_draft"
]);

export const caseProofAiRuntimeRedactionModeSchema = z.literal("metadata_only");

export const caseProofAiRuntimeGateReasonCodeSchema = z.enum([
  "ai_runtime_disabled",
  "disabled_before_manifest",
  "standing_permission_required",
  "invalid_request",
  "invalid_manifest",
  "payload_not_allowed",
  "retention_required",
  "retention_out_of_range",
  "redaction_mode_required",
  "redaction_mode_invalid",
  "model_invocation_not_enabled",
  "route_not_enabled",
  "prompt_storage_forbidden",
  "response_storage_forbidden",
  "result_storage_forbidden",
  "external_ai_disabled",
  "metadata_only_audit_required",
  "upstream_error_redaction_required",
  "human_review_required",
  "autonomous_approval_forbidden",
  "case_decision_forbidden",
  "sensitive_payload_forbidden",
  "ai_result_not_stored"
]);

export const caseProofAiRuntimeGateControlSchema = z.enum([
  "metadata_only_manifest",
  "payload_minimization",
  "no_raw_prompt_storage",
  "no_raw_response_storage",
  "no_result_persistence",
  "no_model_invocation",
  "upstream_error_redaction",
  "metadata_only_audit",
  "human_review_required",
  "retention_window_required",
  "sensitive_payload_forbidden",
  "disabled_by_default"
]);

export const caseProofAiRuntimeGateResultSchema = z
  .object({
    status: caseProofAiRuntimeGateStatusSchema,
    manifestId: boundedIdentifier.nullable(),
    reviewContext: aiCaseReviewContextSchema.nullable(),
    templateKey: caseProofAiReviewTemplateKeySchema.nullable(),
    redactionMode: caseProofAiRuntimeRedactionModeSchema.nullable(),
    retentionDays: z.number().int().min(MIN_RETENTION_DAYS).max(MAX_RETENTION_DAYS).nullable(),
    aiRuntimeGateEligible: z.boolean(),
    modelInvocationAllowed: z.literal(false),
    routeAllowed: z.literal(false),
    promptStorageAllowed: z.literal(false),
    responseStorageAllowed: z.literal(false),
    resultPersistenceAllowed: z.literal(false),
    externalAiAllowed: z.literal(false),
    autonomousApprovalAllowed: z.literal(false),
    caseDecisionAllowed: z.literal(false),
    sensitivePayloadAccepted: z.literal(false),
    requiredControls: z.array(caseProofAiRuntimeGateControlSchema),
    reasonCodes: z.array(caseProofAiRuntimeGateReasonCodeSchema)
  })
  .strict();

export type CaseProofAiRuntimeGateStatus = z.infer<typeof caseProofAiRuntimeGateStatusSchema>;
export type CaseProofAiRuntimeRedactionMode = z.infer<typeof caseProofAiRuntimeRedactionModeSchema>;
export type CaseProofAiRuntimeGateReasonCode = z.infer<typeof caseProofAiRuntimeGateReasonCodeSchema>;
export type CaseProofAiRuntimeGateControl = z.infer<typeof caseProofAiRuntimeGateControlSchema>;
export type CaseProofAiRuntimeGateResult = Readonly<{
  status: CaseProofAiRuntimeGateStatus;
  manifestId: string | null;
  reviewContext: z.infer<typeof aiCaseReviewContextSchema> | null;
  templateKey: z.infer<typeof caseProofAiReviewTemplateKeySchema> | null;
  redactionMode: CaseProofAiRuntimeRedactionMode | null;
  retentionDays: number | null;
  aiRuntimeGateEligible: boolean;
  modelInvocationAllowed: false;
  routeAllowed: false;
  promptStorageAllowed: false;
  responseStorageAllowed: false;
  resultPersistenceAllowed: false;
  externalAiAllowed: false;
  autonomousApprovalAllowed: false;
  caseDecisionAllowed: false;
  sensitivePayloadAccepted: false;
  requiredControls: readonly CaseProofAiRuntimeGateControl[];
  reasonCodes: readonly CaseProofAiRuntimeGateReasonCode[];
}>;

export interface CaseProofAiRuntimeGateInput {
  aiRuntimeEnabled: boolean;
  standingPermissionConfirmed: boolean;
  manifest: unknown;
  requestedRetentionDays: number;
  redactionMode: CaseProofAiRuntimeRedactionMode;
}

const allowedInputKeys = Object.freeze([
  "aiRuntimeEnabled",
  "manifest",
  "redactionMode",
  "requestedRetentionDays",
  "standingPermissionConfirmed"
]);

const requiredControls = Object.freeze([
  "metadata_only_manifest",
  "payload_minimization",
  "no_raw_prompt_storage",
  "no_raw_response_storage",
  "no_result_persistence",
  "no_model_invocation",
  "upstream_error_redaction",
  "metadata_only_audit",
  "human_review_required",
  "retention_window_required",
  "sensitive_payload_forbidden",
  "disabled_by_default"
] satisfies CaseProofAiRuntimeGateControl[]);

const invariantReasonCodes = Object.freeze([
  "model_invocation_not_enabled",
  "route_not_enabled",
  "prompt_storage_forbidden",
  "response_storage_forbidden",
  "result_storage_forbidden",
  "external_ai_disabled",
  "metadata_only_audit_required",
  "upstream_error_redaction_required",
  "human_review_required",
  "autonomous_approval_forbidden",
  "case_decision_forbidden",
  "sensitive_payload_forbidden",
  "ai_result_not_stored"
] satisfies CaseProofAiRuntimeGateReasonCode[]);

export function evaluateCaseProofAiRuntimeGate(input: unknown): CaseProofAiRuntimeGateResult {
  if (!isRecord(input) || input.aiRuntimeEnabled !== true) {
    return result("disabled_not_available", null, null, null, null, null, false, [
      "ai_runtime_disabled",
      "disabled_before_manifest",
      "ai_result_not_stored"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result("blocked", null, null, null, null, null, false, ["invalid_request", "ai_result_not_stored"]);
  }

  if (input.standingPermissionConfirmed !== true) {
    return result("blocked", null, null, null, null, null, false, [
      "standing_permission_required",
      "ai_result_not_stored"
    ]);
  }

  const manifestValidation = validateAiCaseReviewInputManifest(input.manifest);
  if (!manifestValidation.valid || !manifestValidation.manifest) {
    const payloadIssue = manifestValidation.issues.some((issue) => issue.code === "payload_not_allowed");
    return result("blocked", null, null, null, null, null, false, [
      payloadIssue ? "payload_not_allowed" : "invalid_manifest",
      "ai_result_not_stored"
    ]);
  }

  const redactionMode = parseRedactionMode(input.redactionMode);
  if (redactionMode.status !== "ok") {
    return result(
      "blocked",
      manifestValidation.manifest.manifestId,
      manifestValidation.manifest.reviewContext,
      manifestValidation.manifest.templateKey,
      null,
      null,
      false,
      [redactionMode.reason, "ai_result_not_stored"]
    );
  }

  const retention = parseRetentionDays(input.requestedRetentionDays);
  if (retention.status !== "ok") {
    return result(
      "blocked",
      manifestValidation.manifest.manifestId,
      manifestValidation.manifest.reviewContext,
      manifestValidation.manifest.templateKey,
      redactionMode.value,
      null,
      false,
      [retention.reason, "ai_result_not_stored"]
    );
  }

  return result(
    "eligible_draft",
    manifestValidation.manifest.manifestId,
    manifestValidation.manifest.reviewContext,
    manifestValidation.manifest.templateKey,
    redactionMode.value,
    retention.value,
    true,
    invariantReasonCodes
  );
}

export function isSafeCaseProofAiRuntimeGateResult(
  value: unknown
): value is CaseProofAiRuntimeGateResult {
  return caseProofAiRuntimeGateResultSchema.safeParse(value).success;
}

function parseRedactionMode(value: unknown): { status: "ok"; value: CaseProofAiRuntimeRedactionMode } | {
  status: "error";
  reason: "redaction_mode_required" | "redaction_mode_invalid";
} {
  if (typeof value !== "string") {
    return { status: "error", reason: "redaction_mode_required" };
  }

  const parsed = caseProofAiRuntimeRedactionModeSchema.safeParse(value);
  if (!parsed.success) {
    return { status: "error", reason: "redaction_mode_invalid" };
  }

  return { status: "ok", value: parsed.data };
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
  status: CaseProofAiRuntimeGateStatus,
  manifestId: string | null,
  reviewContext: z.infer<typeof aiCaseReviewContextSchema> | null,
  templateKey: z.infer<typeof caseProofAiReviewTemplateKeySchema> | null,
  redactionMode: CaseProofAiRuntimeRedactionMode | null,
  retentionDays: number | null,
  aiRuntimeGateEligible: boolean,
  reasonCodes: readonly CaseProofAiRuntimeGateReasonCode[]
): CaseProofAiRuntimeGateResult {
  return Object.freeze({
    status,
    manifestId,
    reviewContext,
    templateKey,
    redactionMode,
    retentionDays,
    aiRuntimeGateEligible,
    modelInvocationAllowed: false,
    routeAllowed: false,
    promptStorageAllowed: false,
    responseStorageAllowed: false,
    resultPersistenceAllowed: false,
    externalAiAllowed: false,
    autonomousApprovalAllowed: false,
    caseDecisionAllowed: false,
    sensitivePayloadAccepted: false,
    requiredControls: Object.freeze(aiRuntimeGateEligible ? [...requiredControls] : []),
    reasonCodes: Object.freeze(uniqueReasonCodes(reasonCodes))
  });
}

function uniqueReasonCodes(reasonCodes: readonly CaseProofAiRuntimeGateReasonCode[]): CaseProofAiRuntimeGateReasonCode[] {
  return Array.from(new Set(reasonCodes));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}
