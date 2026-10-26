import { z } from "zod";

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
});

const nullableIsoDateTime = isoDateTime.nullable();
const boundedText = (max: number) => z.string().trim().min(1).max(max);
const nullableBoundedText = (max: number) => z.string().trim().min(1).max(max).nullable().default(null);

const labTaskKey = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u, "Expected a safe lab task key.");

const taskTypeKeys = z
  .array(labTaskKey)
  .min(1)
  .max(10)
  .superRefine((values, context) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index],
          message: "taskTypeKeys must be unique."
        });
      }
      seen.add(value);
    });
  });

const durationSeconds = z.number().finite().min(0).max(31_536_000);
const durationMinutes = z.number().finite().min(0).max(525_600);
const nullablePositiveCount = z.number().int().min(1).max(999).nullable().default(null);

export const labWorkLogStatusSchema = z.enum([
  "received",
  "inProgress",
  "onHold",
  "sentOut",
  "completed",
  "cancelled"
]);

export const labPauseIntervalSchema = z
  .object({
    startedAt: isoDateTime,
    endedAt: isoDateTime
  })
  .strict()
  .superRefine((value, context) => {
    if (Date.parse(value.endedAt) <= Date.parse(value.startedAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endedAt"],
        message: "pause interval endedAt must be after startedAt."
      });
    }
  });

export const labTaskStepTimingSchema = z
  .object({
    taskKey: labTaskKey,
    completedAt: isoDateTime,
    durationMinutes
  })
  .strict();

export const labWorkLogRecordSchema = z
  .object({
    id: z.string().guid(),
    source: z.literal("inHouseLab"),
    status: labWorkLogStatusSchema,
    doctorName: boundedText(160),
    patientDisplayKey: boundedText(120),
    taskTypeKeys,
    primaryTaskTypeKey: labTaskKey.nullable().default(null),
    workUnitCount: nullablePositiveCount,
    batchWorkCount: nullablePositiveCount,
    receivedAt: isoDateTime,
    dueAt: nullableIsoDateTime.default(null),
    startedAt: nullableIsoDateTime.default(null),
    pausedAt: nullableIsoDateTime.default(null),
    completedAt: nullableIsoDateTime.default(null),
    pausedDurationSeconds: durationSeconds.nullable().default(null),
    pauseIntervals: z.array(labPauseIntervalSchema).max(100).default([]),
    activeTaskStepKey: labTaskKey.nullable().default(null),
    activeTaskStepStartedAt: nullableIsoDateTime.default(null),
    autoResumeAt: nullableIsoDateTime.default(null),
    taskStepTimings: z.array(labTaskStepTimingSchema).max(100).default([]),
    linkedCDLCaseNumber: nullableBoundedText(120),
    createdByTech: nullableBoundedText(120),
    completedByTech: nullableBoundedText(120),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    isArchived: z.boolean()
  })
  .strict()
  .superRefine((value, context) => {
    const taskKeys = new Set(value.taskTypeKeys);
    if (value.primaryTaskTypeKey !== null && !taskKeys.has(value.primaryTaskTypeKey)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["primaryTaskTypeKey"],
        message: "primaryTaskTypeKey must be one of taskTypeKeys."
      });
    }
    if (value.activeTaskStepKey !== null && !taskKeys.has(value.activeTaskStepKey)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["activeTaskStepKey"],
        message: "activeTaskStepKey must be one of taskTypeKeys."
      });
    }
    if ((value.activeTaskStepKey === null) !== (value.activeTaskStepStartedAt === null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["activeTaskStepStartedAt"],
        message: "active task step key and start time must be set together."
      });
    }
    value.taskStepTimings.forEach((timing, index) => {
      if (!taskKeys.has(timing.taskKey)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["taskStepTimings", index, "taskKey"],
          message: "taskStepTimings taskKey must be one of taskTypeKeys."
        });
      }
    });
  });

export const labWorkLogSyncSchema = z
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

export const labWorkLogEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("labWorkLog"),
    record: labWorkLogRecordSchema,
    sync: labWorkLogSyncSchema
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

export const labWorkLogBatchSchema = z
  .object({
    labWorkLogs: z.array(labWorkLogEnvelopeSchema).min(1).max(100)
  })
  .strict();

export type LabPauseInterval = z.infer<typeof labPauseIntervalSchema>;
export type LabTaskStepTiming = z.infer<typeof labTaskStepTimingSchema>;
export type LabWorkLogRecord = z.infer<typeof labWorkLogRecordSchema>;
export type LabWorkLogSync = z.infer<typeof labWorkLogSyncSchema>;
export type LabWorkLogEnvelope = z.infer<typeof labWorkLogEnvelopeSchema>;
export type LabWorkLogBatch = z.infer<typeof labWorkLogBatchSchema>;
