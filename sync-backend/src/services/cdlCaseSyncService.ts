import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { CaseStore } from "../db/types";
import type { Actor, AuditEvent, CDLCaseRecord, CDLCaseSyncEnvelope, IPhoneDashboardSnapshot, StoredIPhoneDashboardSnapshot } from "../types";
import { cdlCaseEnvelopeSchema } from "../validation/cdlCase";
import { CDLCaseService, SyncConflictError } from "./cdlCaseService";

const metadataRecordId = "00000000-0000-0000-0000-000000000000";
const sourceClient = "iphone-sync";

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
});

const clientIdSchema = z.string().trim().min(1).max(160);

const pullRequestSchema = z
  .object({
    clientId: clientIdSchema,
    sinceCursor: z.string().trim().min(1).nullable().optional(),
    limit: z.number().int().min(1).optional(),
    stableIds: z.array(z.string().guid()).min(1).max(100).optional()
  })
  .strict();

const pushRequestSchema = z
  .object({
    clientId: clientIdSchema,
    baseCursor: z.string().trim().min(1).nullable().optional(),
    changes: z.array(z.unknown())
  })
  .strict();

const pushChangeBaseSchema = z
  .object({
    stableId: z.string().guid(),
    baseSyncVersion: z.number().int().min(0),
    clientUpdatedAt: isoDateTime,
    operation: z.enum(["upsert", "archive"])
  })
  .passthrough();

const cursorSchema = z
  .object({
    v: z.union([z.literal(1), z.literal(2)]),
    changedAt: isoDateTime,
    stableId: z.string().guid()
  })
  .strict();

type SyncCursor = z.infer<typeof cursorSchema>;
type PullRequest = z.infer<typeof pullRequestSchema>;
type PushRequest = z.infer<typeof pushRequestSchema>;
type PushChangeBase = z.infer<typeof pushChangeBaseSchema>;

export class SyncApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
  }
}

export interface IPhoneSyncTombstone {
  stableId: string;
  syncVersion: number;
  updatedAt: string;
  deletedAt: string;
}

export interface IPhoneSyncPullResponse {
  serverTime: string;
  nextCursor: string | null;
  hasMore: boolean;
  cases: CDLCaseSyncEnvelope[];
  tombstones: IPhoneSyncTombstone[];
}

export interface IPhoneSyncAcceptedChange {
  stableId: string;
  operation: "upsert" | "archive";
  status: "inserted" | "updated" | "archived" | "unchanged";
  syncVersion: number;
  case?: CDLCaseSyncEnvelope;
  tombstone?: IPhoneSyncTombstone;
}

export interface IPhoneSyncConflict {
  stableId: string;
  operation: "upsert" | "archive";
  reason: "sync_version_mismatch" | "backend_deleted" | "backend_newer";
  serverSyncVersion: number;
  clientBaseSyncVersion: number;
  conflictingFields: string[];
  serverRecord: CDLCaseSyncEnvelope;
  attemptedRecord?: CDLCaseSyncEnvelope;
}

export interface IPhoneSyncRejectedChange {
  stableId: string | null;
  operation: string | null;
  error: string;
}

export interface IPhoneSyncPushResponse {
  serverTime: string;
  accepted: IPhoneSyncAcceptedChange[];
  conflicts: IPhoneSyncConflict[];
  rejected: IPhoneSyncRejectedChange[];
  nextCursor: string | null;
}

function byteLength(value: unknown): number {
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? Buffer.byteLength(serialized, "utf8") : 0;
}

function safeStableId(value: unknown): string | null {
  return typeof value === "string" && z.string().guid().safeParse(value).success ? value : null;
}

function safeOperation(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function invalidCaseErrorCode(error: z.ZodError): string {
  const issue = error.issues.find((candidate) => candidate.path.length > 0);
  if (!issue) {
    return "invalid_case";
  }
  if (issue.code === "unrecognized_keys") {
    return "invalid_case_record_unrecognized_key";
  }
  const path = issue.path
    .map((part) => String(part))
    .join("_")
    .replace(/[^A-Za-z0-9_]/gu, "_")
    .slice(0, 120);
  return path ? `invalid_case_${path}` : "invalid_case";
}

// Pull-feed position. Includes the server-assigned write time when the store
// tracks it, so a write whose sync.updatedAt is older than a device cursor
// (backup import, web client timestamps) is not skipped by that cursor.
const serverChangedAtKey = Symbol("serverChangedAt");
type FeedEnvelope = CDLCaseSyncEnvelope & { [serverChangedAtKey]?: string };

function changeTime(envelope: FeedEnvelope): string {
  // Client timestamps never move the pull cursor, including future dates.
  return envelope[serverChangedAtKey]!;
}

function compareChangePosition(a: { changedAt: string; stableId: string }, b: { changedAt: string; stableId: string }): number {
  const time = a.changedAt.localeCompare(b.changedAt);
  return time !== 0 ? time : a.stableId.localeCompare(b.stableId);
}

function encodeCursor(cursor: SyncCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCursor(value: string): SyncCursor {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
  } catch {
    throw new SyncApiError("invalid_cursor", "Sync cursor is invalid.");
  }
}

function tombstoneFor(envelope: CDLCaseSyncEnvelope): IPhoneSyncTombstone {
  if (!envelope.sync.deletedAt) {
    throw new SyncApiError("invalid_tombstone", "Record is not archived.");
  }
  return {
    stableId: envelope.sync.stableId,
    syncVersion: envelope.sync.syncVersion,
    updatedAt: envelope.sync.updatedAt,
    deletedAt: envelope.sync.deletedAt
  };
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

function sameRecordField(current: CDLCaseRecord, attempted: CDLCaseRecord, field: keyof CDLCaseRecord): boolean {
  if (field === "cdlPartialReturnRecords") {
    return JSON.stringify(current[field] ?? null) === JSON.stringify(attempted[field] ?? null);
  }
  return current[field] === attempted[field];
}

function changedRecordFields(current: CDLCaseRecord, attempted: CDLCaseRecord): string[] {
  return recordFieldNames().filter((field) => !sameRecordField(current, attempted, field));
}

function sameRecord(current: CDLCaseRecord, attempted: CDLCaseRecord): boolean {
  return changedRecordFields(current, attempted).length === 0;
}

function sameAcceptedPayload(current: CDLCaseSyncEnvelope, attempted: CDLCaseSyncEnvelope): boolean {
  return sameRecord(current.record, attempted.record) && current.sync.baseSyncVersion === attempted.sync.baseSyncVersion;
}

function auditEvent(actor: Actor, action: AuditEvent["action"], recordId: string, changedFields: string[]): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action,
    recordId,
    sourceClient,
    timestamp: new Date().toISOString(),
    changedFields
  };
}

function countFields(values: Record<string, number | boolean | string>): string[] {
  return Object.entries(values)
    .map(([key, value]) => `${key}:${String(value)}`)
    .sort();
}

function conflictFor(
  current: CDLCaseSyncEnvelope,
  change: PushChangeBase,
  reason: IPhoneSyncConflict["reason"],
  attemptedRecord?: CDLCaseSyncEnvelope
): IPhoneSyncConflict {
  return {
    stableId: current.sync.stableId,
    operation: change.operation,
    reason,
    serverSyncVersion: current.sync.syncVersion,
    clientBaseSyncVersion: change.baseSyncVersion,
    conflictingFields: attemptedRecord ? changedRecordFields(current.record, attemptedRecord.record) : [],
    serverRecord: current,
    attemptedRecord
  };
}

function normalizeIncomingEnvelope(
  change: PushChangeBase,
  clientId: string,
  input: CDLCaseSyncEnvelope,
  serverUpdatedAt: string
): CDLCaseSyncEnvelope {
  return {
    ...input,
    sync: {
      ...input.sync,
      stableId: change.stableId,
      baseSyncVersion: change.baseSyncVersion,
      updatedAt: serverUpdatedAt,
      updateSource: "iphone",
      sourceDeviceId: clientId,
      updatedByUserId: null,
      conflict: null
    }
  };
}

export class CDLCaseSyncService {
  private readonly caseService: CDLCaseService;

  constructor(
    private readonly store: CaseStore,
    private readonly maxBatch: number,
    private readonly maxBytes: number,
    private readonly pullSettleMs = 30_000
  ) {
    this.caseService = new CDLCaseService(store);
  }

  async getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null> {
    return this.store.getIPhoneDashboardSnapshot();
  }

  async saveIPhoneDashboardSnapshot(
    input: IPhoneDashboardSnapshot,
    actor: Actor,
    updatedAt = new Date().toISOString()
  ): Promise<StoredIPhoneDashboardSnapshot> {
    return this.store.saveIPhoneDashboardSnapshot({
      ...input,
      deviceId: input.deviceId ?? null,
      updatedAt,
      updatedByActorId: actor.id
    });
  }

  async pull(rawInput: unknown, actor: Actor): Promise<IPhoneSyncPullResponse> {
    if (byteLength(rawInput) > this.maxBytes) {
      throw new SyncApiError("payload_too_large", "Sync request is too large.", 413);
    }
    const input = pullRequestSchema.parse(rawInput);
    const limit = input.limit ?? this.maxBatch;
    if (limit > this.maxBatch) {
      throw new SyncApiError("limit_too_large", "Sync pull limit exceeds the configured maximum.");
    }

    const requestedStableIds = input.stableIds ? new Set(input.stableIds) : null;
    const cursor = input.sinceCursor && !requestedStableIds ? await this.requireKnownCursor(input.sinceCursor) : null;
    const all = await this.sortedCases();
    const filtered = requestedStableIds
      ? all.filter((item) => requestedStableIds.has(item.sync.stableId))
      : cursor?.v === 2
        ? all.filter((item) => compareChangePosition({ changedAt: changeTime(item), stableId: item.sync.stableId }, cursor) > 0)
        : all;
    const page = filtered.slice(0, limit);
    const nextCursor = requestedStableIds
      ? (input.sinceCursor ?? null)
      : page.length
        ? encodeCursor({ v: 2, changedAt: changeTime(page[page.length - 1]), stableId: page[page.length - 1].sync.stableId })
        : (input.sinceCursor ?? null);
    const activeCases = page.filter((item) => !item.sync.deletedAt);
    const tombstones = page.filter((item) => item.sync.deletedAt).map(tombstoneFor);
    const hasMore = filtered.length > page.length;

    await this.store.addAuditEvent(
      auditEvent(actor, "iphone_sync_pull", metadataRecordId, countFields({
        cases: activeCases.length,
        tombstones: tombstones.length,
        hasMore
      }))
    );

    return {
      serverTime: new Date().toISOString(),
      nextCursor,
      hasMore,
      cases: activeCases,
      tombstones
    };
  }

  async push(rawInput: unknown, actor: Actor): Promise<IPhoneSyncPushResponse> {
    if (byteLength(rawInput) > this.maxBytes) {
      throw new SyncApiError("payload_too_large", "Sync request is too large.", 413);
    }
    const input = pushRequestSchema.parse(rawInput);
    if (input.changes.length > this.maxBatch) {
      throw new SyncApiError("batch_too_large", "Sync push batch exceeds the configured maximum.");
    }
    if (input.baseCursor) {
      await this.requireKnownCursor(input.baseCursor);
    }

    const accepted: IPhoneSyncAcceptedChange[] = [];
    const conflicts: IPhoneSyncConflict[] = [];
    const rejected: IPhoneSyncRejectedChange[] = [];

    for (const rawChange of input.changes) {
      const parsed = pushChangeBaseSchema.safeParse(rawChange);
      if (!parsed.success) {
        const record = typeof rawChange === "object" && rawChange !== null ? (rawChange as Record<string, unknown>) : {};
        rejected.push({
          stableId: safeStableId(record.stableId),
          operation: safeOperation(record.operation),
          error: "invalid_change"
        });
        continue;
      }

      const change = parsed.data;
      if (change.operation === "upsert") {
        const result = await this.applyUpsert(change, input.clientId, rawChange, actor, new Date().toISOString());
        if ("accepted" in result) accepted.push(result.accepted);
        if ("conflict" in result) conflicts.push(result.conflict);
        if ("rejected" in result) rejected.push(result.rejected);
      } else {
        const result = await this.applyArchive(change, rawChange, actor);
        if ("accepted" in result) accepted.push(result.accepted);
        if ("conflict" in result) conflicts.push(result.conflict);
        if ("rejected" in result) rejected.push(result.rejected);
      }
    }

    if (conflicts.length > 0) {
      for (const conflict of conflicts) {
        await this.store.addAuditEvent(
          auditEvent(actor, "iphone_sync_conflict", conflict.stableId, [
            `operation:${conflict.operation}`,
            `reason:${conflict.reason}`,
            ...conflict.conflictingFields.sort()
          ])
        );
      }
    }
    if (accepted.some((item) => item.operation === "archive" && item.status === "archived")) {
      for (const item of accepted.filter((acceptedItem) => acceptedItem.operation === "archive" && acceptedItem.status === "archived")) {
        await this.store.addAuditEvent(auditEvent(actor, "iphone_sync_archive", item.stableId, ["deletedAt"]));
      }
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "iphone_sync_push", metadataRecordId, countFields({
        accepted: accepted.length,
        conflicts: conflicts.length,
        rejected: rejected.length
      }))
    );

    return {
      serverTime: new Date().toISOString(),
      accepted,
      conflicts,
      rejected,
      nextCursor: await this.currentHighWaterCursor()
    };
  }

  private async applyUpsert(
    change: PushChangeBase,
    clientId: string,
    rawChange: unknown,
    actor: Actor,
    serverUpdatedAt: string
  ): Promise<
    | { accepted: IPhoneSyncAcceptedChange }
    | { conflict: IPhoneSyncConflict }
    | { rejected: IPhoneSyncRejectedChange }
  > {
    const record = rawChange as Record<string, unknown>;
    const parsedEnvelope = cdlCaseEnvelopeSchema.safeParse(record.case);
    if (!parsedEnvelope.success) {
      return { rejected: { stableId: change.stableId, operation: change.operation, error: invalidCaseErrorCode(parsedEnvelope.error) } };
    }
    if (parsedEnvelope.data.sync.stableId !== change.stableId || parsedEnvelope.data.record.id !== change.stableId) {
      return { rejected: { stableId: change.stableId, operation: change.operation, error: "stable_id_mismatch" } };
    }
    const incoming = normalizeIncomingEnvelope(change, clientId, parsedEnvelope.data, serverUpdatedAt);
    const current = await this.store.getCase(change.stableId);

    if (!current) {
      if (change.baseSyncVersion !== 0) {
        return { rejected: { stableId: change.stableId, operation: change.operation, error: "unknown_base_version" } };
      }
      const saved = await this.caseService.createCase(incoming, actor);
      return { accepted: { stableId: saved.sync.stableId, operation: "upsert", status: "inserted", syncVersion: saved.sync.syncVersion, case: saved } };
    }

    if (current.sync.deletedAt) {
      return { conflict: conflictFor(current, change, "backend_deleted", incoming) };
    }
    if (sameAcceptedPayload(current, incoming)) {
      return { accepted: { stableId: current.sync.stableId, operation: "upsert", status: "unchanged", syncVersion: current.sync.syncVersion, case: current } };
    }
    if (change.baseSyncVersion !== current.sync.syncVersion) {
      const reason = Date.parse(current.sync.updatedAt) > Date.parse(change.clientUpdatedAt) ? "backend_newer" : "sync_version_mismatch";
      return { conflict: conflictFor(current, change, reason, incoming) };
    }
    const saved = await this.caseService.updateCase(change.stableId, incoming, actor);
    return { accepted: { stableId: saved.sync.stableId, operation: "upsert", status: "updated", syncVersion: saved.sync.syncVersion, case: saved } };
  }

  private async applyArchive(
    change: PushChangeBase,
    _rawChange: unknown,
    actor: Actor
  ): Promise<
    | { accepted: IPhoneSyncAcceptedChange }
    | { conflict: IPhoneSyncConflict }
    | { rejected: IPhoneSyncRejectedChange }
  > {
    const current = await this.store.getCase(change.stableId);
    if (!current) {
      return { rejected: { stableId: change.stableId, operation: change.operation, error: "not_found" } };
    }
    if (current.sync.deletedAt) {
      if (current.sync.baseSyncVersion === change.baseSyncVersion) {
        return {
          accepted: {
            stableId: current.sync.stableId,
            operation: "archive",
            status: "unchanged",
            syncVersion: current.sync.syncVersion,
            tombstone: tombstoneFor(current)
          }
        };
      }
      return { conflict: conflictFor(current, change, "backend_deleted") };
    }
    if (change.baseSyncVersion !== current.sync.syncVersion) {
      const reason = Date.parse(current.sync.updatedAt) > Date.parse(change.clientUpdatedAt) ? "backend_newer" : "sync_version_mismatch";
      return { conflict: conflictFor(current, change, reason) };
    }
    try {
      const saved = await this.caseService.softDeleteCase(change.stableId, actor);
      return {
        accepted: {
          stableId: saved.sync.stableId,
          operation: "archive",
          status: "archived",
          syncVersion: saved.sync.syncVersion,
          tombstone: tombstoneFor(saved)
        }
      };
    } catch (error) {
      if (error instanceof SyncConflictError) {
        return { conflict: conflictFor(error.response.serverRecord, change, "sync_version_mismatch") };
      }
      throw error;
    }
  }

  private async sortedCases(): Promise<FeedEnvelope[]> {
    // Read write times BEFORE the cases. If a write lands between the two
    // reads, the newer case content is paired with its older position, so
    // the worst case is a re-delivery on the next pull, never a skipped edit.
    const localBoundary = this.pullSettleMs === 0 ? Infinity : Date.now() - this.pullSettleMs;
    const databaseBoundary = await this.store.caseSyncSafeBefore?.(this.pullSettleMs);
    const safeBefore = databaseBoundary ? Date.parse(databaseBoundary) : localBoundary;
    const serverTimes = this.store.listCaseSyncChangeTimes ? await this.store.listCaseSyncChangeTimes() : null;
    const cases: FeedEnvelope[] = await this.store.listCases(true);
    if (serverTimes) {
      for (const item of cases) {
        const changedAt = serverTimes.get(item.sync.stableId);
        if (changedAt) item[serverChangedAtKey] = changedAt;
      }
    }
    return cases.filter(item => item[serverChangedAtKey] && Date.parse(changeTime(item)) <= safeBefore).sort((a, b) =>
      compareChangePosition(
        { changedAt: changeTime(a), stableId: a.sync.stableId },
        { changedAt: changeTime(b), stableId: b.sync.stableId }
      )
    );
  }

  private async currentHighWaterCursor(): Promise<string | null> {
    const all = await this.sortedCases();
    const last = all[all.length - 1];
    return last ? encodeCursor({ v: 2, changedAt: changeTime(last), stableId: last.sync.stableId }) : null;
  }

  private async requireKnownCursor(value: string): Promise<SyncCursor> {
    const cursor = decodeCursor(value);
    const record = await this.store.getCase(cursor.stableId);
    if (!record) {
      throw new SyncApiError("unknown_cursor", "Sync cursor references an unknown position.");
    }
    return cursor;
  }
}
