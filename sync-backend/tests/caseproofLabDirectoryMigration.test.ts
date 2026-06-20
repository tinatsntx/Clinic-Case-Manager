import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "019_caseproof_lab_directory.sql"), "utf8");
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
    .filter((line) => !/^(CONSTRAINT|FOREIGN|REFERENCES|ON|CHECK|\)|OR\b|AND\b)\b/u.test(line))
    .filter((line) => /^[a-z_]+\s+(?:uuid|text|boolean|timestamptz)\b/iu.test(line))
    .map((line) => line.split(/\s+/u)[0]);
}

type LabDirectoryConstraintRow = Readonly<{
  entry_kind: "caseproof_lab" | "unmanaged_lab" | "in_house_lab";
  display_name: string;
  connection_status: "active" | "inactive" | "pending_invite" | "blocked" | "not_connected";
  caseproof_verification_status: "verified" | "pending" | "revoked" | "not_applicable";
  owning_account_id: string | null;
  linked_caseproof_account_id: string | null;
  deleted_at: string | null;
}>;

const validUnmanagedLab: LabDirectoryConstraintRow = {
  entry_kind: "unmanaged_lab",
  display_name: "Synthetic Unmanaged Lab",
  connection_status: "not_connected",
  caseproof_verification_status: "not_applicable",
  owning_account_id: null,
  linked_caseproof_account_id: null,
  deleted_at: null
};

const validInHouseLab: LabDirectoryConstraintRow = {
  entry_kind: "in_house_lab",
  display_name: "Synthetic In House Lab",
  connection_status: "active",
  caseproof_verification_status: "not_applicable",
  owning_account_id: "11111111-1111-4111-8111-111111111111",
  linked_caseproof_account_id: null,
  deleted_at: null
};

const validVerifiedCaseProofLab: LabDirectoryConstraintRow = {
  entry_kind: "caseproof_lab",
  display_name: "Synthetic Verified CaseProof Lab",
  connection_status: "active",
  caseproof_verification_status: "verified",
  owning_account_id: null,
  linked_caseproof_account_id: "22222222-2222-4222-8222-222222222222",
  deleted_at: null
};

function passesSqlIdentityRules(row: LabDirectoryConstraintRow): boolean {
  const displayNameValid = row.display_name.trim().length >= 1 && row.display_name.trim().length <= 160;
  const caseProofBoundaryValid =
    row.entry_kind === "caseproof_lab"
      ? row.linked_caseproof_account_id !== null && row.caseproof_verification_status !== "not_applicable"
      : row.linked_caseproof_account_id === null && row.caseproof_verification_status === "not_applicable";
  const owningBoundaryValid =
    row.entry_kind === "in_house_lab" ? row.owning_account_id !== null : row.owning_account_id === null;

  return displayNameValid && caseProofBoundaryValid && owningBoundaryValid;
}

describe("CaseProof lab directory schema migration", () => {
  it("creates only the approved Phase 2 lab directory table", () => {
    const sql = migrationSql();
    const createdTables = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/gu)).map((match) => match[1]);

    expect(createdTables).toEqual(["caseproof_lab_directory_entries"]);

    for (const excludedTable of [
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

  it("pins the exact metadata-only column set and enums", () => {
    const body = createTableBody(migrationSql(), "caseproof_lab_directory_entries");

    expect(tableColumnNames(body)).toEqual([
      "id",
      "created_by_account_id",
      "entry_kind",
      "display_name",
      "connection_status",
      "caseproof_verification_status",
      "owning_account_id",
      "linked_caseproof_account_id",
      "synthetic",
      "created_at",
      "updated_at",
      "deleted_at"
    ]);

    for (const column of [
      "id uuid PRIMARY KEY",
      "created_by_account_id uuid NOT NULL",
      "entry_kind text NOT NULL",
      "display_name text NOT NULL",
      "connection_status text NOT NULL",
      "caseproof_verification_status text NOT NULL",
      "owning_account_id uuid",
      "linked_caseproof_account_id uuid",
      "synthetic boolean NOT NULL",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "deleted_at timestamptz"
    ]) {
      expect(body).toContain(column);
    }

    for (const value of [
      "caseproof_lab",
      "unmanaged_lab",
      "in_house_lab",
      "active",
      "inactive",
      "pending_invite",
      "blocked",
      "not_connected",
      "verified",
      "pending",
      "revoked",
      "not_applicable"
    ]) {
      expect(body).toContain(`'${value}'`);
    }
  });

  it("enforces account references and identity-boundary constraints", () => {
    const normalized = normalizeSql(createTableBody(migrationSql(), "caseproof_lab_directory_entries"));

    expect(normalized).toContain(
      "created_by_account_id uuid NOT NULL REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain(
      "owning_account_id uuid REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain(
      "linked_caseproof_account_id uuid REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain("length(btrim(display_name)) BETWEEN 1 AND 160");
    expect(normalized).toContain("caseproof_lab_directory_entries_caseproof_link_check CHECK");
    expect(normalized).toContain("entry_kind = 'caseproof_lab' AND linked_caseproof_account_id IS NOT NULL AND caseproof_verification_status <> 'not_applicable'");
    expect(normalized).toContain("entry_kind <> 'caseproof_lab' AND linked_caseproof_account_id IS NULL AND caseproof_verification_status = 'not_applicable'");
    expect(normalized).toContain("caseproof_lab_directory_entries_owning_account_check CHECK");
    expect(normalized).toContain("entry_kind = 'in_house_lab' AND owning_account_id IS NOT NULL");
    expect(normalized).toContain("entry_kind <> 'in_house_lab' AND owning_account_id IS NULL");
  });

  it("matches the approved valid and fail-closed row combinations", () => {
    expect(passesSqlIdentityRules(validUnmanagedLab)).toBe(true);
    expect(passesSqlIdentityRules(validInHouseLab)).toBe(true);
    expect(passesSqlIdentityRules(validVerifiedCaseProofLab)).toBe(true);
    expect(passesSqlIdentityRules({ ...validVerifiedCaseProofLab, linked_caseproof_account_id: null })).toBe(false);
    expect(passesSqlIdentityRules({ ...validVerifiedCaseProofLab, caseproof_verification_status: "not_applicable" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedLab, caseproof_verification_status: "verified" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedLab, linked_caseproof_account_id: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validInHouseLab, owning_account_id: null })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedLab, owning_account_id: "11111111-1111-4111-8111-111111111111" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedLab, display_name: "   " })).toBe(false);
    expect(passesSqlIdentityRules({ ...validVerifiedCaseProofLab, deleted_at: "2026-06-20T12:00:00.000Z" })).toBe(true);
  });

  it("creates only metadata-safe indexes without display-name uniqueness", () => {
    const sql = normalizeSql(migrationSql());

    for (const index of [
      "caseproof_lab_directory_entries_created_by_account_idx ON caseproof_lab_directory_entries (created_by_account_id)",
      "caseproof_lab_directory_entries_linked_caseproof_account_idx ON caseproof_lab_directory_entries (linked_caseproof_account_id) WHERE linked_caseproof_account_id IS NOT NULL",
      "caseproof_lab_directory_entries_owning_account_idx ON caseproof_lab_directory_entries (owning_account_id) WHERE owning_account_id IS NOT NULL",
      "caseproof_lab_directory_entries_kind_status_idx ON caseproof_lab_directory_entries (entry_kind, connection_status)",
      "caseproof_lab_directory_entries_deleted_at_idx ON caseproof_lab_directory_entries (deleted_at) WHERE deleted_at IS NULL"
    ]) {
      expect(sql).toContain(index);
    }
    expect(sql).not.toMatch(/UNIQUE\s+INDEX[\s\S]{0,160}display_name/iu);
    expect(sql).not.toMatch(/UNIQUE\s*\([^)]*display_name/iu);
  });

  it("does not store excluded PHI, payload, route, flag, write, or runtime fields", () => {
    const sql = migrationSql();
    const columns = new Set(tableColumnNames(createTableBody(sql, "caseproof_lab_directory_entries")));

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
      expect(columns.has(excludedColumn), excludedColumn).toBe(false);
    }

    expect(sql).not.toMatch(/\bCASEPROOF_[A-Z0-9_]+\b/u);
    expect(sql).not.toMatch(/^\s*(?:INSERT|UPDATE|DELETE)\b/imu);
    expect(sql).not.toMatch(/\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|TRIGGER)\b/iu);
  });
});
