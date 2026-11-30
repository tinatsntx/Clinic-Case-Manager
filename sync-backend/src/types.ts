export const roles = ["caseproof_tester", "viewer", "operator", "admin"] as const;
export type Role = (typeof roles)[number];

export type ActorAuthMode = "dev" | "token" | "oidc";

export const roleRank: Record<Role, number> = {
  caseproof_tester: 0,
  viewer: 1,
  operator: 2,
  admin: 3
};

export interface Actor {
  id: string;
  role: Role;
  email?: string;
  displayName?: string;
  authMode: ActorAuthMode;
}

export const auditActions = [
  "create",
  "update",
  "soft_delete",
  "soft_restore",
  "batch_create",
  "batch_update",
  "iphone_backup_import",
  "iphone_import_session_created",
  "iphone_import_session_dry_run",
  "iphone_import_session_committed",
  "iphone_import_session_cancelled",
  "iphone_sync_pull",
  "iphone_sync_push",
  "iphone_sync_conflict",
  "iphone_sync_archive",
  "iphone_sync_archive_held",
  "backend_export",
  "iphone_pending_review_push",
  "web_resolution_request",
  "lab_work_log_import",
  "lab_work_log_sync_pull",
  "lab_work_log_sync_push",
  "lab_work_log_sync_conflict",
  "lab_work_log_sync_archive",
  "ai_case_extraction",
  "patient_web_create",
  "patient_web_update",
  "patient_web_soft_delete",
  "task_item_web_create",
  "task_item_web_update",
  "task_item_web_soft_delete",
  "clinic_settings_update",
  "patient_iphone_push",
  "patient_iphone_conflict",
  "task_item_iphone_push",
  "task_item_iphone_conflict",
  "doctor_contact_iphone_push",
  "doctor_contact_iphone_conflict",
  "operational_asset_iphone_push",
  "operational_asset_iphone_conflict",
  "doctor_contact_web_create",
  "doctor_contact_web_update",
  "doctor_contact_web_delete",
  "staff_link_create",
  "staff_link_update",
  "staff_link_deactivate"
] as const;
export type AuditAction = (typeof auditActions)[number];

export type UpdateSource =
  | "iphone"
  | "web"
  | "backend-import"
  | "admin-repair"
  | "backup-restore"
  | "seed";

export interface CDLCaseRecord {
  id: string;
  caseDate: string;
  direction: "Incoming" | "Outgoing";
  status: "intake" | "at-CDL" | "completed" | "rework" | "partial-return";
  providerName: string;
  patientIdentifier: string;
  caseType: string;
  priority: "routine" | "urgent" | "rush";
  labName: string;
  doctorCaseId: string | null;
  digitalCase: boolean | null;
  deliveryMode: string | null;
  product: string | null;
  tooth: string | null;
  shade: string | null;
  shipDate: string | null;
  estimatedArrivalAtCdl: string | null;
  requestedReturnDate: string | null;
  nextWalkoverDate: string | null;
  sentToCdlAt: string | null;
  receivedFromCdlAt: string | null;
  completedAt: string | null;
  cdlLastStatusRequestSentAt: string | null;
  cdlFollowUpResponseSummary: string | null;
  cdlPromisedReturnDate: string | null;
  cdlFollowUpAfterDate: string | null;
  cdlFollowUpRecordedAt: string | null;
  cdlPartialReturnRecords?: string[] | null;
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
  updateSource: UpdateSource;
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

export interface SyncConflictResponse extends ConflictMetadata {
  stableId: string;
  serverRecord: CDLCaseSyncEnvelope;
  attemptedRecord: CDLCaseSyncEnvelope;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  role: Role;
  action: AuditAction;
  recordId: string;
  sourceClient: string;
  timestamp: string;
  changedFields: string[];
}

export interface IPhoneDashboardCounts {
  patients: number;
  openTasks: number;
  dueTodayTasks: number;
  casesOpen: number;
  overdueCases: number;
  reviewQueue: number;
  inHouseLab: number;
  overdueLab: number;
  reports: number;
  equipmentDue: number;
  equipmentDueSoon: number;
  assetDataMissing: number;
}

export interface IPhoneDashboardOverdueDetails {
  policyVersion: string;
  timeZone: string;
  caseStableIds: string[];
}

interface IPhoneDashboardSnapshotBase {
  source: "iphone_dashboard";
  capturedAt: string;
  deviceId: string | null;
  counts: IPhoneDashboardCounts;
}

export interface IPhoneDashboardSnapshotV1 extends IPhoneDashboardSnapshotBase {
  schemaVersion: 1;
  overdue?: null;
}

export interface IPhoneDashboardSnapshotV2 extends IPhoneDashboardSnapshotBase {
  schemaVersion: 2;
  overdue: IPhoneDashboardOverdueDetails;
}

export type IPhoneDashboardSnapshot = IPhoneDashboardSnapshotV1 | IPhoneDashboardSnapshotV2;

export type StoredIPhoneDashboardSnapshot = IPhoneDashboardSnapshot & {
  updatedAt: string;
  updatedByActorId: string;
};
