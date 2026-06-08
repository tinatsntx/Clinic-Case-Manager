import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "008_lab_work_logs.sql"), "utf8");
}

describe("LabWorkLog schema migration", () => {
  it("creates a separate lab_work_logs table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS lab_work_logs");
    expect(sql).not.toContain("cdl_cases");

    for (const column of [
      "stable_id uuid PRIMARY KEY",
      "contract_version integer NOT NULL DEFAULT 1",
      "record_type text NOT NULL DEFAULT 'labWorkLog'",
      "source text NOT NULL DEFAULT 'inHouseLab'",
      "status text NOT NULL",
      "doctor_name text NOT NULL",
      "patient_display_key text NOT NULL",
      "task_type_keys text[] NOT NULL",
      "primary_task_type_key text",
      "work_unit_count integer",
      "batch_work_count integer",
      "received_at timestamptz NOT NULL",
      "due_at timestamptz",
      "started_at timestamptz",
      "paused_at timestamptz",
      "completed_at timestamptz",
      "paused_duration_seconds double precision",
      "pause_intervals jsonb NOT NULL DEFAULT '[]'::jsonb",
      "active_task_step_key text",
      "active_task_step_started_at timestamptz",
      "auto_resume_at timestamptz",
      "task_step_timings jsonb NOT NULL DEFAULT '[]'::jsonb",
      "linked_cdl_case_number text",
      "created_by_tech text",
      "completed_by_tech text",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "is_archived boolean NOT NULL DEFAULT false",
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

  it("pins status/source/update-source checks and safe structural constraints", () => {
    const sql = migrationSql();

    for (const value of ["received", "inProgress", "onHold", "sentOut", "completed", "cancelled"]) {
      expect(sql).toContain(`'${value}'`);
    }
    for (const source of ["iphone", "web", "backend-import", "admin-repair", "backup-restore"]) {
      expect(sql).toContain(`'${source}'`);
    }

    expect(sql).toContain("lab_work_log_contract_version");
    expect(sql).toContain("lab_work_log_record_type");
    expect(sql).toContain("lab_work_log_source");
    expect(sql).toContain("lab_work_log_active_task_pair");
    expect(sql).toContain("cardinality(task_type_keys) BETWEEN 1 AND 10");
    expect(sql).toContain("array_position(task_type_keys, NULL) IS NULL");
    expect(sql).toContain("primary_task_type_key = ANY(task_type_keys)");
    expect(sql).toContain("active_task_step_key = ANY(task_type_keys)");
    expect(sql).toContain("jsonb_typeof(pause_intervals) = 'array'");
    expect(sql).toContain("jsonb_typeof(task_step_timings) = 'array'");
    expect(sql).toContain("jsonb_typeof(conflict_metadata) = 'object'");
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "lab_work_logs_updated_at_idx ON lab_work_logs (updated_at DESC, stable_id)",
      "lab_work_logs_status_idx ON lab_work_logs (status)",
      "lab_work_logs_doctor_name_idx ON lab_work_logs (doctor_name)",
      "lab_work_logs_due_at_idx ON lab_work_logs (due_at)",
      "lab_work_logs_archive_idx ON lab_work_logs (is_archived, deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not create storage columns for excluded lab backup fields", () => {
    const sql = migrationSql();

    for (const excluded of [
      "instruction_note",
      "card_photo_relative_path",
      "patient_record_id",
      "pause_interval_records",
      "task_step_timing_records",
      "raw_scan_text",
      "ocr",
      "image",
      "backup_json",
      "metadata_json"
    ]) {
      expect(sql.toLowerCase()).not.toContain(excluded);
    }
  });
});
