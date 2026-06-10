import { randomUUID } from "node:crypto";
import type { LabWorkLogStore } from "../db/types";
import type { Actor, AuditEvent } from "../types";
import type { LabWorkLogEnvelope } from "../validation/labWorkLog";
import { labWorkLogEnvelopeSchema } from "../validation/labWorkLog";
import { z } from "zod";

export class LabWorkLogImportError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export interface LabWorkLogImportCommitSummary {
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
  committed: true;
}

// ─── Internal decision types ─────────────────────────────────────────────────

type CommitDecision =
  | { kind: "new"; envelope: LabWorkLogEnvelope }
  | { kind: "update"; envelope: LabWorkLogEnvelope; currentSyncVersion: number }
  | { kind: "unchanged" }
  | { kind: "conflict"; reason: "backend_newer_or_archived" | "same_timestamp_conflict" }
  | { kind: "skipped"; reason: SkippedReason };

type WarningReason =
  | "backend_newer_or_archived"
  | "duplicate_stable_id"
  | "excluded_field_present"
  | "invalid_envelope"
  | "same_timestamp_conflict"
  | "stable_id_mismatch";

type SkippedReason = "duplicate_stable_id" | "excluded_field_present" | "invalid_envelope" | "stable_id_mismatch";

// ─── Excluded-field guard ────────────────────────────────────────────────────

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

// ─── Payload schema ──────────────────────────────────────────────────────────

const labWorkLogImportPayloadSchema = z
  .object({
    labWorkLogs: z.array(z.unknown()).max(100)
  })
  .strict();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function hasExcludedFields(value: unknown): boolean {
  const row = asObject(value);
  if (!row) return false;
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

const warningText: Record<WarningReason, string> = {
  backend_newer_or_archived: "Some lab work log rows were skipped because the backend row is newer or already archived.",
  duplicate_stable_id: "Duplicate lab work log rows were skipped.",
  excluded_field_present: "Some lab work log rows contained excluded fields and were not imported.",
  invalid_envelope: "Some lab work log rows were rejected because required projection fields were missing or invalid.",
  same_timestamp_conflict: "Some lab work log rows matched backend timestamps but contained different projected values.",
  stable_id_mismatch: "Some lab work log rows were rejected because record and sync stable IDs did not match."
};

function warningList(keys: Set<WarningReason>): string[] {
  return [...keys].map((key) => warningText[key]).sort();
}

// Changed-field names for audit (safe field names only, not raw values)
const projectedFieldNames: (keyof LabWorkLogEnvelope["record"])[] = [
  "status",
  "taskTypeKeys",
  "primaryTaskTypeKey",
  "workUnitCount",
  "batchWorkCount",
  "receivedAt",
  "dueAt",
  "startedAt",
  "pausedAt",
  "completedAt",
  "pausedDurationSeconds",
  "pauseIntervals",
  "activeTaskStepKey",
  "activeTaskStepStartedAt",
  "autoResumeAt",
  "taskStepTimings",
  "linkedCDLCaseNumber",
  "createdByTech",
  "completedByTech",
  "updatedAt",
  "isArchived"
];

function changedFieldNames(current: LabWorkLogEnvelope, incoming: LabWorkLogEnvelope): string[] {
  return projectedFieldNames.filter(
    (field) => JSON.stringify(current.record[field]) !== JSON.stringify(incoming.record[field])
  );
}

// ─── Decision phase ──────────────────────────────────────────────────────────

async function decisionFor(store: LabWorkLogStore, incoming: LabWorkLogEnvelope): Promise<CommitDecision> {
  const current = await store.getLabWorkLog(incoming.sync.stableId);
  if (!current) {
    return { kind: "new", envelope: incoming };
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
  return { kind: "update", envelope: incoming, currentSyncVersion: current.sync.syncVersion };
}

// ─── Summary builder ─────────────────────────────────────────────────────────

function summarize(recordsFound: number, decisions: CommitDecision[]): Omit<LabWorkLogImportCommitSummary, "committed"> {
  const warnings = new Set<WarningReason>();
  const summary = {
    source: "lab_work_log_import" as const,
    sourceType: "projected_lab_work_logs" as const,
    contractVersion: 1 as const,
    recordsFound,
    accepted: 0,
    newRows: 0,
    updates: 0,
    unchanged: 0,
    conflicts: 0,
    conflictBreakdown: { backendNewerOrArchived: 0, sameTimestampConflict: 0 },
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
    skippedBreakdown: { duplicates: 0, invalidEnvelope: 0, stableIdMismatch: 0, excludedFields: 0 },
    warnings: [] as string[]
  };

  for (const decision of decisions) {
    if (decision.kind === "new") summary.newRows += 1;
    if (decision.kind === "update") summary.updates += 1;
    if (decision.kind === "unchanged") summary.unchanged += 1;
    if (decision.kind === "conflict") {
      summary.conflicts += 1;
      warnings.add(decision.reason);
      if (decision.reason === "backend_newer_or_archived") {
        summary.conflictBreakdown.backendNewerOrArchived += 1;
        summary.rejectionReasons.backendNewerOrArchived += 1;
      }
      if (decision.reason === "same_timestamp_conflict") {
        summary.conflictBreakdown.sameTimestampConflict += 1;
        summary.rejectionReasons.sameTimestampConflict += 1;
      }
    }
    if (decision.kind === "skipped") {
      summary.skipped += 1;
      warnings.add(decision.reason);
      if (decision.reason === "duplicate_stable_id") {
        summary.skippedBreakdown.duplicates += 1;
        summary.rejectionReasons.duplicateStableId += 1;
      }
      if (decision.reason === "invalid_envelope") {
        summary.skippedBreakdown.invalidEnvelope += 1;
        summary.rejectionReasons.invalidEnvelope += 1;
      }
      if (decision.reason === "stable_id_mismatch") {
        summary.skippedBreakdown.stableIdMismatch += 1;
        summary.rejectionReasons.stableIdMismatch += 1;
      }
      if (decision.reason === "excluded_field_present") {
        summary.skippedBreakdown.excludedFields += 1;
        summary.rejectionReasons.excludedFieldPresent += 1;
      }
    }
  }

  summary.excludedFields = summary.skippedBreakdown.excludedFields;
  summary.accepted = summary.newRows + summary.updates + summary.unchanged;
  summary.warnings = warningList(warnings);
  return summary;
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class LabWorkLogImportService {
  constructor(private readonly store: LabWorkLogStore) {}

  async commit(body: unknown, actor: Actor, sourceClient = "lab-import"): Promise<LabWorkLogImportCommitSummary> {
    const parsed = labWorkLogImportPayloadSchema.safeParse(body);
    if (!parsed.success) {
      const oversizedBatch = parsed.error.issues.some((issue) => issue.path.join(".") === "labWorkLogs" && issue.code === "too_big");
      throw new LabWorkLogImportError(
        oversizedBatch ? "oversized_batch" : "invalid_payload",
        "Expected projected lab work log import payload."
      );
    }

    // Phase 1: classify all rows (no writes yet)
    const seen = new Set<string>();
    const decisions: CommitDecision[] = [];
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

    // Phase 2: write accepted rows and emit audit events
    const now = new Date().toISOString();
    for (const decision of decisions) {
      if (decision.kind === "new") {
        // Assign backend ordering timestamps for cursor safety
        const envelope: LabWorkLogEnvelope = {
          ...decision.envelope,
          sync: {
            ...decision.envelope.sync,
            lastSyncedAt: now,
            syncVersion: decision.envelope.sync.syncVersion
          }
        };
        await this.store.saveLabWorkLog(envelope, { allowIdempotentUpsert: true });
        await this.store.addAuditEvent({
          id: randomUUID(),
          actorId: actor.id,
          role: actor.role,
          action: "lab_work_log_import",
          recordId: envelope.sync.stableId,
          sourceClient,
          timestamp: now,
          changedFields: projectedFieldNames.slice()
        });
      } else if (decision.kind === "update") {
        // Fetch current for changed-field diffing (audit only — no raw values)
        const current = await this.store.getLabWorkLog(decision.envelope.sync.stableId);
        const envelope: LabWorkLogEnvelope = {
          ...decision.envelope,
          sync: {
            ...decision.envelope.sync,
            lastSyncedAt: now,
            syncVersion: decision.envelope.sync.syncVersion
          }
        };
        const saved = await this.store.saveLabWorkLog(envelope, { expectedSyncVersion: decision.currentSyncVersion });
        if (saved) {
          const changed = current ? changedFieldNames(current, envelope) : projectedFieldNames.slice();
          await this.store.addAuditEvent({
            id: randomUUID(),
            actorId: actor.id,
            role: actor.role,
            action: "lab_work_log_import",
            recordId: envelope.sync.stableId,
            sourceClient,
            timestamp: now,
            changedFields: changed
          });
        }
      }
      // unchanged, conflict, skipped: no writes, no audit
    }

    return { ...summarize(parsed.data.labWorkLogs.length, decisions), committed: true };
  }
}
