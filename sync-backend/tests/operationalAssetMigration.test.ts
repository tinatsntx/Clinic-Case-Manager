import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "014_operational_assets.sql"), "utf8");
}

describe("OperationalAsset schema migration", () => {
  it("creates a separate operational_assets table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS operational_assets");
    expect(sql).not.toContain("cdl_cases");
    expect(sql).not.toContain("lab_work_logs");

    for (const column of [
      "stable_id uuid PRIMARY KEY",
      "contract_version integer NOT NULL DEFAULT 1",
      "record_type text NOT NULL DEFAULT 'operationalAsset'",
      "template_key text",
      "name text NOT NULL",
      "category_key text NOT NULL",
      "status_key text NOT NULL",
      "manufacturer text",
      "model_name text",
      "serial_number text",
      "asset_tag text",
      "location text",
      "system_url text",
      "vendor_name text",
      "installed_at timestamptz",
      "calibration_due_at timestamptz",
      "preventive_maintenance_due_at timestamptz",
      "service_follow_up_at timestamptz",
      "warranty_expires_at timestamptz",
      "license_renews_at timestamptz",
      "record_review_due_at timestamptz",
      "service_ticket_reference text",
      "repeated_issue_count integer NOT NULL",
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

  it("pins category_key/status_key/update-source checks and structural constraints", () => {
    const sql = migrationSql();

    for (const category of ["scanner", "labEquipment", "millingPrinting", "imaging", "softwareLicense", "operationalSystem", "other"]) {
      expect(sql).toContain(`'${category}'`);
    }

    for (const status of ["active", "monitorOnly", "inactive"]) {
      expect(sql).toContain(`'${status}'`);
    }

    for (const source of ["iphone", "web", "backend-import", "admin-repair", "backup-restore"]) {
      expect(sql).toContain(`'${source}'`);
    }

    expect(sql).toContain("operational_asset_contract_version");
    expect(sql).toContain("operational_asset_record_type");
    expect(sql).toContain("jsonb_typeof(conflict_metadata) = 'object'");
    expect(sql).toContain("length(name) <= 200");
    expect(sql).toContain("repeated_issue_count BETWEEN 0 AND 2147483647");
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "operational_assets_updated_at_idx ON operational_assets (updated_at DESC, stable_id)",
      "operational_assets_category_key_idx ON operational_assets (category_key)",
      "operational_assets_status_key_idx ON operational_assets (status_key)",
      "operational_assets_deleted_at_idx ON operational_assets (deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store excluded PHI or sensitive free-text fields", () => {
    const sql = migrationSql();

    // Anchored regex guards: each excluded column must not appear as a column definition.
    // Using word-boundary anchors to avoid matching substrings in other column names.
    expect(sql).not.toMatch(/^\s*service_contact\b/mu);
    expect(sql).not.toMatch(/^\s*internal_owner\b/mu);
    expect(sql).not.toMatch(/^\s*billing_owner\b/mu);
    expect(sql).not.toMatch(/^\s*backup_owner\b/mu);
    expect(sql).not.toMatch(/^\s*repeated_issue_summary\b/mu);
    expect(sql).not.toMatch(/^\s*notes\b/mu);

    // Additional global checks for clearly excluded fields.
    expect(sql.toLowerCase()).not.toContain("backup_json");
    expect(sql.toLowerCase()).not.toContain("metadata_json");
    expect(sql.toLowerCase()).not.toContain("raw_");
  });
});
