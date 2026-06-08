import type { LabWorkLogStore } from "../db/types";
import type { LabWorkLogEnvelope } from "../validation/labWorkLog";
import { labWorkLogEnvelopeSchema } from "../validation/labWorkLog";
import { z } from "zod";

export class LabWorkLogImportPlannerError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export interface LabWorkLogImportDryRunSummary {
  source: "lab_work_log_import";
  sourceType: "projected_lab_work_logs";
  contractVersion: 1;
  recordsFound: number;
  accepted: number;
  newRows: number;
  updates: number;
  unchanged: number;
  conflicts: number;
  conflictBreakdown: {
    backendNewerOrArchived: number;
    sameTimestampConflict: number;
  };
  excludedFields: number;
  rejectionReasons: {
    duplicateStableId: number;
    invalidEnvelope: number;
    stableIdMismatch: number;
    excludedFieldPresent: number;
    backendNewerOrArchived: number;
    sameTimestampConflict: number;
  };
  skipped: number;
  skippedBreakdown: {
    duplicates: number;
    invalidEnvelope: number;
    stableIdMismatch: number;
    excludedFields: number;
  };
  warnings: string[];
  committed: false;
}

type LabWorkLogLookup = Pick<LabWorkLogStore, "getLabWorkLog">;

type Decision =
  | { kind: "new" }
  | { kind: "update" }
  | { kind: "unchanged" }
  | { kind: "conflict"; reason: "backend_newer_or_archived" | "same_timestamp_conflict" }
  | { kind: "skipped"; reason: SkippedReason };

type DecisionReason =
  | "backend_newer_or_archived"
  | "duplicate_stable_id"
  | "excluded_field_present"
  | "invalid_envelope"
  | "same_timestamp_conflict"
  | "stable_id_mismatch";

type SkippedReason = "duplicate_stable_id" | "excluded_field_present" | "invalid_envelope" | "stable_id_mismatch";

const labWorkLogImportPayloadSchema = z
  .object({
    labWorkLogs: z.array(z.unknown()).max(100)
  })
  .strict();

const excludedFieldNames = new Set([
  "instructionNote",
  "cardPhotoRelativePath",
  "patientRecordID",
  "patientRecordId",
  "rawScanText",
  "ocrText",
  "ocrOutput",
  "imageBase64",
  "image",
  "images",
  "imageFilenames",
  "imagePayload",
  "fullBackupPayload",
  "fullBackupJson",
  "backup",
  "backupJson",
  "backupPackageJson",
  "metadataJson",
  "customTaskSettings",
  "customTaskSettingsJson",
  "pauseIntervalRecords",
  "taskStepTimingRecords",
  "rawPauseIntervals",
  "rawTaskStepTimings"
]);

const warningText: Record<DecisionReason, string> = {
  backend_newer_or_archived: "Some lab work log rows were skipped because the backend row is newer or already archived.",
  duplicate_stable_id: "Duplicate lab work log rows were skipped.",
  excluded_field_present: "Some lab work log rows contained excluded fields and were not imported.",
  invalid_envelope: "Some lab work log rows were rejected because required projection fields were missing or invalid.",
  same_timestamp_conflict: "Some lab work log rows matched backend timestamps but contained different projected values.",
  stable_id_mismatch: "Some lab work log rows were rejected because record and sync stable IDs did not match."
};

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function hasExcludedFields(value: unknown): boolean {
  const row = asObject(value);
  if (!row) {
    return false;
  }
  const record = asObject(row.record);
  const sync = asObject(row.sync);
  return [row, record, sync].some((candidate) => {
    if (!candidate) return false;
    return Object.keys(candidate).some((key) => excludedFieldNames.has(key));
  });
}

function invalidReason(error: z.ZodError): SkippedReason {
  if (error.issues.some((issue) => issue.path.join(".") === "sync.stableId" && issue.message === "sync.stableId must match record.id.")) {
    return "stable_id_mismatch";
  }
  return "invalid_envelope";
}

function sameProjectedRecord(current: LabWorkLogEnvelope, incoming: LabWorkLogEnvelope): boolean {
  return JSON.stringify(current.record) === JSON.stringify(incoming.record);
}

async function decisionFor(store: LabWorkLogLookup, incoming: LabWorkLogEnvelope): Promise<Decision> {
  const current = await store.getLabWorkLog(incoming.sync.stableId);
  if (!current) {
    return { kind: "new" };
  }
  if (sameProjectedRecord(current, incoming)) {
    return { kind: "unchanged" };
  }
  if (current.sync.deletedAt) {
    return { kind: "conflict", reason: "backend_newer_or_archived" };
  }

  const incomingUpdatedAt = Date.parse(incoming.sync.updatedAt);
  const currentUpdatedAt = Date.parse(current.sync.updatedAt);
  if (incoming.sync.baseSyncVersion !== null && incoming.sync.baseSyncVersion < current.sync.syncVersion) {
    return { kind: "conflict", reason: "backend_newer_or_archived" };
  }
  if (incomingUpdatedAt < currentUpdatedAt) {
    return { kind: "conflict", reason: "backend_newer_or_archived" };
  }
  if (incomingUpdatedAt === currentUpdatedAt) {
    return { kind: "conflict", reason: "same_timestamp_conflict" };
  }
  return { kind: "update" };
}

function warningList(keys: Set<DecisionReason>): string[] {
  return [...keys].map((key) => warningText[key]).sort();
}

function summarize(recordsFound: number, decisions: Decision[]): LabWorkLogImportDryRunSummary {
  const warnings = new Set<DecisionReason>();
  const summary: LabWorkLogImportDryRunSummary = {
    source: "lab_work_log_import",
    sourceType: "projected_lab_work_logs",
    contractVersion: 1,
    recordsFound,
    accepted: 0,
    newRows: 0,
    updates: 0,
    unchanged: 0,
    conflicts: 0,
    conflictBreakdown: {
      backendNewerOrArchived: 0,
      sameTimestampConflict: 0
    },
    excludedFields: 0,
    rejectionReasons: {
      duplicateStableId: 0,
      invalidEnvelope: 0,
      stableIdMismatch: 0,
      excludedFieldPresent: 0,
      backendNewerOrArchived: 0,
      sameTimestampConflict: 0
    },
    skipped: 0,
    skippedBreakdown: {
      duplicates: 0,
      invalidEnvelope: 0,
      stableIdMismatch: 0,
      excludedFields: 0
    },
    warnings: [],
    committed: false
  };

  for (const decision of decisions) {
    if (decision.kind === "new") summary.newRows += 1;
    if (decision.kind === "update") summary.updates += 1;
    if (decision.kind === "unchanged") summary.unchanged += 1;
    if (decision.kind === "conflict") {
      summary.conflicts += 1;
      warnings.add(decision.reason);
      if (decision.reason === "backend_newer_or_archived") summary.conflictBreakdown.backendNewerOrArchived += 1;
      if (decision.reason === "same_timestamp_conflict") summary.conflictBreakdown.sameTimestampConflict += 1;
      if (decision.reason === "backend_newer_or_archived") summary.rejectionReasons.backendNewerOrArchived += 1;
      if (decision.reason === "same_timestamp_conflict") summary.rejectionReasons.sameTimestampConflict += 1;
    }
    if (decision.kind === "skipped") {
      summary.skipped += 1;
      warnings.add(decision.reason);
      if (decision.reason === "duplicate_stable_id") summary.skippedBreakdown.duplicates += 1;
      if (decision.reason === "invalid_envelope") summary.skippedBreakdown.invalidEnvelope += 1;
      if (decision.reason === "stable_id_mismatch") summary.skippedBreakdown.stableIdMismatch += 1;
      if (decision.reason === "excluded_field_present") summary.skippedBreakdown.excludedFields += 1;
      if (decision.reason === "duplicate_stable_id") summary.rejectionReasons.duplicateStableId += 1;
      if (decision.reason === "invalid_envelope") summary.rejectionReasons.invalidEnvelope += 1;
      if (decision.reason === "stable_id_mismatch") summary.rejectionReasons.stableIdMismatch += 1;
      if (decision.reason === "excluded_field_present") summary.rejectionReasons.excludedFieldPresent += 1;
    }
  }

  summary.excludedFields = summary.skippedBreakdown.excludedFields;
  summary.accepted = summary.newRows + summary.updates + summary.unchanged;
  summary.warnings = warningList(warnings);
  return summary;
}

export class LabWorkLogImportPlanner {
  constructor(private readonly store: LabWorkLogLookup) {}

  async dryRun(body: unknown): Promise<LabWorkLogImportDryRunSummary> {
    const parsed = labWorkLogImportPayloadSchema.safeParse(body);
    if (!parsed.success) {
      const oversizedBatch = parsed.error.issues.some((issue) => issue.path.join(".") === "labWorkLogs" && issue.code === "too_big");
      throw new LabWorkLogImportPlannerError(
        oversizedBatch ? "oversized_batch" : "invalid_payload",
        "Expected projected lab work log import payload."
      );
    }

    const seen = new Set<string>();
    const decisions: Decision[] = [];
    for (const row of parsed.data.labWorkLogs) {
      if (hasExcludedFields(row)) {
        decisions.push({ kind: "skipped", reason: "excluded_field_present" });
        continue;
      }

      const parsedEnvelope = labWorkLogEnvelopeSchema.safeParse(row);
      if (!parsedEnvelope.success) {
        decisions.push({ kind: "skipped", reason: invalidReason(parsedEnvelope.error) });
        continue;
      }

      const stableId = parsedEnvelope.data.sync.stableId;
      if (seen.has(stableId)) {
        decisions.push({ kind: "skipped", reason: "duplicate_stable_id" });
        continue;
      }
      seen.add(stableId);
      decisions.push(await decisionFor(this.store, parsedEnvelope.data));
    }

    return summarize(parsed.data.labWorkLogs.length, decisions);
  }
}
