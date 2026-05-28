import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { CaseStore } from "../db/types";
import type { Actor, AuditEvent, CDLCaseRecord, CDLCaseSyncEnvelope } from "../types";
import { cdlCaseEnvelopeSchema } from "../validation/cdlCase";

export class IPhoneBackupImportError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export interface IPhoneBackupImportSummary {
  source: "iphone_backup";
  schemaVersion: number;
  recordsFound: number;
  newCases: number;
  updates: number;
  unchanged: number;
  conflicts: number;
  skipped: number;
  warnings: string[];
  committed: boolean;
}

interface PreparedCase {
  envelope: CDLCaseSyncEnvelope;
  duplicate: boolean;
  warningKeys: Set<string>;
}

interface ImportDecision {
  kind: "new" | "update" | "unchanged" | "conflict" | "skipped";
  warningKeys?: Set<string>;
  current?: CDLCaseSyncEnvelope;
  incoming?: CDLCaseSyncEnvelope;
}

const backupPayloadSchema = z
  .object({
    schemaVersion: z.number().int(),
    exportedAt: z.string().optional(),
    cdlCases: z.array(z.unknown())
  })
  .passthrough();

const supportedSchemaVersions = new Set([1, 2, 3, 4, 5]);
const sourceClient = "web-import";

const warningText: Record<string, string> = {
  attachments_present: "Attachment/photo references were present and were not imported.",
  raw_ocr_present: "Raw OCR or charting fields were present and were not imported.",
  notes_present: "Free-text notes were present and were not imported.",
  handoff_present: "Walkover handoff-only fields were present and were not imported.",
  duplicate_ids: "Duplicate case IDs were skipped.",
  invalid_records: "Some records were skipped because required fields were missing or invalid.",
  missing_patient_identifier: "Some records were skipped because patient identifiers were missing or invalid.",
  unsupported_schema: "Unsupported iPhone backup schema version.",
  no_cases: "Backup contained no CDL cases.",
  newer_backend_record: "Some records were skipped because the backend record is newer or already archived.",
  same_timestamp_conflict: "Some records were skipped because the backup and backend had the same timestamp but different values."
};

function addWarning(target: Set<string>, key: string): void {
  target.add(key);
}

function warningList(keys: Set<string>): string[] {
  return [...keys].map((key) => warningText[key] ?? key).sort();
}

function byteLength(value: unknown): number {
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? Buffer.byteLength(serialized, "utf8") : 0;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function stringField(record: Record<string, unknown>, field: string): string | null {
  const value = record[field];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function booleanField(record: Record<string, unknown>, field: string, defaultValue: boolean): boolean {
  return typeof record[field] === "boolean" ? Boolean(record[field]) : defaultValue;
}

function optionalString(record: Record<string, unknown>, field: string): string | null {
  const value = record[field];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function isoDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function requiredIsoDate(record: Record<string, unknown>, field: string): string | null {
  return isoDate(record[field]);
}

function optionalIsoDate(record: Record<string, unknown>, field: string): string | null {
  if (record[field] === undefined || record[field] === null) {
    return null;
  }
  return isoDate(record[field]);
}

function direction(value: string | null): CDLCaseRecord["direction"] | null {
  if (value === "Incoming" || value?.toLowerCase() === "incoming") {
    return "Incoming";
  }
  if (value === "Outgoing" || value?.toLowerCase() === "outgoing") {
    return "Outgoing";
  }
  return null;
}

function status(value: string | null): CDLCaseRecord["status"] | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "intake") return "intake";
  if (normalized === "at-cdl" || normalized === "at cdl" || normalized === "atcdl") return "at-CDL";
  if (normalized === "completed") return "completed";
  if (normalized === "rework") return "rework";
  return null;
}

function priority(value: string | null): CDLCaseRecord["priority"] | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "routine" || normalized === "urgent" || normalized === "rush") {
    return normalized;
  }
  return null;
}

function recordFieldNames(): (keyof CDLCaseRecord)[] {
  return [
    "caseDate",
    "direction",
    "status",
    "providerName",
    "patientIdentifier",
    "caseType",
    "priority",
    "labName",
    "doctorCaseId",
    "product",
    "tooth",
    "shade",
    "requestedReturnDate",
    "sentToCdlAt",
    "receivedFromCdlAt",
    "completedAt",
    "needsReview"
  ];
}

function changedRecordFields(current: CDLCaseRecord | null, incoming: CDLCaseRecord): string[] {
  if (!current) {
    return recordFieldNames();
  }
  return recordFieldNames().filter((field) => current[field] !== incoming[field]);
}

function sameRecord(current: CDLCaseRecord, incoming: CDLCaseRecord): boolean {
  return changedRecordFields(current, incoming).length === 0;
}

function auditEvent(actor: Actor, recordId: string, changedFields: string[], timestamp: string): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action: "iphone_backup_import",
    recordId,
    sourceClient,
    timestamp,
    changedFields
  };
}

function payloadFromBody(body: unknown, maxBytes: number): z.infer<typeof backupPayloadSchema> {
  if (byteLength(body) > maxBytes) {
    throw new IPhoneBackupImportError("file_too_large", "iPhone backup import file is too large.");
  }
  const maybeWrapper = asObject(body);
  const candidate = maybeWrapper && "backup" in maybeWrapper ? maybeWrapper.backup : body;
  const parsed = backupPayloadSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new IPhoneBackupImportError("invalid_backup", "Expected an iPhone backup metadata JSON payload.");
  }
  if (!supportedSchemaVersions.has(parsed.data.schemaVersion)) {
    throw new IPhoneBackupImportError("unsupported_schema", "Unsupported iPhone backup schema version.");
  }
  return parsed.data;
}

function prepareCase(raw: unknown, seenIds: Set<string>): PreparedCase | null {
  const record = asObject(raw);
  if (!record) {
    return null;
  }
  const warningKeys = new Set<string>();
  const id = stringField(record, "id");
  const caseDate = requiredIsoDate(record, "date");
  const createdAt = requiredIsoDate(record, "createdAt");
  const updatedAt = requiredIsoDate(record, "updatedAt");
  const resolvedDirection = direction(stringField(record, "direction"));
  const resolvedStatus = status(stringField(record, "status"));
  const resolvedPriority = priority(stringField(record, "priority"));
  const patientIdentifier = stringField(record, "patientId");

  if (!patientIdentifier) {
    addWarning(warningKeys, "missing_patient_identifier");
  }

  if (!id || !caseDate || !createdAt || !updatedAt || !resolvedDirection || !resolvedStatus || !resolvedPriority) {
    addWarning(warningKeys, "invalid_records");
    return null;
  }

  if ((record.attachments && Array.isArray(record.attachments) && record.attachments.length > 0) ||
      (record.handoffProofAttachments && Array.isArray(record.handoffProofAttachments) && record.handoffProofAttachments.length > 0)) {
    addWarning(warningKeys, "attachments_present");
  }
  if (record.rxInstructionsRaw || record.chartingNotesRaw) {
    addWarning(warningKeys, "raw_ocr_present");
  }
  if (record.notes) {
    addWarning(warningKeys, "notes_present");
  }
  if (record.handoffBatchCode || record.handoffDeliveredAt || record.handoffDeliveredTo || record.handoffBoxCount || record.handoffNote) {
    addWarning(warningKeys, "handoff_present");
  }

  const envelope: CDLCaseSyncEnvelope = {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate,
      direction: resolvedDirection,
      status: resolvedStatus,
      providerName: stringField(record, "provider") ?? "",
      patientIdentifier: patientIdentifier ?? "",
      caseType: stringField(record, "caseType") ?? "",
      priority: resolvedPriority,
      labName: stringField(record, "labName") ?? "CDL",
      doctorCaseId: optionalString(record, "docCaseId"),
      product: optionalString(record, "product"),
      tooth: optionalString(record, "tooth"),
      shade: optionalString(record, "shade"),
      requestedReturnDate: optionalIsoDate(record, "requestedReturnDate"),
      sentToCdlAt: optionalIsoDate(record, "sentToCdlAt"),
      receivedFromCdlAt: optionalIsoDate(record, "receivedFromCdlAt"),
      completedAt: optionalIsoDate(record, "completedAt"),
      needsReview: booleanField(record, "needsReview", false)
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt,
      updatedAt,
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: sourceClient,
      updatedByUserId: null,
      conflict: null
    }
  };

  const validEnvelope = cdlCaseEnvelopeSchema.safeParse(envelope);
  if (!validEnvelope.success) {
    if (!patientIdentifier || validEnvelope.error.issues.some((issue) => issue.path.join(".").includes("patientIdentifier"))) {
      addWarning(warningKeys, "missing_patient_identifier");
    }
    addWarning(warningKeys, "invalid_records");
    return null;
  }

  const duplicate = seenIds.has(id);
  seenIds.add(id);
  return { envelope: validEnvelope.data, duplicate, warningKeys };
}

async function decisionFor(store: CaseStore, prepared: PreparedCase): Promise<ImportDecision> {
  if (prepared.duplicate) {
    return { kind: "skipped", warningKeys: new Set([...prepared.warningKeys, "duplicate_ids"]) };
  }

  const current = await store.getCase(prepared.envelope.sync.stableId);
  if (!current) {
    return { kind: "new", warningKeys: prepared.warningKeys, incoming: prepared.envelope };
  }

  const incomingUpdatedAt = Date.parse(prepared.envelope.sync.updatedAt);
  const currentUpdatedAt = Date.parse(current.sync.updatedAt);
  if (current.sync.deletedAt || incomingUpdatedAt < currentUpdatedAt) {
    return { kind: "conflict", warningKeys: new Set([...prepared.warningKeys, "newer_backend_record"]), current, incoming: prepared.envelope };
  }
  if (incomingUpdatedAt === currentUpdatedAt) {
    if (sameRecord(current.record, prepared.envelope.record)) {
      return { kind: "unchanged", warningKeys: prepared.warningKeys, current, incoming: prepared.envelope };
    }
    return { kind: "conflict", warningKeys: new Set([...prepared.warningKeys, "same_timestamp_conflict"]), current, incoming: prepared.envelope };
  }
  return { kind: "update", warningKeys: prepared.warningKeys, current, incoming: prepared.envelope };
}

async function decisionsFor(store: CaseStore, payload: z.infer<typeof backupPayloadSchema>, globalWarnings: Set<string>): Promise<ImportDecision[]> {
  if (payload.cdlCases.length === 0) {
    addWarning(globalWarnings, "no_cases");
  }
  const payloadRecord = payload as Record<string, unknown>;
  if (Array.isArray(payloadRecord.imageFilenames) && payloadRecord.imageFilenames.length > 0) {
    addWarning(globalWarnings, "attachments_present");
  }
  if (Array.isArray(payloadRecord.images) && payloadRecord.images.length > 0) {
    addWarning(globalWarnings, "attachments_present");
  }

  const seenIds = new Set<string>();
  const decisions: ImportDecision[] = [];
  for (const raw of payload.cdlCases) {
    const prepared = prepareCase(raw, seenIds);
    if (!prepared) {
      const record = asObject(raw);
      const warningKeys = new Set(["invalid_records"]);
      if (record && !stringField(record, "patientId")) {
        addWarning(warningKeys, "missing_patient_identifier");
      }
      decisions.push({ kind: "skipped", warningKeys });
      continue;
    }
    decisions.push(await decisionFor(store, prepared));
  }
  return decisions;
}

function summarize(schemaVersion: number, decisions: ImportDecision[], warningKeys: Set<string>, committed: boolean): IPhoneBackupImportSummary {
  const summary: IPhoneBackupImportSummary = {
    source: "iphone_backup",
    schemaVersion,
    recordsFound: decisions.length,
    newCases: 0,
    updates: 0,
    unchanged: 0,
    conflicts: 0,
    skipped: 0,
    warnings: [],
    committed
  };

  for (const decision of decisions) {
    if (decision.warningKeys) {
      for (const key of decision.warningKeys) {
        addWarning(warningKeys, key);
      }
    }
    if (decision.kind === "new") summary.newCases += 1;
    if (decision.kind === "update") summary.updates += 1;
    if (decision.kind === "unchanged") summary.unchanged += 1;
    if (decision.kind === "conflict") summary.conflicts += 1;
    if (decision.kind === "skipped") summary.skipped += 1;
  }
  summary.warnings = warningList(warningKeys);
  return summary;
}

export class IPhoneBackupImportService {
  constructor(
    private readonly store: CaseStore,
    private readonly maxBytes: number
  ) {}

  async dryRun(body: unknown): Promise<IPhoneBackupImportSummary> {
    const payload = payloadFromBody(body, this.maxBytes);
    const warnings = new Set<string>();
    const decisions = await decisionsFor(this.store, payload, warnings);
    return summarize(payload.schemaVersion, decisions, warnings, false);
  }

  async commit(body: unknown, actor: Actor): Promise<IPhoneBackupImportSummary> {
    const payload = payloadFromBody(body, this.maxBytes);
    const warnings = new Set<string>();
    const decisions = await decisionsFor(this.store, payload, warnings);

    for (const decision of decisions) {
      if (!decision.incoming || (decision.kind !== "new" && decision.kind !== "update")) {
        continue;
      }

      const timestamp = new Date().toISOString();
      if (decision.kind === "new") {
        const incoming: CDLCaseSyncEnvelope = {
          ...decision.incoming,
          sync: {
            ...decision.incoming.sync,
            syncVersion: 1,
            baseSyncVersion: 0,
            updatedByUserId: actor.id,
            conflict: null
          }
        };
        const saved = await this.store.saveCase(incoming);
        if (saved) {
          await this.store.addAuditEvent(auditEvent(actor, saved.sync.stableId, changedRecordFields(null, saved.record), timestamp));
        } else {
          addWarning(warnings, "same_timestamp_conflict");
        }
      }

      if (decision.kind === "update" && decision.current) {
        const changedFields = changedRecordFields(decision.current.record, decision.incoming.record);
        const incoming: CDLCaseSyncEnvelope = {
          ...decision.incoming,
          sync: {
            ...decision.incoming.sync,
            syncVersion: decision.current.sync.syncVersion + 1,
            baseSyncVersion: decision.current.sync.syncVersion,
            createdAt: decision.current.sync.createdAt,
            deletedAt: decision.current.sync.deletedAt,
            updatedByUserId: actor.id,
            conflict: null
          }
        };
        const saved = await this.store.saveCase(incoming, { expectedSyncVersion: decision.current.sync.syncVersion });
        if (saved) {
          await this.store.addAuditEvent(auditEvent(actor, saved.sync.stableId, changedFields, timestamp));
        } else {
          addWarning(warnings, "newer_backend_record");
        }
      }
    }

    return summarize(payload.schemaVersion, decisions, warnings, true);
  }
}
