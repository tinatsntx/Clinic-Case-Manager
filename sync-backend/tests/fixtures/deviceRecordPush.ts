import type { DeviceRecordEnvelope } from "../../src/db/types";

export const pushActor = { id: "synthetic-phone-operator", role: "operator" } as const;
const id = "00000000-0000-4000-8000-abcdef012345";
const timestamp = "2026-11-28T01:00:00.000Z";
const record = { id, createdAt: timestamp, updatedAt: timestamp };
const sync = {
  stableId: id,
  syncVersion: 999,
  baseSyncVersion: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt: timestamp,
  lastSyncedAt: null,
  sourceDeviceId: "synthetic-phone",
  updatedByUserId: "untrusted-synthetic-actor",
  updateSource: "iphone",
  conflict: null
} as const;

export const deviceRecords = {
  patient: {
    contractVersion: 1, recordType: "patient", sync,
    record: { ...record, displayKey: "FICTIONAL P 1234", last4: "1234", riskLevel: "low" }
  },
  taskItem: {
    contractVersion: 1, recordType: "taskItem", sync,
    record: { ...record, patientId: id.toUpperCase(), dueDate: timestamp, status: "pending" }
  },
  doctorContact: {
    contractVersion: 1, recordType: "doctorContact", sync,
    record: {
      ...record, doctorDisplayName: "Dr Fictional", emailTo: "fictional@example.test",
      emailCC: null, sendDailyReport: false, preferredTimezone: null
    }
  },
  operationalAsset: {
    contractVersion: 1, recordType: "operationalAsset", sync,
    record: {
      ...record, templateKey: null, name: "Fictional Scanner", categoryKey: "scanner", statusKey: "active",
      manufacturer: null, modelName: null, serialNumber: null, assetTag: null, location: null,
      systemURL: "https://equipment.example.test", vendorName: null, installedAt: timestamp,
      calibrationDueAt: null, preventiveMaintenanceDueAt: null, serviceFollowUpAt: null,
      warrantyExpiresAt: null, licenseRenewsAt: null, recordReviewDueAt: null,
      serviceTicketReference: null, repeatedIssueCount: 0
    }
  }
} satisfies Record<DeviceRecordEnvelope["recordType"], DeviceRecordEnvelope>;

export const pushCases = [
  { envelope: deviceRecords.patient, table: "patients", action: "patient", field: "displayKey", column: "display_key", value: "FICTIONAL Q 1234" },
  { envelope: deviceRecords.taskItem, table: "task_items", action: "task_item", field: "status", column: "status", value: "completed" },
  { envelope: deviceRecords.doctorContact, table: "doctor_contacts", action: "doctor_contact", field: "emailTo", column: "email_to", value: "updated@example.test" },
  { envelope: deviceRecords.operationalAsset, table: "operational_assets", action: "operational_asset", field: "systemURL", column: "system_url", value: "https://replacement.example.test" }
] as const;
