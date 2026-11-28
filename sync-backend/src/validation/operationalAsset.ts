import { z } from "zod";

// Stricter ISO 8601 date-time: require the YYYY-MM-DD format with a T separator and time component.
// Date.parse("2026/06/10") succeeds in most JS engines but is not valid ISO 8601, so we add a
// regex guard that requires the canonical hyphen-delimited date portion and a "T" separator.
const isoDateTime = z
  .string()
  .refine(
    (value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)),
    { message: "Expected ISO 8601 date-time string." }
  );

const nullableIsoDateTime = isoDateTime.nullable();

// boundedText: trimmed, non-empty, capped at max chars.
const boundedText = (max: number) => z.string().trim().min(1).max(max);

// nullableBoundedText: trimmed string up to max chars, or null.
// Ambiguity decision: the contract says "Trim; max N chars" for optional string fields.
// We allow empty-string-after-trim to become an error only if min(1) were specified; for nullable
// optional fields where the contract does not require non-empty, we permit any trimmed string
// (including empty) as long as it is within the length limit. Stricter reading: treat a
// post-trim empty string as equivalent to null (i.e. coerce "" to null) is NOT applied here
// because the contract does not say "non-empty"; we only enforce max length. Callers that need
// non-empty should use boundedText instead.
const nullableBoundedText = (max: number) => z.string().trim().max(max).nullable();

// systemURL: must be a string starting with "https" when non-null, max 500 chars.
// Stricter reading: we validate using the URL constructor AND require the protocol to be "https:".
// Plain regex prefix check alone would pass "httpsfoo"; URL constructor rules out malformed URLs.
const nullableHttpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "systemURL must be a valid URL starting with https." }
  )
  .nullable();

// repeatedIssueCount: non-negative integer. Stricter reading: we also enforce a reasonable upper
// bound (2^31 - 1, matching the other integer fields) to avoid overflow on database insert.
const nonNegativeInt = z.number().int().min(0).max(2_147_483_647);

export const operationalAssetRecordSchema = z
  .object({
    id: z.string().guid(),
    templateKey: nullableBoundedText(120),
    name: boundedText(200),
    categoryKey: z.enum([
      "scanner",
      "labEquipment",
      "millingPrinting",
      "imaging",
      "softwareLicense",
      "operationalSystem",
      "other"
    ]),
    statusKey: z.enum(["active", "monitorOnly", "inactive"]),
    manufacturer: nullableBoundedText(200),
    modelName: nullableBoundedText(200),
    serialNumber: nullableBoundedText(120),
    assetTag: nullableBoundedText(120),
    location: nullableBoundedText(200),
    systemURL: nullableHttpsUrl,
    vendorName: nullableBoundedText(200),
    installedAt: nullableIsoDateTime,
    calibrationDueAt: nullableIsoDateTime,
    preventiveMaintenanceDueAt: nullableIsoDateTime,
    serviceFollowUpAt: nullableIsoDateTime,
    warrantyExpiresAt: nullableIsoDateTime,
    licenseRenewsAt: nullableIsoDateTime,
    recordReviewDueAt: nullableIsoDateTime,
    serviceTicketReference: nullableBoundedText(120),
    repeatedIssueCount: nonNegativeInt,
    createdAt: isoDateTime,
    updatedAt: isoDateTime
    // Explicitly excluded (phi-or-sensitive free-text fields):
    //   serviceContact, internalOwner, billingOwner, backupOwner,
    //   repeatedIssueSummary, notes
    // .strict() below ensures any of these fields in the payload cause a parse failure.
  })
  .strict();

export const operationalAssetSyncSchema = z
  .object({
    stableId: z.string().guid(),
    syncVersion: z.number().int().min(0).max(2_147_483_647),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    deletedAt: nullableIsoDateTime,
    lastSyncedAt: nullableIsoDateTime,
    baseSyncVersion: z.number().int().min(0).max(2_147_483_647).nullable(),
    updateSource: z.enum(["iphone", "web", "backend-import", "admin-repair", "backup-restore"]),
    sourceDeviceId: z.string().max(160).nullable(),
    updatedByUserId: z.string().max(160).nullable(),
    conflict: z
      .object({
        code: z.literal("sync_conflict"),
        conflictingFields: z.array(z.string().max(120)),
        serverSyncVersion: z.number().int().min(0),
        clientBaseSyncVersion: z.number().int().min(0).nullable(),
        resolutionRequired: z.literal(true)
      })
      .nullable()
  })
  .strict();

export const operationalAssetEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("operationalAsset"),
    record: operationalAssetRecordSchema,
    sync: operationalAssetSyncSchema
  })
  .strict()
  .superRefine((value, context) => {
    if (value.record.id !== value.sync.stableId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sync", "stableId"],
        message: "sync.stableId must match record.id."
      });
    }
  });

// Cross-cutting rule: min(1).max(50) for all four record types in this contract.
export const operationalAssetBatchSchema = z
  .object({
    operationalAssets: z.array(operationalAssetEnvelopeSchema).min(1).max(50),
    pushContract: z.literal("version-checked-v1").optional()
  })
  .strict();

export type OperationalAssetRecord = z.infer<typeof operationalAssetRecordSchema>;
export type OperationalAssetSync = z.infer<typeof operationalAssetSyncSchema>;
export type OperationalAssetEnvelope = z.infer<typeof operationalAssetEnvelopeSchema>;
export type OperationalAssetBatch = z.infer<typeof operationalAssetBatchSchema>;
