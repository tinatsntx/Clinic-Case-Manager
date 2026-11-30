import type { BulkArchivePolicy } from "../config";
import type { ArchiveIntent, BulkArchiveStore } from "./bulkArchive";
import { createHash, randomUUID } from "node:crypto";
import type { StaffLinkStore } from "./staffLinks";
import type { DoctorContactAuthorityStore } from "./doctorContactAuthority";
import { clinicSettingsSectionSchema, defaultClinicSettings, type ClinicSettingsSection, type ClinicSettingsValue } from "../validation/clinicSettings";
import type { Actor, AuditAction, AuditEvent, CDLCaseSyncEnvelope, StoredIPhoneDashboardSnapshot, UpdateSource } from "../types";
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

/** Exact-match criteria for CaseStore.findCaseAuditEvent. */
export interface CaseAuditEventMatch {
  action: AuditAction;
  actorId: string;
  /** Every entry must appear in the row's `changedFields` (PostgreSQL `@>`). */
  changedFields: readonly string[];
}

export interface AuditEventListOptions {
  activeCasesOnly?: boolean;
  action?: AuditAction;
  limit?: number;
}

export interface AuditEventPosition {
  timestamp: string;
  id: string;
}

export interface AuditEventPageOptions extends AuditEventListOptions {
  limit: number;
  after?: AuditEventPosition;
}

export interface PositionedAuditEvent {
  event: AuditEvent;
  position: AuditEventPosition;
}

export interface CaseSyncPosition {
  xid: string;
  stableId: string;
}

export interface ArchivedCasePosition {
  deletedAt: string;
  stableId: string;
}

export interface PositionedCase<Position> {
  position: Position;
  envelope: CDLCaseSyncEnvelope;
}

export interface CaseSyncPageOptions {
  after?: CaseSyncPosition | null;
  limit: number;
  stableIds?: string[];
  descending?: boolean;
  cursorStableId?: string;
}

export interface SyncFeedEpoch {
  feedEpoch: string;
  reason: "initial" | "restore_rebaseline";
}

export const SYNC_FEED_COUNT_LIMIT = 1_000_000;

export interface SyncFeedStatus extends SyncFeedEpoch {
  generation: string;
  snapshotXmax: string;
  hasFutureRows: boolean;
  counts: {
    activeRows: number;
    tombstoneRows: number;
    futureRows: number;
  };
}

export interface CaseSyncPage {
  feedEpoch: string;
  snapshotXmax: string;
  rows: { position: CaseSyncPosition; envelope: CDLCaseSyncEnvelope }[];
  fenceXid: string;
  cursorKnown?: boolean;
  hasWaiting: boolean;
}

export interface CaseStore extends BulkArchiveStore, Partial<DoctorContactAuthorityStore>, StaffLinkStore {
  /** Pin the admission until this feed item commits. Undefined means its rolling window expired. */
  withAdmittedArchive<T>(actorId: string, intent: ArchiveIntent, policy: BulkArchivePolicy, write: () => Promise<T>): Promise<T | undefined>;
  listCases(includeDeleted?: boolean): Promise<CDLCaseSyncEnvelope[]>;
  listActiveCasePage(limit: number, after?: CaseSyncPosition): Promise<{
    feedEpoch: string;
    rows: PositionedCase<CaseSyncPosition>[];
  }>;
  listArchivedCasePage(limit: number, after?: ArchivedCasePosition): Promise<PositionedCase<ArchivedCasePosition>[]>;
  getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null>;
  listArchivedCaseIds(stableIds: string[]): Promise<string[]>;
  saveCase(envelope: CDLCaseSyncEnvelope, options?: SaveCaseOptions): Promise<CDLCaseSyncEnvelope | null>;
  /**
   * The only write that changes a case's archive state (`sync.deletedAt`). One version-checked
   * update plus its audit row, committed together:
   * - matches only when the row exists, `sync_version = expectedSyncVersion`, and the case is
   *   active (archive) or archived (unarchive); otherwise returns null and writes no audit row;
   * - on a match, sets `deletedAt` to `timestamp` (archive) or null (unarchive), increments
   *   `syncVersion`, sets `baseSyncVersion` to the matched version, `updatedAt` to `timestamp`,
   *   `updatedByUserId` to `audit.actorId`, and inserts `audit` in the same atomic write;
   * - if the audit insert fails, the case update is rolled back and the error is thrown.
   */
  applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null>;
  casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]>;
  readCaseSyncPage(options: CaseSyncPageOptions): Promise<CaseSyncPage>;
  readSyncFeedEpoch(): Promise<SyncFeedEpoch>;
  syncFeedStatus(): Promise<SyncFeedStatus>;
  /** Runs one push item's epoch check, case write and audit in a single transaction. */
  withSyncFeedItemTransaction<T>(stableId: string | null, write: () => Promise<T>): Promise<T>;
  addAuditEvent(event: AuditEvent): Promise<void>;
  listAuditEvents(recordId?: string, options?: AuditEventListOptions): Promise<AuditEvent[]>;
  listAuditEventPage(recordId: string | undefined, options: AuditEventPageOptions): Promise<PositionedAuditEvent[]>;
  /**
   * The audit event for one record with this `action` and `actorId` whose `changedFields` contain
   * every entry of `changedFields`, or null. The match does not depend on audit timestamp order
   * (newest timestamp, then highest `id`, only picks among several matches); uses
   * audit_events_record_id_idx (record_id, timestamp DESC).
   */
  findCaseAuditEvent(recordId: string, match: CaseAuditEventMatch): Promise<AuditEvent | null>;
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

export type CaseArchiveTransitionKind = "archive" | "unarchive";

export interface CaseArchiveTransition {
  kind: CaseArchiveTransitionKind;
  stableId: string;
  expectedSyncVersion: number;
  /** Server time; becomes `updatedAt` (and `deletedAt` for archive) and must equal `audit.timestamp`. */
  timestamp: string;
  updateSource: UpdateSource;
  sourceDeviceId: string | null;
  /** Written only if the version-checked update matches. `recordId` must equal `stableId`. */
  audit: AuditEvent;
}

/** Throws when a transition's audit row does not describe that transition. */
export function assertCaseArchiveTransitionAudit(transition: CaseArchiveTransition): void {
  if (transition.audit.recordId !== transition.stableId) {
    throw new Error("Archive transition audit must reference the transitioned case.");
  }
  if (transition.audit.timestamp !== transition.timestamp) {
    throw new Error("Archive transition audit must use the transition timestamp.");
  }
  if (!Number.isInteger(transition.expectedSyncVersion) || transition.expectedSyncVersion < 0) {
    throw new Error("Archive transition requires a non-negative integer expected sync version.");
  }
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

export type ClinicSettingsRecord = ClinicSettingsValue & {
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

export interface ClinicSettingsStore {
  getClinicSettings(): Promise<ClinicSettingsRecord[]>;
  getClinicSettings(section: ClinicSettingsSection): Promise<ClinicSettingsRecord>;
  saveClinicSettings(
    settings: ClinicSettingsValue,
    expectedVersion: number,
    actor: Pick<Actor, "id" | "role">
  ): Promise<ClinicSettingsRecord | null>;
}

export function clinicSettingsWithDefaults(
  records: ClinicSettingsRecord[],
  section?: ClinicSettingsSection
): ClinicSettingsRecord[] {
  const sections = section === undefined ? clinicSettingsSectionSchema.options : [section];
  return sections.map((name) => records.find((record) => record.section === name) ?? {
    ...defaultClinicSettings(name),
    version: 0,
    updatedAt: null,
    updatedBy: null
  });
}

// One stable audit record ID per section. Keep these IDs across storage and API changes.
const clinicSettingsAuditIds: Record<ClinicSettingsSection, string> = {
  turnaround_rules: "12bdb162-b3a1-4715-a335-43a5af1db39e",
  labs: "ff97513d-1436-4e8e-871e-106ed6ab8960",
  pan_colors: "fb220961-be19-4d14-88aa-63426168b362"
};

export function clinicSettingsAuditEvent(section: ClinicSettingsSection, actor: Pick<Actor, "id" | "role">): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action: "clinic_settings_update",
    recordId: clinicSettingsAuditIds[section],
    sourceClient: "web",
    timestamp: new Date().toISOString(),
    changedFields: ["value"]
  };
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

export function pendingReviewPushAudit(deviceId: string, actor: Pick<Actor, "id" | "role">, timestamp: string): AuditEvent {
  // The projection is keyed by a client device string, while audit IDs are UUIDs.
  const digest = createHash("sha256").update("pending-review-projection:").update(deviceId).digest("hex");
  const recordId = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action: "iphone_pending_review_push",
    recordId,
    sourceClient: "iphone",
    timestamp,
    changedFields: ["items"]
  };
}

export interface PendingReviewStore {
  replaceDeviceProjection(deviceId: string, batch: PendingReviewBatch, actor: Pick<Actor, "id" | "role">): Promise<PendingReviewProjection>;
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

export type DeviceRecordEnvelope = PatientEnvelope | TaskItemEnvelope | DoctorContactEnvelope | OperationalAssetEnvelope;
export type DeviceRecordType = DeviceRecordEnvelope["recordType"];
export type DeviceRecordConflict = NonNullable<DeviceRecordEnvelope["sync"]["conflict"]>;

export type DeviceRecordPushResult =
  | { status: "upserted" | "unchanged"; syncVersion: number }
  | { status: "sync_conflict" | "backend_deleted" | "unknown_base_version" };

export interface DeviceRecordPushStore extends BulkArchiveStore {
  getPatient(stableId: string): Promise<PatientEnvelope | null>;
  getTaskItem(stableId: string): Promise<TaskItemEnvelope | null>;
  getDoctorContact(stableId: string): Promise<DoctorContactEnvelope | null>;
  getOperationalAsset(stableId: string): Promise<OperationalAssetEnvelope | null>;
  applyDeviceRecordPushWrite(
    envelope: DeviceRecordEnvelope,
    actor: Pick<Actor, "id" | "role">
  ): Promise<DeviceRecordPushResult>;
  /** Returns false if the conflict's server version no longer identifies the stored row. */
  setDeviceRecordConflict(
    recordType: DeviceRecordType,
    stableId: string,
    conflict: DeviceRecordConflict,
    actor: Pick<Actor, "id" | "role">
  ): Promise<boolean>;
}

export interface OperationalAssetStore {
  upsertOperationalAsset(envelope: OperationalAssetEnvelope): Promise<OperationalAssetEnvelope>;
  listOperationalAssets(includeDeleted?: boolean): Promise<OperationalAssetEnvelope[]>;
}
