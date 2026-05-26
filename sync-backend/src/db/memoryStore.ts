import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";
import type { CaseStore, SaveCaseOptions } from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryCaseStore implements CaseStore {
  private readonly cases = new Map<string, CDLCaseSyncEnvelope>();
  private readonly auditEvents: AuditEvent[] = [];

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
}
