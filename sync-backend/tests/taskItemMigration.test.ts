import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "013_task_items.sql"), "utf8");
}

describe("TaskItem schema migration", () => {
  it("creates a separate task_items table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS task_items");
    expect(sql).not.toContain("cdl_cases");
    expect(sql).not.toContain("lab_work_logs");

    for (const column of [
      "stable_id uuid PRIMARY KEY",
      "contract_version integer NOT NULL DEFAULT 1",
      "record_type text NOT NULL DEFAULT 'taskItem'",
      "patient_id uuid",
      "due_date timestamptz",
      "status text NOT NULL",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "deleted_at timestamptz",
      "last_synced_at timestamptz",
      "sync_version integer NOT NULL DEFAULT 1",
      "base_sync_version integer",
      "update_source text NOT NULL",
      "source_device_id text",
      "updated_by_user_id text",
      "conflict_metadata jsonb"
    ]) {
      expect(sql).toContain(column);
    }
  });

  it("pins status/update-source checks and structural constraints", () => {
    const sql = migrationSql();

    for (const status of ["pending", "inProgress", "completed", "canceled"]) {
      expect(sql).toContain(`'${status}'`);
    }
    for (const source of ["iphone", "web", "backend-import", "admin-repair", "backup-restore"]) {
      expect(sql).toContain(`'${source}'`);
    }

    expect(sql).toContain("task_item_contract_version");
    expect(sql).toContain("task_item_record_type");
    expect(sql).toContain("jsonb_typeof(conflict_metadata) = 'object'");
    expect(sql).toContain("length(source_device_id) <= 160");
    expect(sql).toContain("length(updated_by_user_id) <= 160");
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "task_items_updated_at_idx ON task_items (updated_at DESC, stable_id)",
      "task_items_status_idx ON task_items (status)",
      "task_items_deleted_at_idx ON task_items (deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store excluded PHI fields title or notes", () => {
    const sql = migrationSql();

    // Anchored regex: ensure 'title' is not present as a column definition.
    // Match a line that starts with optional whitespace then 'title' as a word boundary,
    // to avoid false-positives from substrings (e.g. 'subtitle').
    expect(sql).not.toMatch(/^\s*title\b/mu);

    // Anchored regex: ensure 'notes' is not present as a column definition.
    expect(sql).not.toMatch(/^\s*notes\b/mu);

    // Also guard against common PHI-adjacent fields.
    for (const excluded of [
      "backup_json",
      "metadata_json",
      "raw_",
      "patient_name",
      "patient_identifier"
    ]) {
      expect(sql.toLowerCase()).not.toContain(excluded);
    }
  });
});
