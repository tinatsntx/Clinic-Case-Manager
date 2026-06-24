import { randomUUID } from "node:crypto";
import type {
  Actor,
  AuditEvent,
  CDLCaseRecord,
  CDLCaseSyncEnvelope,
  SyncConflictResponse
} from "../types";
import type { CaseStore } from "../db/types";

export class NotFoundError extends Error {}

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
  attempted: CDLCaseSyncEnvelope
): SyncConflictResponse {
  const conflictingFields = changedRecordFields(current.record, attempted.record);
  return {
    code: "sync_conflict",
    stableId: current.sync.stableId,
    serverSyncVersion: current.sync.syncVersion,
    clientBaseSyncVersion: attempted.sync.baseSyncVersion,
    conflictingFields,
    serverRecord: current,
    attemptedRecord: attempted,
    resolutionRequired: true
  };
}

function assertFreshBase(current: CDLCaseSyncEnvelope, attempted: CDLCaseSyncEnvelope): void {
  if (attempted.sync.baseSyncVersion !== current.sync.syncVersion) {
    throw new SyncConflictError(conflictFor(current, attempted));
  }
}

export class CDLCaseService {
  constructor(private readonly store: CaseStore) {}

  async listCases(): Promise<CDLCaseSyncEnvelope[]> {
    return this.store.listCases(false);
  }

  async getCase(id: string): Promise<CDLCaseSyncEnvelope> {
    const current = await this.store.getCase(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    return current;
  }

  async createCase(input: CDLCaseSyncEnvelope, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    const current = await this.store.getCase(input.sync.stableId);
    if (current) {
      assertFreshBase(current, input);
      return this.persistUpdatedCase(current, input, actor, "update");
    }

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
      throw new SyncConflictError(conflictFor(latest ?? created, input));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "create", saved.sync.stableId, sourceClientFor(saved), changedRecordFields(null, saved.record))
    );
    return saved;
  }

  async updateCase(id: string, input: CDLCaseSyncEnvelope, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    if (id !== input.sync.stableId) {
      throw new NotFoundError("Case ID mismatch.");
    }
    const current = await this.store.getCase(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    assertFreshBase(current, input);
    return this.persistUpdatedCase(current, input, actor, "update");
  }

  async softDeleteCase(id: string, actor: Actor): Promise<CDLCaseSyncEnvelope> {
    const current = await this.store.getCase(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Case not found.");
    }
    const timestamp = nowIso();
    const deleted: CDLCaseSyncEnvelope = {
      ...current,
      sync: {
        ...current.sync,
        syncVersion: current.sync.syncVersion + 1,
        baseSyncVersion: current.sync.syncVersion,
        updatedAt: timestamp,
        deletedAt: timestamp,
        updateSource: "web",
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    const saved = await this.store.saveCase(deleted, { expectedSyncVersion: current.sync.syncVersion });
    if (!saved) {
      const latest = await this.store.getCase(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, deleted));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "soft_delete", saved.sync.stableId, sourceClientFor(saved), ["deletedAt"])
    );
    return saved;
  }

  async casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]> {
    return this.store.casesSince(since);
  }

  async batchSync(
    cases: CDLCaseSyncEnvelope[],
    actor: Actor
  ): Promise<{ accepted: CDLCaseSyncEnvelope[]; conflicts: SyncConflictResponse[] }> {
    const accepted: CDLCaseSyncEnvelope[] = [];
    const conflicts: SyncConflictResponse[] = [];

    for (const item of cases) {
      const current = await this.store.getCase(item.sync.stableId);
      try {
        if (current) {
          assertFreshBase(current, item);
          accepted.push(await this.persistUpdatedCase(current, item, actor, "batch_update"));
        } else {
          accepted.push(await this.createCase(item, actor));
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

  async auditForCase(recordId: string): Promise<AuditEvent[]> {
    return this.store.listAuditEvents(recordId);
  }

  async recentSyncConflictAudit(limit: number): Promise<AuditEvent[]> {
    const events = await this.store.listAuditEvents();
    return events.filter((event) => event.action === "iphone_sync_conflict").slice(0, limit);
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
        deletedAt: input.sync.deletedAt ?? current.sync.deletedAt,
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    const saved = await this.store.saveCase(updated, { expectedSyncVersion: current.sync.syncVersion });
    if (!saved) {
      const latest = await this.store.getCase(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, input));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, action, saved.sync.stableId, sourceClientFor(saved), changedFields)
    );
    return saved;
  }
}
