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

// Stricter reading for patientId: must be a UUID string or null.
// The contract says "UUID string/null", so we require valid UUID format when non-null.
const nullableUuid = z.string().guid().nullable();

// Task status enum per contract section 2.
const taskStatusEnum = z.enum(["pending", "inProgress", "completed", "canceled"]);

// The record projection for TaskItem.
// Explicitly excluded fields: title (free-text, PHI risk), notes (if present, free-text, PHI risk).
// The .strict() call ensures any key not listed here — including "title" and "notes" —
// causes a parse failure, satisfying the contract's "unknown fields must be rejected" rule.
export const taskItemRecordSchema = z
  .object({
    id: z.string().guid(),
    patientId: nullableUuid,
    dueDate: nullableIsoDateTime,
    status: taskStatusEnum,
    createdAt: isoDateTime,
    updatedAt: isoDateTime
  })
  .strict();

export const taskItemSyncSchema = z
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

export const taskItemEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("taskItem"),
    record: taskItemRecordSchema,
    sync: taskItemSyncSchema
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

const taskItemPushEnvelopeSchema = taskItemEnvelopeSchema.safeExtend({
  sync: taskItemSyncSchema.extend({ conflict: taskItemSyncSchema.shape.conflict.unwrap().strict().nullable() })
});

// Cross-cutting batch rule: min(1).max(50) per the contract's batch-limits note.
export const taskItemBatchSchema = z
  .object({
    taskItems: z.array(taskItemPushEnvelopeSchema).min(1).max(50),
    pushContract: z.literal("version-checked-v1").optional()
  })
  .strict();

export type TaskItemRecord = z.infer<typeof taskItemRecordSchema>;
export type TaskItemSync = z.infer<typeof taskItemSyncSchema>;
export type TaskItemEnvelope = z.infer<typeof taskItemEnvelopeSchema>;
export type TaskItemBatch = z.infer<typeof taskItemBatchSchema>;
