import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActions } from "../src/types";

const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");

function readMigration(name: string): string {
  return readFileSync(resolve(migrationsDir, name), "utf8");
}

function allowedActions(sql: string): string[] {
  const check = /ADD CONSTRAINT audit_events_action_check\s+CHECK \(action IN \(([^)]*)\)\)/u.exec(sql);
  expect(check, "migration should ADD audit_events_action_check").not.toBeNull();
  return [...check![1].matchAll(/'([a-z_]+)'/gu)].map((match) => match[1]);
}

// The current canonical audit action CHECK. Every later audit action must be added in a new
// migration that replaces this constraint and keeps every previously allowed action.
const latestMigration = "053_iphone_archive_admissions.sql";
const staffLinksMigration = "052_clinic_staff_links.sql";
const settingsAuditMigration = "049_clinic_settings.sql";
const latestAuditMigration = latestMigration;
const deviceRecordAuditMigration = "050_device_record_push_audit_actions.sql";
const archiveAuditMigration = "043_cdl_case_soft_restore_audit_action.sql";
const previousMigration = "017_patient_task_item_web_write_audit_actions.sql";

const deviceRecordAuditActions = [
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
  "doctor_contact_web_delete"
];
const staffLinkActions = ["staff_link_create", "staff_link_update", "staff_link_deactivate"];
const post017AuditActions = new Set<string>([
  "soft_restore", "iphone_sync_archive_held", "clinic_settings_update", ...deviceRecordAuditActions, ...staffLinkActions
]);

// Audit actions that existed before lab-work-log actions were added (migrations 002-004 era).
// These migrations predate lab_work_log_ actions, patient/task-item web write actions, and the
// 043 soft_restore action, and need only cover the pre-lab set. The ai_case_extraction action is
// also expected in 002-004 (added as a rerunnable constraint update).
const preLab15AuditActions = auditActions.filter(
  (action) =>
    !action.startsWith("lab_work_log_") &&
    !action.startsWith("patient_web_") &&
    !action.startsWith("task_item_web_") &&
    !post017AuditActions.has(action)
);

describe("audit action migrations", () => {
  it("tracks the latest migration", () => {
    const last = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort().at(-1);
    expect(last).toBe(latestMigration);
  });

  it("keeps the latest audit constraint migration equal to the current audit actions", () => {
    const sql = readMigration(latestAuditMigration);

    for (const action of auditActions) {
      expect(sql, `${latestAuditMigration} should allow ${action}`).toContain(`'${action}'`);
    }
    expect([...allowedActions(sql)].sort()).toEqual([...auditActions].sort());
    expect(sql).toContain("DROP CONSTRAINT IF EXISTS audit_events_action_check");
  });

  it("adds soft_restore in 043 without dropping any action 017 allowed", () => {
    const previous = allowedActions(readMigration(previousMigration));
    const latest = allowedActions(readMigration(archiveAuditMigration));

    for (const action of previous) {
      expect(latest, `${archiveAuditMigration} should keep ${action}`).toContain(action);
    }
    expect(latest.filter((action) => !previous.includes(action))).toEqual(["soft_restore"]);
    expect(previous).not.toContain("soft_restore");
  });

  it("adds clinic_settings_update in 049 without dropping any action 043 allowed", () => {
    const previous = allowedActions(readMigration(archiveAuditMigration));
    const latest = allowedActions(readMigration(settingsAuditMigration));
    expect(latest).toEqual([...previous, "clinic_settings_update"]);
  });

  it("adds all Stage 2 device-record actions in 050 without dropping any 049 action", () => {
    const previous = allowedActions(readMigration(settingsAuditMigration));
    const latest = allowedActions(readMigration(deviceRecordAuditMigration));
    expect(latest).toEqual([...previous, ...deviceRecordAuditActions]);
  });

  it("adds staff link actions in 052 without dropping any 050 action", () => {
    expect(allowedActions(readMigration(staffLinksMigration)))
      .toEqual([...allowedActions(readMigration(deviceRecordAuditMigration)), ...staffLinkActions]);
  });

  it("makes 053 the last migration that redefines the audit action constraint", () => {
    const redefining = readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .filter((file) => readMigration(file).includes("audit_events_action_check"));

    expect(redefining.at(-1)).toBe(latestAuditMigration);
  });

  it("keeps 017 compatible with every audit action of its era", () => {
    const sql = readMigration(previousMigration);

    for (const action of auditActions.filter((candidate) => !post017AuditActions.has(candidate))) {
      expect(sql, `${previousMigration} should allow ${action}`).toContain(`'${action}'`);
    }
  });

  it("keeps older audit constraint migrations compatible with their era of audit actions", () => {
    // Migrations 002-004 predate lab_work_log audit actions and need only cover the pre-lab set.
    const legacyMigrations = [
      "002_audit_import_action.sql",
      "003_import_sessions.sql",
      "004_iphone_sync_audit_actions.sql"
    ];

    for (const migration of legacyMigrations) {
      const sql = readMigration(migration);

      for (const action of preLab15AuditActions) {
        expect(sql, `${migration} should allow ${action}`).toContain(`'${action}'`);
      }
    }
  });
});
