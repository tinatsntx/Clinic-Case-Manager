import { randomUUID } from "node:crypto";
import type { Actor, AuditEvent } from "../types";
import type { TaskItemStore } from "../db/types";
import type { TaskItemEnvelope } from "../validation/taskItem";

export class NotFoundError extends Error {}

export class SyncConflictError extends Error {
  constructor(readonly response: TaskItemSyncConflictResponse) {
    super("Sync conflict");
  }
}

export interface TaskItemSyncConflictResponse {
  code: "sync_conflict";
  stableId: string;
  serverSyncVersion: number;
  clientBaseSyncVersion: number | null;
  conflictingFields: string[];
  serverRecord: TaskItemEnvelope;
  attemptedRecord: TaskItemEnvelope;
  resolutionRequired: true;
}

function nowIso(): string {
  return new Date().toISOString();
}

function auditEvent(
  actor: Actor,
  action: AuditEvent["action"],
  recordId: string,
  changedFields: string[]
): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action,
    recordId,
    sourceClient: "web",
    timestamp: nowIso(),
    changedFields
  };
}

const TASK_ITEM_RECORD_FIELDS: (keyof TaskItemEnvelope["record"])[] = [
  "patientId",
  "dueDate",
  "status",
  "createdAt",
  "updatedAt"
];

function changedFields(
  current: TaskItemEnvelope | null,
  attempted: TaskItemEnvelope
): string[] {
  if (!current) {
    return TASK_ITEM_RECORD_FIELDS as string[];
  }
  return TASK_ITEM_RECORD_FIELDS.filter(
    (field) => current.record[field] !== attempted.record[field]
  ) as string[];
}

function conflictFor(
  current: TaskItemEnvelope,
  attempted: TaskItemEnvelope
): TaskItemSyncConflictResponse {
  return {
    code: "sync_conflict",
    stableId: current.sync.stableId,
    serverSyncVersion: current.sync.syncVersion,
    clientBaseSyncVersion: attempted.sync.baseSyncVersion,
    conflictingFields: changedFields(current, attempted),
    serverRecord: current,
    attemptedRecord: attempted,
    resolutionRequired: true
  };
}

function assertFreshBase(current: TaskItemEnvelope, attempted: TaskItemEnvelope): void {
  if (attempted.sync.baseSyncVersion !== current.sync.syncVersion) {
    throw new SyncConflictError(conflictFor(current, attempted));
  }
}

export class TaskItemService {
  constructor(
    private readonly store: TaskItemStore & {
      addAuditEvent(event: AuditEvent): Promise<void>;
    }
  ) {}

  async createTaskItem(input: TaskItemEnvelope, actor: Actor): Promise<TaskItemEnvelope> {
    const current = await this.store.getTaskItem(input.sync.stableId);
    if (current) {
      assertFreshBase(current, input);
      return this.persistUpdatedTaskItem(current, input, actor, "task_item_web_update");
    }

    const timestamp = input.sync.updatedAt || nowIso();
    const created: TaskItemEnvelope = {
      ...input,
      sync: {
        ...input.sync,
        syncVersion: 1,
        baseSyncVersion: 0,
        createdAt: input.sync.createdAt || timestamp,
        updatedAt: timestamp,
        deletedAt: null,
        updateSource: "web",
        updatedByUserId: actor.id,
        conflict: null
      }
    };

    const saved = await this.store.saveTaskItem(created);
    if (!saved) {
      const latest = await this.store.getTaskItem(created.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? created, input));
    }

    await this.store.addAuditEvent(
      auditEvent(actor, "task_item_web_create", saved.sync.stableId, changedFields(null, saved))
    );
    return saved;
  }

  async updateTaskItem(id: string, input: TaskItemEnvelope, actor: Actor): Promise<TaskItemEnvelope> {
    if (id !== input.sync.stableId) {
      throw new NotFoundError("TaskItem ID mismatch.");
    }
    const current = await this.store.getTaskItem(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("TaskItem not found.");
    }
    assertFreshBase(current, input);
    return this.persistUpdatedTaskItem(current, input, actor, "task_item_web_update");
  }

  async softDeleteTaskItem(id: string, actor: Actor): Promise<TaskItemEnvelope> {
    const current = await this.store.getTaskItem(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("TaskItem not found.");
    }
    const timestamp = nowIso();
    const deleted: TaskItemEnvelope = {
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
    const saved = await this.store.saveTaskItem(deleted, {
      expectedSyncVersion: current.sync.syncVersion
    });
    if (!saved) {
      const latest = await this.store.getTaskItem(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, deleted));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "task_item_web_soft_delete", saved.sync.stableId, ["deletedAt"])
    );
    return saved;
  }

  private async persistUpdatedTaskItem(
    current: TaskItemEnvelope,
    input: TaskItemEnvelope,
    actor: Actor,
    action: "task_item_web_update"
  ): Promise<TaskItemEnvelope> {
    const changed = changedFields(current, input);
    const timestamp = input.sync.updatedAt || nowIso();
    const updated: TaskItemEnvelope = {
      ...input,
      sync: {
        ...input.sync,
        syncVersion: current.sync.syncVersion + 1,
        baseSyncVersion: current.sync.syncVersion,
        createdAt: current.sync.createdAt,
        updatedAt: timestamp,
        deletedAt: input.sync.deletedAt ?? current.sync.deletedAt,
        updateSource: "web",
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    const saved = await this.store.saveTaskItem(updated, {
      expectedSyncVersion: current.sync.syncVersion
    });
    if (!saved) {
      const latest = await this.store.getTaskItem(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, input));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, action, saved.sync.stableId, changed)
    );
    return saved;
  }
}
