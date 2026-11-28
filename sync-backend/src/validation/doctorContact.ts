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

// Basic email format validation: local@domain with at least one dot in domain.
// Stricter reading chosen: reject strings with no "@", no domain dot, or empty local/domain parts.
const emailString = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value),
      { message: "Expected a basic email address format." }
    );

// IANA timezone identifiers follow the pattern "Region/City" or "Region/Area/City".
// Stricter reading: require slash-delimited segments where each segment starts with an uppercase
// letter (e.g. "America/Chicago", "America/New_York", "US/Pacific"), and reject bare abbreviations
// like "UTC", "EST", or lowercase variants like "us/central".
// Note: the contract says "validated against known identifiers" but does not ship a full list;
// a regex-shape check is the stricter safe baseline. If Intl.supportedValuesOf is available at
// runtime, callers can add a second exhaustive check; the schema itself uses the regex only.
const ianaTimezone = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (value) => /^[A-Z][A-Za-z0-9_+-]*(?:\/[A-Z][A-Za-z0-9_+-]*){1,2}$/u.test(value),
    { message: "Expected a valid IANA timezone identifier (e.g. America/Chicago)." }
  );

export const doctorContactRecordSchema = z
  .object({
    id: z.string().guid(),
    // Amended 2026-06-10: provider display names already sync on every CDL case
    // row (record.providerName, max 160), so projecting the same display name
    // here adds no new exposure class and enables contact-to-provider joining
    // for the web mailto To: prefill.
    doctorDisplayName: boundedText(160),
    emailTo: emailString(200),
    emailCC: emailString(200).nullable().default(null),
    sendDailyReport: z.boolean(),
    preferredTimezone: ianaTimezone.nullable().default(null),
    createdAt: isoDateTime,
    updatedAt: isoDateTime
  })
  .strict();

export const doctorContactSyncSchema = z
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

export const doctorContactEnvelopeSchema = z
  .object({
    contractVersion: z.literal(1),
    recordType: z.literal("doctorContact"),
    record: doctorContactRecordSchema,
    sync: doctorContactSyncSchema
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
// (smaller than labWorkLog's 100, per the doc's batch-limits note).
export const doctorContactBatchSchema = z
  .object({
    doctorContacts: z.array(doctorContactEnvelopeSchema).min(1).max(50)
  })
  .strict();

export type DoctorContactRecord = z.infer<typeof doctorContactRecordSchema>;
export type DoctorContactSync = z.infer<typeof doctorContactSyncSchema>;
export type DoctorContactEnvelope = z.infer<typeof doctorContactEnvelopeSchema>;
export type DoctorContactBatch = z.infer<typeof doctorContactBatchSchema>;
const optionalContactText = (max: number) => z.string().trim().max(max).nullish();

export const doctorContactEditSchema = z.strictObject({
  name: boundedText(160),
  practice: optionalContactText(120),
  phone: optionalContactText(40),
  email: emailString(200).nullish()
});

export const doctorContactItemSchema = doctorContactEditSchema.extend({
  id: z.string().guid(),
  emailCc: z.array(emailString(200)).optional(),
  sendDailyReport: z.boolean(),
  preferredTimezone: ianaTimezone.optional(),
  syncVersion: z.number().int().positive(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime
});

export type DoctorContactEdit = z.infer<typeof doctorContactEditSchema>;
export type DoctorContactItem = z.infer<typeof doctorContactItemSchema>;
