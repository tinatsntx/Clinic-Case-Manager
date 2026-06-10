import type { AuditEvent, CDLCaseSyncEnvelope, StoredIPhoneDashboardSnapshot } from "../types";
import type { DoctorContactEnvelope } from "../validation/doctorContact";
import type { PendingReviewBatch } from "../validation/pendingReview";
import type {
  CaseStore,
  DoctorContactStore,
  ImportSessionUpdate,
  ImportSessionUpdateOptions,
  IPhoneImportSessionRecord,
  PendingReviewProjection,
  PendingReviewStore,
  SaveCaseOptions
} from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryCaseStore implements CaseStore, DoctorContactStore, PendingReviewStore {
  private readonly cases = new Map<string, CDLCaseSyncEnvelope>();
  private readonly auditEvents: AuditEvent[] = [];
  private readonly importSessions = new Map<string, IPhoneImportSessionRecord>();
  private iphoneDashboardSnapshot: StoredIPhoneDashboardSnapshot | null = null;
  private readonly doctorContacts = new Map<string, DoctorContactEnvelope>();
  private readonly pendingReviewProjections = new Map<string, PendingReviewProjection>();

  constructor(seed: CDLCaseSyncEnvelope[] = []) {
    for (const item of seed) {
      this.cases.set(item.sync.stableId, clone(item));
    }
  }

  async listCases(includeDeleted = false): Promise<CDLCaseSyncEnvelope[]> {
    return [...this.cases.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const item = this.cases.get(stableId);
    return item ? clone(item) : null;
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
    return clone(copy);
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

  async listAuditEvents(recordId?: string): Promise<AuditEvent[]> {
    return this.auditEvents
      .filter((event) => !recordId || event.recordId === recordId)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .map(clone);
  }

  async getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null> {
    return this.iphoneDashboardSnapshot ? clone(this.iphoneDashboardSnapshot) : null;
  }

  async saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot): Promise<StoredIPhoneDashboardSnapshot> {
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
}
