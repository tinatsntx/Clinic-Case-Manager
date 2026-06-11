import { randomUUID } from "node:crypto";
import type { Actor, AuditEvent } from "../types";
import type { PatientStore } from "../db/types";
import type { PatientEnvelope } from "../validation/patient";

export class NotFoundError extends Error {}

export class SyncConflictError extends Error {
  constructor(readonly response: PatientSyncConflictResponse) {
    super("Sync conflict");
  }
}

export interface PatientSyncConflictResponse {
  code: "sync_conflict";
  stableId: string;
  serverSyncVersion: number;
  clientBaseSyncVersion: number | null;
  conflictingFields: string[];
  serverRecord: PatientEnvelope;
  attemptedRecord: PatientEnvelope;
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

const PATIENT_RECORD_FIELDS: (keyof PatientEnvelope["record"])[] = [
  "last4",
  "riskLevel",
  "displayKey",
  "createdAt",
  "updatedAt"
];

function changedFields(
  current: PatientEnvelope | null,
  attempted: PatientEnvelope
): string[] {
  if (!current) {
    return PATIENT_RECORD_FIELDS as string[];
  }
  return PATIENT_RECORD_FIELDS.filter(
    (field) => current.record[field] !== attempted.record[field]
  ) as string[];
}

function conflictFor(
  current: PatientEnvelope,
  attempted: PatientEnvelope
): PatientSyncConflictResponse {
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

function assertFreshBase(current: PatientEnvelope, attempted: PatientEnvelope): void {
  if (attempted.sync.baseSyncVersion !== current.sync.syncVersion) {
    throw new SyncConflictError(conflictFor(current, attempted));
  }
}

export class PatientService {
  constructor(
    private readonly store: PatientStore & {
      addAuditEvent(event: AuditEvent): Promise<void>;
    }
  ) {}

  async createPatient(input: PatientEnvelope, actor: Actor): Promise<PatientEnvelope> {
    const current = await this.store.getPatient(input.sync.stableId);
    if (current) {
      assertFreshBase(current, input);
      return this.persistUpdatedPatient(current, input, actor, "patient_web_update");
    }

    const timestamp = input.sync.updatedAt || nowIso();
    const created: PatientEnvelope = {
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

    const saved = await this.store.savePatient(created);
    if (!saved) {
      const latest = await this.store.getPatient(created.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? created, input));
    }

    await this.store.addAuditEvent(
      auditEvent(actor, "patient_web_create", saved.sync.stableId, changedFields(null, saved))
    );
    return saved;
  }

  async updatePatient(id: string, input: PatientEnvelope, actor: Actor): Promise<PatientEnvelope> {
    if (id !== input.sync.stableId) {
      throw new NotFoundError("Patient ID mismatch.");
    }
    const current = await this.store.getPatient(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Patient not found.");
    }
    assertFreshBase(current, input);
    return this.persistUpdatedPatient(current, input, actor, "patient_web_update");
  }

  async softDeletePatient(id: string, actor: Actor): Promise<PatientEnvelope> {
    const current = await this.store.getPatient(id);
    if (!current || current.sync.deletedAt) {
      throw new NotFoundError("Patient not found.");
    }
    const timestamp = nowIso();
    const deleted: PatientEnvelope = {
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
    const saved = await this.store.savePatient(deleted, {
      expectedSyncVersion: current.sync.syncVersion
    });
    if (!saved) {
      const latest = await this.store.getPatient(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, deleted));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, "patient_web_soft_delete", saved.sync.stableId, ["deletedAt"])
    );
    return saved;
  }

  private async persistUpdatedPatient(
    current: PatientEnvelope,
    input: PatientEnvelope,
    actor: Actor,
    action: "patient_web_update"
  ): Promise<PatientEnvelope> {
    const changed = changedFields(current, input);
    const timestamp = input.sync.updatedAt || nowIso();
    const updated: PatientEnvelope = {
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
    const saved = await this.store.savePatient(updated, {
      expectedSyncVersion: current.sync.syncVersion
    });
    if (!saved) {
      const latest = await this.store.getPatient(current.sync.stableId);
      throw new SyncConflictError(conflictFor(latest ?? current, input));
    }
    await this.store.addAuditEvent(
      auditEvent(actor, action, saved.sync.stableId, changed)
    );
    return saved;
  }
}
