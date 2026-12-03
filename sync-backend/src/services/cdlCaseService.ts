import { randomUUID } from "node:crypto";
import type {
  Actor,
  AuditEvent,
  CDLCaseRecord,
  CDLCaseSyncEnvelope,
  Role,
  SyncConflictResponse,
  UpdateSource
} from "../types";
import type { CaseArchiveTransitionKind, CaseStore } from "../db/types";
import {
  auditCursorScope,
  caseAuditPageSize,
  conflictAuditPageSize,
  decodeAuditCursor,
  encodeAuditCursor,
  type AuditPagingQuery
} from "../validation/auditPaging";
import {
  activeCasePositionSchema, archivedCasePositionSchema, caseListPageSize, CasePagingCursorExpiredError,
  type CaseListQuery
} from "../validation/cdlCase";
import { decodeListCursor, encodeListCursor, listCursorScope } from "../validation/listPaging";
import { archivedCaseMarker } from "./archivedCaseMarker";

export class NotFoundError extends Error {}

export class ForbiddenError extends Error {}

/** Archive role matrix (docs/web-sync/data-contract-v1.md, "Archive And Unarchive Authorization"). */
export const webArchiveRoles: readonly Role[] = ["admin"];
export const iphoneArchiveRoles: readonly Role[] = ["admin"];
export const unarchiveRoles: readonly Role[] = ["admin"];

function assertActorRole(actor: Actor, allowed: readonly Role[]): void {
  if (!allowed.includes(actor.role)) {
    throw new ForbiddenError("Insufficient role.");
  }
}

type ArchiveTransitionAction = "soft_delete" | "iphone_sync_archive" | "soft_restore";

interface ArchiveTransitionRequest {
  kind: CaseArchiveTransitionKind;
  stableId: string;
  expectedSyncVersion: number;
  actor: Actor;
  action: ArchiveTransitionAction;
  sourceClient: string;
  updateSource: UpdateSource;
  sourceDeviceId: string | null;
  /** Extra `changedFields` entries recorded on the transition's audit row. */
  auditDetails?: string[];
}

/**
 * Extra `changedFields` entries on an `iphone_sync_archive` audit row, after `deletedAt`: the
 * server-owned record of which push client archived which version. CDLCaseSyncService matches a
 * retried phone archive against these, never against the case's own sync fields (a generic write
 * can carry those forward). The transition always moves `baseSyncVersion` to `baseSyncVersion + 1`.
 */
export function iphoneArchiveAuditDetails(baseSyncVersion: number, clientId: string): string[] {
  return [`baseSyncVersion:${baseSyncVersion}`, `syncVersion:${baseSyncVersion + 1}`, `clientId:${clientId}`];
}

export class SyncConflictError extends Error {
  constructor(readonly response: SyncConflictResponse) {
    super("Sync conflict");
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function auditEvent(
  actor: Actor,
  action: AuditEvent["action"],
  recordId: string,
  sourceClient: string,
  changedFields: string[],
  timestamp = nowIso()
): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action,
    recordId,
    sourceClient,
    timestamp,
    changedFields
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

function changedRecordFields(current: CDLCaseRecord | null, attempted: CDLCaseRecord): string[] {
  if (!current) {
    return recordFieldNames();
  }
  return recordFieldNames().filter((field) => !sameRecordField(current, attempted, field));
}

function sourceClientFor(envelope: CDLCaseSyncEnvelope): string {
  return envelope.sync.sourceDeviceId || envelope.sync.updateSource;
}

function conflictFor(
  current: CDLCaseSyncEnvelope,
  attempted: CDLCaseSyncEnvelope,
  actor: Actor
): SyncConflictResponse {
  const archived = hiddenFromActor(current, actor) ? archivedCaseMarker(current) : null;
  return {
    code: "sync_conflict",
    stableId: current.sync.stableId,
    serverSyncVersion: current.sync.syncVersion,
    clientBaseSyncVersion: attempted.sync.baseSyncVersion,
    conflictingFields: archived ? ["deletedAt"] : changedRecordFields(current.record, attempted.record),
    serverRecord: archived ?? current,
    attemptedRecord: archived ?? attempted,
    resolutionRequired: true
  };
}

function archiveTransitionConflict(
  latest: CDLCaseSyncEnvelope,
  base: CDLCaseSyncEnvelope,
  request: ArchiveTransitionRequest,
  timestamp: string
): SyncConflictResponse {
  const attempted: CDLCaseSyncEnvelope = {
    ...base,
    sync: {
      ...base.sync,
      baseSyncVersion: request.expectedSyncVersion,
      deletedAt: request.kind === "archive" ? timestamp : null
    }
  };
  return {
    code: "sync_conflict",
    stableId: latest.sync.stableId,
    serverSyncVersion: latest.sync.syncVersion,
    clientBaseSyncVersion: request.expectedSyncVersion,
    conflictingFields: ["deletedAt"],
    serverRecord: latest,
    attemptedRecord: attempted,
    resolutionRequired: true
  };
}

function hiddenFromActor(current: CDLCaseSyncEnvelope, actor: Actor): boolean {
  return actor.role !== "admin" && current.sync.deletedAt !== null;
}

function assertFreshBase(current: CDLCaseSyncEnvelope, attempted: CDLCaseSyncEnvelope, actor: Actor): void {
  if (attempted.sync.baseSyncVersion !== current.sync.syncVersion) {
    throw new SyncConflictError(conflictFor(current, attempted, actor));
  }
}

export class CDLCaseService {
  constructor(private readonly store: CaseStore) {}

  async listCases(): Promise<CDLCaseSyncEnvelope[]> {
    return this.store.listCases(false);
  }

  async listActivePage(actor: Actor, query: CaseListQuery) {
    const limit = query.limit ?? caseListPageSize;
    const scope = listCursorScope("active-cases", actor);
    const after = query.cursor === undefined ? undefined : decodeListCursor(query.cursor, scope, activeCasePositionSchema);
    const { feedEpoch, rows } = await this.store.listActiveCasePage(limit + 1, after);
    if (after && after.feedEpoch !== feedEpoch) throw new CasePagingCursorExpiredError();

    return {
      data: rows.slice(0, limit).map(({ envelope }) => envelope),
      nextCursor: rows.length > limit ? encodeListCursor(scope, { ...rows[limit - 1].position, feedEpoch }) : null
    };
  }

  async listArchivedPage(actor: Actor, query: CaseListQuery) {
    assertActorRole(actor, webArchiveRoles);
    const limit = query.limit ?? caseListPageSize;
    const scope = listCursorScope("archived-cases", actor);
    const after = query.cursor === undefined ? undefined : decodeListCursor(query.cursor, scope, archivedCasePositionSchema);
    const rows = await this.store.listArchivedCasePage(limit + 1, after);

    return {
      data: rows.slice(0, limit).map(({ envelope }) => envelope),
      nextCursor: rows.length > limit ? encodeListCursor(scope, rows[limit - 1].position) : null
    };
  }

  async getArchivedCase(id: string, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    assertActorRole(actor, webArchiveRoles);
    const current = await this.store.getCase(id);
    if (!current?.sync.deletedAt) throw new NotFoundError("Archived case not found.");
    return current;
  }

  async getCase(id: string): Promise<CDLCaseSyncEnvelope> {
    const current = await this.store.getCase(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    return current;
  }

  async createCase(
    input: CDLCaseSyncEnvelope,
    actor: Actor,
    knownCurrent?: CDLCaseSyncEnvelope | null
  ): Promise<CDLCaseSyncEnvelope> {
    const current = knownCurrent === undefined ? await this.store.getCase(input.sync.stableId) : knownCurrent;
    if (current) {
      if (hiddenFromActor(current, actor)) {
        throw new SyncConflictError(conflictFor(current, input, actor));
      }
      assertFreshBase(current, input, actor);
      return this.persistUpdatedCase(current, input, actor, "update");
    }
    return this.insertCase(input, actor);
  }

  private async insertCase(input: CDLCaseSyncEnvelope, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    const timestamp = input.sync.updatedAt || nowIso();
    const created: CDLCaseSyncEnvelope = {
      ...input,
      sync: {
        ...input.sync,
        syncVersion: 1,
        baseSyncVersion: 0,
        createdAt: input.sync.createdAt || timestamp,
        updatedAt: timestamp,
        deletedAt: null,
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    const saved = await this.store.saveCase(created);
    if (!saved) {
      const latest = await this.store.getCase(created.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? created, input, actor));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "create", saved.sync.stableId, sourceClientFor(saved), changedRecordFields(null, saved.record))
    );
    return saved;
  }

  async updateCase(
    id: string,
    input: CDLCaseSyncEnvelope,
    actor: Actor,
    knownCurrent?: CDLCaseSyncEnvelope | null
  ): Promise<CDLCaseSyncEnvelope> {
    if (id !== input.sync.stableId) {
      throw new NotFoundError("Case ID mismatch.");
    }
    const current = knownCurrent === undefined ? await this.store.getCase(id) : knownCurrent;
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    assertFreshBase(current, input, actor);
    return this.persistUpdatedCase(current, input, actor, "update");
  }

  /** Web archive (DELETE /v1/cdl-cases/:id). Admin only; audited as soft_delete. */
  async softDeleteCase(id: string, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    assertActorRole(actor, webArchiveRoles);
    const current = await this.store.getCase(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    return this.transitionOrConflict(current, {
      kind: "archive",
      stableId: id,
      expectedSyncVersion: current.sync.syncVersion,
      actor,
      action: "soft_delete",
      sourceClient: "web",
      updateSource: "web",
      sourceDeviceId: current.sync.sourceDeviceId
    });
  }

  /**
   * Admin iPhone push `archive`. Audited as iphone_sync_archive. Archives only the
   * exact `baseSyncVersion` the caller already compared against: it never rereads and archives a
   * newer version. Returns null (and writes no audit row) when that version is no longer current
   * or the case is no longer active.
   */
  async archiveCaseFromIPhone(
    id: string,
    baseSyncVersion: number,
    actor: Actor,
    clientId: string
  ): Promise<CDLCaseSyncEnvelope | null> {
    assertActorRole(actor, iphoneArchiveRoles);
    const { saved } = await this.applyArchiveTransition({
      kind: "archive",
      stableId: id,
      expectedSyncVersion: baseSyncVersion,
      actor,
      action: "iphone_sync_archive",
      sourceClient: "iphone-sync",
      updateSource: "iphone",
      sourceDeviceId: clientId,
      auditDetails: iphoneArchiveAuditDetails(baseSyncVersion, clientId)
    });
    return saved;
  }

  /** Unarchive (POST /v1/cdl-cases/:id/unarchive). Admin only; audited as soft_restore. */
  async unarchiveCase(id: string, baseSyncVersion: number, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    assertActorRole(actor, unarchiveRoles);
    const current = await this.store.getCase(id);
    if (!current) {
      throw new NotFoundError("Case not found.");
    }
    const request: ArchiveTransitionRequest = {
      kind: "unarchive",
      stableId: id,
      expectedSyncVersion: baseSyncVersion,
      actor,
      action: "soft_restore",
      sourceClient: "web",
      updateSource: "web",
      sourceDeviceId: current.sync.sourceDeviceId
    };
    // A base version that already differs from the loaded case is stale: answer 409 without a
    // database call. The transition's own version check still guards against concurrent writes.
    if (baseSyncVersion !== current.sync.syncVersion) {
      throw new SyncConflictError(archiveTransitionConflict(current, current, request, nowIso()));
    }
    return this.transitionOrConflict(current, request);
  }

  async casesSince(actor: Actor, since?: string): Promise<CDLCaseSyncEnvelope[]> {
    const cases = await this.store.casesSince(since);
    return cases.map((item) => hiddenFromActor(item, actor) ? archivedCaseMarker(item) : item);
  }

  async batchSync(
    cases: CDLCaseSyncEnvelope[],
    actor: Actor
  ): Promise<{ accepted: CDLCaseSyncEnvelope[]; conflicts: SyncConflictResponse[] }> {
    const accepted: CDLCaseSyncEnvelope[] = [];
    const conflicts: SyncConflictResponse[] = [];

    for (const item of cases) {
      try {
        const current = await this.store.getCase(item.sync.stableId);
        if (current) {
          if (hiddenFromActor(current, actor)) {
            conflicts.push(conflictFor(current, item, actor));
            continue;
          }
          assertFreshBase(current, item, actor);
          accepted.push(await this.persistUpdatedCase(current, item, actor, "batch_update"));
        } else {
          // Insert against the same observation so a concurrent create/archive cannot turn
          // this row into an upsert against an archived record.
          accepted.push(await this.insertCase(item, actor));
        }
      } catch (error) {
        if (error instanceof SyncConflictError) {
          conflicts.push(error.response);
        } else {
          throw error;
        }
      }
    }

    return { accepted, conflicts };
  }

  async auditForCase(recordId: string, actor: Actor): Promise<AuditEvent[]> {
    return this.store.listAuditEvents(recordId, { activeCasesOnly: actor.role !== "admin" });
  }

  async auditHistory(
    recordId: string | undefined,
    actor: Actor,
    query: AuditPagingQuery
  ): Promise<{ data: AuditEvent[]; nextCursor: string | null }> {
    if (recordId && query.limit === undefined && query.cursor === undefined) {
      return { data: await this.auditForCase(recordId, actor), nextCursor: null };
    }

    const limit = query.limit ?? (recordId ? caseAuditPageSize : conflictAuditPageSize);
    const scope = auditCursorScope(recordId, actor);
    const after = query.cursor === undefined ? undefined : decodeAuditCursor(query.cursor, scope);
    const rows = await this.store.listAuditEventPage(recordId, {
      action: recordId ? undefined : "iphone_sync_conflict",
      activeCasesOnly: actor.role !== "admin",
      limit: limit + 1,
      after
    });

    return {
      data: rows.slice(0, limit).map(({ event }) => event),
      nextCursor: rows.length > limit ? encodeAuditCursor(scope, rows[limit - 1].position) : null
    };
  }

  private async applyArchiveTransition(
    request: ArchiveTransitionRequest
  ): Promise<{ saved: CDLCaseSyncEnvelope | null; timestamp: string }> {
    const timestamp = nowIso();
    const saved = await this.store.applyCaseArchiveTransition({
      kind: request.kind,
      stableId: request.stableId,
      expectedSyncVersion: request.expectedSyncVersion,
      timestamp,
      updateSource: request.updateSource,
      sourceDeviceId: request.sourceDeviceId,
      audit: auditEvent(
        request.actor,
        request.action,
        request.stableId,
        request.sourceClient,
        ["deletedAt", ...(request.auditDetails ?? [])],
        timestamp
      )
    });
    return { saved, timestamp };
  }

  private async transitionOrConflict(
    current: CDLCaseSyncEnvelope,
    request: ArchiveTransitionRequest
  ): Promise<CDLCaseSyncEnvelope> {
    const { saved, timestamp } = await this.applyArchiveTransition(request);
    if (saved) {
      return saved;
    }
    const latest = await this.store.getCase(request.stableId);
    if (!latest) {
      throw new NotFoundError("Case not found.");
    }
    throw new SyncConflictError(archiveTransitionConflict(latest, current, request, timestamp));
  }

  private async persistUpdatedCase(
    current: CDLCaseSyncEnvelope,
    input: CDLCaseSyncEnvelope,
    actor: Actor,
    action: "update" | "batch_update"
  ): Promise<CDLCaseSyncEnvelope> {
    const changedFields = changedRecordFields(current.record, input.record);
    const timestamp = input.sync.updatedAt || nowIso();
    const updated: CDLCaseSyncEnvelope = {
      ...input,
      sync: {
        ...input.sync,
        syncVersion: current.sync.syncVersion + 1,
        baseSyncVersion: current.sync.syncVersion,
        createdAt: current.sync.createdAt,
        updatedAt: timestamp,
        // Generic writes (web PUT, POST for an existing ID, legacy batch, iPhone upsert) never
        // change archive state: the submitted deletedAt is ignored. Archive and unarchive go
        // through applyArchiveTransition only.
        deletedAt: current.sync.deletedAt,
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    const saved = await this.store.saveCase(updated, { expectedSyncVersion: current.sync.syncVersion });
    if (!saved) {
      const latest = await this.store.getCase(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, input, actor));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, action, saved.sync.stableId, sourceClientFor(saved), changedFields)
    );
    return saved;
  }
}
