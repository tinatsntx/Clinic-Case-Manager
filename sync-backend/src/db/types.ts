import type { AuditEvent, CDLCaseSyncEnvelope, StoredIPhoneDashboardSnapshot } from "../types";
import type { LabWorkLogEnvelope } from "../validation/labWorkLog";
import type { IPhoneBackupImportSummary } from "../services/iphoneBackupImportService";

export type IPhoneImportSessionStatus =
  | "pending"
  | "dry_run_complete"
  | "committed"
  | "expired"
  | "cancelled"
  | "failed";

export interface IPhoneImportSessionRecord {
  id: string;
  codeHash: string;
  createdByActorId: string;
  createdByRole: AuditEvent["role"];
  status: IPhoneImportSessionStatus;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dryRunSummary: IPhoneBackupImportSummary | null;
  commitSummary: IPhoneBackupImportSummary | null;
  sourceType: IPhoneBackupImportSummary["sourceType"] | null;
}

export interface ImportSessionUpdate {
  status?: IPhoneImportSessionStatus;
  usedAt?: string | null;
  dryRunSummary?: IPhoneBackupImportSummary | null;
  commitSummary?: IPhoneBackupImportSummary | null;
  sourceType?: IPhoneBackupImportSummary["sourceType"] | null;
  updatedAt?: string;
}

export interface ImportSessionUpdateOptions {
  expectedStatuses?: IPhoneImportSessionStatus[];
}

export interface CaseSyncPosition {
  xid: string;
  stableId: string;
}

export interface CaseSyncPageOptions {
  after?: CaseSyncPosition | null;
  limit: number;
  stableIds?: string[];
  descending?: boolean;
  cursorStableId?: string;
}

export interface CaseSyncPage {
  rows: { position: CaseSyncPosition; envelope: CDLCaseSyncEnvelope }[];
  fenceXid: string;
  cursorKnown?: boolean;
  hasWaiting: boolean;
}

export interface CaseStore {
  listCases(includeDeleted?: boolean): Promise<CDLCaseSyncEnvelope[]>;
  getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null>;
  saveCase(envelope: CDLCaseSyncEnvelope, options?: SaveCaseOptions): Promise<CDLCaseSyncEnvelope | null>;
  casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]>;
  readCaseSyncPage(options: CaseSyncPageOptions): Promise<CaseSyncPage>;
  addAuditEvent(event: AuditEvent): Promise<void>;
  listAuditEvents(recordId?: string): Promise<AuditEvent[]>;
  getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null>;
  saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot): Promise<StoredIPhoneDashboardSnapshot>;
  createImportSession(session: IPhoneImportSessionRecord): Promise<IPhoneImportSessionRecord>;
  getImportSession(id: string): Promise<IPhoneImportSessionRecord | null>;
  updateImportSession(
    id: string,
    update: ImportSessionUpdate,
    options?: ImportSessionUpdateOptions
  ): Promise<IPhoneImportSessionRecord | null>;
  close?(): Promise<void>;
}

export interface SaveCaseOptions {
  expectedSyncVersion?: number | null;
  allowIdempotentUpsert?: boolean;
}

export interface SaveLabWorkLogOptions {
  expectedSyncVersion?: number | null;
  allowIdempotentUpsert?: boolean;
}

export interface LabWorkLogStore {
  getLabWorkLog(stableId: string): Promise<LabWorkLogEnvelope | null>;
  saveLabWorkLog(envelope: LabWorkLogEnvelope, options?: SaveLabWorkLogOptions): Promise<LabWorkLogEnvelope | null>;
  labWorkLogsSince(since?: string): Promise<LabWorkLogEnvelope[]>;
  addAuditEvent(event: AuditEvent): Promise<void>;
}

// ─── Doctor-Contact sync storage seam ────────────────────────────────────────
// Defined as a standalone interface so routes can depend on it without touching
// postgres.ts. MemoryCaseStore implements it; the Postgres mapper is a later slice.

import type { DoctorContactEnvelope } from "../validation/doctorContact";

export interface DoctorContactStore {
  upsertDoctorContact(envelope: DoctorContactEnvelope): Promise<DoctorContactEnvelope>;
  listDoctorContacts(includeDeleted?: boolean): Promise<DoctorContactEnvelope[]>;
}

// ─── Pending-Review projection storage seam ──────────────────────────────────

import type { PendingReviewBatch, PendingReviewResolutionRequest } from "../validation/pendingReview";

export interface PendingReviewProjection {
  deviceId: string;
  batch: PendingReviewBatch;
  storedAt: string;
}

export interface StoredResolutionRequest extends PendingReviewResolutionRequest {
  acknowledgedAt: string | null;
}

export interface PendingReviewStore {
  replaceDeviceProjection(deviceId: string, batch: PendingReviewBatch): Promise<PendingReviewProjection>;
  listPendingReviewProjections(): Promise<PendingReviewProjection[]>;
  saveResolutionRequest(request: PendingReviewResolutionRequest): Promise<StoredResolutionRequest>;
  listUnacknowledgedResolutionRequests(): Promise<StoredResolutionRequest[]>;
  acknowledgeResolutionRequests(stableIds: string[], acknowledgedAt: string): Promise<void>;
}

// ─── Patient sync storage seam ───────────────────────────────────────────────
// Defined as a standalone interface so routes can depend on it without touching
// postgres.ts. MemoryCaseStore implements it; the Postgres mapper is a later slice.

import type { PatientEnvelope } from "../validation/patient";

export interface SavePatientOptions {
  expectedSyncVersion?: number | null;
}

export interface PatientStore {
  getPatient(stableId: string): Promise<PatientEnvelope | null>;
  savePatient(envelope: PatientEnvelope, options?: SavePatientOptions): Promise<PatientEnvelope | null>;
  upsertPatient(envelope: PatientEnvelope): Promise<PatientEnvelope>;
  listPatients(includeDeleted?: boolean): Promise<PatientEnvelope[]>;
}

// ─── TaskItem sync storage seam ──────────────────────────────────────────────

import type { TaskItemEnvelope } from "../validation/taskItem";

export interface SaveTaskItemOptions {
  expectedSyncVersion?: number | null;
}

export interface TaskItemStore {
  getTaskItem(stableId: string): Promise<TaskItemEnvelope | null>;
  saveTaskItem(envelope: TaskItemEnvelope, options?: SaveTaskItemOptions): Promise<TaskItemEnvelope | null>;
  upsertTaskItem(envelope: TaskItemEnvelope): Promise<TaskItemEnvelope>;
  listTaskItems(includeDeleted?: boolean): Promise<TaskItemEnvelope[]>;
}

// ─── OperationalAsset sync storage seam ──────────────────────────────────────

import type { OperationalAssetEnvelope } from "../validation/operationalAsset";

export interface OperationalAssetStore {
  upsertOperationalAsset(envelope: OperationalAssetEnvelope): Promise<OperationalAssetEnvelope>;
  listOperationalAssets(includeDeleted?: boolean): Promise<OperationalAssetEnvelope[]>;
}
