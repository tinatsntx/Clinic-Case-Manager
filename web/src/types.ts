export type Role = "viewer" | "operator" | "admin";
export type WebAuthMode = "token" | "oidc";
export type BackendAuthMode = "dev" | "token" | "oidc";

export interface Session {
  userId: string;
  role: Role;
  authMode?: BackendAuthMode;
  apiToken?: string;
  accessToken?: string;
  email?: string;
  expiresAt?: number;
  backendVerified?: boolean;
}

export interface AuthenticatedActor {
  id: string;
  role: Role;
  email?: string;
  authMode: BackendAuthMode;
}

export interface CDLCaseRecord {
  id: string;
  caseDate: string;
  direction: "Incoming" | "Outgoing";
  status: "intake" | "at-CDL" | "completed" | "rework";
  providerName: string;
  patientIdentifier: string;
  caseType: string;
  priority: "routine" | "urgent" | "rush";
  labName: string;
  doctorCaseId: string | null;
  product: string | null;
  tooth: string | null;
  shade: string | null;
  requestedReturnDate: string | null;
  sentToCdlAt: string | null;
  receivedFromCdlAt: string | null;
  completedAt: string | null;
  needsReview: boolean;
}

export interface ConflictMetadata {
  code: "sync_conflict";
  conflictingFields: string[];
  serverSyncVersion: number;
  clientBaseSyncVersion: number | null;
  resolutionRequired: true;
}

export interface SyncMetadata {
  stableId: string;
  syncVersion: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  lastSyncedAt: string | null;
  baseSyncVersion: number | null;
  updateSource: "iphone" | "web" | "backend-import" | "admin-repair" | "backup-restore" | "seed";
  sourceDeviceId: string | null;
  updatedByUserId: string | null;
  conflict: ConflictMetadata | null;
}

export interface CDLCaseSyncEnvelope {
  contractVersion: 1;
  recordType: "cdlCaseLog";
  record: CDLCaseRecord;
  sync: SyncMetadata;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  role: Role;
  action: "create" | "update" | "soft_delete" | "batch_create" | "batch_update" | "iphone_backup_import";
  recordId: string;
  sourceClient: string;
  timestamp: string;
  changedFields: string[];
}

export interface ConflictResponse extends ConflictMetadata {
  stableId: string;
  serverRecord: CDLCaseSyncEnvelope;
  attemptedRecord: CDLCaseSyncEnvelope;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  time: string;
}

export interface IPhoneBackupImportSummary {
  source: "iphone_backup";
  sourceType: "metadata_json" | "ccmbackup_package";
  schemaVersion: number;
  recordsFound: number;
  newCases: number;
  updates: number;
  unchanged: number;
  conflicts: number;
  skipped: number;
  warnings: string[];
  committed: boolean;
}
