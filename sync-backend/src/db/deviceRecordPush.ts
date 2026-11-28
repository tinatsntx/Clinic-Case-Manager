import { randomUUID } from "node:crypto";
import type { Actor, AuditEvent } from "../types";
import type { DeviceRecordConflict, DeviceRecordType } from "./types";

type ProjectedField = readonly [name: string, column: string, format?: "timestamp" | "uuid"];

// Only fields in the legacy phone projections may be changed or included in audit.
export const deviceRecordProjection = {
  patient: {
    table: "patients",
    prefix: "patient",
    fields: [
      ["last4", "last4"],
      ["riskLevel", "risk_level"],
      ["displayKey", "display_key"]
    ]
  },
  taskItem: {
    table: "task_items",
    prefix: "task_item",
    fields: [
      ["patientId", "patient_id", "uuid"],
      ["dueDate", "due_date", "timestamp"],
      ["status", "status"]
    ]
  },
  doctorContact: {
    table: "doctor_contacts",
    prefix: "doctor_contact",
    fields: [
      ["doctorDisplayName", "doctor_display_name"],
      ["emailTo", "email_to"],
      ["emailCC", "email_cc"],
      ["sendDailyReport", "send_daily_report"],
      ["preferredTimezone", "preferred_timezone"]
    ]
  },
  operationalAsset: {
    table: "operational_assets",
    prefix: "operational_asset",
    fields: [
      ["templateKey", "template_key"],
      ["name", "name"],
      ["categoryKey", "category_key"],
      ["statusKey", "status_key"],
      ["manufacturer", "manufacturer"],
      ["modelName", "model_name"],
      ["serialNumber", "serial_number"],
      ["assetTag", "asset_tag"],
      ["location", "location"],
      ["systemURL", "system_url"],
      ["vendorName", "vendor_name"],
      ["installedAt", "installed_at", "timestamp"],
      ["calibrationDueAt", "calibration_due_at", "timestamp"],
      ["preventiveMaintenanceDueAt", "preventive_maintenance_due_at", "timestamp"],
      ["serviceFollowUpAt", "service_follow_up_at", "timestamp"],
      ["warrantyExpiresAt", "warranty_expires_at", "timestamp"],
      ["licenseRenewsAt", "license_renews_at", "timestamp"],
      ["recordReviewDueAt", "record_review_due_at", "timestamp"],
      ["serviceTicketReference", "service_ticket_reference"],
      ["repeatedIssueCount", "repeated_issue_count"]
    ]
  }
} as const satisfies Record<DeviceRecordType, { table: string; prefix: string; fields: readonly ProjectedField[] }>;

export function deviceRecordFieldValue(record: Record<string, unknown>, [name, , format]: ProjectedField): unknown {
  const value = record[name];
  if (typeof value === "string") {
    if (format === "timestamp") return new Date(value).toISOString();
    if (format === "uuid") return value.toLowerCase();
  }
  return value;
}

export function deviceRecordConflictMetadata(
  recordType: DeviceRecordType,
  conflict: DeviceRecordConflict
): DeviceRecordConflict {
  const allowedFields = new Set<string>(deviceRecordProjection[recordType].fields.map(([name]) => name));
  allowedFields.add("deletedAt");
  return {
    code: "sync_conflict",
    conflictingFields: [...new Set(conflict.conflictingFields.filter((field) => allowedFields.has(field)))],
    serverSyncVersion: conflict.serverSyncVersion,
    clientBaseSyncVersion: conflict.clientBaseSyncVersion,
    resolutionRequired: true
  };
}

export function deviceRecordAudit(
  recordType: DeviceRecordType,
  kind: "push" | "conflict",
  stableId: string,
  actor: Pick<Actor, "id" | "role">
): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action: `${deviceRecordProjection[recordType].prefix}_iphone_${kind}`,
    recordId: stableId,
    sourceClient: "iphone",
    timestamp: new Date().toISOString(),
    changedFields: []
  };
}
