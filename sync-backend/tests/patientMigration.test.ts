import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "012_patients.sql"), "utf8");
}

describe("Patient schema migration", () => {
  it("creates a separate patients table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS patients");
    expect(sql).not.toContain("cdl_cases");
    expect(sql).not.toContain("lab_work_logs");

    for (const column of [
      "stable_id uuid PRIMARY KEY",
      "contract_version integer NOT NULL DEFAULT 1",
      "record_type text NOT NULL DEFAULT 'patient'",
      "last4 text NOT NULL",
      "risk_level text NOT NULL",
      "display_key text NOT NULL",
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

  it("pins risk-level/update-source checks and structural constraints", () => {
    const sql = migrationSql();

    for (const level of ["low", "medium", "high"]) {
      expect(sql).toContain(`'${level}'`);
    }
    for (const source of ["iphone", "web", "backend-import", "admin-repair", "backup-restore"]) {
      expect(sql).toContain(`'${source}'`);
    }

    expect(sql).toContain("patient_contract_version");
    expect(sql).toContain("patient_record_type");
    expect(sql).toContain("jsonb_typeof(conflict_metadata) = 'object'");
    expect(sql).toContain("length(last4) <= 10");
    expect(sql).toContain("length(display_key) <= 120");
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "patients_updated_at_idx ON patients (updated_at DESC, stable_id)",
      "patients_risk_level_idx ON patients (risk_level)",
      "patients_deleted_at_idx ON patients (deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store excluded PHI or sensitive fields", () => {
    const sql = migrationSql();

    // Ensure full_name is not present as a column definition.
    expect(sql).not.toMatch(/^\s*full_name\b/mu);

    // Ensure date_of_birth is not present as a column definition.
    expect(sql).not.toMatch(/^\s*date_of_birth\b/mu);

    // Ensure email is not present as a column definition (standalone column, not part of another word).
    expect(sql).not.toMatch(/^\s*email\b/mu);

    // Ensure insurance is not present as a column definition.
    expect(sql).not.toMatch(/^\s*insurance\b/mu);

    // 'phone' must not appear as a column name; 'iphone' (update_source enum value) is fine.
    expect(sql).not.toMatch(/^\s*phone\b/mu);

    // General excluded patterns.
    for (const excluded of [
      "backup_json",
      "metadata_json",
      "raw_"
    ]) {
      expect(sql.toLowerCase()).not.toContain(excluded);
    }
  });
});
