import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "009_doctor_contacts.sql"), "utf8");
}

describe("DoctorContact schema migration", () => {
  it("creates a separate doctor_contacts table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS doctor_contacts");
    expect(sql).not.toContain("cdl_cases");
    expect(sql).not.toContain("lab_work_logs");

    for (const column of [
      "stable_id uuid PRIMARY KEY",
      "contract_version integer NOT NULL DEFAULT 1",
      "record_type text NOT NULL DEFAULT 'doctorContact'",
      "email_to text NOT NULL",
      "email_cc text",
      "send_daily_report boolean NOT NULL",
      "preferred_timezone text",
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

  it("pins update-source checks and structural constraints", () => {
    const sql = migrationSql();

    for (const source of ["iphone", "web", "backend-import", "admin-repair", "backup-restore"]) {
      expect(sql).toContain(`'${source}'`);
    }

    expect(sql).toContain("doctor_contact_contract_version");
    expect(sql).toContain("doctor_contact_record_type");
    expect(sql).toContain("jsonb_typeof(conflict_metadata) = 'object'");
    expect(sql).toContain("length(email_to) <= 200");
    expect(sql).toContain("length(preferred_timezone) <= 80");
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "doctor_contacts_updated_at_idx ON doctor_contacts (updated_at DESC, stable_id)",
      "doctor_contacts_send_daily_report_idx ON doctor_contacts (send_daily_report)",
      "doctor_contacts_deleted_at_idx ON doctor_contacts (deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store excluded PHI or sensitive fields", () => {
    const sql = migrationSql();

    // Column-name checks: ensure excluded fields are not present as column definitions.
    // 'phone' is checked as a standalone column keyword (not as a substring of 'iphone').
    for (const excluded of [
      "name",
      "patient",
      "backup_json",
      "metadata_json",
      "raw_"
    ]) {
      expect(sql.toLowerCase()).not.toContain(excluded);
    }

    // 'phone' must not appear as a column name; 'iphone' (update_source enum value) is fine.
    expect(sql).not.toMatch(/^\s*phone\b/mu);
  });
});


describe("011_doctor_contact_display_name migration", () => {
  it("adds the display-name join column with a length bound", () => {
    const sql = readFileSync(resolve(__dirname, "../src/db/migrations/011_doctor_contact_display_name.sql"), "utf8");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS doctor_display_name");
    expect(sql).toContain("length(doctor_display_name) <= 160");
  });
});
