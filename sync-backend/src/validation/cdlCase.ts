import { z } from "zod";
import { listPagingQuerySchema, pagingTimestampSchema } from "./listPaging";

export const caseListPageSize = 50;
export const caseListQuerySchema = listPagingQuerySchema(100);
export type CaseListQuery = z.output<typeof caseListQuerySchema>;

export const activeCasePositionSchema = z.object({
  xid: z.string().regex(/^(0|[1-9][0-9]{0,19})$/u)
    .refine((value) => value.length < 20 || value <= "18446744073709551615"),
  stableId: z.string().guid(),
  feedEpoch: z.uuid()
});

export const archivedCasePositionSchema = z.object({
  deletedAt: pagingTimestampSchema,
  stableId: z.string().guid()
});

export class CasePagingCursorExpiredError extends Error {}

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
});

const nullableIsoDateTime = isoDateTime.nullable();
const nullableFollowUpText = z.string().max(2000).nullable().default(null);

const patientIdentifier = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$/u, "Expected LAST, I#### style identifier.");

export const cdlCaseRecordSchema = z
  .object({
    id: z.string().guid(),
    caseDate: isoDateTime,
    direction: z.enum(["Incoming", "Outgoing"]),
    status: z.enum(["intake", "at-CDL", "completed", "rework", "partial-return"]),
    providerName: z.string().max(160),
    patientIdentifier,
    caseType: z.string().max(120),
    priority: z.enum(["routine", "urgent", "rush"]),
    labName: z.string().min(1).max(120),
    doctorCaseId: z.string().max(120).nullable(),
    digitalCase: z.boolean().nullable().default(null),
    deliveryMode: z.string().max(80).nullable().default(null),
    product: z.string().max(160).nullable(),
    tooth: z.string().max(40).nullable(),
    shade: z.string().max(40).nullable(),
    shipDate: nullableIsoDateTime.default(null),
    estimatedArrivalAtCdl: nullableIsoDateTime.default(null),
    requestedReturnDate: nullableIsoDateTime,
    nextWalkoverDate: nullableIsoDateTime.default(null),
    sentToCdlAt: nullableIsoDateTime,
    receivedFromCdlAt: nullableIsoDateTime,
    completedAt: nullableIsoDateTime,
    cdlLastStatusRequestSentAt: nullableIsoDateTime.default(null),
    cdlFollowUpResponseSummary: nullableFollowUpText,
    cdlPromisedReturnDate: nullableIsoDateTime.default(null),
    cdlFollowUpAfterDate: nullableIsoDateTime.default(null),
    cdlFollowUpRecordedAt: nullableIsoDateTime.default(null),
    cdlPartialReturnRecords: z.array(z.string().max(2000)).nullable().default(null),
    needsReview: z.boolean()
  })
  .strict();

export const cdlCaseSyncSchema = z
  .object({
    stableId: z.string().guid(),
    syncVersion: z.number().int().min(0).max(2_147_483_647),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    deletedAt: nullableIsoDateTime,
    lastSyncedAt: nullableIsoDateTime,
    baseSyncVersion: z.number().int().min(0).max(2_147_483_647).nullable(),
    updateSource: z.enum(["iphone", "web", "backend-import", "admin-repair", "backup-restore", "seed"]),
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

export const cdlCaseEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("cdlCaseLog"),
    record: cdlCaseRecordSchema,
    sync: cdlCaseSyncSchema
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

export const batchSyncSchema = z
  .object({
    cases: z.array(cdlCaseEnvelopeSchema).min(1).max(100)
  })
  .strict();

export const sinceQuerySchema = z
  .object({
    since: isoDateTime.optional()
  })
  .strict();
