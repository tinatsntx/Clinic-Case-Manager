import { randomUUID } from "node:crypto";
import { auditActions, type AuditEvent, type CDLCaseSyncEnvelope, type StoredIPhoneDashboardSnapshot } from "../types";
import type { DoctorContactEnvelope } from "../validation/doctorContact";
import type { LabWorkLogEnvelope } from "../validation/labWorkLog";
import type { OperationalAssetEnvelope } from "../validation/operationalAsset";
import type { PatientEnvelope } from "../validation/patient";
import type { PendingReviewBatch, PendingReviewResolutionRequest } from "../validation/pendingReview";
import type { TaskItemEnvelope } from "../validation/taskItem";
import {
  assertCaseArchiveTransitionAudit,
  type AuditEventListOptions,
  type CaseArchiveTransition,
  type CaseAuditEventMatch,
  type CaseStore,
  type CaseSyncPage,
  type CaseSyncPageOptions,
  type DoctorContactStore,
  type ImportSessionUpdate,
  type ImportSessionUpdateOptions,
  type IPhoneImportSessionRecord,
  type LabWorkLogStore,
  type OperationalAssetStore,
  type PatientStore,
  type PendingReviewProjection,
  type PendingReviewStore,
  type SaveCaseOptions,
  type SaveLabWorkLogOptions,
  type SavePatientOptions,
  type SaveTaskItemOptions,
  type StoredResolutionRequest,
  type SyncFeedEpoch,
  type SyncFeedStatus,
  type TaskItemStore
} from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryCaseStore implements CaseStore, LabWorkLogStore, DoctorContactStore, PendingReviewStore, PatientStore, TaskItemStore, OperationalAssetStore {
  private readonly cases = new Map<string, CDLCaseSyncEnvelope>();
  private readonly auditEvents: AuditEvent[] = [];
  private readonly importSessions = new Map<string, IPhoneImportSessionRecord>();
  private iphoneDashboardSnapshot: StoredIPhoneDashboardSnapshot | null = null;
  private readonly labWorkLogs = new Map<string, LabWorkLogEnvelope>();
  private readonly doctorContacts = new Map<string, DoctorContactEnvelope>();
  private readonly pendingReviewProjections = new Map<string, PendingReviewProjection>();
  private readonly resolutionRequests = new Map<string, StoredResolutionRequest>();
  private readonly patients = new Map<string, PatientEnvelope>();
  private readonly taskItems = new Map<string, TaskItemEnvelope>();
  private readonly operationalAssets = new Map<string, OperationalAssetEnvelope>();

  constructor(
    seed: CDLCaseSyncEnvelope[] = [],
    private readonly syncFeedEpoch: SyncFeedEpoch = { feedEpoch: randomUUID(), reason: "initial" }
  ) {
    for (const item of [...seed].sort((a, b) => a.sync.stableId.localeCompare(b.sync.stableId))) {
      this.cases.set(item.sync.stableId, clone(item));
      this.recordCaseSyncChange(item.sync.stableId);
    }
  }

  async listCases(includeDeleted = false): Promise<CDLCaseSyncEnvelope[]> {
    return [...this.cases.values()]
      .filter((item) => includeDeleted || !item.sync.deletedAt)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const item = this.cases.get(stableId);
    return item ? clone(item) : null;
  }

  async listArchivedCaseIds(stableIds: string[]): Promise<string[]> {
    const requested = new Set(stableIds);
    return [...this.cases.values()]
      .filter(({ sync }) => sync.deletedAt && requested.has(sync.stableId.toLowerCase()))
      .map(({ sync }) => sync.stableId.toLowerCase());
  }

  private readonly caseSyncXids = new Map<string, bigint>();
  private lastCaseSyncXid = 0n;

  async readSyncFeedEpoch(): Promise<SyncFeedEpoch> {
    return { ...this.syncFeedEpoch };
  }

  async syncFeedStatus(): Promise<SyncFeedStatus> {
    return { ...this.syncFeedEpoch, snapshotXmax: (this.lastCaseSyncXid + 1n).toString(), hasFutureRows: false };
  }

  withSyncFeedWriteLock<T>(write: () => Promise<T>): Promise<T> {
    // The in-memory epoch is fixed for the lifetime of the store.
    return write();
  }

  async readCaseSyncPage(options: CaseSyncPageOptions): Promise<CaseSyncPage> {
    // No await between content and positions: one atomic in-memory snapshot.
    const rows = [...this.cases.values()].map(envelope => ({
      envelope: clone(envelope),
      position: { xid: this.caseSyncXids.get(envelope.sync.stableId)!.toString(), stableId: envelope.sync.stableId }
    })).filter(({position}) =>
      (!options.stableIds || options.stableIds.includes(position.stableId)) &&
      (!options.after || BigInt(position.xid) > BigInt(options.after.xid) ||
        (position.xid === options.after.xid && position.stableId > options.after.stableId))
    ).sort((a, b) => {
      const xidOrder = BigInt(a.position.xid) < BigInt(b.position.xid) ? -1 : BigInt(a.position.xid) > BigInt(b.position.xid) ? 1 : 0;
      return (xidOrder || a.position.stableId.localeCompare(b.position.stableId)) * (options.descending ? -1 : 1);
    });
    const snapshotXmax = (this.lastCaseSyncXid + 1n).toString();
    return {
      rows: rows.slice(0, options.limit),
      feedEpoch: this.syncFeedEpoch.feedEpoch,
      snapshotXmax,
      cursorKnown: !options.cursorStableId || this.cases.has(options.cursorStableId),
      fenceXid: snapshotXmax,
      hasWaiting: false
    };
  }

  private recordCaseSyncChange(stableId: string): void {
    this.caseSyncXids.set(stableId, ++this.lastCaseSyncXid);
  }

  async saveCase(envelope: CDLCaseSyncEnvelope, options: SaveCaseOptions = {}): Promise<CDLCaseSyncEnvelope | null> {
    const existing = this.cases.get(envelope.sync.stableId);
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing && !options.allowIdempotentUpsert) {
      return null;
    }

    const copy = clone(envelope);
    this.cases.set(copy.sync.stableId, copy);
    this.recordCaseSyncChange(copy.sync.stableId);
    return clone(copy);
  }

  async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    assertCaseArchiveTransitionAudit(transition);
    // No await between the version check, the audit insert and the case write: one atomic step,
    // mirroring the single PostgreSQL statement.
    const existing = this.cases.get(transition.stableId);
    if (!existing || existing.sync.syncVersion !== transition.expectedSyncVersion) {
      return null;
    }
    const archived = Boolean(existing.sync.deletedAt);
    if (transition.kind === "archive" ? archived : !archived) {
      return null;
    }
    const next: CDLCaseSyncEnvelope = clone({
      ...existing,
      sync: {
        ...existing.sync,
        syncVersion: existing.sync.syncVersion + 1,
        baseSyncVersion: existing.sync.syncVersion,
        updatedAt: transition.timestamp,
        deletedAt: transition.kind === "archive" ? transition.timestamp : null,
        updateSource: transition.updateSource,
        sourceDeviceId: transition.sourceDeviceId,
        updatedByUserId: transition.audit.actorId,
        conflict: null
      }
    });
    // The audit insert runs before the case write; if it throws, the case is left unchanged.
    this.insertTransitionAuditEvent(transition.audit);
    this.cases.set(next.sync.stableId, next);
    this.recordCaseSyncChange(next.sync.stableId);
    return clone(next);
  }

  /** Mirrors the audit_events CHECK constraints. Test doubles override this to simulate failure. */
  protected insertTransitionAuditEvent(event: AuditEvent): void {
    if (!(auditActions as readonly string[]).includes(event.action)) {
      throw new Error("audit_events_action_check violation");
    }
    if (this.auditEvents.some((candidate) => candidate.id === event.id)) {
      throw new Error("audit_events_pkey violation");
    }
    this.auditEvents.push(clone(event));
  }

  async casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]> {
    const sinceMs = since ? Date.parse(since) : 0;
    return [...this.cases.values()]
      .filter((item) => Date.parse(item.sync.updatedAt) > sinceMs || (item.sync.deletedAt && Date.parse(item.sync.deletedAt) > sinceMs))
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  async addAuditEvent(event: AuditEvent): Promise<void> {
    this.auditEvents.push(clone(event));
  }

  async listAuditEvents(recordId?: string, options: AuditEventListOptions = {}): Promise<AuditEvent[]> {
    return this.auditEvents
      .filter((event) => !recordId || event.recordId === recordId)
      .filter((event) => !options.action || event.action === options.action)
      .filter((event) => {
        const sync = this.cases.get(event.recordId)?.sync;
        return !options.activeCasesOnly || sync?.deletedAt === null;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, options.limit)
      .map(clone);
  }

  async findCaseAuditEvent(recordId: string, match: CaseAuditEventMatch): Promise<AuditEvent | null> {
    let latest: AuditEvent | null = null;
    for (const event of this.auditEvents) {
      if (
        event.recordId !== recordId ||
        event.action !== match.action ||
        event.actorId !== match.actorId ||
        !match.changedFields.every((field) => event.changedFields.includes(field))
      ) {
        continue;
      }
      // Same order as PostgreSQL among several matches: timestamp DESC, then id DESC.
      if (!latest || event.timestamp > latest.timestamp || (event.timestamp === latest.timestamp && event.id > latest.id)) {
        latest = event;
      }
    }
    return latest ? clone(latest) : null;
  }

  async getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null> {
    return this.iphoneDashboardSnapshot ? clone(this.iphoneDashboardSnapshot) : null;
  }

  async saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot): Promise<StoredIPhoneDashboardSnapshot> {
    const existing = this.iphoneDashboardSnapshot;
    if (existing) {
      const upgradesContract = snapshot.schemaVersion > existing.schemaVersion;
      const sameContractIsCurrent =
        snapshot.schemaVersion === existing.schemaVersion &&
        Date.parse(snapshot.capturedAt) >= Date.parse(existing.capturedAt);
      if (!upgradesContract && !sameContractIsCurrent) {
        return clone(existing);
      }
    }
    const copy = clone(snapshot);
    this.iphoneDashboardSnapshot = copy;
    return clone(copy);
  }

  async createImportSession(session: IPhoneImportSessionRecord): Promise<IPhoneImportSessionRecord> {
    const copy = clone(session);
    this.importSessions.set(copy.id, copy);
    return clone(copy);
  }

  async getImportSession(id: string): Promise<IPhoneImportSessionRecord | null> {
    const session = this.importSessions.get(id);
    return session ? clone(session) : null;
  }

  async updateImportSession(
    id: string,
    update: ImportSessionUpdate,
    options: ImportSessionUpdateOptions = {}
  ): Promise<IPhoneImportSessionRecord | null> {
    const current = this.importSessions.get(id);
    if (!current) {
      return null;
    }
    if (options.expectedStatuses && !options.expectedStatuses.includes(current.status)) {
      return null;
    }
    const next = clone({
      ...current,
      ...update,
      updatedAt: update.updatedAt ?? new Date().toISOString()
    });
    this.importSessions.set(id, next);
    return clone(next);
  }

  // ─── LabWorkLogStore ──────────────────────────────────────────────────────

  async getLabWorkLog(stableId: string): Promise<LabWorkLogEnvelope | null> {
    const item = this.labWorkLogs.get(stableId);
    return item ? clone(item) : null;
  }

  async saveLabWorkLog(envelope: LabWorkLogEnvelope, options: SaveLabWorkLogOptions = {}): Promise<LabWorkLogEnvelope | null> {
    const existing = this.labWorkLogs.get(envelope.sync.stableId);
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing && !options.allowIdempotentUpsert) {
      return null;
    }
    const copy = clone(envelope);
    this.labWorkLogs.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async labWorkLogsSince(since?: string): Promise<LabWorkLogEnvelope[]> {
    const sinceMs = since ? Date.parse(since) : 0;
    return [...this.labWorkLogs.values()]
      .filter((item) => Date.parse(item.sync.updatedAt) > sinceMs || (item.sync.deletedAt && Date.parse(item.sync.deletedAt) > sinceMs))
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── DoctorContactStore ───────────────────────────────────────────────────

  async upsertDoctorContact(envelope: DoctorContactEnvelope): Promise<DoctorContactEnvelope> {
    const copy = clone(envelope);
    this.doctorContacts.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async listDoctorContacts(includeDeleted = false): Promise<DoctorContactEnvelope[]> {
    return [...this.doctorContacts.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── PendingReviewStore ───────────────────────────────────────────────────

  async replaceDeviceProjection(deviceId: string, batch: PendingReviewBatch): Promise<PendingReviewProjection> {
    const projection: PendingReviewProjection = {
      deviceId,
      batch: clone(batch),
      storedAt: new Date().toISOString()
    };
    this.pendingReviewProjections.set(deviceId, clone(projection));
    return clone(projection);
  }

  async listPendingReviewProjections(): Promise<PendingReviewProjection[]> {
    return [...this.pendingReviewProjections.values()]
      .sort((a, b) => b.storedAt.localeCompare(a.storedAt))
      .map(clone);
  }

  async saveResolutionRequest(request: PendingReviewResolutionRequest): Promise<StoredResolutionRequest> {
    const stored: StoredResolutionRequest = { ...clone(request), acknowledgedAt: null };
    this.resolutionRequests.set(request.stableId, stored);
    return clone(stored);
  }

  async listUnacknowledgedResolutionRequests(): Promise<StoredResolutionRequest[]> {
    return [...this.resolutionRequests.values()]
      .filter((r) => r.acknowledgedAt === null)
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
      .map(clone);
  }

  async acknowledgeResolutionRequests(stableIds: string[], acknowledgedAt: string): Promise<void> {
    for (const stableId of stableIds) {
      const existing = this.resolutionRequests.get(stableId);
      if (existing) {
        this.resolutionRequests.set(stableId, clone({ ...existing, acknowledgedAt }));
      }
    }
  }

  // ─── PatientStore ─────────────────────────────────────────────────────────

  async getPatient(stableId: string): Promise<PatientEnvelope | null> {
    const item = this.patients.get(stableId);
    return item ? clone(item) : null;
  }

  async savePatient(envelope: PatientEnvelope, options: SavePatientOptions = {}): Promise<PatientEnvelope | null> {
    const existing = this.patients.get(envelope.sync.stableId);
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing) {
      // No expectedSyncVersion provided and record exists → reject to force explicit CAS
      return null;
    }
    const copy = clone(envelope);
    this.patients.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async upsertPatient(envelope: PatientEnvelope): Promise<PatientEnvelope> {
    const copy = clone(envelope);
    this.patients.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async listPatients(includeDeleted = false): Promise<PatientEnvelope[]> {
    return [...this.patients.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── TaskItemStore ────────────────────────────────────────────────────────

  async getTaskItem(stableId: string): Promise<TaskItemEnvelope | null> {
    const item = this.taskItems.get(stableId);
    return item ? clone(item) : null;
  }

  async saveTaskItem(envelope: TaskItemEnvelope, options: SaveTaskItemOptions = {}): Promise<TaskItemEnvelope | null> {
    const existing = this.taskItems.get(envelope.sync.stableId);
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing) {
      // No expectedSyncVersion provided and record exists → reject to force explicit CAS
      return null;
    }
    const copy = clone(envelope);
    this.taskItems.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async upsertTaskItem(envelope: TaskItemEnvelope): Promise<TaskItemEnvelope> {
    const copy = clone(envelope);
    this.taskItems.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async listTaskItems(includeDeleted = false): Promise<TaskItemEnvelope[]> {
    return [...this.taskItems.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── OperationalAssetStore ────────────────────────────────────────────────

  async upsertOperationalAsset(envelope: OperationalAssetEnvelope): Promise<OperationalAssetEnvelope> {
    const copy = clone(envelope);
    this.operationalAssets.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async listOperationalAssets(includeDeleted = false): Promise<OperationalAssetEnvelope[]> {
    return [...this.operationalAssets.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }
}
