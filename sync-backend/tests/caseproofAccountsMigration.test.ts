import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "018_caseproof_accounts.sql"), "utf8");
}

function normalizeSql(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function createTableBody(sql: string, tableName: string): string {
  const match = new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName} \\((?<body>[\\s\\S]*?)\\n\\);`, "u").exec(sql);
  expect(match?.groups?.body, `CREATE TABLE body for ${tableName}`).toBeTruthy();
  return match?.groups?.body ?? "";
}

function tableColumnNames(body: string): string[] {
  return body
    .split(/\r?\n/u)
    .map((line) => line.trim().replace(/,$/u, ""))
    .filter((line) => !/^(CONSTRAINT|FOREIGN|REFERENCES|ON)\b/u.test(line))
    .filter((line) => /^[a-z_]+\s/iu.test(line))
    .map((line) => line.split(/\s+/u)[0]);
}

describe("CaseProof accounts schema migration", () => {
  it("creates only Phase 1 account and membership tables", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS caseproof_accounts");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS caseproof_account_memberships");

    for (const excludedTable of [
      "caseproof_lab_directory_entries",
      "caseproof_case_packets",
      "caseproof_case_packet_requirements",
      "caseproof_missing_info_drafts",
      "caseproof_routing_decisions",
      "caseproof_attachments",
      "caseproof_ai_reviews",
      "caseproof_public_links"
    ]) {
      expect(sql).not.toContain(excludedTable);
    }
  });

  it("pins account columns, enums, and synthetic environment boundaries", () => {
    const sql = migrationSql();
    const body = createTableBody(sql, "caseproof_accounts");
    const normalized = normalizeSql(body);

    expect(tableColumnNames(body)).toEqual([
      "id",
      "kind",
      "display_name",
      "environment",
      "synthetic",
      "status",
      "created_at",
      "updated_at",
      "deleted_at"
    ]);

    for (const column of [
      "id uuid PRIMARY KEY",
      "kind text NOT NULL",
      "display_name text NOT NULL",
      "environment text NOT NULL",
      "synthetic boolean NOT NULL",
      "status text NOT NULL",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "deleted_at timestamptz"
    ]) {
      expect(body).toContain(column);
    }

    for (const value of [
      "va_clinic",
      "doctor_office",
      "dental_lab",
      "demo",
      "platform_admin",
      "production",
      "test",
      "active",
      "inactive",
      "disabled"
    ]) {
      expect(body).toContain(`'${value}'`);
    }

    expect(normalized).toContain("caseproof_accounts_id_kind_synthetic_unique UNIQUE (id, kind, synthetic)");
    expect(normalized).toContain("caseproof_accounts_demo_synthetic CHECK (kind <> 'demo' OR synthetic = true)");
    expect(normalized).toContain("caseproof_accounts_demo_environment CHECK (kind <> 'demo' OR environment IN ('demo', 'test'))");
    expect(normalized).toContain("caseproof_accounts_synthetic_environment CHECK (synthetic = false OR environment IN ('demo', 'test'))");
    expect(normalized).toContain("caseproof_accounts_active_deleted CHECK ((status = 'active' AND deleted_at IS NULL) OR status <> 'active')");
  });

  it("pins membership columns, account-kind matching, and active uniqueness", () => {
    const sql = migrationSql();
    const body = createTableBody(sql, "caseproof_account_memberships");
    const normalized = normalizeSql(body);
    const normalizedSql = normalizeSql(sql);

    expect(tableColumnNames(body)).toEqual([
      "id",
      "account_id",
      "account_kind",
      "synthetic",
      "user_id",
      "role",
      "status",
      "created_at",
      "updated_at",
      "deleted_at"
    ]);

    for (const column of [
      "id uuid PRIMARY KEY",
      "account_id uuid NOT NULL",
      "account_kind text NOT NULL",
      "synthetic boolean NOT NULL",
      "user_id text NOT NULL",
      "role text NOT NULL",
      "status text NOT NULL DEFAULT 'active'",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "deleted_at timestamptz"
    ]) {
      expect(body).toContain(column);
    }

    for (const value of ["owner", "admin", "operator", "viewer", "active", "inactive", "revoked"]) {
      expect(body).toContain(`'${value}'`);
    }

    expect(normalized).toContain("FOREIGN KEY (account_id, account_kind, synthetic) REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT");
    expect(normalized).toContain("caseproof_account_memberships_active_deleted CHECK ((status = 'active' AND deleted_at IS NULL) OR status <> 'active')");
    expect(normalizedSql).toContain("caseproof_account_memberships_account_user_role_active_idx ON caseproof_account_memberships (account_id, user_id, role) WHERE deleted_at IS NULL AND status = 'active'");
  });

  it("creates only metadata-safe indexes", () => {
    const sql = normalizeSql(migrationSql());

    for (const index of [
      "caseproof_accounts_kind_idx ON caseproof_accounts (kind)",
      "caseproof_accounts_environment_synthetic_idx ON caseproof_accounts (environment, synthetic)",
      "caseproof_accounts_status_idx ON caseproof_accounts (status)",
      "caseproof_accounts_deleted_at_idx ON caseproof_accounts (deleted_at)",
      "caseproof_account_memberships_account_id_idx ON caseproof_account_memberships (account_id)",
      "caseproof_account_memberships_user_id_idx ON caseproof_account_memberships (user_id)",
      "caseproof_account_memberships_role_status_idx ON caseproof_account_memberships (role, status)",
      "caseproof_account_memberships_deleted_at_idx ON caseproof_account_memberships (deleted_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store excluded PHI, payload, credential, route, or runtime fields", () => {
    const sql = migrationSql();
    const accountColumns = tableColumnNames(createTableBody(sql, "caseproof_accounts"));
    const membershipColumns = tableColumnNames(createTableBody(sql, "caseproof_account_memberships"));
    const allColumns = new Set([...accountColumns, ...membershipColumns]);

    for (const excludedColumn of [
      "patient_name",
      "full_patient_name",
      "patient_identifier",
      "patient_id",
      "date_of_birth",
      "dob",
      "ssn",
      "phone",
      "email",
      "physical_address",
      "address",
      "notes",
      "clinical_notes",
      "raw_ocr",
      "ocr_text",
      "ai_prompt",
      "ai_response",
      "file_bytes",
      "image_base64",
      "credentialed_url",
      "public_link_token",
      "access_token",
      "refresh_token",
      "password",
      "payload",
      "metadata_json",
      "backup_json",
      "route",
      "feature_flag"
    ]) {
      expect(allColumns.has(excludedColumn), excludedColumn).toBe(false);
    }

    expect(sql).not.toMatch(/\bCASEPROOF_[A-Z0-9_]+\b/u);
    expect(sql).not.toMatch(/\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|TRIGGER)\b/iu);
  });
});
