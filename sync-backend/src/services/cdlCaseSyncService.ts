import { archiveHoldAudit, bulkArchiveHeld } from "../db/bulkArchive";
import { defaultBulkArchivePolicy } from "../config";
import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import type { CaseStore, CaseSyncPage, SyncFeedEpoch } from "../db/types";
import { failureMetadata, OperationalFailure, type FailureCode } from "../observability/failureCodes";
import { nonServerFailureStatus } from "../observability/requestContext";
import type { Actor, AuditEvent, CDLCaseRecord, CDLCaseSyncEnvelope, IPhoneDashboardSnapshot, StoredIPhoneDashboardSnapshot } from "../types";
import { cdlCaseEnvelopeSchema } from "../validation/cdlCase";
import { archivedCaseMarker } from "./archivedCaseMarker";
import { CDLCaseService, iphoneArchiveAuditDetails, iphoneArchiveRoles, NotFoundError, SyncConflictError } from "./cdlCaseService";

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
    baseFeedEpoch: z.string().optional(),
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

const legacyCursorSchema = z.object({
  v: z.union([z.literal(1), z.literal(2)]), changedAt: isoDateTime, stableId: z.string().guid()
}).strict();
const cursorSchema = z.object({
  v: z.literal(3),
  xid: z.string().regex(/^(0|[1-9][0-9]*)$/u).refine(value => BigInt(value) <= 18446744073709551615n),
  stableId: z.string().guid()
}).strict();
type SyncCursor = z.infer<typeof cursorSchema>;
type AnySyncCursor = SyncCursor | z.infer<typeof legacyCursorSchema>;
type PullRequest = z.infer<typeof pullRequestSchema>;
type PushRequest = z.infer<typeof pushRequestSchema>;
type PushChangeBase = z.infer<typeof pushChangeBaseSchema>;

export class SyncApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
    readonly feedEpoch?: string
  ) {
    super(message);
  }
}

async function withSyncFailure<T>(failureCode: FailureCode, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof z.ZodError || nonServerFailureStatus(error) !== undefined) throw error;
    throw new OperationalFailure(failureCode, { cause: error });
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
  feedEpoch: string;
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
  message?: string;
}

export interface IPhoneSyncUnprocessedChange {
  stableId: string | null;
  operation: string | null;
  reason: "feed_epoch_changed";
}

export interface IPhoneSyncPushResponse {
  serverTime: string;
  feedEpoch: string;
  accepted: IPhoneSyncAcceptedChange[];
  conflicts: IPhoneSyncConflict[];
  rejected: IPhoneSyncRejectedChange[];
  unprocessed: IPhoneSyncUnprocessedChange[];
  nextCursor: string | null;
}

type PushItemOutcome =
  | { accepted: IPhoneSyncAcceptedChange }
  | { conflict: IPhoneSyncConflict }
  | { rejected: IPhoneSyncRejectedChange };

function pushItemIdentity(rawChange: unknown) {
  const record = typeof rawChange === "object" && rawChange !== null ? (rawChange as Record<string, unknown>) : {};
  return { stableId: safeStableId(record.stableId), operation: safeOperation(record.operation) };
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

function encodeCursor(cursor: SyncCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCursor(value: string): AnySyncCursor {
  try {
    return z.union([cursorSchema, legacyCursorSchema]).parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
  } catch {
    throw new SyncApiError("invalid_cursor", "Sync cursor is invalid.");
  }
}

function cursorReset(feedEpoch: string): SyncApiError {
  return new SyncApiError("cursor_reset", "Sync requires a full pull.", 410, feedEpoch);
}

function validateCursorPosition(cursor: AnySyncCursor | null, page: CaseSyncPage): void {
  if (cursor?.v === 3 && BigInt(cursor.xid) >= BigInt(page.snapshotXmax)) {
    throw cursorReset(page.feedEpoch);
  }
  if (page.cursorKnown === false) {
    throw new SyncApiError("unknown_cursor", "Sync cursor references an unknown position.");
  }
}

function isBaselineCursor(cursor: AnySyncCursor): boolean {
  return cursor.v === 3 && cursor.xid === "0" && cursor.stableId === metadataRecordId;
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
  actor: Actor,
  reason: IPhoneSyncConflict["reason"],
  attemptedRecord?: CDLCaseSyncEnvelope
): IPhoneSyncConflict {
  const archived = current.sync.deletedAt && actor.role !== "admin" ? archivedCaseMarker(current) : null;
  return {
    stableId: current.sync.stableId,
    operation: change.operation,
    reason,
    serverSyncVersion: current.sync.syncVersion,
    clientBaseSyncVersion: change.baseSyncVersion,
    conflictingFields: archived ? ["deletedAt"] : attemptedRecord ? changedRecordFields(current.record, attemptedRecord.record) : [],
    serverRecord: archived ?? current,
    attemptedRecord: archived ? undefined : attemptedRecord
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
      conflict: null,
      // An upsert cannot archive or unarchive; only the explicit archive operation can. The case
      // service carries the server archive state forward regardless of this value.
      deletedAt: null
    }
  };
}

export class CDLCaseSyncService {
  private readonly caseService: CDLCaseService;
  private epochlessPushRejections = 0;
  private fenceWait: { xid: string; since: number; warned: boolean } | null = null;

  constructor(
    private readonly store: CaseStore,
    private readonly maxBatch: number,
    private readonly maxBytes: number,
    _pullSettleMs = 0, // Deprecated compatibility option; XID correctness has no settle delay.
    private readonly fenceLagWarnMs = 300_000,
    private readonly warnFenceLag: (waitMs: number) => void = waitMs =>
      console.warn(JSON.stringify({ ...failureMetadata("cdl_sync_fence_lag"), waitMs })),
    private readonly bulkArchivePolicy = defaultBulkArchivePolicy
  ) {
    this.caseService = new CDLCaseService(store);
  }

  async getIPhoneDashboardSnapshot(actor: Actor): Promise<StoredIPhoneDashboardSnapshot | null> {
    return withSyncFailure("cdl_sync_dashboard_read_failed", async () => {
      const snapshot = await this.store.getIPhoneDashboardSnapshot();
      return snapshot && this.visibleDashboardSnapshot(snapshot, actor);
    });
  }

  async saveIPhoneDashboardSnapshot(
    input: IPhoneDashboardSnapshot,
    actor: Actor,
    updatedAt = new Date().toISOString()
  ): Promise<StoredIPhoneDashboardSnapshot> {
    return withSyncFailure("cdl_sync_dashboard_write_failed", async () => {
      const snapshot = await this.store.saveIPhoneDashboardSnapshot({
        ...input,
        deviceId: input.deviceId ?? null,
        updatedAt,
        updatedByActorId: actor.id
      });
      return this.visibleDashboardSnapshot(snapshot, actor);
    });
  }

  private async visibleDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot, actor: Actor): Promise<StoredIPhoneDashboardSnapshot> {
    if (actor.role === "admin" || snapshot.schemaVersion !== 2 || !snapshot.overdue.caseStableIds.length) {
      return snapshot;
    }
    const archived = new Set(await this.store.listArchivedCaseIds(snapshot.overdue.caseStableIds));
    const caseStableIds = snapshot.overdue.caseStableIds.filter((id) => !archived.has(id));
    return {
      ...snapshot,
      counts: { ...snapshot.counts, overdueCases: caseStableIds.length },
      overdue: { ...snapshot.overdue, caseStableIds }
    };
  }

  async syncFeedStatus() {
    return withSyncFailure("cdl_sync_feed_status_unavailable", async () => {
      const { feedEpoch, generation, hasFutureRows, counts } = await this.store.syncFeedStatus();
      return { feedEpoch, generation, hasFutureRows, counts };
    });
  }

  syncFeedMetrics(): { cdl_sync_epochless_push_rejections_total: number } {
    return { cdl_sync_epochless_push_rejections_total: this.epochlessPushRejections };
  }

  async pull(
    rawInput: unknown,
    actor: Actor,
    log?: Pick<FastifyBaseLogger, "warn">,
    writesPaused = false
  ): Promise<IPhoneSyncPullResponse> {
    return withSyncFailure("cdl_sync_pull_failed", () => this.pullPage(rawInput, actor, writesPaused, log));
  }

  private async pullPage(
    rawInput: unknown,
    actor: Actor,
    writesPaused: boolean,
    log?: Pick<FastifyBaseLogger, "warn">
  ): Promise<IPhoneSyncPullResponse> {
    if (byteLength(rawInput) > this.maxBytes) {
      throw new SyncApiError("payload_too_large", "Sync request is too large.", 413);
    }
    const input = pullRequestSchema.parse(rawInput);
    const limit = input.limit ?? this.maxBatch;
    if (limit > this.maxBatch) {
      throw new SyncApiError("limit_too_large", "Sync pull limit exceeds the configured maximum.");
    }

    const requestedStableIds = input.stableIds ? new Set(input.stableIds) : null;
    const cursor = input.sinceCursor ? decodeCursor(input.sinceCursor) : null;
    const result = await this.store.readCaseSyncPage({
      after: !requestedStableIds && cursor?.v === 3 ? cursor : null,
      stableIds: input.stableIds,
      cursorStableId: !requestedStableIds && cursor && !isBaselineCursor(cursor) ? cursor.stableId : undefined,
      limit: limit + 1
    });
    validateCursorPosition(cursor, result);
    if (!requestedStableIds) this.observeFence(result, log);
    const page = result.rows.slice(0, limit);
    const last = page[page.length - 1];
    // Even an empty legacy replay upgrades once. xid 0 + minimum UUID keeps
    // migration-era NULL rows eligible if the fence currently withholds them.
    const nextCursor = requestedStableIds ? (input.sinceCursor ?? null)
      : last ? encodeCursor({ v: 3, ...last.position })
      : cursor && cursor.v !== 3 ? encodeCursor({ v: 3, xid: "0", stableId: metadataRecordId })
      : (input.sinceCursor ?? null);
    const activeCases = page.filter(item => !item.envelope.sync.deletedAt).map(item => item.envelope);
    const tombstones = page.filter(item => item.envelope.sync.deletedAt).map(item => tombstoneFor(item.envelope));
    const hasMore = result.rows.length > page.length;

    if (!writesPaused) {
      await this.store.addAuditEvent(
        auditEvent(actor, "iphone_sync_pull", metadataRecordId, countFields({
          cases: activeCases.length,
          tombstones: tombstones.length,
          hasMore
        }))
      );
    }

    return {
      serverTime: new Date().toISOString(),
      feedEpoch: result.feedEpoch,
      nextCursor,
      hasMore,
      cases: activeCases,
      tombstones
    };
  }

  async push(rawInput: unknown, actor: Actor, log?: Pick<FastifyBaseLogger, "warn">): Promise<IPhoneSyncPushResponse> {
    return withSyncFailure("cdl_sync_push_failed", () => this.pushBatch(rawInput, actor, log));
  }

  private async pushBatch(rawInput: unknown, actor: Actor, log?: Pick<FastifyBaseLogger, "warn">): Promise<IPhoneSyncPushResponse> {
    if (byteLength(rawInput) > this.maxBytes) {
      throw new SyncApiError("payload_too_large", "Sync request is too large.", 413);
    }
    const input = pushRequestSchema.parse(rawInput);
    if (input.changes.length > this.maxBatch) {
      throw new SyncApiError("batch_too_large", "Sync push batch exceeds the configured maximum.");
    }
    const initialEpoch = await this.store.readSyncFeedEpoch();
    const reset = this.checkPushEpoch(input, initialEpoch);
    if (reset) throw reset;
    if (input.baseCursor) {
      const cursor = decodeCursor(input.baseCursor);
      const page = await this.store.readCaseSyncPage({
        limit: 0,
        cursorStableId: isBaselineCursor(cursor) ? undefined : cursor.stableId
      });
      if (page.feedEpoch !== initialEpoch.feedEpoch) {
        throw this.resetPush(input, page.feedEpoch);
      }
      validateCursorPosition(cursor, page);
    }

    const accepted: IPhoneSyncAcceptedChange[] = [];
    const conflicts: IPhoneSyncConflict[] = [];
    const rejected: IPhoneSyncRejectedChange[] = [];
    const unprocessed: IPhoneSyncUnprocessedChange[] = [];
    let feedEpoch = initialEpoch.feedEpoch;

    const changes = input.changes.map(raw => pushChangeBaseSchema.safeParse(raw));
    const archives = iphoneArchiveRoles.includes(actor.role) ? changes.flatMap(parsed =>
      parsed.success && parsed.data.operation === "archive"
        ? [{ recordType: "case", stableId: parsed.data.stableId, baseVersion: parsed.data.baseSyncVersion, deviceId: input.clientId }]
        : []
    ) : [];
    let held = archives.length > 0 && !await this.store.admitArchiveBatch(actor, archives, this.bulkArchivePolicy);

    for (const [index, rawChange] of input.changes.entries()) {
      const parsed = changes[index];
      const outcome = await this.store.withSyncFeedItemTransaction(parsed.success ? parsed.data.stableId : null, async () => {
        const epoch = await this.store.readSyncFeedEpoch();
        const reset = this.checkPushEpoch(input, epoch);
        if (reset) return { reset, feedEpoch: epoch.feedEpoch };
        if (!parsed.success) return { rejected: { ...pushItemIdentity(rawChange), error: "invalid_change" } };

        if (held && parsed.data.operation === "archive") {
          return { rejected: { stableId: parsed.data.stableId, operation: parsed.data.operation, ...bulkArchiveHeld } };
        }

        const apply = async () => {
          const result = await this.applyPushItem(parsed.data, input.clientId, rawChange, actor);
          if ("conflict" in result) {
            const conflict = result.conflict;
            await this.store.addAuditEvent(
              auditEvent(actor, "iphone_sync_conflict", conflict.stableId, [
                `operation:${conflict.operation}`,
                `reason:${conflict.reason}`,
                ...conflict.conflictingFields.sort()
              ])
            );
          }
          return result;
        };
        if (!held) return apply();
        return await this.store.withBoundedPushWrite(apply) ??
          { rejected: { stableId: parsed.data.stableId, operation: parsed.data.operation, error: "write_busy" } };
      });

      if (!held && "rejected" in outcome && outcome.rejected.error === bulkArchiveHeld.error) {
        held = true;
        const pending = changes.slice(index).filter(item => item.success && item.data.operation === "archive").length;
        await this.store.addAuditEvent(archiveHoldAudit(actor, pending));
      }
      if ("reset" in outcome) {
        if (index === 0) throw outcome.reset;
        feedEpoch = outcome.feedEpoch;
        for (const pending of input.changes.slice(index)) {
          unprocessed.push({ ...pushItemIdentity(pending), reason: "feed_epoch_changed" });
        }
        break;
      }
      if ("accepted" in outcome) accepted.push(outcome.accepted);
      if ("conflict" in outcome) conflicts.push(outcome.conflict);
      if ("rejected" in outcome) rejected.push(outcome.rejected);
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
      feedEpoch,
      nextCursor: feedEpoch === initialEpoch.feedEpoch ? await this.currentHighWaterCursor(feedEpoch, log) : null,
      accepted,
      conflicts,
      rejected,
      unprocessed
    };
  }

  private checkPushEpoch(input: PushRequest, epoch: SyncFeedEpoch): SyncApiError | null {
    const stale = input.baseFeedEpoch === undefined
      ? epoch.reason !== "initial"
      : input.baseFeedEpoch !== epoch.feedEpoch;
    return stale ? this.resetPush(input, epoch.feedEpoch) : null;
  }

  private resetPush(input: PushRequest, feedEpoch: string): SyncApiError {
    if (input.baseFeedEpoch === undefined) {
      this.epochlessPushRejections = Math.min(this.epochlessPushRejections + 1, Number.MAX_SAFE_INTEGER);
    }
    return cursorReset(feedEpoch);
  }

  private async applyPushItem(
    change: PushChangeBase, clientId: string, rawChange: unknown, actor: Actor
  ): Promise<PushItemOutcome> {
    if (change.operation === "upsert") {
      return this.applyUpsert(change, clientId, rawChange, actor, new Date().toISOString());
    }
    if (!iphoneArchiveRoles.includes(actor.role)) {
      return { rejected: { stableId: change.stableId, operation: change.operation, error: "insufficient_role" } };
    }
    return this.applyArchive(change, clientId, actor);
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

    if (!current && change.baseSyncVersion !== 0) {
      return { rejected: { stableId: change.stableId, operation: change.operation, error: "unknown_base_version" } };
    }
    if (current?.sync.deletedAt) {
      return { conflict: conflictFor(current, change, actor, "backend_deleted", incoming) };
    }
    if (current && sameAcceptedPayload(current, incoming)) {
      return { accepted: { stableId: current.sync.stableId, operation: "upsert", status: "unchanged", syncVersion: current.sync.syncVersion, case: current } };
    }
    if (current && change.baseSyncVersion !== current.sync.syncVersion) {
      const reason = Date.parse(current.sync.updatedAt) > Date.parse(change.clientUpdatedAt) ? "backend_newer" : "sync_version_mismatch";
      return { conflict: conflictFor(current, change, actor, reason, incoming) };
    }
    try {
      const saved = current
        ? await this.caseService.updateCase(change.stableId, incoming, actor)
        : await this.caseService.createCase(incoming, actor);
      return { accepted: { stableId: saved.sync.stableId, operation: "upsert", status: current ? "updated" : "inserted", syncVersion: saved.sync.syncVersion, case: saved } };
    } catch (error) {
      if (error instanceof SyncConflictError) {
        const latest = error.response.serverRecord;
        return { conflict: conflictFor(latest, change, actor, latest.sync.deletedAt ? "backend_deleted" : "sync_version_mismatch", incoming) };
      }
      if (error instanceof NotFoundError) {
        const latest = await this.store.getCase(change.stableId);
        if (latest?.sync.deletedAt) {
          return { conflict: conflictFor(latest, change, actor, "backend_deleted", incoming) };
        }
        return { rejected: { stableId: change.stableId, operation: change.operation, error: "not_found" } };
      }
      throw error;
    }
  }

  private async applyArchive(
    change: PushChangeBase,
    clientId: string,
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
      return (await this.archiveRetry(current, change, clientId, actor)) ?? { conflict: conflictFor(current, change, actor, "backend_deleted") };
    }
    if (change.baseSyncVersion !== current.sync.syncVersion) {
      const reason = Date.parse(current.sync.updatedAt) > Date.parse(change.clientUpdatedAt) ? "backend_newer" : "sync_version_mismatch";
      return { conflict: conflictFor(current, change, actor, reason) };
    }
    // Archives exactly the base version compared above; a concurrent write makes this miss.
    const saved = await this.store.withAdmittedArchive(actor.id, {
      recordType: "case", stableId: change.stableId, baseVersion: change.baseSyncVersion, deviceId: clientId
    }, this.bulkArchivePolicy, () => this.caseService.archiveCaseFromIPhone(change.stableId, change.baseSyncVersion, actor, clientId));
    if (saved === undefined) {
      return { rejected: { stableId: change.stableId, operation: change.operation, ...bulkArchiveHeld } };
    }
    if (!saved) {
      const latest = (await this.store.getCase(change.stableId)) ?? current;
      if (latest.sync.deletedAt) {
        // If this same phone change won the version-checked update in an overlapping request, report
        // unchanged; any other archive (web admin, another client) is a backend_deleted conflict.
        return (await this.archiveRetry(latest, change, clientId, actor)) ?? { conflict: conflictFor(latest, change, actor, "backend_deleted") };
      }
      return { conflict: conflictFor(latest, change, actor, "sync_version_mismatch") };
    }
    return {
      accepted: {
        stableId: saved.sync.stableId,
        operation: "archive",
        status: "archived",
        syncVersion: saved.sync.syncVersion,
        tombstone: tombstoneFor(saved)
      }
    };
  }

  /**
   * An archived case reports unchanged only when this same phone change already archived it (an
   * earlier retry, or an overlapping identical push that won the version-checked write). The
   * evidence is server-owned, never the case's sync fields (a generic write can carry those
   * forward): the case must be archived at `baseSyncVersion + 1` and have an `iphone_sync_archive`
   * audit row by this actor that recorded this push's `clientId` and the move from
   * `baseSyncVersion` to `baseSyncVersion + 1`. Every case write is version-checked and advances
   * the version by one, so that row is the write that produced the current version and nothing has
   * written the case since; the decision never depends on audit timestamp order (two rows can share
   * a millisecond, and a generic write's audit row is added after its case write). A later write
   * (`batch_update`, `update`, `soft_restore`, ...) moves the version past B + 1 or produced B + 1
   * itself; a web archive, another client or actor, or a legacy row without the client and version
   * details has no matching row. All of those are a `backend_deleted` conflict.
   */
  private async archiveRetry(
    archived: CDLCaseSyncEnvelope,
    change: PushChangeBase,
    clientId: string,
    actor: Actor
  ): Promise<{ accepted: IPhoneSyncAcceptedChange } | null> {
    if (!archived.sync.deletedAt || archived.sync.syncVersion !== change.baseSyncVersion + 1) {
      return null;
    }
    const transition = await this.store.findCaseAuditEvent(archived.sync.stableId, {
      action: "iphone_sync_archive",
      actorId: actor.id,
      changedFields: iphoneArchiveAuditDetails(change.baseSyncVersion, clientId)
    });
    if (!transition) {
      return null;
    }
    return {
      accepted: {
        stableId: archived.sync.stableId,
        operation: "archive",
        status: "unchanged",
        syncVersion: archived.sync.syncVersion,
        tombstone: tombstoneFor(archived)
      }
    };
  }

  private observeFence(page: CaseSyncPage, log?: Pick<FastifyBaseLogger, "warn">): void {
    if (!page.hasWaiting) { this.fenceWait = null; return; }
    const now = performance.now();
    if (!this.fenceWait || this.fenceWait.xid !== page.fenceXid) {
      this.fenceWait = { xid: page.fenceXid, since: now, warned: false };
    }
    const waitMs = Math.max(0, now - this.fenceWait.since);
    if (!this.fenceWait.warned && waitMs >= this.fenceLagWarnMs) {
      this.fenceWait.warned = true;
      const elapsedMs = Math.floor(waitMs);
      if (log) {
        log.warn({ ...failureMetadata("cdl_sync_fence_lag"), waitMs: elapsedMs });
      } else {
        this.warnFenceLag(elapsedMs);
      }
    }
  }

  private async currentHighWaterCursor(feedEpoch: string, log?: Pick<FastifyBaseLogger, "warn">): Promise<string | null> {
    const page = await this.store.readCaseSyncPage({ limit: 1, descending: true });
    if (page.feedEpoch !== feedEpoch) return null;
    this.observeFence(page, log);
    return page.rows[0] ? encodeCursor({ v: 3, ...page.rows[0].position }) : null;
  }
}
