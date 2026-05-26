import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";

export interface CaseStore {
  listCases(includeDeleted?: boolean): Promise<CDLCaseSyncEnvelope[]>;
  getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null>;
  saveCase(envelope: CDLCaseSyncEnvelope, options?: SaveCaseOptions): Promise<CDLCaseSyncEnvelope | null>;
  casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]>;
  addAuditEvent(event: AuditEvent): Promise<void>;
  listAuditEvents(recordId?: string): Promise<AuditEvent[]>;
  close?(): Promise<void>;
}

export interface SaveCaseOptions {
  expectedSyncVersion?: number | null;
  allowIdempotentUpsert?: boolean;
}
