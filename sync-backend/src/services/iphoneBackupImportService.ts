import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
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
  sourceType: "metadata_json" | "ccmbackup_package";
  schemaVersion: number;
  recordsFound: number;
  newCases: number;
  updates: number;
  unchanged: number;
  conflicts: number;
  skipped: number;
  skippedBreakdown: {
    duplicates: number;
    invalid: number;
    missingPatientIdentifier: number;
    backendNewerOrArchived: number;
    sameTimestampConflict: number;
  };
  warnings: string[];
  committed: boolean;
}

export interface IPhoneBackupImportUploadFile {
  filename: string;
  mimetype?: string;
  buffer: Buffer;
}

interface ImportInput {
  payload: z.infer<typeof backupPayloadSchema>;
  sourceType: IPhoneBackupImportSummary["sourceType"];
  warningKeys: Set<string>;
}

interface PreparedCase {
  envelope: CDLCaseSyncEnvelope;
  omittedFields: PreservedField[];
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

// v6 adds device-only `settings` and `history` blocks (iPhone IP-05a). The web import never reads or keeps them.
const supportedSchemaVersions = new Set([1, 2, 3, 4, 5, 6]);
const sourceClient = "web-import";
const preservedFields = ["digitalCase", "deliveryMode", "shipDate", "estimatedArrivalAtCdl", "nextWalkoverDate"] as const;
type PreservedField = typeof preservedFields[number];
const previewSigningKey = randomBytes(32);
const previewTtlMs = 10 * 60 * 1000;

function previewSignature(input: ImportInput, actor: Actor, expiresAt: number): Buffer {
  return createHmac("sha256", previewSigningKey)
    .update(JSON.stringify(
      [expiresAt, actor.authMode, actor.id, input.sourceType, [...input.warningKeys], input.payload],
      (_key, value: unknown) => {
        const object = asObject(value);
        return object ? Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]])) : value;
      }
    ))
    .digest();
}

function verifyPreviewToken(input: ImportInput, actor: Actor, token: string | undefined): void {
  const parsed = /^(\d{1,15})\.([0-9a-f]{64})$/.exec(token ?? "");
  if (parsed) {
    const expiresAt = Number(parsed[1]);
    if (expiresAt > Date.now() &&
        timingSafeEqual(Buffer.from(parsed[2], "hex"), previewSignature(input, actor, expiresAt))) {
      return;
    }
  }
  throw new IPhoneBackupImportError("invalid_import_preview", "Run a new preview before importing.");
}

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

function optionalBoolean(record: Record<string, unknown>, field: string): boolean | null {
  return typeof record[field] === "boolean" ? Boolean(record[field]) : null;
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

function optionalStringArray(record: Record<string, unknown>, field: string): string[] | null {
  const value = record[field];
  if (!Array.isArray(value)) {
    return null;
  }
  const strings = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  return strings.length ? strings : null;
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
  if (normalized === "partial-return" || normalized === "partial return" || normalized === "partialreturn") {
    return "partial-return";
  }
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
    "digitalCase",
    "deliveryMode",
    "product",
    "tooth",
    "shade",
    "shipDate",
    "estimatedArrivalAtCdl",
    "requestedReturnDate",
    "nextWalkoverDate",
    "sentToCdlAt",
    "receivedFromCdlAt",
    "completedAt",
    "cdlLastStatusRequestSentAt",
    "cdlFollowUpResponseSummary",
    "cdlPromisedReturnDate",
    "cdlFollowUpAfterDate",
    "cdlFollowUpRecordedAt",
    "cdlPartialReturnRecords",
    "needsReview"
  ];
}

function sameRecordField(current: CDLCaseRecord, incoming: CDLCaseRecord, field: keyof CDLCaseRecord): boolean {
  if (field === "cdlPartialReturnRecords") {
    return JSON.stringify(current[field] ?? null) === JSON.stringify(incoming[field] ?? null);
  }
  return current[field] === incoming[field];
}

function changedRecordFields(current: CDLCaseRecord | null, incoming: CDLCaseRecord): string[] {
  if (!current) {
    return recordFieldNames();
  }
  return recordFieldNames().filter((field) => !sameRecordField(current, incoming, field));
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

function parsePayload(value: unknown): z.infer<typeof backupPayloadSchema> {
  const parsed = backupPayloadSchema.safeParse(value);
  if (!parsed.success) {
    throw new IPhoneBackupImportError("invalid_backup", "Expected an iPhone backup metadata JSON payload.");
  }
  if (!supportedSchemaVersions.has(parsed.data.schemaVersion)) {
    throw new IPhoneBackupImportError("unsupported_schema", "Unsupported iPhone backup schema version.");
  }
  // Keep only what the import uses. Device-only blocks (settings with recipient emails, audit
  // history with change details) and any other unknown keys are dropped here, before any use.
  const { schemaVersion, exportedAt, cdlCases } = parsed.data;
  return { schemaVersion, exportedAt, cdlCases };
}

function importInputFromBody(body: unknown, maxBytes: number): ImportInput {
  if (byteLength(body) > maxBytes) {
    throw new IPhoneBackupImportError("file_too_large", "iPhone backup import file is too large.");
  }
  const maybeWrapper = asObject(body);
  const candidate = maybeWrapper && "backup" in maybeWrapper ? maybeWrapper.backup : body;
  return {
    payload: parsePayload(candidate),
    sourceType: "metadata_json",
    warningKeys: new Set()
  };
}

function normalizedUploadPath(filename: string): string {
  return filename.replace(/\\/g, "/").trim();
}

function isUnsafeUploadPath(filename: string): boolean {
  const normalized = normalizedUploadPath(filename);
  if (!normalized || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    return true;
  }
  return normalized.split("/").some((segment) => segment === ".." || segment === "");
}

function parseJsonBuffer(buffer: Buffer): unknown {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new IPhoneBackupImportError("invalid_backup", "Expected an iPhone backup metadata JSON payload.");
  }
}

function isMetadataFilename(filename: string): boolean {
  const segments = filename.split("/");
  return segments[segments.length - 1]?.toLowerCase() === "metadata.json";
}

function isRootMetadataPath(filename: string): boolean {
  const segments = filename.split("/");
  if (segments.length === 1) {
    return segments[0]?.toLowerCase() === "metadata.json";
  }
  return segments.length === 2 && segments[0]?.toLowerCase().endsWith(".ccmbackup") && segments[1]?.toLowerCase() === "metadata.json";
}

function importInputFromFiles(files: IPhoneBackupImportUploadFile[], maxBytes: number): ImportInput {
  if (files.length === 0) {
    throw new IPhoneBackupImportError("invalid_backup", "Expected an iPhone backup metadata JSON payload.");
  }

  let totalBytes = 0;
  const safeFiles = files.map((file) => {
    const filename = normalizedUploadPath(file.filename);
    if (isUnsafeUploadPath(filename)) {
      throw new IPhoneBackupImportError("invalid_archive_path", "Backup package contains unsupported file paths.");
    }
    totalBytes += file.buffer.byteLength;
    return { ...file, filename };
  });

  if (totalBytes > maxBytes) {
    throw new IPhoneBackupImportError("file_too_large", "iPhone backup import file is too large.");
  }

  const metadataLikeFiles = safeFiles.filter((file) => isMetadataFilename(file.filename));
  const metadataFiles = metadataLikeFiles.filter((file) => isRootMetadataPath(file.filename));

  const packageLike =
    safeFiles.length > 1 ||
    safeFiles.some((file) => file.filename.toLowerCase().includes(".ccmbackup/")) ||
    safeFiles.some((file) => file.filename.toLowerCase().endsWith(".ccmbackup"));

  if (metadataLikeFiles.length > 1) {
    throw new IPhoneBackupImportError("ambiguous_metadata", "Backup package contains multiple metadata.json files.");
  }

  if (metadataLikeFiles.length === 1 && metadataFiles.length === 0) {
    throw new IPhoneBackupImportError("invalid_archive_path", "Backup package contains unsupported file paths.");
  }

  if (metadataFiles.length === 1) {
    const metadataFile = metadataFiles[0];
    if (metadataFile.buffer.byteLength > maxBytes) {
      throw new IPhoneBackupImportError("file_too_large", "iPhone backup metadata is too large.");
    }
    const warningKeys = new Set<string>();
    if (safeFiles.some((file) => file.filename.toLowerCase().includes("/images/"))) {
      addWarning(warningKeys, "attachments_present");
    }
    return {
      payload: parsePayload(parseJsonBuffer(metadataFile.buffer)),
      sourceType: packageLike ? "ccmbackup_package" : "metadata_json",
      warningKeys
    };
  }

  if (safeFiles.length === 1 && safeFiles[0].filename.toLowerCase().endsWith(".json")) {
    return {
      payload: parsePayload(parseJsonBuffer(safeFiles[0].buffer)),
      sourceType: "metadata_json",
      warningKeys: new Set()
    };
  }

  if (packageLike) {
    throw new IPhoneBackupImportError("missing_metadata", "No metadata.json was found in this .ccmbackup file.");
  }

  throw new IPhoneBackupImportError("unsupported_archive", "This backup format is not supported yet.");
}

function prepareCase(raw: unknown, seenIds: Set<string>): PreparedCase | null {
  const record = asObject(raw);
  if (!record) {
    return null;
  }
  const warningKeys = new Set<string>();
  const id = stringField(record, "id")?.toLowerCase();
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
      digitalCase: optionalBoolean(record, "digitalCase"),
      deliveryMode: optionalString(record, "deliveryMode"),
      product: optionalString(record, "product"),
      tooth: optionalString(record, "tooth"),
      shade: optionalString(record, "shade"),
      shipDate: optionalIsoDate(record, "shipDate"),
      estimatedArrivalAtCdl: optionalIsoDate(record, "estimatedArrivalAtCdl"),
      requestedReturnDate: optionalIsoDate(record, "requestedReturnDate"),
      nextWalkoverDate: optionalIsoDate(record, "nextWalkoverDate"),
      sentToCdlAt: optionalIsoDate(record, "sentToCdlAt"),
      receivedFromCdlAt: optionalIsoDate(record, "receivedFromCdlAt"),
      completedAt: optionalIsoDate(record, "completedAt"),
      cdlLastStatusRequestSentAt: optionalIsoDate(record, "cdlLastStatusRequestSentAt"),
      cdlFollowUpResponseSummary: optionalString(record, "cdlFollowUpResponseSummary"),
      cdlPromisedReturnDate: optionalIsoDate(record, "cdlPromisedReturnDate"),
      cdlFollowUpAfterDate: optionalIsoDate(record, "cdlFollowUpAfterDate"),
      cdlFollowUpRecordedAt: optionalIsoDate(record, "cdlFollowUpRecordedAt"),
      cdlPartialReturnRecords: optionalStringArray(record, "cdlPartialReturnRecords"),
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
  const omittedFields = preservedFields.filter((field) => !Object.hasOwn(record, field));
  return { envelope: validEnvelope.data, omittedFields, duplicate, warningKeys };
}

function preserveField<Field extends PreservedField>(incoming: CDLCaseRecord, current: CDLCaseRecord, field: Field): void {
  incoming[field] = current[field];
}

async function decisionFor(
  store: CaseStore,
  prepared: PreparedCase,
  prefetchedById?: ReadonlyMap<string, CDLCaseSyncEnvelope>
): Promise<ImportDecision> {
  if (prepared.duplicate) {
    return { kind: "skipped", warningKeys: new Set([...prepared.warningKeys, "duplicate_ids"]) };
  }

  const current = prefetchedById !== undefined
    ? (prefetchedById.get(prepared.envelope.sync.stableId) ?? null)
    : await store.getCase(prepared.envelope.sync.stableId);
  if (!current) {
    return { kind: "new", warningKeys: prepared.warningKeys, incoming: prepared.envelope };
  }

  for (const field of prepared.omittedFields) {
    preserveField(prepared.envelope.record, current.record, field);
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
  const preparedEntries: ({ kind: "prepared"; prepared: PreparedCase } | { kind: "invalid"; warningKeys: Set<string> })[] = [];
  const lookupIds: string[] = [];
  for (const raw of payload.cdlCases) {
    const prepared = prepareCase(raw, seenIds);
    if (!prepared) {
      const record = asObject(raw);
      const warningKeys = new Set(["invalid_records"]);
      if (record && !stringField(record, "patientId")) {
        addWarning(warningKeys, "missing_patient_identifier");
      }
      preparedEntries.push({ kind: "invalid", warningKeys });
      continue;
    }
    if (!prepared.duplicate) {
      lookupIds.push(prepared.envelope.sync.stableId);
    }
    preparedEntries.push({ kind: "prepared", prepared });
  }

  const prefetchedById = store.getCasesByIds && lookupIds.length > 0
    ? await store.getCasesByIds(lookupIds)
    : undefined;

  const decisions: ImportDecision[] = [];
  for (const entry of preparedEntries) {
    if (entry.kind === "invalid") {
      decisions.push({ kind: "skipped", warningKeys: entry.warningKeys });
      continue;
    }
    decisions.push(await decisionFor(store, entry.prepared, prefetchedById));
  }
  return decisions;
}

function summarize(
  sourceType: IPhoneBackupImportSummary["sourceType"],
  schemaVersion: number,
  decisions: ImportDecision[],
  warningKeys: Set<string>,
  committed: boolean
): IPhoneBackupImportSummary {
  const summary: IPhoneBackupImportSummary = {
    source: "iphone_backup",
    sourceType,
    schemaVersion,
    recordsFound: decisions.length,
    newCases: 0,
    updates: 0,
    unchanged: 0,
    conflicts: 0,
    skipped: 0,
    skippedBreakdown: {
      duplicates: 0,
      invalid: 0,
      missingPatientIdentifier: 0,
      backendNewerOrArchived: 0,
      sameTimestampConflict: 0
    },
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
    if (decision.warningKeys?.has("duplicate_ids")) summary.skippedBreakdown.duplicates += 1;
    if (decision.warningKeys?.has("invalid_records")) summary.skippedBreakdown.invalid += 1;
    if (decision.warningKeys?.has("missing_patient_identifier")) summary.skippedBreakdown.missingPatientIdentifier += 1;
    if (decision.warningKeys?.has("newer_backend_record")) summary.skippedBreakdown.backendNewerOrArchived += 1;
    if (decision.warningKeys?.has("same_timestamp_conflict")) summary.skippedBreakdown.sameTimestampConflict += 1;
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
    return this.dryRunInput(importInputFromBody(body, this.maxBytes));
  }

  async dryRunFiles(files: IPhoneBackupImportUploadFile[]): Promise<IPhoneBackupImportSummary> {
    return this.dryRunInput(importInputFromFiles(files, this.maxBytes));
  }

  async commit(body: unknown, actor: Actor): Promise<IPhoneBackupImportSummary> {
    return this.commitInput(importInputFromBody(body, this.maxBytes), actor);
  }

  async commitFiles(files: IPhoneBackupImportUploadFile[], actor: Actor): Promise<IPhoneBackupImportSummary> {
    return this.commitInput(importInputFromFiles(files, this.maxBytes), actor);
  }

  async previewUpload(body: unknown, files: IPhoneBackupImportUploadFile[] | null, actor: Actor) {
    const input = this.uploadInput(body, files);
    const summary = await this.dryRunInput(input);
    const expiresAt = Date.now() + previewTtlMs;
    const signature = previewSignature(input, actor, expiresAt).toString("hex");
    return { ...summary, previewToken: `${expiresAt}.${signature}` };
  }

  async commitPreviewedUpload(
    body: unknown,
    files: IPhoneBackupImportUploadFile[] | null,
    actor: Actor,
    previewToken: string | undefined
  ): Promise<IPhoneBackupImportSummary> {
    const input = this.uploadInput(body, files);
    verifyPreviewToken(input, actor, previewToken);
    return this.commitInput(input, actor);
  }

  private uploadInput(body: unknown, files: IPhoneBackupImportUploadFile[] | null): ImportInput {
    return files ? importInputFromFiles(files, this.maxBytes) : importInputFromBody(body, this.maxBytes);
  }

  private async dryRunInput(input: ImportInput): Promise<IPhoneBackupImportSummary> {
    const { payload, sourceType } = input;
    const warnings = new Set(input.warningKeys);
    const decisions = await decisionsFor(this.store, payload, warnings);
    return summarize(sourceType, payload.schemaVersion, decisions, warnings, false);
  }

  private async commitInput(input: ImportInput, actor: Actor): Promise<IPhoneBackupImportSummary> {
    const { payload, sourceType } = input;
    const warnings = new Set(input.warningKeys);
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

    return summarize(sourceType, payload.schemaVersion, decisions, warnings, true);
  }
}
