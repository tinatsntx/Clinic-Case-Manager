import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActions } from "../src/types";

function readMigration(name: string): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", name), "utf8");
}

// Audit actions that existed before lab-work-log actions were added (migrations 002-004 era).
// These migrations predate lab_work_log_ actions, patient/task-item web write actions, and need
// only cover the pre-lab set. The ai_case_extraction action is also expected in 002-004 (added
// as a rerunnable constraint update).
const preLab15AuditActions = auditActions.filter(
  (action) =>
    !action.startsWith("lab_work_log_") &&
    !action.startsWith("patient_web_") &&
    !action.startsWith("task_item_web_")
);

describe("audit action migrations", () => {
  it("keeps every rerunnable audit constraint migration compatible with current audit actions", () => {
    // 017 is the current canonical constraint and must match all audit actions.
    const latestMigration = "017_patient_task_item_web_write_audit_actions.sql";
    const sql = readMigration(latestMigration);

    for (const action of auditActions) {
      expect(sql, `${latestMigration} should allow ${action}`).toContain(`'${action}'`);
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
