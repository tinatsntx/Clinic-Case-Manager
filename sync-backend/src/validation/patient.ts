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
const boundedText = (max: number) => z.string().trim().min(1).max(max);

// displayKey is the ONLY patient-identity field in this contract.
// Format: LASTNAME INITIAL LAST4 -- the identity ceiling.
// Stricter reading: reject newlines and control characters (C0 range U+0000-U+001F and U+007F DEL).
// This prevents log-injection via the display label.
// Uses charCodeAt rather than a regex character range to avoid encoding ambiguity across tooling.
function hasNoControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return false;
    }
  }
  return true;
}

const displayKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine(hasNoControlChars, { message: "displayKey must not contain newlines or control characters." });

export const patientRecordSchema = z
  .object({
    id: z.string().guid(),
    last4: boundedText(10),
    riskLevel: z.enum(["low", "medium", "high"]),
    displayKey: displayKeySchema,
    createdAt: isoDateTime,
    updatedAt: isoDateTime
  })
  .strict();

// Sync schema -- identical shape to doctorContact/labWorkLog sync envelope.
export const patientSyncSchema = z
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

export const patientEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("patient"),
    record: patientRecordSchema,
    sync: patientSyncSchema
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

// Cross-cutting rule: min(1).max(50) for all four record types in this contract
// (smaller than labWorkLog's 100, per the contract's batch-limits note).
const patientPushEnvelopeSchema = patientEnvelopeSchema.safeExtend({
  sync: patientSyncSchema.extend({ conflict: patientSyncSchema.shape.conflict.unwrap().strict().nullable() })
});

export const patientBatchSchema = z
  .object({
    patients: z.array(patientPushEnvelopeSchema).min(1).max(50),
    pushContract: z.literal("version-checked-v1").optional()
  })
  .strict();

export type PatientRecord = z.infer<typeof patientRecordSchema>;
export type PatientSync = z.infer<typeof patientSyncSchema>;
export type PatientEnvelope = z.infer<typeof patientEnvelopeSchema>;
export type PatientBatch = z.infer<typeof patientBatchSchema>;
