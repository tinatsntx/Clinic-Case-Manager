import type { BulkArchivePolicy } from "../config";
import { archiveAllowance, archiveCharges, archiveHoldAudit, chargesForArchiveAudit, exceedsAllowance, type ArchiveIntent } from "./bulkArchive";
import { AsyncLocalStorage } from "node:async_hooks";
import { createPostgresPool } from "./pool";
import type {
  Actor,
  AuditEvent,
  CDLCaseSyncEnvelope,
  IPhoneDashboardCounts,
  IPhoneDashboardOverdueDetails,
  StoredIPhoneDashboardSnapshot
} from "../types";
import type { LabPauseInterval, LabTaskStepTiming, LabWorkLogEnvelope } from "../validation/labWorkLog";
import { clinicSettingsSchema, type ClinicSettingsSection, type ClinicSettingsValue } from "../validation/clinicSettings";
import {
  checkStaffLinkMutation, nextStaffLink, publicStaffLink, type StaffLinkEdit, type StaffLinkMutation,
  type StaffLoginScope, type StoredStaffLink
} from "./staffLinks";
import type { DoctorContactEdit, DoctorContactEnvelope, DoctorContactItem } from "../validation/doctorContact";
import type { PendingReviewBatch, PendingReviewItem, PendingReviewResolutionRequest } from "../validation/pendingReview";
import type { PatientEnvelope } from "../validation/patient";
import type { TaskItemEnvelope } from "../validation/taskItem";
import type { OperationalAssetEnvelope } from "../validation/operationalAsset";
import {
  contactEditableFields, doctorContactAudit, type DoctorContactAuthorityStore, type DoctorContactMutation,
  type DoctorContactPage, type DoctorContactRead, type DoctorContactTombstone
} from "./doctorContactAuthority";
import { deviceRecordAudit, deviceRecordConflictMetadata, deviceRecordFieldValue, deviceRecordProjection } from "./deviceRecordPush";
import {
  assertCaseArchiveTransitionAudit,
  clinicSettingsAuditEvent,
  clinicSettingsWithDefaults,
  pendingReviewPushAudit,
  type ClinicSettingsRecord,
  type ClinicSettingsStore,
  SYNC_FEED_COUNT_LIMIT,
  type AuditEventListOptions,
  type AuditEventPageOptions,
  type AuditEventPosition,
  type PositionedAuditEvent,
  type CaseArchiveTransition,
  type CaseAuditEventMatch,
  type CaseStore,
  type ArchivedCasePosition,
  type CaseSyncPosition,
  type PositionedCase,
  type CaseSyncPage,
  type CaseSyncPageOptions,
  type DeviceRecordConflict,
  type DeviceRecordEnvelope,
  type DeviceRecordPushResult,
  type DeviceRecordPushStore,
  type DeviceRecordType,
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

type CaseRow = Record<string, unknown>;
type QueryResult = { rows: CaseRow[] };

interface Queryable {
  query(text: string, values?: unknown[]): Promise<QueryResult>;
}

interface QueryableConnection extends Queryable {
  on?(event: "error", listener: (error: Error) => void): unknown;
  removeListener?(event: "error", listener: (error: Error) => void): unknown;
  release(destroy?: boolean): void;
}

export interface QueryablePool extends Queryable {
  connect?(): Promise<QueryableConnection>;
  end(): Promise<void>;
}

const archiveLockTimeout = "SET LOCAL lock_timeout = '3s'";
const archiveStatementTimeout = "SET LOCAL statement_timeout = '4s'";
// Keep hold and held-batch summary audits from delaying a destructive rejection.
const heldAuditLockTimeout = "SET LOCAL lock_timeout = '25ms'";
const pruneArchiveAdmissions = `
  DELETE FROM iphone_archive_admissions a USING (
    SELECT scope, item FROM iphone_archive_admissions
    WHERE admitted_at <= statement_timestamp() - interval '1 day'
    ORDER BY admitted_at LIMIT 1000 FOR UPDATE SKIP LOCKED
  ) expired WHERE a.scope = expired.scope AND a.item = expired.item
`;

function archiveLockUnavailable(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "55P03";
}

async function lockArchiveScopes(connection: Queryable, scopes: string[], purpose: "admission" | "write"): Promise<void> {
  await connection.query(archiveLockTimeout);
  // Admissions must see all earlier reservations and in-flight refreshes. Admitted
  // writes may overlap each other and rely on the record's version check.
  const lock = purpose === "admission" ? "pg_advisory_xact_lock" : "pg_advisory_xact_lock_shared";
  // Sort the actual lock keys so overlapping multi-device batches always acquire
  // them in the same order, including in the event of a hash collision.
  await connection.query(`
    SELECT ${lock}(lock_key) FROM (
      SELECT DISTINCT hashtextextended('iphone-archive:' || scope, 0) AS lock_key
      FROM unnest($1::text[]) AS scopes(scope) ORDER BY lock_key
    ) ordered_keys`, [scopes]);
}

const currentSyncFeedEpoch = `
  SELECT feed_epoch::text AS feed_epoch, generation::text AS generation_text, reason
  FROM sync_feed_epochs ORDER BY generation DESC LIMIT 1
`;

function syncFeedEpochFromRow(row: CaseRow | undefined): SyncFeedEpoch {
  if (typeof row?.feed_epoch !== "string" || (row.reason !== "initial" && row.reason !== "restore_rebaseline")) {
    throw new Error("Case sync feed epoch is unavailable.");
  }
  return { feedEpoch: row.feed_epoch, reason: row.reason };
}

function nullableIso(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return new Date(value as string).toISOString();
}

function nullableStringArray(value: unknown): string[] | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    const strings = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    return strings.length ? strings : null;
  }
  if (typeof value === "string") {
    try {
      return nullableStringArray(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return null;
}

function rowToEnvelope(row: CaseRow): CDLCaseSyncEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: stableId,
      caseDate: new Date(row.case_date as string).toISOString(),
      direction: row.direction as "Incoming" | "Outgoing",
      status: row.status as "intake" | "at-CDL" | "completed" | "rework" | "partial-return",
      providerName: String(row.provider_name),
      patientIdentifier: String(row.patient_identifier),
      caseType: String(row.case_type),
      priority: row.priority as "routine" | "urgent" | "rush",
      labName: String(row.lab_name),
      doctorCaseId: (row.doctor_case_id as string | null) ?? null,
      digitalCase: (row.digital_case as boolean | null) ?? null,
      deliveryMode: (row.delivery_mode as string | null) ?? null,
      product: (row.product as string | null) ?? null,
      tooth: (row.tooth as string | null) ?? null,
      shade: (row.shade as string | null) ?? null,
      shipDate: nullableIso(row.ship_date),
      estimatedArrivalAtCdl: nullableIso(row.estimated_arrival_at_cdl),
      requestedReturnDate: nullableIso(row.requested_return_date),
      nextWalkoverDate: nullableIso(row.next_walkover_date),
      sentToCdlAt: nullableIso(row.sent_to_cdl_at),
      receivedFromCdlAt: nullableIso(row.received_from_cdl_at),
      completedAt: nullableIso(row.completed_at),
      cdlLastStatusRequestSentAt: nullableIso(row.cdl_last_status_request_sent_at),
      cdlFollowUpResponseSummary: (row.cdl_follow_up_response_summary as string | null) ?? null,
      cdlPromisedReturnDate: nullableIso(row.cdl_promised_return_date),
      cdlFollowUpAfterDate: nullableIso(row.cdl_follow_up_after_date),
      cdlFollowUpRecordedAt: nullableIso(row.cdl_follow_up_recorded_at),
      cdlPartialReturnRecords: nullableStringArray(row.cdl_partial_return_records),
      needsReview: Boolean(row.needs_review)
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null ? null : Number(row.base_sync_version),
      updateSource: row.update_source as CDLCaseSyncEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: (row.conflict_metadata as CDLCaseSyncEnvelope["sync"]["conflict"]) ?? null
    }
  };
}

function jsonValue<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === "string") {
    return JSON.parse(value) as T;
  }
  return value as T;
}

const LAB_WORK_LOG_COLUMNS = [
  "stable_id",
  "status",
  "doctor_name",
  "patient_display_key",
  "task_type_keys",
  "primary_task_type_key",
  "work_unit_count",
  "batch_work_count",
  "received_at",
  "due_at",
  "started_at",
  "paused_at",
  "completed_at",
  "paused_duration_seconds",
  "pause_intervals",
  "active_task_step_key",
  "active_task_step_started_at",
  "auto_resume_at",
  "task_step_timings",
  "linked_cdl_case_number",
  "created_by_tech",
  "completed_by_tech",
  "created_at",
  "updated_at",
  "is_archived",
  "deleted_at",
  "last_synced_at",
  "sync_version",
  "base_sync_version",
  "update_source",
  "source_device_id",
  "updated_by_user_id",
  "conflict_metadata"
].join(", ");

export function rowToLabWorkLogEnvelope(row: CaseRow): LabWorkLogEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "labWorkLog",
    record: {
      id: stableId,
      source: "inHouseLab",
      status: row.status as LabWorkLogEnvelope["record"]["status"],
      doctorName: String(row.doctor_name),
      patientDisplayKey: String(row.patient_display_key),
      taskTypeKeys: row.task_type_keys as string[],
      primaryTaskTypeKey: (row.primary_task_type_key as string | null) ?? null,
      workUnitCount: row.work_unit_count === null || row.work_unit_count === undefined ? null : Number(row.work_unit_count),
      batchWorkCount: row.batch_work_count === null || row.batch_work_count === undefined ? null : Number(row.batch_work_count),
      receivedAt: new Date(row.received_at as string).toISOString(),
      dueAt: nullableIso(row.due_at),
      startedAt: nullableIso(row.started_at),
      pausedAt: nullableIso(row.paused_at),
      completedAt: nullableIso(row.completed_at),
      pausedDurationSeconds: row.paused_duration_seconds === null || row.paused_duration_seconds === undefined
        ? null
        : Number(row.paused_duration_seconds),
      pauseIntervals: jsonValue<LabPauseInterval[]>(row.pause_intervals, []),
      activeTaskStepKey: (row.active_task_step_key as string | null) ?? null,
      activeTaskStepStartedAt: nullableIso(row.active_task_step_started_at),
      autoResumeAt: nullableIso(row.auto_resume_at),
      taskStepTimings: jsonValue<LabTaskStepTiming[]>(row.task_step_timings, []),
      linkedCDLCaseNumber: (row.linked_cdl_case_number as string | null) ?? null,
      createdByTech: (row.created_by_tech as string | null) ?? null,
      completedByTech: (row.completed_by_tech as string | null) ?? null,
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      isArchived: Boolean(row.is_archived)
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null || row.base_sync_version === undefined ? null : Number(row.base_sync_version),
      updateSource: row.update_source as LabWorkLogEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: jsonValue<LabWorkLogEnvelope["sync"]["conflict"]>(row.conflict_metadata, null)
    }
  };
}

function rowToClinicSettings(row: CaseRow): ClinicSettingsRecord {
  return {
    ...clinicSettingsSchema.parse({ section: row.section, value: row.value }),
    version: Number(row.version),
    updatedAt: nullableIso(row.updated_at),
    updatedBy: row.updated_by as string
  };
}

function rowToAuditEvent(row: CaseRow): AuditEvent {
  return {
    id: String(row.id),
    actorId: String(row.actor_id),
    role: row.role as AuditEvent["role"],
    action: row.action as AuditEvent["action"],
    recordId: String(row.record_id),
    sourceClient: String(row.source_client),
    timestamp: new Date(row.timestamp as string).toISOString(),
    changedFields: (row.changed_fields as string[]) ?? []
  };
}

function summaryJson(value: unknown): IPhoneImportSessionRecord["dryRunSummary"] {
  return value && typeof value === "object" ? (value as IPhoneImportSessionRecord["dryRunSummary"]) : null;
}

function rowToImportSession(row: CaseRow): IPhoneImportSessionRecord {
  return {
    id: String(row.id),
    codeHash: String(row.code_hash),
    createdByActorId: String(row.created_by_actor_id),
    createdByRole: row.created_by_role as IPhoneImportSessionRecord["createdByRole"],
    status: row.status as IPhoneImportSessionRecord["status"],
    expiresAt: new Date(row.expires_at as string).toISOString(),
    usedAt: nullableIso(row.used_at),
    createdAt: new Date(row.created_at as string).toISOString(),
    updatedAt: new Date(row.updated_at as string).toISOString(),
    dryRunSummary: summaryJson(row.dry_run_summary),
    commitSummary: summaryJson(row.commit_summary),
    sourceType: (row.source_type as IPhoneImportSessionRecord["sourceType"]) ?? null
  };
}

function dashboardCountsJson(value: unknown): IPhoneDashboardCounts {
  if (value && typeof value === "object") {
    return value as IPhoneDashboardCounts;
  }
  if (typeof value === "string") {
    return JSON.parse(value) as IPhoneDashboardCounts;
  }
  throw new Error("Invalid iPhone dashboard counts row");
}

function dashboardOverdueDetailsJson(value: unknown): IPhoneDashboardOverdueDetails | null {
  if (value === null || value === undefined) return null;
  if (value && typeof value === "object") {
    return value as IPhoneDashboardOverdueDetails;
  }
  if (typeof value === "string") {
    return JSON.parse(value) as IPhoneDashboardOverdueDetails;
  }
  throw new Error("Invalid iPhone dashboard overdue details row");
}

function rowToIPhoneDashboardSnapshot(row: CaseRow): StoredIPhoneDashboardSnapshot {
  const schemaVersion = Number(row.schema_version) === 2 ? 2 : 1;
  const base = {
    source: "iphone_dashboard",
    capturedAt: new Date(row.captured_at as string).toISOString(),
    deviceId: (row.device_id as string | null) ?? null,
    counts: dashboardCountsJson(row.counts),
    updatedAt: new Date(row.updated_at as string).toISOString(),
    updatedByActorId: String(row.updated_by_actor_id)
  } as const;
  if (schemaVersion === 2) {
    const overdue = dashboardOverdueDetailsJson(row.overdue_details);
    if (!overdue) throw new Error("Missing iPhone dashboard overdue details row");
    return { ...base, schemaVersion: 2, overdue };
  }
  return { ...base, schemaVersion: 1 };
}

// ─── Doctor-Contact column list ───────────────────────────────────────────────

const DOCTOR_CONTACT_COLUMNS = [
  "stable_id",
  "contract_version",
  "record_type",
  "doctor_display_name",
  "email_to",
  "email_cc",
  "send_daily_report",
  "preferred_timezone",
  "created_at",
  "updated_at",
  "deleted_at",
  "last_synced_at",
  "sync_version",
  "base_sync_version",
  "update_source",
  "source_device_id",
  "updated_by_user_id",
  "conflict_metadata"
].join(", ");

function rowToDoctorContactItem(row: CaseRow): DoctorContactItem {
  return {
    id: String(row.stable_id),
    name: String(row.doctor_display_name),
    practice: row.practice as string | null,
    phone: row.phone as string | null,
    email: row.email as string | null,
    emailCc: [row.email_cc, ...(row.email_cc_tail as string[])].filter((value): value is string => typeof value === "string"),
    sendDailyReport: Boolean(row.send_daily_report),
    preferredTimezone: row.preferred_timezone == null ? undefined : String(row.preferred_timezone),
    syncVersion: Number(row.sync_version),
    createdAt: new Date(row.created_at as string).toISOString(),
    updatedAt: new Date(row.updated_at as string).toISOString()
  };
}

function rowToDoctorContactTombstone(row: CaseRow): DoctorContactTombstone {
  return {
    stableId: String(row.stable_id),
    syncVersion: Number(row.sync_version),
    deletedAt: new Date(row.deleted_at as string).toISOString()
  };
}

export function rowToDoctorContactEnvelope(row: CaseRow): DoctorContactEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "doctorContact",
    record: {
      id: stableId,
      doctorDisplayName: String(row.doctor_display_name),
      emailTo: String(row.email_to),
      emailCC: (row.email_cc as string | null) ?? null,
      sendDailyReport: Boolean(row.send_daily_report),
      preferredTimezone: (row.preferred_timezone as string | null) ?? null,
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString()
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null || row.base_sync_version === undefined ? null : Number(row.base_sync_version),
      updateSource: row.update_source as DoctorContactEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: jsonValue<DoctorContactEnvelope["sync"]["conflict"]>(row.conflict_metadata, null)
    }
  };
}

// ─── Patient column list ──────────────────────────────────────────────────────

const PATIENT_COLUMNS = [
  "stable_id",
  "contract_version",
  "record_type",
  "last4",
  "risk_level",
  "display_key",
  "created_at",
  "updated_at",
  "deleted_at",
  "last_synced_at",
  "sync_version",
  "base_sync_version",
  "update_source",
  "source_device_id",
  "updated_by_user_id",
  "conflict_metadata"
].join(", ");

export function rowToPatientEnvelope(row: CaseRow): PatientEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "patient",
    record: {
      id: stableId,
      last4: String(row.last4),
      riskLevel: row.risk_level as PatientEnvelope["record"]["riskLevel"],
      displayKey: String(row.display_key),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString()
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null || row.base_sync_version === undefined ? null : Number(row.base_sync_version),
      updateSource: row.update_source as PatientEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: jsonValue<PatientEnvelope["sync"]["conflict"]>(row.conflict_metadata, null)
    }
  };
}

// ─── TaskItem column list ─────────────────────────────────────────────────────

const TASK_ITEM_COLUMNS = [
  "stable_id",
  "contract_version",
  "record_type",
  "patient_id",
  "due_date",
  "status",
  "created_at",
  "updated_at",
  "deleted_at",
  "last_synced_at",
  "sync_version",
  "base_sync_version",
  "update_source",
  "source_device_id",
  "updated_by_user_id",
  "conflict_metadata"
].join(", ");

export function rowToTaskItemEnvelope(row: CaseRow): TaskItemEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "taskItem",
    record: {
      id: stableId,
      patientId: (row.patient_id as string | null) ?? null,
      dueDate: nullableIso(row.due_date),
      status: row.status as TaskItemEnvelope["record"]["status"],
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString()
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null || row.base_sync_version === undefined ? null : Number(row.base_sync_version),
      updateSource: row.update_source as TaskItemEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: jsonValue<TaskItemEnvelope["sync"]["conflict"]>(row.conflict_metadata, null)
    }
  };
}

// ─── OperationalAsset column list ─────────────────────────────────────────────

const OPERATIONAL_ASSET_COLUMNS = [
  "stable_id",
  "contract_version",
  "record_type",
  "template_key",
  "name",
  "category_key",
  "status_key",
  "manufacturer",
  "model_name",
  "serial_number",
  "asset_tag",
  "location",
  "system_url",
  "vendor_name",
  "installed_at",
  "calibration_due_at",
  "preventive_maintenance_due_at",
  "service_follow_up_at",
  "warranty_expires_at",
  "license_renews_at",
  "record_review_due_at",
  "service_ticket_reference",
  "repeated_issue_count",
  "created_at",
  "updated_at",
  "deleted_at",
  "last_synced_at",
  "sync_version",
  "base_sync_version",
  "update_source",
  "source_device_id",
  "updated_by_user_id",
  "conflict_metadata"
].join(", ");

export function rowToOperationalAssetEnvelope(row: CaseRow): OperationalAssetEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "operationalAsset",
    record: {
      id: stableId,
      templateKey: (row.template_key as string | null) ?? null,
      name: String(row.name),
      categoryKey: row.category_key as OperationalAssetEnvelope["record"]["categoryKey"],
      statusKey: row.status_key as OperationalAssetEnvelope["record"]["statusKey"],
      manufacturer: (row.manufacturer as string | null) ?? null,
      modelName: (row.model_name as string | null) ?? null,
      serialNumber: (row.serial_number as string | null) ?? null,
      assetTag: (row.asset_tag as string | null) ?? null,
      location: (row.location as string | null) ?? null,
      systemURL: (row.system_url as string | null) ?? null,
      vendorName: (row.vendor_name as string | null) ?? null,
      installedAt: nullableIso(row.installed_at),
      calibrationDueAt: nullableIso(row.calibration_due_at),
      preventiveMaintenanceDueAt: nullableIso(row.preventive_maintenance_due_at),
      serviceFollowUpAt: nullableIso(row.service_follow_up_at),
      warrantyExpiresAt: nullableIso(row.warranty_expires_at),
      licenseRenewsAt: nullableIso(row.license_renews_at),
      recordReviewDueAt: nullableIso(row.record_review_due_at),
      serviceTicketReference: (row.service_ticket_reference as string | null) ?? null,
      repeatedIssueCount: Number(row.repeated_issue_count),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString()
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null || row.base_sync_version === undefined ? null : Number(row.base_sync_version),
      updateSource: row.update_source as OperationalAssetEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: jsonValue<OperationalAssetEnvelope["sync"]["conflict"]>(row.conflict_metadata, null)
    }
  };
}

// ─── Pending-review row helpers ──────────────────────────────────────────────

function rowToStoredResolutionRequest(row: CaseRow): StoredResolutionRequest {
  return {
    contractVersion: 1,
    recordType: "pendingReviewResolutionRequest",
    stableId: String(row.stable_id),
    choice: row.choice as PendingReviewResolutionRequest["choice"],
    requestedAt: new Date(row.requested_at as string).toISOString(),
    requestedByUserId: String(row.requested_by_user_id),
    acknowledgedAt: row.acknowledged_at !== null && row.acknowledged_at !== undefined
      ? new Date(row.acknowledged_at as string).toISOString()
      : null
  };
}

function rowToPendingReviewItem(row: CaseRow): PendingReviewItem {
  return {
    stableId: String(row.stable_id),
    conflictingFields: (row.conflicting_fields as string[]) ?? [],
    serverSyncVersion: row.server_sync_version === null || row.server_sync_version === undefined ? null : Number(row.server_sync_version),
    clientBaseSyncVersion: row.client_base_sync_version === null || row.client_base_sync_version === undefined ? null : Number(row.client_base_sync_version),
    reason: String(row.reason) as PendingReviewItem["reason"],
    detectedAt: nullableIso(row.detected_at),
    deviceId: (row.device_id as string | null) ?? null
  };
}

// $2 is cast to bigint: an untyped parameter compared with the integer sync_version column is
// inferred as integer, so binding a valid but out-of-range stale version (> 2147483647) would fail
// with 22003 instead of matching no row. Comparing as bigint keeps it a clean version miss.
export function caseArchiveTransitionSql(kind: CaseArchiveTransition["kind"]): string {
  const archiveStatePredicate = kind === "archive" ? "deleted_at IS NULL" : "deleted_at IS NOT NULL";
  const nextDeletedAt = kind === "archive" ? "$3::timestamptz" : "NULL";
  return `WITH transitioned AS (
      UPDATE cdl_cases SET
        deleted_at = ${nextDeletedAt},
        updated_at = $3::timestamptz,
        sync_version = sync_version + 1,
        base_sync_version = sync_version,
        update_source = $4,
        source_device_id = $5,
        updated_by_user_id = $6,
        conflict_metadata = 'null'::jsonb,
        sync_xid = pg_current_xact_id()
      WHERE stable_id = $1 AND sync_version = $2::bigint AND ${archiveStatePredicate}
      RETURNING *
    ), transition_audit AS (
      INSERT INTO audit_events (
        id, actor_id, role, action, record_id, source_client, timestamp, changed_fields
      )
      SELECT $7, $6, $8, $9, transitioned.stable_id, $10, $3::timestamptz, $11
      FROM transitioned
      RETURNING id
    )
    SELECT transitioned.*, (SELECT count(*) FROM transition_audit) AS archive_transition_audit_rows
    FROM transitioned`;
}

function staffLinkEdit(row: Record<string, unknown>): StaffLinkEdit {
  return { active: row.active === true, doctorContactId: row.doctor_contact_id == null ? null : String(row.doctor_contact_id) };
}

function rowToStaffLink(row: Record<string, unknown>): StoredStaffLink {
  return {
    ...staffLinkEdit(row), id: String(row.id), loginKey: String(row.login_key), version: Number(row.version),
    updatedAt: new Date(row.updated_at as string).toISOString(), updatedBy: String(row.updated_by)
  };
}

export class PostgresCaseStore implements CaseStore, LabWorkLogStore, DoctorContactStore, DoctorContactAuthorityStore, PendingReviewStore, PatientStore, TaskItemStore, OperationalAssetStore, ClinicSettingsStore, DeviceRecordPushStore {
  private readonly connectionPool: QueryablePool;
  private readonly ownsPool: boolean;
  private readonly feedWriteConnection = new AsyncLocalStorage<QueryableConnection>();
  private archiveMaintenanceTimer?: ReturnType<typeof setInterval>;

  constructor(databaseUrl: string, pool?: QueryablePool, options?: { ownsPool?: boolean }) {
    this.ownsPool = options?.ownsPool ?? true;
    this.connectionPool = pool ?? createPostgresPool({
      connectionString: databaseUrl,
      ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
    });
  }

  private get pool(): Queryable {
    return this.feedWriteConnection.getStore() ?? this.connectionPool;
  }

  async withSyncFeedItemTransaction<T>(_stableId: string | null, write: () => Promise<T>): Promise<T> {
    return this.withTransaction(async (connection) => {
      // The rebaseline publisher takes SHARE ROW EXCLUSIVE on this table before
      // inserting an epoch. Acquire our lock before reading that epoch.
      await connection.query("LOCK TABLE cdl_cases IN ROW EXCLUSIVE MODE");
      return this.feedWriteConnection.run(connection, write);
    });
  }

  async restoreIfEligible<T>(stableId: string, restore: (connection: Queryable) => Promise<T>): Promise<T> {
    return this.withTransaction(async connection => {
      // Historical and audit-only writers do not acquire a per-case advisory lock.
      // Fence inserts only while rechecking and restoring this candidate. A stalled
      // client or query must release the fence so other audit writers can proceed.
      await connection.query("SET LOCAL statement_timeout = '3s'");
      await connection.query("SET LOCAL idle_in_transaction_session_timeout = '3s'");
      // Use the statement timeout for lock waits. Only an immediate NOWAIT
      // row conflict should surface as 55P03.
      await connection.query("SET LOCAL lock_timeout = 0");
      await connection.query("LOCK TABLE audit_events IN SHARE ROW EXCLUSIVE MODE");
      await connection.query("SELECT stable_id FROM cdl_cases WHERE stable_id = $1 FOR UPDATE NOWAIT", [stableId]);
      return this.feedWriteConnection.run(connection, () => restore(connection));
    });
  }

  private async withTransaction<T>(write: (connection: QueryableConnection) => Promise<T>): Promise<T> {
    if (!this.connectionPool.connect) throw new Error("Write requires a transactional pool.");
    const connection = await this.connectionPool.connect();
    let destroy = false;
    // An idle transaction timeout arrives as an asynchronous FATAL. The next pg
    // query only reports a closed client, so keep the original SQLSTATE.
    let connectionError: Error | undefined;
    const onError = (error: Error) => { connectionError ??= error; };
    connection.on?.("error", onError);
    try {
      await connection.query("BEGIN");
      const result = await write(connection);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await connection.query("ROLLBACK");
      } catch {
        destroy = true;
      }
      throw connectionError ?? error;
    } finally {
      connection.removeListener?.("error", onError);
      connection.release(destroy || Boolean(connectionError));
    }
  }

  async admitArchiveBatch(actor: Pick<Actor, "id" | "role">, intents: ArchiveIntent[], policy: BulkArchivePolicy) {
    const charges = archiveCharges(actor.id, intents);
    const scopes = [...new Set(charges.map(row => row.scope))];
    const decision = await this.withTransaction(async connection => {
      await connection.query(archiveStatementTimeout);
      await lockArchiveScopes(connection, scopes, "admission");
      const recent = await connection.query(
        `SELECT scope, item FROM iphone_archive_admissions WHERE scope = ANY($1::text[])
         AND admitted_at > statement_timestamp() - $2 * interval '1 minute'`, [scopes, policy.windowMinutes]
      );
      const deviceTags = [...new Set(intents.flatMap(intent => intent.deviceId ? ["clientId:" + intent.deviceId] : []))];
      const audits = await connection.query(
        `SELECT id, actor_id, record_id, changed_fields FROM audit_events
         WHERE action = 'iphone_sync_archive' AND timestamp > statement_timestamp() - $1 * interval '1 minute'
         AND (actor_id = $2 OR changed_fields && $3::text[])`, [policy.windowMinutes, actor.id, deviceTags]
      );
      const charged = recent.rows.map(row => ({ scope: String(row.scope), item: String(row.item) }));
      for (const row of audits.rows) {
        charged.push(...chargesForArchiveAudit(String(row.id), String(row.actor_id), String(row.record_id), row.changed_fields as string[]));
      }
      const sampleCap = Math.max(100, Math.ceil(((policy.maxItems + 1) * 100) / Math.max(1, policy.percent)));
      const active = await connection.query(
        "SELECT count(*) FROM (SELECT 1 FROM cdl_cases WHERE deleted_at IS NULL LIMIT $1) AS active_sample",
        [sampleCap]
      );
      const limit = archiveAllowance(Number(active.rows[0].count), policy);
      const held = exceedsAllowance(charged, charges, limit);
      if (!held) {
        await connection.query(
          `INSERT INTO iphone_archive_admissions (scope, item, admitted_at)
           SELECT scope, item, statement_timestamp() FROM jsonb_to_recordset($1) AS r(scope text, item text)
           ON CONFLICT (scope, item) DO UPDATE SET admitted_at = EXCLUDED.admitted_at`, [JSON.stringify(charges)]
        );
      }
      await connection.query(pruneArchiveAdmissions);
      return { held, limit };
    });
    if (decision.held) await this.addAuditEvent(archiveHoldAudit(actor, intents.length, decision.limit));
    return !decision.held;
  }

  startArchiveAdmissionMaintenance(onError: () => void): void {
    if (this.archiveMaintenanceTimer) return;
    let running = false;
    this.archiveMaintenanceTimer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await this.withTransaction(async connection => {
          await connection.query(archiveLockTimeout);
          await connection.query(archiveStatementTimeout);
          const { rows } = await connection.query("SELECT to_regclass('iphone_archive_admissions') IS NOT NULL AS ready");
          if (rows[0].ready) await connection.query(pruneArchiveAdmissions);
        });
      } catch {
        onError();
      } finally {
        running = false;
      }
    }, 15 * 60_000);
    this.archiveMaintenanceTimer.unref();
  }

  async withAdmittedArchive<T>(actorId: string, intent: ArchiveIntent, policy: BulkArchivePolicy, write: () => Promise<T>) {
    const pinAndWrite = async (connection: QueryableConnection) => {
      // A case item shares its transaction with the feed epoch check.
      // Undo all partial item work and recover the transaction before reporting a hold.
      await connection.query("SAVEPOINT archive_item");
      try {
        return await this.pinArchiveReservation(connection, actorId, intent, policy, () => this.feedWriteConnection.run(connection, write));
      } catch (error) {
        if (!archiveLockUnavailable(error)) throw error;
        await connection.query("ROLLBACK TO SAVEPOINT archive_item");
        return undefined;
      }
    };
    const active = this.feedWriteConnection.getStore();
    return active ? pinAndWrite(active) : this.withTransaction(pinAndWrite);
  }

  private async pinArchiveReservation<T>(
    connection: QueryableConnection, actorId: string, intent: ArchiveIntent, policy: BulkArchivePolicy, write: () => Promise<T>
  ) {
    const charges = archiveCharges(actorId, [intent]);
    const scopes = charges.map(row => row.scope);
    const item = charges[0].item;
    await lockArchiveScopes(connection, scopes, "write");
    // KEY SHARE excludes pruning but lets overlapping writes refresh admitted_at.
    const reserved = await connection.query(
      `SELECT scope FROM iphone_archive_admissions WHERE scope = ANY($1::text[]) AND item = $2
       AND admitted_at > statement_timestamp() - $3 * interval '1 minute' FOR KEY SHARE`, [scopes, item, policy.windowMinutes]
    );
    if (reserved.rows.length !== scopes.length) return undefined;
    const result = await write();
    // A slow or blocked mutation keeps its slot through completion, including across
    // window boundaries. The refresh commits with the item write and its audit.
    await connection.query(
      "UPDATE iphone_archive_admissions SET admitted_at = clock_timestamp() WHERE scope = ANY($1::text[]) AND item = $2",
      [scopes, item]
    );
    return result;
  }

  async readSyncFeedEpoch(): Promise<SyncFeedEpoch> {
    const { rows } = await this.pool.query(currentSyncFeedEpoch);
    return syncFeedEpochFromRow(rows[0]);
  }

  async syncFeedStatus(): Promise<SyncFeedStatus> {
    const { rows } = await this.pool.query(`
      WITH snapshot AS (
        SELECT pg_snapshot_xmax(pg_current_snapshot()) AS xmax
      ), counts AS (
        -- Each count stops after $1 rows, so the work is bounded, not just the reported number.
        -- The future-row probe is a range scan of cdl_cases_sync_feed_idx (migration 040).
        SELECT
          (SELECT count(*) FROM (SELECT 1 FROM cdl_cases WHERE deleted_at IS NULL LIMIT $1) capped)::integer AS active_rows,
          (SELECT count(*) FROM (SELECT 1 FROM cdl_cases WHERE deleted_at IS NOT NULL LIMIT $1) capped)::integer AS tombstone_rows,
          (SELECT count(*) FROM (
            SELECT 1 FROM cdl_cases CROSS JOIN snapshot
            WHERE COALESCE(sync_xid, '0'::xid8) >= snapshot.xmax
            LIMIT $1
          ) capped)::integer AS future_rows
      )
      SELECT epoch.*, snapshot.xmax::text AS snapshot_xmax, counts.*
      FROM (${currentSyncFeedEpoch}) epoch CROSS JOIN snapshot CROSS JOIN counts`, [SYNC_FEED_COUNT_LIMIT]);
    const row = rows[0];
    return {
      ...syncFeedEpochFromRow(row),
      generation: String(row.generation_text),
      snapshotXmax: String(row.snapshot_xmax),
      hasFutureRows: Number(row.future_rows) > 0,
      counts: {
        activeRows: Number(row.active_rows),
        tombstoneRows: Number(row.tombstone_rows),
        futureRows: Number(row.future_rows)
      }
    };
  }

  async listCases(includeDeleted = false): Promise<CDLCaseSyncEnvelope[]> {
    const result = await this.pool.query(
      `SELECT * FROM cdl_cases
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToEnvelope);
  }

  async getCasesByIds(stableIds: string[]): Promise<Map<string, CDLCaseSyncEnvelope>> {
    const uniqueIds = [...new Set(stableIds.map((id) => id.toLowerCase()))];
    const found = new Map<string, CDLCaseSyncEnvelope>();
    const chunkSize = 500;
    for (let offset = 0; offset < uniqueIds.length; offset += chunkSize) {
      const chunk = uniqueIds.slice(offset, offset + chunkSize);
      const result = await this.pool.query(
        "SELECT * FROM cdl_cases WHERE stable_id = ANY($1::uuid[])",
        [chunk]
      );
      for (const row of result.rows) {
        const envelope = rowToEnvelope(row);
        found.set(envelope.sync.stableId, envelope);
      }
    }
    return found;
  }

  async listActiveCasePage(limit: number, after?: CaseSyncPosition) {
    // One statement gives the epoch and page the same MVCC snapshot. The left join
    // preserves the epoch even when a cursor is past the last active case.
    const { rows } = await this.pool.query(
      `SELECT epoch.feed_epoch, epoch.reason, page.*
       FROM (${currentSyncFeedEpoch}) epoch
       LEFT JOIN (
         SELECT c.*, COALESCE(c.sync_xid, '0'::xid8)::text AS paging_xid
         FROM cdl_cases c
         WHERE c.deleted_at IS NULL
           ${after ? "AND (COALESCE(c.sync_xid, '0'::xid8), c.stable_id) < ($2::xid8, $3::uuid)" : ""}
         ORDER BY COALESCE(c.sync_xid, '0'::xid8) DESC, c.stable_id DESC
         LIMIT $1
       ) page ON true
       ORDER BY COALESCE(page.sync_xid, '0'::xid8) DESC, page.stable_id DESC`,
      after ? [limit, after.xid, after.stableId] : [limit]
    );
    return {
      feedEpoch: syncFeedEpochFromRow(rows[0]).feedEpoch,
      rows: rows.filter((row) => row.stable_id !== null).map((row) => ({
        envelope: rowToEnvelope(row),
        position: { xid: String(row.paging_xid), stableId: String(row.stable_id) }
      }))
    };
  }

  async listArchivedCasePage(limit: number, after?: ArchivedCasePosition): Promise<PositionedCase<ArchivedCasePosition>[]> {
    const { rows } = await this.pool.query(
      `SELECT c.*, to_char(c.deleted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS paging_deleted_at
       FROM cdl_cases c
       WHERE c.deleted_at IS NOT NULL
         ${after ? "AND (c.deleted_at, c.stable_id) < ($2::timestamptz, $3::uuid)" : ""}
       ORDER BY c.deleted_at DESC, c.stable_id DESC
       LIMIT $1`,
      after ? [limit, after.deletedAt, after.stableId] : [limit]
    );
    return rows.map((row) => ({
      envelope: rowToEnvelope(row),
      position: { deletedAt: String(row.paging_deleted_at), stableId: String(row.stable_id) }
    }));
  }

  async readCaseSyncPage(options: CaseSyncPageOptions): Promise<CaseSyncPage> {
    const order = options.descending ? "DESC" : "ASC";
    // Content, positions, fence and waiting diagnostic share ONE MVCC snapshot.
    // xid8 is kept as decimal text in JS: transaction IDs exceed Number precision.
    const result = await this.pool.query(`
      WITH fence AS MATERIALIZED (
        SELECT pg_snapshot_xmin(snapshot) AS xid, pg_snapshot_xmax(snapshot) AS xmax
        FROM (SELECT pg_current_snapshot() AS snapshot) current_snapshot
      ), page AS (
        SELECT c.*, COALESCE(c.sync_xid, '0'::xid8) AS feed_xid
        FROM cdl_cases c
        WHERE COALESCE(c.sync_xid, '0'::xid8) < (SELECT xid FROM fence)
          AND ($1::xid8 IS NULL OR (COALESCE(c.sync_xid, '0'::xid8), c.stable_id) > ($1::xid8, $2::uuid))
          AND ($4::uuid[] IS NULL OR c.stable_id = ANY($4::uuid[]))
        ORDER BY COALESCE(c.sync_xid, '0'::xid8) ${order}, c.stable_id ${order}
        LIMIT $3
      ), waiting AS MATERIALIZED (
        SELECT (SELECT true FROM cdl_cases c
          WHERE COALESCE(c.sync_xid, '0'::xid8) >= (SELECT xid FROM fence)
            AND ($1::xid8 IS NULL OR (COALESCE(c.sync_xid, '0'::xid8), c.stable_id) > ($1::xid8, $2::uuid))
            AND ($4::uuid[] IS NULL OR c.stable_id = ANY($4::uuid[]))
          ORDER BY COALESCE(c.sync_xid, '0'::xid8) DESC, c.stable_id DESC
          LIMIT 1) IS NOT NULL AS has_waiting
      )
      SELECT f.xid::text AS fence_xid, f.xmax::text AS snapshot_xmax, epoch.feed_epoch, w.has_waiting,
      ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM cdl_cases WHERE stable_id = $5::uuid)) AS cursor_known,
      p.*
      FROM fence f CROSS JOIN waiting w CROSS JOIN (${currentSyncFeedEpoch}) epoch LEFT JOIN page p ON true
      ORDER BY p.feed_xid ${order}, p.stable_id ${order}`,
      [options.after?.xid ?? null, options.after?.stableId ?? null, options.limit, options.stableIds ?? null, options.cursorStableId ?? null]);
    const metadata = result.rows[0];
    if (!metadata?.fence_xid || !metadata.snapshot_xmax || !metadata.feed_epoch) {
      throw new Error("Case sync snapshot fence is unavailable.");
    }
    return {
      feedEpoch: String(metadata.feed_epoch),
      snapshotXmax: String(metadata.snapshot_xmax),
      fenceXid: String(metadata.fence_xid),
      cursorKnown: metadata.cursor_known === true,
      hasWaiting: metadata.has_waiting === true,
      rows: result.rows.filter(row => row.stable_id != null).map(row => ({
        position: { xid: String(row.feed_xid), stableId: String(row.stable_id) },
        envelope: rowToEnvelope(row)
      }))
    };
  }

  async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const result = await this.pool.query("SELECT * FROM cdl_cases WHERE stable_id = $1", [stableId]);
    return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
  }

  async listArchivedCaseIds(stableIds: string[]): Promise<string[]> {
    const result = await this.pool.query(
      "SELECT stable_id FROM cdl_cases WHERE stable_id = ANY($1::uuid[]) AND deleted_at IS NOT NULL",
      [stableIds]
    );
    return result.rows.map((row) => String(row.stable_id));
  }

  async saveCase(envelope: CDLCaseSyncEnvelope, options: SaveCaseOptions = {}): Promise<CDLCaseSyncEnvelope | null> {
    const record = envelope.record;
    const sync = envelope.sync;
    const values = [
      sync.stableId,
      record.caseDate,
      record.direction,
      record.status,
      record.providerName,
      record.patientIdentifier,
      record.caseType,
      record.priority,
      record.labName,
      record.doctorCaseId,
      record.digitalCase,
      record.deliveryMode,
      record.product,
      record.tooth,
      record.shade,
      record.shipDate,
      record.estimatedArrivalAtCdl,
      record.requestedReturnDate,
      record.nextWalkoverDate,
      record.sentToCdlAt,
      record.receivedFromCdlAt,
      record.completedAt,
      record.cdlLastStatusRequestSentAt,
      record.cdlFollowUpResponseSummary,
      record.cdlPromisedReturnDate,
      record.cdlFollowUpAfterDate,
      record.cdlFollowUpRecordedAt,
      record.cdlPartialReturnRecords ? JSON.stringify(record.cdlPartialReturnRecords) : null,
      record.needsReview,
      sync.createdAt,
      sync.updatedAt,
      sync.deletedAt,
      sync.lastSyncedAt,
      sync.syncVersion,
      sync.baseSyncVersion,
      sync.updateSource,
      sync.sourceDeviceId,
      sync.updatedByUserId,
      JSON.stringify(sync.conflict)
    ];

    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      const result = await this.pool.query(
        `UPDATE cdl_cases SET
          case_date = $2,
          direction = $3,
          status = $4,
          provider_name = $5,
          patient_identifier = $6,
          case_type = $7,
          priority = $8,
          lab_name = $9,
          doctor_case_id = $10,
          digital_case = $11,
          delivery_mode = $12,
          product = $13,
          tooth = $14,
          shade = $15,
          ship_date = $16,
          estimated_arrival_at_cdl = $17,
          requested_return_date = $18,
          next_walkover_date = $19,
          sent_to_cdl_at = $20,
          received_from_cdl_at = $21,
          completed_at = $22,
          cdl_last_status_request_sent_at = $23,
          cdl_follow_up_response_summary = $24,
          cdl_promised_return_date = $25,
          cdl_follow_up_after_date = $26,
          cdl_follow_up_recorded_at = $27,
          cdl_partial_return_records = $28::jsonb,
          needs_review = $29,
          created_at = $30,
          updated_at = $31,
          deleted_at = $32,
          last_synced_at = $33,
          sync_version = $34,
          base_sync_version = $35,
          update_source = $36,
          source_device_id = $37,
          updated_by_user_id = $38,
          conflict_metadata = $39,
          sync_xid = pg_current_xact_id()
        WHERE stable_id = $1 AND sync_version = $40
        RETURNING *`,
        [...values, options.expectedSyncVersion]
      );
      return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
    }

    const conflictClause = options.allowIdempotentUpsert
      ? `ON CONFLICT (stable_id) DO UPDATE SET
        case_date = EXCLUDED.case_date,
        direction = EXCLUDED.direction,
        status = EXCLUDED.status,
        provider_name = EXCLUDED.provider_name,
        patient_identifier = EXCLUDED.patient_identifier,
        case_type = EXCLUDED.case_type,
        priority = EXCLUDED.priority,
        lab_name = EXCLUDED.lab_name,
        doctor_case_id = EXCLUDED.doctor_case_id,
        digital_case = EXCLUDED.digital_case,
        delivery_mode = EXCLUDED.delivery_mode,
        product = EXCLUDED.product,
        tooth = EXCLUDED.tooth,
        shade = EXCLUDED.shade,
        ship_date = EXCLUDED.ship_date,
        estimated_arrival_at_cdl = EXCLUDED.estimated_arrival_at_cdl,
        requested_return_date = EXCLUDED.requested_return_date,
        next_walkover_date = EXCLUDED.next_walkover_date,
        sent_to_cdl_at = EXCLUDED.sent_to_cdl_at,
        received_from_cdl_at = EXCLUDED.received_from_cdl_at,
        completed_at = EXCLUDED.completed_at,
        cdl_last_status_request_sent_at = EXCLUDED.cdl_last_status_request_sent_at,
        cdl_follow_up_response_summary = EXCLUDED.cdl_follow_up_response_summary,
        cdl_promised_return_date = EXCLUDED.cdl_promised_return_date,
        cdl_follow_up_after_date = EXCLUDED.cdl_follow_up_after_date,
        cdl_follow_up_recorded_at = EXCLUDED.cdl_follow_up_recorded_at,
        cdl_partial_return_records = EXCLUDED.cdl_partial_return_records,
        needs_review = EXCLUDED.needs_review,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata,
        sync_xid = pg_current_xact_id()`
      : "ON CONFLICT (stable_id) DO NOTHING";

    const result = await this.pool.query(
      `INSERT INTO cdl_cases (
        stable_id, case_date, direction, status, provider_name, patient_identifier,
        case_type, priority, lab_name, doctor_case_id, digital_case, delivery_mode,
        product, tooth, shade, ship_date, estimated_arrival_at_cdl,
        requested_return_date, next_walkover_date, sent_to_cdl_at, received_from_cdl_at, completed_at,
        cdl_last_status_request_sent_at, cdl_follow_up_response_summary, cdl_promised_return_date,
        cdl_follow_up_after_date, cdl_follow_up_recorded_at, cdl_partial_return_records, needs_review, created_at, updated_at, deleted_at, last_synced_at,
        sync_version, base_sync_version, update_source, source_device_id,
        updated_by_user_id, conflict_metadata, sync_xid
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
        $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,
        $35,$36,$37,$38,$39,pg_current_xact_id()
      )
      ${conflictClause}
      RETURNING *`,
      values
    );
    return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
  }

  async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    assertCaseArchiveTransitionAudit(transition);
    const audit = transition.audit;
    // ONE statement: the audit row is inserted only from the UPDATE's RETURNING row, so a stale
    // version or wrong archive state inserts nothing, and a failed audit insert (constraint or key
    // violation) fails the whole statement and rolls the case update back.
    const result = await this.pool.query(
      caseArchiveTransitionSql(transition.kind),
      [
        transition.stableId,
        transition.expectedSyncVersion,
        transition.timestamp,
        transition.updateSource,
        transition.sourceDeviceId,
        audit.actorId,
        audit.id,
        audit.role,
        audit.action,
        audit.sourceClient,
        audit.changedFields
      ]
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    if (Number(row.archive_transition_audit_rows) !== 1) {
      throw new Error("Archive transition audit row was not written.");
    }
    return rowToEnvelope(row);
  }

  async casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]> {
    const boundary = since ?? "1970-01-01T00:00:00.000Z";
    const result = await this.pool.query(
      `SELECT * FROM cdl_cases
       WHERE updated_at > $1 OR deleted_at > $1
       ORDER BY updated_at DESC`,
      [boundary]
    );
    return result.rows.map(rowToEnvelope);
  }

  async getLabWorkLog(stableId: string): Promise<LabWorkLogEnvelope | null> {
    const result = await this.pool.query(
      `SELECT ${LAB_WORK_LOG_COLUMNS} FROM lab_work_logs WHERE stable_id = $1`,
      [stableId]
    );
    return result.rows[0] ? rowToLabWorkLogEnvelope(result.rows[0]) : null;
  }

  async saveLabWorkLog(
    envelope: LabWorkLogEnvelope,
    options: SaveLabWorkLogOptions = {}
  ): Promise<LabWorkLogEnvelope | null> {
    const record = envelope.record;
    const sync = envelope.sync;
    const values = [
      sync.stableId,
      record.status,
      record.doctorName,
      record.patientDisplayKey,
      record.taskTypeKeys,
      record.primaryTaskTypeKey,
      record.workUnitCount,
      record.batchWorkCount,
      record.receivedAt,
      record.dueAt,
      record.startedAt,
      record.pausedAt,
      record.completedAt,
      record.pausedDurationSeconds,
      JSON.stringify(record.pauseIntervals),
      record.activeTaskStepKey,
      record.activeTaskStepStartedAt,
      record.autoResumeAt,
      JSON.stringify(record.taskStepTimings),
      record.linkedCDLCaseNumber,
      record.createdByTech,
      record.completedByTech,
      record.createdAt,
      record.updatedAt,
      record.isArchived,
      sync.deletedAt,
      sync.lastSyncedAt,
      sync.syncVersion,
      sync.baseSyncVersion,
      sync.updateSource,
      sync.sourceDeviceId,
      sync.updatedByUserId,
      sync.conflict ? JSON.stringify(sync.conflict) : null
    ];

    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      const result = await this.pool.query(
        `UPDATE lab_work_logs SET
          status = $2,
          doctor_name = $3,
          patient_display_key = $4,
          task_type_keys = $5,
          primary_task_type_key = $6,
          work_unit_count = $7,
          batch_work_count = $8,
          received_at = $9,
          due_at = $10,
          started_at = $11,
          paused_at = $12,
          completed_at = $13,
          paused_duration_seconds = $14,
          pause_intervals = $15,
          active_task_step_key = $16,
          active_task_step_started_at = $17,
          auto_resume_at = $18,
          task_step_timings = $19,
          linked_cdl_case_number = $20,
          created_by_tech = $21,
          completed_by_tech = $22,
          created_at = $23,
          updated_at = $24,
          is_archived = $25,
          deleted_at = $26,
          last_synced_at = $27,
          sync_version = $28,
          base_sync_version = $29,
          update_source = $30,
          source_device_id = $31,
          updated_by_user_id = $32,
          conflict_metadata = $33
        WHERE stable_id = $1 AND sync_version = $34
        RETURNING ${LAB_WORK_LOG_COLUMNS}`,
        [...values, options.expectedSyncVersion]
      );
      return result.rows[0] ? rowToLabWorkLogEnvelope(result.rows[0]) : null;
    }

    const conflictClause = options.allowIdempotentUpsert
      ? `ON CONFLICT (stable_id) DO UPDATE SET
        status = EXCLUDED.status,
        doctor_name = EXCLUDED.doctor_name,
        patient_display_key = EXCLUDED.patient_display_key,
        task_type_keys = EXCLUDED.task_type_keys,
        primary_task_type_key = EXCLUDED.primary_task_type_key,
        work_unit_count = EXCLUDED.work_unit_count,
        batch_work_count = EXCLUDED.batch_work_count,
        received_at = EXCLUDED.received_at,
        due_at = EXCLUDED.due_at,
        started_at = EXCLUDED.started_at,
        paused_at = EXCLUDED.paused_at,
        completed_at = EXCLUDED.completed_at,
        paused_duration_seconds = EXCLUDED.paused_duration_seconds,
        pause_intervals = EXCLUDED.pause_intervals,
        active_task_step_key = EXCLUDED.active_task_step_key,
        active_task_step_started_at = EXCLUDED.active_task_step_started_at,
        auto_resume_at = EXCLUDED.auto_resume_at,
        task_step_timings = EXCLUDED.task_step_timings,
        linked_cdl_case_number = EXCLUDED.linked_cdl_case_number,
        created_by_tech = EXCLUDED.created_by_tech,
        completed_by_tech = EXCLUDED.completed_by_tech,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        is_archived = EXCLUDED.is_archived,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata`
      : "ON CONFLICT (stable_id) DO NOTHING";

    const result = await this.pool.query(
      `INSERT INTO lab_work_logs (
        stable_id, status, doctor_name, patient_display_key, task_type_keys,
        primary_task_type_key, work_unit_count, batch_work_count, received_at,
        due_at, started_at, paused_at, completed_at, paused_duration_seconds,
        pause_intervals, active_task_step_key, active_task_step_started_at,
        auto_resume_at, task_step_timings, linked_cdl_case_number, created_by_tech,
        completed_by_tech, created_at, updated_at, is_archived, deleted_at,
        last_synced_at, sync_version, base_sync_version, update_source, source_device_id,
        updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
        $18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33
      )
      ${conflictClause}
      RETURNING ${LAB_WORK_LOG_COLUMNS}`,
      values
    );
    return result.rows[0] ? rowToLabWorkLogEnvelope(result.rows[0]) : null;
  }

  async labWorkLogsSince(since?: string): Promise<LabWorkLogEnvelope[]> {
    const boundary = since ?? "1970-01-01T00:00:00.000Z";
    const result = await this.pool.query(
      `SELECT ${LAB_WORK_LOG_COLUMNS} FROM lab_work_logs
       WHERE updated_at > $1 OR deleted_at > $1
       ORDER BY updated_at DESC`,
      [boundary]
    );
    return result.rows.map(rowToLabWorkLogEnvelope);
  }

  async addAuditEvent(event: AuditEvent, options?: { heldArchiveBatch: boolean }): Promise<void> {
    const heldSummary = event.action === "iphone_sync_push" && options?.heldArchiveBatch;
    if (event.action !== "iphone_sync_archive_held" && !heldSummary) {
      return this.insertAudit(this.pool, event);
    }
    // These two batch metadata events are independent of the per-record audit
    // that commits with the mutation. A missing summary cannot undo that commit.
    try {
      await this.withTransaction(async connection => {
        await connection.query(heldAuditLockTimeout);
        await connection.query(archiveStatementTimeout);
        await this.insertAudit(connection, event);
      });
    } catch {
      const counts: Record<string, number> = {};
      for (const field of event.changedFields.slice(0, 3)) {
        const count = /^(held|limit|accepted|conflicts|rejected):([0-9]{1,8})$/u.exec(field);
        if (count) counts[count[1]] = Number(count[2]);
      }
      console.warn(JSON.stringify({ operation: event.action, missedAudits: 1, ...counts }));
    }
  }

  private async insertAudit(connection: Queryable, event: AuditEvent): Promise<void> {
    await connection.query(
      `INSERT INTO audit_events (
        id, actor_id, role, action, record_id, source_client, timestamp, changed_fields
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        event.id,
        event.actorId,
        event.role,
        event.action,
        event.recordId,
        event.sourceClient,
        event.timestamp,
        event.changedFields
      ]
    );
  }

  async listAuditEvents(recordId?: string, options: AuditEventListOptions = {}): Promise<AuditEvent[]> {
    const rows = await this.queryAuditEvents(recordId, options);
    return rows.map(rowToAuditEvent);
  }

  async listAuditEventPage(
    recordId: string | undefined,
    options: AuditEventPageOptions
  ): Promise<PositionedAuditEvent[]> {
    const rows = await this.queryAuditEvents(recordId, options, true, options.after);
    return rows.map((row) => ({
      event: rowToAuditEvent(row),
      position: { timestamp: String(row.paging_timestamp), id: String(row.id) }
    }));
  }

  private async queryAuditEvents(
    recordId: string | undefined,
    options: AuditEventListOptions,
    paged = false,
    after?: AuditEventPosition
  ): Promise<CaseRow[]> {
    const values: unknown[] = [];
    const bind = (value: unknown): string => `$${values.push(value)}`;
    const filters: string[] = [];
    if (recordId) filters.push(`a.record_id = ${bind(recordId)}::uuid`);
    if (options.action) filters.push(`a.action = ${bind(options.action)}::text`);
    if (options.activeCasesOnly) {
      filters.push(`EXISTS (
        SELECT 1 FROM cdl_cases c WHERE c.stable_id = a.record_id AND c.deleted_at IS NULL
      )`);
    }
    if (after) {
      filters.push(`(a.timestamp, a.id) < (${bind(after.timestamp)}::timestamptz, ${bind(after.id)}::uuid)`);
    }

    // Keep microseconds for the page boundary and retain the legacy JSON timestamp.
    const pagingTimestamp = paged
      ? `, to_char(a.timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS paging_timestamp`
      : "";
    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const limit = options.limit === undefined ? "" : `LIMIT ${bind(options.limit)}::integer`;
    const result = await this.pool.query(
      `SELECT a.*${pagingTimestamp} FROM audit_events a
       ${where}
       ORDER BY a.timestamp DESC${paged ? ", a.id DESC" : ""}
       ${limit}`,
      values
    );
    return result.rows;
  }

  async findCaseAuditEvent(recordId: string, match: CaseAuditEventMatch): Promise<AuditEvent | null> {
    const result = await this.pool.query(
      `SELECT * FROM audit_events
       WHERE record_id = $1 AND action = $2 AND actor_id = $3 AND changed_fields @> $4::text[]
       ORDER BY timestamp DESC, id DESC
       LIMIT 1`,
      [recordId, match.action, match.actorId, [...match.changedFields]]
    );
    return result.rows[0] ? rowToAuditEvent(result.rows[0]) : null;
  }

  async getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null> {
    const result = await this.pool.query("SELECT * FROM iphone_dashboard_snapshots WHERE id = true");
    return result.rows[0] ? rowToIPhoneDashboardSnapshot(result.rows[0]) : null;
  }

  async saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot): Promise<StoredIPhoneDashboardSnapshot> {
    const result = await this.pool.query(
      `INSERT INTO iphone_dashboard_snapshots (
        id, source, schema_version, captured_at, device_id, counts, overdue_details, updated_at, updated_by_actor_id
      ) VALUES (
        true, $1, $2, $3, $4, $5, $6, $7, $8
      )
      ON CONFLICT (id) DO UPDATE SET
        source = EXCLUDED.source,
        schema_version = EXCLUDED.schema_version,
        captured_at = EXCLUDED.captured_at,
        device_id = EXCLUDED.device_id,
        counts = EXCLUDED.counts,
        overdue_details = EXCLUDED.overdue_details,
        updated_at = EXCLUDED.updated_at,
        updated_by_actor_id = EXCLUDED.updated_by_actor_id
      WHERE iphone_dashboard_snapshots.schema_version < EXCLUDED.schema_version
         OR (
           iphone_dashboard_snapshots.schema_version = EXCLUDED.schema_version
           AND iphone_dashboard_snapshots.captured_at <= EXCLUDED.captured_at
         )
      RETURNING *`,
      [
        snapshot.source,
        snapshot.schemaVersion,
        snapshot.capturedAt,
        snapshot.deviceId,
        JSON.stringify(snapshot.counts),
        snapshot.schemaVersion === 2 ? JSON.stringify(snapshot.overdue) : null,
        snapshot.updatedAt,
        snapshot.updatedByActorId
      ]
    );
    if (result.rows[0]) return rowToIPhoneDashboardSnapshot(result.rows[0]);
    const current = await this.getIPhoneDashboardSnapshot();
    if (!current) throw new Error("iPhone dashboard snapshot write returned no current row");
    return current;
  }

  async createImportSession(session: IPhoneImportSessionRecord): Promise<IPhoneImportSessionRecord> {
    const result = await this.pool.query(
      `INSERT INTO iphone_import_sessions (
        id, code_hash, created_by_actor_id, created_by_role, status, expires_at,
        used_at, created_at, updated_at, dry_run_summary, commit_summary, source_type
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *`,
      [
        session.id,
        session.codeHash,
        session.createdByActorId,
        session.createdByRole,
        session.status,
        session.expiresAt,
        session.usedAt,
        session.createdAt,
        session.updatedAt,
        session.dryRunSummary ? JSON.stringify(session.dryRunSummary) : null,
        session.commitSummary ? JSON.stringify(session.commitSummary) : null,
        session.sourceType
      ]
    );
    return rowToImportSession(result.rows[0]);
  }

  async getImportSession(id: string): Promise<IPhoneImportSessionRecord | null> {
    const result = await this.pool.query("SELECT * FROM iphone_import_sessions WHERE id = $1", [id]);
    return result.rows[0] ? rowToImportSession(result.rows[0]) : null;
  }

  async updateImportSession(
    id: string,
    update: ImportSessionUpdate,
    options: ImportSessionUpdateOptions = {}
  ): Promise<IPhoneImportSessionRecord | null> {
    const updatedAt = update.updatedAt ?? new Date().toISOString();
    const result = await this.pool.query(
      `UPDATE iphone_import_sessions SET
        status = COALESCE($2, status),
        used_at = CASE WHEN $3::boolean THEN $4::timestamptz ELSE used_at END,
        dry_run_summary = CASE WHEN $5::boolean THEN $6::jsonb ELSE dry_run_summary END,
        commit_summary = CASE WHEN $7::boolean THEN $8::jsonb ELSE commit_summary END,
        source_type = CASE WHEN $9::boolean THEN $10::text ELSE source_type END,
        updated_at = $11
      WHERE id = $1
        AND ($12::text[] IS NULL OR status = ANY($12::text[]))
      RETURNING *`,
      [
        id,
        update.status ?? null,
        Object.prototype.hasOwnProperty.call(update, "usedAt"),
        update.usedAt ?? null,
        Object.prototype.hasOwnProperty.call(update, "dryRunSummary"),
        update.dryRunSummary ? JSON.stringify(update.dryRunSummary) : null,
        Object.prototype.hasOwnProperty.call(update, "commitSummary"),
        update.commitSummary ? JSON.stringify(update.commitSummary) : null,
        Object.prototype.hasOwnProperty.call(update, "sourceType"),
        update.sourceType ?? null,
        updatedAt,
        options.expectedStatuses ?? null
      ]
    );
    return result.rows[0] ? rowToImportSession(result.rows[0]) : null;
  }

  // ─── DoctorContactStore ─────────────────────────────────────────────────────

  getClinicSettings(): Promise<ClinicSettingsRecord[]>;
  getClinicSettings(section: ClinicSettingsSection): Promise<ClinicSettingsRecord>;
  async getClinicSettings(section?: ClinicSettingsSection): Promise<ClinicSettingsRecord[] | ClinicSettingsRecord> {
    const result = section === undefined
      ? await this.pool.query("SELECT * FROM clinic_settings")
      : await this.pool.query("SELECT * FROM clinic_settings WHERE section = $1", [section]);
    const settings = clinicSettingsWithDefaults(result.rows.map(rowToClinicSettings), section);
    return section === undefined ? settings : settings[0];
  }

  async saveClinicSettings(
    settings: ClinicSettingsValue,
    expectedVersion: number,
    actor: Pick<Actor, "id" | "role">
  ): Promise<ClinicSettingsRecord | null> {
    const parsed = clinicSettingsSchema.parse(settings);
    const audit = clinicSettingsAuditEvent(parsed.section, actor);
    // The insert and update are mutually exclusive. The audit consumes only
    // RETURNING rows, so a lost race writes nothing and an audit error rolls back the save.
    const result = await this.pool.query(
      `WITH updated AS (
         UPDATE clinic_settings
         SET value = $2::jsonb, version = version + 1, updated_at = $4, updated_by = $5
         WHERE section = $1 AND version = $3 AND $3 > 0
         RETURNING *
       ), inserted AS (
         INSERT INTO clinic_settings (section, value, version, updated_at, updated_by)
         SELECT $1, $2::jsonb, 1, $4, $5 WHERE $3 = 0
         ON CONFLICT (section) DO NOTHING
         RETURNING *
       ), saved AS (
         SELECT * FROM updated UNION ALL SELECT * FROM inserted
       ), audited AS (
         INSERT INTO audit_events (id, actor_id, role, action, record_id, source_client, timestamp, changed_fields)
         SELECT $6, updated_by, $7, $8, $9, $10, updated_at, $11 FROM saved
       )
       SELECT * FROM saved`,
      [parsed.section, JSON.stringify(parsed.value), expectedVersion, audit.timestamp, audit.actorId,
        audit.id, audit.role, audit.action, audit.recordId, audit.sourceClient, audit.changedFields]
    );
    return result.rows[0] ? rowToClinicSettings(result.rows[0]) : null;
  }

  async readDoctorContactPage(read: DoctorContactRead): Promise<DoctorContactPage> {
    // The page, epoch and xmin fence share one MVCC snapshot. The checkpoint
    // is inclusive, so use xmin - 1 and retain the precision of xid8.
    const { rows } = await this.pool.query(`
      WITH fence AS MATERIALIZED (
        SELECT (pg_snapshot_xmin(pg_current_snapshot())::text::numeric - 1)::text AS mark
      ), page AS (
        SELECT c.* FROM doctor_contacts c
        WHERE ($1::uuid IS NULL OR c.stable_id > $1)
          AND CASE WHEN $2::xid8 IS NULL THEN c.deleted_at IS NULL ELSE
            ($2 = '0'::xid8 OR COALESCE(c.sync_xid, '0'::xid8) > $2)
            AND COALESCE(c.sync_xid, '0'::xid8) <= COALESCE($3::xid8, (SELECT mark::xid8 FROM fence))
          END
        ORDER BY c.stable_id
        LIMIT $4
      )
      SELECT page.*, f.mark, epoch.feed_epoch,
        ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM doctor_contacts WHERE stable_id = $1)) AS anchor_known
      FROM fence f CROSS JOIN (${currentSyncFeedEpoch}) epoch LEFT JOIN page ON true
      ORDER BY page.stable_id`,
      [read.after ?? null, read.since ?? null, read.upper ?? null, read.limit]);
    const metadata = rows[0];
    if (!metadata?.feed_epoch || metadata.mark == null) throw new Error("Doctor contact feed fence is unavailable.");
    return {
      feedEpoch: String(metadata.feed_epoch),
      currentMark: String(metadata.mark),
      anchorKnown: metadata.anchor_known === true,
      entries: rows.filter((row) => row.stable_id != null).map((row) => row.deleted_at == null
        ? rowToDoctorContactItem(row) : rowToDoctorContactTombstone(row))
    };
  }

  async mutateDoctorContact(
    id: string, version: number, actor: Pick<Actor, "id" | "role">, edit?: DoctorContactEdit
  ): Promise<DoctorContactMutation> {
    return this.withTransaction(async (connection) => {
      const readLocked = async () => (await connection.query(
        "SELECT * FROM doctor_contacts WHERE stable_id = $1 FOR UPDATE", [id]
      )).rows[0];
      let current = await readLocked();
      if (!current) {
        if (!edit || version !== 0) return { status: "not_found" };
        const audit = doctorContactAudit(id, "create", actor, ["name", ...contactEditableFields.slice(1)
          .filter(([field]) => edit[field] != null).map(([field]) => field)]);
        const { rows } = await connection.query(`
          INSERT INTO doctor_contacts (
            stable_id, doctor_display_name, practice, phone, email_to, send_daily_report,
            created_at, updated_at, base_sync_version, update_source, updated_by_user_id
          ) VALUES ($1,$2,$3,$4,$5,true,$6,$6,0,'web',$7)
          ON CONFLICT (stable_id) DO NOTHING RETURNING *`,
          [id, edit.name, edit.practice ?? null, edit.phone ?? null, edit.email ?? "", audit.timestamp, actor.id]);
        if (rows[0]) {
          await this.insertAudit(connection, audit);
          return { status: "created", item: rowToDoctorContactItem(rows[0]) };
        }
        // A concurrent create won the unique key. Read that committed version.
        current = await readLocked();
      }
      if (!current) return { status: "not_found" };
      const currentVersion = Number(current.sync_version);
      const deleted = current.deleted_at != null;
      if (currentVersion !== version) return { status: "version_conflict", currentVersion, deleted };
      if (!edit && deleted) return { status: "deleted", item: rowToDoctorContactTombstone(current) };

      const audit = doctorContactAudit(id, edit ? "update" : "delete", actor,
        edit ? contactEditableFields
          .filter(([field, column]) => (edit[field] ?? null) !== current[column]).map(([field]) => field) : []);
      if (!edit || deleted) audit.changedFields.push("deletedAt");
      const fields = edit ? "doctor_display_name = $5, practice = $6, phone = $7, email_to = $8, deleted_at = NULL" : "deleted_at = $3";
      const { rows } = await connection.query(`
        UPDATE doctor_contacts SET ${fields},
          sync_version = sync_version + 1, base_sync_version = $2, updated_at = $3,
          updated_by_user_id = $4, update_source = 'web', source_device_id = NULL,
          conflict_metadata = NULL
        WHERE stable_id = $1 RETURNING *`,
        [id, version, audit.timestamp, actor.id, ...(edit ? [edit.name, edit.practice ?? null, edit.phone ?? null, edit.email ?? ""] : [])]);
      await this.insertAudit(connection, audit);
      return edit ? { status: "updated", item: rowToDoctorContactItem(rows[0]) }
        : { status: "deleted", item: rowToDoctorContactTombstone(rows[0]) };
    });
  }

  async findStaffLink(scope: StaffLoginScope, loginKey: string): Promise<StaffLinkEdit | null> {
    const { rows } = await this.pool.query(
      "SELECT active, doctor_contact_id FROM clinic_staff_links WHERE auth_mode = $1 AND issuer = $2 AND login_key = $3",
      [scope.authMode, scope.issuer, loginKey]
    );
    return rows[0] ? staffLinkEdit(rows[0]) : null;
  }

  async findStaffLinkedDoctor(doctorContactId: string) {
    const { rows } = await this.pool.query(
      "SELECT doctor_display_name FROM doctor_contacts WHERE stable_id = $1 AND deleted_at IS NULL", [doctorContactId]
    );
    return rows[0] ? { doctorContactId, name: String(rows[0].doctor_display_name) } : null;
  }

  async listStaffLinks(scope: StaffLoginScope) {
    const { rows } = await this.pool.query(
      "SELECT * FROM clinic_staff_links WHERE auth_mode = $1 AND issuer = $2 ORDER BY login_key",
      [scope.authMode, scope.issuer]
    );
    return rows.map((row) => publicStaffLink(rowToStaffLink(row)));
  }

  async mutateStaffLink(
    scope: StaffLoginScope, loginKey: string, version: number, actor: Actor, edit: StaffLinkEdit
  ): Promise<StaffLinkMutation> {
    return this.withTransaction(async (connection) => {
      await connection.query("SET LOCAL lock_timeout = '5s'");
      // Serialize link mutations across admins and across absent as well as existing rows.
      // Ordinary indexed authentication reads can continue during this lock.
      await connection.query("LOCK TABLE clinic_staff_links IN SHARE ROW EXCLUSIVE MODE");
      const { rows } = await connection.query(
        "SELECT * FROM clinic_staff_links WHERE auth_mode = $1 AND issuer = $2 AND login_key = ANY($3::text[])",
        [scope.authMode, scope.issuer, [loginKey, actor.id]]
      );
      const links = rows.map(rowToStaffLink);
      const current = links.find((link) => link.loginKey === loginKey);
      const actingLink = links.find((link) => link.loginKey === actor.id);
      const conflict = checkStaffLinkMutation(scope, loginKey, version, actor, edit, current, actingLink);
      if (conflict) return conflict;
      if (edit.doctorContactId !== null) {
        const contact = await connection.query("SELECT 1 FROM doctor_contacts WHERE stable_id = $1 FOR KEY SHARE", [edit.doctorContactId]);
        if (!contact.rows.length) return { status: "invalid_doctor_contact" };
      }
      const { status, item, audit } = nextStaffLink(loginKey, edit, actor, current);
      await connection.query(
        `INSERT INTO clinic_staff_links (id, auth_mode, issuer, login_key, doctor_contact_id, active, version, updated_at, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (auth_mode, issuer, login_key) DO UPDATE SET
           doctor_contact_id = EXCLUDED.doctor_contact_id, active = EXCLUDED.active, version = EXCLUDED.version,
           updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
        [item.id, scope.authMode, scope.issuer, loginKey, item.doctorContactId, item.active,
          item.version, item.updatedAt, item.updatedBy]
      );
      await this.insertAudit(connection, audit);
      return { status, item: publicStaffLink(item) };
    });
  }

  async getDoctorContact(stableId: string): Promise<DoctorContactEnvelope | null> {
    const result = await this.pool.query(
      `SELECT ${DOCTOR_CONTACT_COLUMNS} FROM doctor_contacts WHERE stable_id = $1`,
      [stableId]
    );
    return result.rows[0] ? rowToDoctorContactEnvelope(result.rows[0]) : null;
  }

  async getOperationalAsset(stableId: string): Promise<OperationalAssetEnvelope | null> {
    const result = await this.pool.query(
      `SELECT ${OPERATIONAL_ASSET_COLUMNS} FROM operational_assets WHERE stable_id = $1`,
      [stableId]
    );
    return result.rows[0] ? rowToOperationalAssetEnvelope(result.rows[0]) : null;
  }

  async applyDeviceRecordPushWrite(
    envelope: DeviceRecordEnvelope,
    actor: Pick<Actor, "id" | "role">
  ): Promise<DeviceRecordPushResult> {
    const { recordType, record, sync } = envelope;
    const { table, fields } = deviceRecordProjection[recordType];
    const columns = fields.map(([, column]) => column);
    const values = Object.fromEntries(fields.map((field) => [field[1], deviceRecordFieldValue(record, field)]));
    const audit = deviceRecordAudit(recordType, "push", sync.stableId, actor);
    const changes = fields.map(([name, column, format]) => {
      const current = format === "timestamp" ? `date_trunc('milliseconds', c.${column})` : `c.${column}`;
      return `CASE WHEN ${current} IS DISTINCT FROM i.${column} THEN '${name}' END`;
    });

    // Lock and compare the current tuple, including changes committed while waiting
    // for that lock. The unique key handles simultaneous creates of a missing ID.
    const result = await this.pool.query(
      `WITH current_row AS MATERIALIZED (
         SELECT * FROM ${table} WHERE stable_id = $1 FOR UPDATE
       ), incoming AS (
         SELECT * FROM jsonb_populate_record(NULL::${table}, $3::jsonb)
       ), candidate AS (
         SELECT c.stable_id, c.sync_version, c.deleted_at,
                array_remove(ARRAY[${changes.join(", ")}]::text[], NULL) AS changed_fields
         FROM current_row c CROSS JOIN incoming i
       ), updated AS (
         UPDATE ${table} AS target
         SET ${columns.map((column) => `${column} = i.${column}`).join(", ")},
             sync_version = c.sync_version + 1, base_sync_version = $2,
             updated_at = $5, last_synced_at = $5, update_source = 'iphone',
             source_device_id = $6, updated_by_user_id = $7, conflict_metadata = NULL
         FROM candidate c CROSS JOIN incoming i
         WHERE target.stable_id = c.stable_id AND c.sync_version = $2
           AND c.deleted_at IS NULL AND cardinality(c.changed_fields) > 0
         RETURNING target.stable_id, target.sync_version, c.changed_fields
       ), inserted AS (
         INSERT INTO ${table} (
           stable_id, ${columns.join(", ")}, created_at, updated_at, last_synced_at,
           sync_version, base_sync_version, update_source, source_device_id, updated_by_user_id
         )
         SELECT $1, ${columns.map((column) => `i.${column}`).join(", ")}, $4, $5, $5, 1, $2, 'iphone', $6, $7
         FROM incoming i WHERE $2 = 0 AND NOT EXISTS (SELECT 1 FROM current_row)
         ON CONFLICT (stable_id) DO NOTHING
         RETURNING stable_id, sync_version, $11::text[] AS changed_fields
       ), saved AS (
         SELECT * FROM updated UNION ALL SELECT * FROM inserted
       ), audited AS (
         INSERT INTO audit_events (id, actor_id, role, action, record_id, source_client, timestamp, changed_fields)
         SELECT $8, $7, $9, $10, stable_id, 'iphone', $5, changed_fields FROM saved
         RETURNING id
       )
       SELECT CASE
         WHEN saved.stable_id IS NOT NULL THEN 'upserted'
         WHEN c.deleted_at IS NOT NULL THEN 'backend_deleted'
         WHEN c.sync_version = $2 AND cardinality(c.changed_fields) = 0 THEN 'unchanged'
         WHEN c.stable_id IS NULL AND $2 <> 0 THEN 'unknown_base_version'
         ELSE 'sync_conflict'
       END AS status, coalesce(saved.sync_version, c.sync_version) AS sync_version,
       (SELECT count(*) FROM audited) AS audit_rows
       FROM (SELECT 1) AS result
       LEFT JOIN saved ON true LEFT JOIN candidate c ON true`,
      [
        sync.stableId, sync.baseSyncVersion ?? 0, JSON.stringify(values),
        new Date(record.createdAt).toISOString(), audit.timestamp, sync.sourceDeviceId, actor.id,
        audit.id, actor.role, audit.action, fields.map(([name]) => name)
      ]
    );
    const row = result.rows[0];
    switch (row?.status) {
      case "upserted":
        if (Number(row.audit_rows) !== 1) throw new Error("Device-record push audit row was not written.");
        return { status: row.status, syncVersion: Number(row.sync_version) };
      case "unchanged":
        return { status: row.status, syncVersion: Number(row.sync_version) };
      case "backend_deleted":
      case "unknown_base_version":
      case "sync_conflict":
        return { status: row.status };
      default:
        throw new Error("Device-record push returned an unknown status.");
    }
  }

  async setDeviceRecordConflict(
    recordType: DeviceRecordType,
    stableId: string,
    conflict: DeviceRecordConflict,
    actor: Pick<Actor, "id" | "role">
  ): Promise<boolean> {
    const { table } = deviceRecordProjection[recordType];
    const metadata = deviceRecordConflictMetadata(recordType, conflict);
    const audit = deviceRecordAudit(recordType, "conflict", stableId, actor);
    const result = await this.pool.query(
      `WITH conflicted AS (
         UPDATE ${table} SET conflict_metadata = $3::jsonb
         WHERE stable_id = $1 AND sync_version = $2
         RETURNING stable_id
       ), audited AS (
         INSERT INTO audit_events (id, actor_id, role, action, record_id, source_client, timestamp, changed_fields)
         SELECT $4, $5, $6, $7, stable_id, 'iphone', $8, $9 FROM conflicted
         RETURNING id
       )
       SELECT (SELECT count(*) FROM audited) AS audit_rows FROM conflicted`,
      [stableId, metadata.serverSyncVersion, JSON.stringify(metadata),
        audit.id, actor.id, actor.role, audit.action, audit.timestamp, metadata.conflictingFields]
    );
    if (!result.rows[0]) return false;
    if (Number(result.rows[0].audit_rows) !== 1) throw new Error("Device-record conflict audit row was not written.");
    return true;
  }

  async upsertDoctorContact(envelope: DoctorContactEnvelope): Promise<DoctorContactEnvelope> {
    const record = envelope.record;
    const sync = envelope.sync;
    const result = await this.pool.query(
      `INSERT INTO doctor_contacts (
        stable_id, doctor_display_name, email_to, email_cc, send_daily_report,
        preferred_timezone, created_at, updated_at, deleted_at, last_synced_at,
        sync_version, base_sync_version, update_source, source_device_id,
        updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16
      )
      ON CONFLICT (stable_id) DO UPDATE SET
        doctor_display_name = EXCLUDED.doctor_display_name,
        email_to = EXCLUDED.email_to,
        email_cc = EXCLUDED.email_cc,
        send_daily_report = EXCLUDED.send_daily_report,
        preferred_timezone = EXCLUDED.preferred_timezone,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata
      RETURNING ${DOCTOR_CONTACT_COLUMNS}`,
      [
        sync.stableId,
        record.doctorDisplayName,
        record.emailTo,
        record.emailCC,
        record.sendDailyReport,
        record.preferredTimezone,
        record.createdAt,
        record.updatedAt,
        sync.deletedAt,
        sync.lastSyncedAt,
        sync.syncVersion,
        sync.baseSyncVersion,
        sync.updateSource,
        sync.sourceDeviceId,
        sync.updatedByUserId,
        sync.conflict ? JSON.stringify(sync.conflict) : null
      ]
    );
    return result.rows[0] ? rowToDoctorContactEnvelope(result.rows[0]) : envelope;
  }

  async listDoctorContacts(includeDeleted = false): Promise<DoctorContactEnvelope[]> {
    const result = await this.pool.query(
      `SELECT ${DOCTOR_CONTACT_COLUMNS} FROM doctor_contacts
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToDoctorContactEnvelope);
  }

  // ─── PendingReviewStore ──────────────────────────────────────────────────────

  async replaceDeviceProjection(deviceId: string, batch: PendingReviewBatch, actor: Pick<Actor, "id" | "role">): Promise<PendingReviewProjection> {
    return this.withTransaction(async (connection) => {
      const receivedAt = new Date().toISOString();
      // A device can have no rows to lock, including on its first push or a clear.
      await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["pending-review:" + deviceId]);
      await connection.query(
        "DELETE FROM pending_reviews WHERE device_id = $1",
        [deviceId]
      );
      if (batch.items.length > 10) {
        const serializedItems = batch.items.map((item) => ({
          stable_id: item.stableId,
          conflicting_fields: item.conflictingFields,
          server_sync_version: item.serverSyncVersion,
          client_base_sync_version: item.clientBaseSyncVersion,
          reason: item.reason,
          detected_at: item.detectedAt
        }));
        await connection.query(
          `INSERT INTO pending_reviews (
            device_id, stable_id, conflicting_fields, server_sync_version,
            client_base_sync_version, reason, detected_at, received_at
          )
          SELECT
            $1,
            r.stable_id,
            r.conflicting_fields,
            r.server_sync_version,
            r.client_base_sync_version,
            r.reason,
            r.detected_at,
            $3
          FROM jsonb_to_recordset($2::jsonb) AS r(
            stable_id uuid,
            conflicting_fields text[],
            server_sync_version integer,
            client_base_sync_version integer,
            reason text,
            detected_at timestamptz
          )`,
          [deviceId, JSON.stringify(serializedItems), receivedAt]
        );
      } else {
        for (const item of batch.items) {
          await connection.query(
            `INSERT INTO pending_reviews (
              device_id, stable_id, conflicting_fields, server_sync_version,
              client_base_sync_version, reason, detected_at, received_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              deviceId,
              item.stableId,
              item.conflictingFields,
              item.serverSyncVersion,
              item.clientBaseSyncVersion,
              item.reason,
              item.detectedAt,
              receivedAt
            ]
          );
        }
      }
      await this.insertAudit(connection, pendingReviewPushAudit(deviceId, actor, receivedAt));
      return { deviceId, batch, storedAt: receivedAt };
    });
  }

  async listPendingReviewProjections(): Promise<PendingReviewProjection[]> {
    const result = await this.pool.query(
      "SELECT * FROM pending_reviews ORDER BY device_id, received_at DESC"
    );

    const deviceMap = new Map<string, { items: PendingReviewItem[]; maxReceivedAt: string; batch: PendingReviewBatch | null }>();

    for (const row of result.rows) {
      const dId = String(row.device_id);
      if (!deviceMap.has(dId)) {
        deviceMap.set(dId, { items: [], maxReceivedAt: "", batch: null });
      }
      const entry = deviceMap.get(dId)!;
      entry.items.push(rowToPendingReviewItem(row));
      const rowReceivedAt = new Date(row.received_at as string).toISOString();
      if (!entry.maxReceivedAt || rowReceivedAt > entry.maxReceivedAt) {
        entry.maxReceivedAt = rowReceivedAt;
      }
    }

    const projections: PendingReviewProjection[] = [];
    for (const [dId, entry] of deviceMap) {
      const batch: PendingReviewBatch = {
        contractVersion: 1,
        recordType: "pendingReviewProjection",
        deviceId: dId,
        capturedAt: entry.maxReceivedAt,
        items: entry.items
      };
      projections.push({ deviceId: dId, batch, storedAt: entry.maxReceivedAt });
    }

    return projections.sort((a, b) => b.storedAt.localeCompare(a.storedAt));
  }

  async saveResolutionRequest(request: PendingReviewResolutionRequest): Promise<StoredResolutionRequest> {
    const result = await this.pool.query(
      `INSERT INTO pending_review_resolution_requests (
        stable_id, choice, requested_at, requested_by_user_id, acknowledged_at
      ) VALUES ($1, $2, $3, $4, NULL)
      ON CONFLICT (stable_id) DO UPDATE SET
        choice = EXCLUDED.choice,
        requested_at = EXCLUDED.requested_at,
        requested_by_user_id = EXCLUDED.requested_by_user_id,
        acknowledged_at = NULL
      RETURNING *`,
      [
        request.stableId,
        request.choice,
        request.requestedAt,
        request.requestedByUserId
      ]
    );
    return rowToStoredResolutionRequest(result.rows[0]);
  }

  async listUnacknowledgedResolutionRequests(): Promise<StoredResolutionRequest[]> {
    const result = await this.pool.query(
      `SELECT * FROM pending_review_resolution_requests
       WHERE acknowledged_at IS NULL
       ORDER BY requested_at ASC`
    );
    return result.rows.map(rowToStoredResolutionRequest);
  }

  async acknowledgeResolutionRequests(stableIds: string[], acknowledgedAt: string): Promise<void> {
    if (stableIds.length === 0) {
      return;
    }
    const placeholders = stableIds.map((_, i) => `$${i + 2}`).join(", ");
    await this.pool.query(
      `UPDATE pending_review_resolution_requests
       SET acknowledged_at = $1
       WHERE stable_id IN (${placeholders}) AND acknowledged_at IS NULL`,
      [acknowledgedAt, ...stableIds]
    );
  }

  // ─── PatientStore ───────────────────────────────────────────────────────────

  async getPatient(stableId: string): Promise<PatientEnvelope | null> {
    const result = await this.pool.query(
      `SELECT ${PATIENT_COLUMNS} FROM patients WHERE stable_id = $1`,
      [stableId]
    );
    return result.rows[0] ? rowToPatientEnvelope(result.rows[0]) : null;
  }

  async savePatient(envelope: PatientEnvelope, options: SavePatientOptions = {}): Promise<PatientEnvelope | null> {
    const record = envelope.record;
    const sync = envelope.sync;
    const values = [
      sync.stableId,
      record.last4,
      record.riskLevel,
      record.displayKey,
      record.createdAt,
      record.updatedAt,
      sync.deletedAt,
      sync.lastSyncedAt,
      sync.syncVersion,
      sync.baseSyncVersion,
      sync.updateSource,
      sync.sourceDeviceId,
      sync.updatedByUserId,
      sync.conflict ? JSON.stringify(sync.conflict) : null
    ];

    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      const result = await this.pool.query(
        `UPDATE patients SET
          last4 = $2,
          risk_level = $3,
          display_key = $4,
          created_at = $5,
          updated_at = $6,
          deleted_at = $7,
          last_synced_at = $8,
          sync_version = $9,
          base_sync_version = $10,
          update_source = $11,
          source_device_id = $12,
          updated_by_user_id = $13,
          conflict_metadata = $14
        WHERE stable_id = $1 AND sync_version = $15
        RETURNING ${PATIENT_COLUMNS}`,
        [...values, options.expectedSyncVersion]
      );
      return result.rows[0] ? rowToPatientEnvelope(result.rows[0]) : null;
    }

    // Insert-only path (new record): fail if already exists
    const result = await this.pool.query(
      `INSERT INTO patients (
        stable_id, last4, risk_level, display_key, created_at, updated_at,
        deleted_at, last_synced_at, sync_version, base_sync_version,
        update_source, source_device_id, updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
      )
      ON CONFLICT (stable_id) DO NOTHING
      RETURNING ${PATIENT_COLUMNS}`,
      values
    );
    return result.rows[0] ? rowToPatientEnvelope(result.rows[0]) : null;
  }

  async upsertPatient(envelope: PatientEnvelope): Promise<PatientEnvelope> {
    const record = envelope.record;
    const sync = envelope.sync;
    const result = await this.pool.query(
      `INSERT INTO patients (
        stable_id, last4, risk_level, display_key, created_at, updated_at,
        deleted_at, last_synced_at, sync_version, base_sync_version,
        update_source, source_device_id, updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
      )
      ON CONFLICT (stable_id) DO UPDATE SET
        last4 = EXCLUDED.last4,
        risk_level = EXCLUDED.risk_level,
        display_key = EXCLUDED.display_key,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata
      RETURNING ${PATIENT_COLUMNS}`,
      [
        sync.stableId,
        record.last4,
        record.riskLevel,
        record.displayKey,
        record.createdAt,
        record.updatedAt,
        sync.deletedAt,
        sync.lastSyncedAt,
        sync.syncVersion,
        sync.baseSyncVersion,
        sync.updateSource,
        sync.sourceDeviceId,
        sync.updatedByUserId,
        sync.conflict ? JSON.stringify(sync.conflict) : null
      ]
    );
    return result.rows[0] ? rowToPatientEnvelope(result.rows[0]) : envelope;
  }

  async listPatients(includeDeleted = false): Promise<PatientEnvelope[]> {
    const result = await this.pool.query(
      `SELECT ${PATIENT_COLUMNS} FROM patients
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToPatientEnvelope);
  }

  // ─── TaskItemStore ──────────────────────────────────────────────────────────

  async getTaskItem(stableId: string): Promise<TaskItemEnvelope | null> {
    const result = await this.pool.query(
      `SELECT ${TASK_ITEM_COLUMNS} FROM task_items WHERE stable_id = $1`,
      [stableId]
    );
    return result.rows[0] ? rowToTaskItemEnvelope(result.rows[0]) : null;
  }

  async saveTaskItem(envelope: TaskItemEnvelope, options: SaveTaskItemOptions = {}): Promise<TaskItemEnvelope | null> {
    const record = envelope.record;
    const sync = envelope.sync;
    const values = [
      sync.stableId,
      record.patientId,
      record.dueDate,
      record.status,
      record.createdAt,
      record.updatedAt,
      sync.deletedAt,
      sync.lastSyncedAt,
      sync.syncVersion,
      sync.baseSyncVersion,
      sync.updateSource,
      sync.sourceDeviceId,
      sync.updatedByUserId,
      sync.conflict ? JSON.stringify(sync.conflict) : null
    ];

    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      const result = await this.pool.query(
        `UPDATE task_items SET
          patient_id = $2,
          due_date = $3,
          status = $4,
          created_at = $5,
          updated_at = $6,
          deleted_at = $7,
          last_synced_at = $8,
          sync_version = $9,
          base_sync_version = $10,
          update_source = $11,
          source_device_id = $12,
          updated_by_user_id = $13,
          conflict_metadata = $14
        WHERE stable_id = $1 AND sync_version = $15
        RETURNING ${TASK_ITEM_COLUMNS}`,
        [...values, options.expectedSyncVersion]
      );
      return result.rows[0] ? rowToTaskItemEnvelope(result.rows[0]) : null;
    }

    // Insert-only path (new record): fail if already exists
    const result = await this.pool.query(
      `INSERT INTO task_items (
        stable_id, patient_id, due_date, status, created_at, updated_at,
        deleted_at, last_synced_at, sync_version, base_sync_version,
        update_source, source_device_id, updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
      )
      ON CONFLICT (stable_id) DO NOTHING
      RETURNING ${TASK_ITEM_COLUMNS}`,
      values
    );
    return result.rows[0] ? rowToTaskItemEnvelope(result.rows[0]) : null;
  }

  async upsertTaskItem(envelope: TaskItemEnvelope): Promise<TaskItemEnvelope> {
    const record = envelope.record;
    const sync = envelope.sync;
    const result = await this.pool.query(
      `INSERT INTO task_items (
        stable_id, patient_id, due_date, status, created_at, updated_at,
        deleted_at, last_synced_at, sync_version, base_sync_version,
        update_source, source_device_id, updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
      )
      ON CONFLICT (stable_id) DO UPDATE SET
        patient_id = EXCLUDED.patient_id,
        due_date = EXCLUDED.due_date,
        status = EXCLUDED.status,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata
      RETURNING ${TASK_ITEM_COLUMNS}`,
      [
        sync.stableId,
        record.patientId,
        record.dueDate,
        record.status,
        record.createdAt,
        record.updatedAt,
        sync.deletedAt,
        sync.lastSyncedAt,
        sync.syncVersion,
        sync.baseSyncVersion,
        sync.updateSource,
        sync.sourceDeviceId,
        sync.updatedByUserId,
        sync.conflict ? JSON.stringify(sync.conflict) : null
      ]
    );
    return result.rows[0] ? rowToTaskItemEnvelope(result.rows[0]) : envelope;
  }

  async listTaskItems(includeDeleted = false): Promise<TaskItemEnvelope[]> {
    const result = await this.pool.query(
      `SELECT ${TASK_ITEM_COLUMNS} FROM task_items
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToTaskItemEnvelope);
  }

  // ─── OperationalAssetStore ──────────────────────────────────────────────────

  async upsertOperationalAsset(envelope: OperationalAssetEnvelope): Promise<OperationalAssetEnvelope> {
    const record = envelope.record;
    const sync = envelope.sync;
    const result = await this.pool.query(
      `INSERT INTO operational_assets (
        stable_id, template_key, name, category_key, status_key,
        manufacturer, model_name, serial_number, asset_tag, location,
        system_url, vendor_name, installed_at, calibration_due_at,
        preventive_maintenance_due_at, service_follow_up_at,
        warranty_expires_at, license_renews_at, record_review_due_at,
        service_ticket_reference, repeated_issue_count,
        created_at, updated_at, deleted_at, last_synced_at,
        sync_version, base_sync_version, update_source, source_device_id,
        updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
        $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31
      )
      ON CONFLICT (stable_id) DO UPDATE SET
        template_key = EXCLUDED.template_key,
        name = EXCLUDED.name,
        category_key = EXCLUDED.category_key,
        status_key = EXCLUDED.status_key,
        manufacturer = EXCLUDED.manufacturer,
        model_name = EXCLUDED.model_name,
        serial_number = EXCLUDED.serial_number,
        asset_tag = EXCLUDED.asset_tag,
        location = EXCLUDED.location,
        system_url = EXCLUDED.system_url,
        vendor_name = EXCLUDED.vendor_name,
        installed_at = EXCLUDED.installed_at,
        calibration_due_at = EXCLUDED.calibration_due_at,
        preventive_maintenance_due_at = EXCLUDED.preventive_maintenance_due_at,
        service_follow_up_at = EXCLUDED.service_follow_up_at,
        warranty_expires_at = EXCLUDED.warranty_expires_at,
        license_renews_at = EXCLUDED.license_renews_at,
        record_review_due_at = EXCLUDED.record_review_due_at,
        service_ticket_reference = EXCLUDED.service_ticket_reference,
        repeated_issue_count = EXCLUDED.repeated_issue_count,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata
      RETURNING ${OPERATIONAL_ASSET_COLUMNS}`,
      [
        sync.stableId,
        record.templateKey,
        record.name,
        record.categoryKey,
        record.statusKey,
        record.manufacturer,
        record.modelName,
        record.serialNumber,
        record.assetTag,
        record.location,
        record.systemURL,
        record.vendorName,
        record.installedAt,
        record.calibrationDueAt,
        record.preventiveMaintenanceDueAt,
        record.serviceFollowUpAt,
        record.warrantyExpiresAt,
        record.licenseRenewsAt,
        record.recordReviewDueAt,
        record.serviceTicketReference,
        record.repeatedIssueCount,
        record.createdAt,
        record.updatedAt,
        sync.deletedAt,
        sync.lastSyncedAt,
        sync.syncVersion,
        sync.baseSyncVersion,
        sync.updateSource,
        sync.sourceDeviceId,
        sync.updatedByUserId,
        sync.conflict ? JSON.stringify(sync.conflict) : null
      ]
    );
    return result.rows[0] ? rowToOperationalAssetEnvelope(result.rows[0]) : envelope;
  }

  async listOperationalAssets(includeDeleted = false): Promise<OperationalAssetEnvelope[]> {
    const result = await this.pool.query(
      `SELECT ${OPERATIONAL_ASSET_COLUMNS} FROM operational_assets
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToOperationalAssetEnvelope);
  }

  async close(): Promise<void> {
    clearInterval(this.archiveMaintenanceTimer);
    if (this.ownsPool) {
      await this.connectionPool.end();
    }
  }
}
