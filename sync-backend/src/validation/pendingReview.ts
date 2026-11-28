import { z } from "zod";

// ─── Helpers ────────────────────────────────────────────────────────────────

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
});

const nullableIsoDateTime = isoDateTime.nullable();
const boundedText = (max: number) => z.string().trim().min(1).max(max);

// Field names: safe API-style identifiers only (camelCase or snake_case, no spaces,
// no non-ASCII, bounded length). Stricter reading of the contract requirement to
// "reject values that look like field values rather than field names".
const fieldNamePattern = /^[A-Za-z][A-Za-z0-9_]*$/u;
const conflictingFieldName = z
  .string()
  .min(1)
  .max(120)
  .regex(fieldNamePattern, "Expected a safe field name string (no spaces, no non-ASCII, no leading digit).");

// ─── Reason codes ───────────────────────────────────────────────────────────
//
// Enumerated from WebCDLSyncConflictResolutionService.friendlyReason (Swift source).
// Dynamic "invalid_case_record_<field>" codes are handled via the
// invalidCaseRecordField union arm below.
//
// Stricter interpretation: unknown reason codes are rejected rather than
// capped/stripped, because the contract says "Reject unknown reason codes that
// are not recognized safe enumerated strings". We also include the
// invalid_case_record_tooth code seen in canSafelyRetryRejectedIPhoneVersion.

const knownReasonCodes = [
  "local_changes_pending",
  "local_changes_pending_before_apply",
  "local_record_not_tracked",
  "local_record_missing_before_apply",
  "local_record_missing_after_previous_sync",
  "server_archive_waiting_for_local_review",
  "server_archived_untracked_local_record",
  "server_change_after_push",
  "server_archive_after_push",
  "invalid_case",
  "invalid_case_record",
  // Restore rebaseline review reasons (iPhone IP-02 and IP-09).
  "rebaseline_version_needs_review",
  "server_missing_after_rebaseline",
  "server_restored"
] as const;

// Dynamic pattern: invalid_case_record_<fieldName> — field name portion must
// also be a safe identifier.
const invalidCaseRecordFieldReason = z
  .string()
  .regex(
    /^invalid_case_record_[A-Za-z][A-Za-z0-9_]*$/u,
    "Expected a safe invalid_case_record_<field> reason code."
  );

export const pendingReviewReasonSchema = z.union([
  z.enum(knownReasonCodes),
  invalidCaseRecordFieldReason
]);

// ─── Pending-review item ─────────────────────────────────────────────────────
//
// Projection fields per the contract's "Projection Fields" table.
// .strict() ensures explicitly excluded fields (recordPayload, fieldValues,
// caseDisplayLabel, availableActions, etc.) are rejected.

export const pendingReviewItemSchema = z
  .object({
    stableId: z.string().guid(),
    conflictingFields: z
      .array(conflictingFieldName)
      .min(0)
      .max(50)
      .superRefine((values, context) => {
        const seen = new Set<string>();
        values.forEach((value, index) => {
          if (seen.has(value)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index],
              message: "conflictingFields must not contain duplicate field names."
            });
          }
          seen.add(value);
        });
      }),
    serverSyncVersion: z.number().int().min(0).max(2_147_483_647).nullable(),
    clientBaseSyncVersion: z.number().int().min(0).max(2_147_483_647).nullable(),
    reason: pendingReviewReasonSchema,
    detectedAt: nullableIsoDateTime,
    deviceId: boundedText(160).nullable()
  })
  .strict();

// ─── Batch / push envelope ───────────────────────────────────────────────────
//
// PENDING_REVIEW_SYNC_MAX_BATCH default is 50 per the contract.
// An empty items array is valid (signals cleared queue).
// contractVersion and recordType are literals per the transport shape.

const PENDING_REVIEW_SYNC_MAX_BATCH = 50;

export const pendingReviewBatchSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("pendingReviewProjection"),
    deviceId: boundedText(160),
    capturedAt: isoDateTime,
    items: z.array(pendingReviewItemSchema).min(0).max(PENDING_REVIEW_SYNC_MAX_BATCH)
  })
  .strict();

// ─── Resolution request ──────────────────────────────────────────────────────
//
// Advisory resolution request posted by the web app.
// choice values match the iPhone's WebCDLSyncConflictResolutionChoice enum
// as mapped to the wire names in the contract:
//   useIPhoneVersion  -> "use-iphone"
//   useWebVersion     -> "use-web"
//   leaveUnresolved   -> "leave-unresolved"

export const resolutionChoiceSchema = z.enum(["use-iphone", "use-web", "leave-unresolved"]);

export const pendingReviewResolutionRequestSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("pendingReviewResolutionRequest"),
    stableId: z.string().guid(),
    choice: resolutionChoiceSchema,
    requestedAt: isoDateTime,
    requestedByUserId: boundedText(160)
  })
  .strict();

// ─── Exported inferred types ─────────────────────────────────────────────────

export type PendingReviewReason = z.infer<typeof pendingReviewReasonSchema>;
export type PendingReviewItem = z.infer<typeof pendingReviewItemSchema>;
export type PendingReviewBatch = z.infer<typeof pendingReviewBatchSchema>;
export type ResolutionChoice = z.infer<typeof resolutionChoiceSchema>;
export type PendingReviewResolutionRequest = z.infer<typeof pendingReviewResolutionRequestSchema>;
