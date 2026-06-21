import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(
    resolve(process.cwd(), "src", "db", "migrations", "020_caseproof_external_exchange_drafts.sql"),
    "utf8"
  );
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

type DraftMigrationConstraintRow = Readonly<{
  created_by_account_id: string;
  source_account_id: string;
  action_class:
    | "caseproof_packet_submission"
    | "caseproof_missing_info_request"
    | "unmanaged_manual_packet_handoff"
    | "unmanaged_missing_info_request"
    | "in_house_status_handoff";
  delivery_channel: "caseproof_internal" | "manual_staff_handoff" | "in_house_internal";
  draft_state: "prepared" | "confirmed" | "cancelled";
  linked_caseproof_account_id: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  deleted_at: string | null;
}>;

const now = "2026-06-21T12:00:00.000Z";

const validCaseProofDraft: DraftMigrationConstraintRow = {
  created_by_account_id: "11111111-1111-4111-8111-111111111111",
  source_account_id: "11111111-1111-4111-8111-111111111111",
  action_class: "caseproof_packet_submission",
  delivery_channel: "caseproof_internal",
  draft_state: "prepared",
  linked_caseproof_account_id: "22222222-2222-4222-8222-222222222222",
  confirmed_at: null,
  cancelled_at: null,
  deleted_at: null
};

const validUnmanagedDraft: DraftMigrationConstraintRow = {
  ...validCaseProofDraft,
  action_class: "unmanaged_manual_packet_handoff",
  delivery_channel: "manual_staff_handoff",
  linked_caseproof_account_id: null
};

const validInHouseDraft: DraftMigrationConstraintRow = {
  ...validCaseProofDraft,
  action_class: "in_house_status_handoff",
  delivery_channel: "in_house_internal",
  linked_caseproof_account_id: null
};

function passesSqlIdentityRules(row: DraftMigrationConstraintRow): boolean {
  const createdBySourceValid = row.created_by_account_id === row.source_account_id;
  const caseProofAction = row.action_class.startsWith("caseproof_");
  const unmanagedAction = row.action_class.startsWith("unmanaged_");
  const inHouseAction = row.action_class.startsWith("in_house_");
  const actionChannelValid =
    (caseProofAction && row.delivery_channel === "caseproof_internal" && row.linked_caseproof_account_id !== null) ||
    (unmanagedAction && row.delivery_channel === "manual_staff_handoff" && row.linked_caseproof_account_id === null) ||
    (inHouseAction && row.delivery_channel === "in_house_internal" && row.linked_caseproof_account_id === null);
  const terminalStateValid =
    (row.draft_state === "prepared" && row.confirmed_at === null && row.cancelled_at === null) ||
    (row.draft_state === "confirmed" && row.confirmed_at !== null && row.cancelled_at === null) ||
    (row.draft_state === "cancelled" && row.confirmed_at === null && row.cancelled_at !== null);

  return createdBySourceValid && actionChannelValid && terminalStateValid;
}

describe("CaseProof external exchange draft schema migration", () => {
  it("creates only the approved external exchange draft table", () => {
    const sql = migrationSql();
    const createdTables = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/gu)).map((match) => match[1]);

    expect(createdTables).toEqual(["caseproof_external_exchange_drafts"]);

    for (const excludedTable of [
      "caseproof_lab_exchanges",
      "caseproof_status_events",
      "caseproof_lab_acceptances",
      "caseproof_delivery_jobs",
      "caseproof_public_links",
      "caseproof_attachments",
      "caseproof_ai_reviews"
    ]) {
      expect(sql).not.toContain(excludedTable);
    }
  });

  it("pins the exact metadata-only column set and enums", () => {
    const body = createTableBody(migrationSql(), "caseproof_external_exchange_drafts");

    expect(tableColumnNames(body)).toEqual([
      "id",
      "created_by_account_id",
      "source_account_id",
      "target_lab_id",
      "target_lab_directory_entry_id",
      "linked_caseproof_account_id",
      "reviewed_packet_id",
      "routing_decision_id",
      "routing_decision_version",
      "packet_review_version",
      "action_class",
      "delivery_channel",
      "draft_state",
      "idempotency_key_digest",
      "synthetic",
      "created_at",
      "updated_at",
      "confirmed_at",
      "cancelled_at",
      "deleted_at"
    ]);

    for (const column of [
      "id uuid PRIMARY KEY",
      "created_by_account_id uuid NOT NULL",
      "source_account_id uuid NOT NULL",
      "target_lab_id text NOT NULL",
      "target_lab_directory_entry_id uuid NOT NULL",
      "linked_caseproof_account_id uuid",
      "reviewed_packet_id text NOT NULL",
      "routing_decision_id text NOT NULL",
      "routing_decision_version text NOT NULL",
      "packet_review_version text NOT NULL",
      "action_class text NOT NULL",
      "delivery_channel text NOT NULL",
      "draft_state text NOT NULL",
      "idempotency_key_digest text NOT NULL",
      "synthetic boolean NOT NULL",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "confirmed_at timestamptz",
      "cancelled_at timestamptz",
      "deleted_at timestamptz"
    ]) {
      expect(body).toContain(column);
    }

    for (const value of [
      "caseproof_packet_submission",
      "caseproof_missing_info_request",
      "unmanaged_manual_packet_handoff",
      "unmanaged_missing_info_request",
      "in_house_status_handoff",
      "caseproof_internal",
      "manual_staff_handoff",
      "in_house_internal",
      "prepared",
      "confirmed",
      "cancelled"
    ]) {
      expect(body).toContain(`'${value}'`);
    }
  });

  it("enforces account and lab-directory references without display-name identity", () => {
    const normalized = normalizeSql(createTableBody(migrationSql(), "caseproof_external_exchange_drafts"));

    expect(normalized).toContain(
      "created_by_account_id uuid NOT NULL REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain(
      "source_account_id uuid NOT NULL REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain(
      "target_lab_directory_entry_id uuid NOT NULL REFERENCES caseproof_lab_directory_entries (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).toContain(
      "linked_caseproof_account_id uuid REFERENCES caseproof_accounts (id) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
    expect(normalized).not.toMatch(/\bdisplay_name\b/iu);
  });

  it("matches the approved valid and fail-closed row combinations", () => {
    expect(passesSqlIdentityRules(validCaseProofDraft)).toBe(true);
    expect(passesSqlIdentityRules(validUnmanagedDraft)).toBe(true);
    expect(passesSqlIdentityRules(validInHouseDraft)).toBe(true);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, created_by_account_id: "33333333-3333-4333-8333-333333333333" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, linked_caseproof_account_id: null })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, delivery_channel: "manual_staff_handoff" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedDraft, linked_caseproof_account_id: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validUnmanagedDraft, delivery_channel: "caseproof_internal" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validInHouseDraft, linked_caseproof_account_id: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validInHouseDraft, delivery_channel: "manual_staff_handoff" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, confirmed_at: now })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "confirmed", confirmed_at: now })).toBe(true);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "confirmed" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "confirmed", confirmed_at: now, cancelled_at: now })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "cancelled", cancelled_at: now })).toBe(true);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "cancelled" })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, draft_state: "cancelled", confirmed_at: now, cancelled_at: now })).toBe(false);
    expect(passesSqlIdentityRules({ ...validCaseProofDraft, deleted_at: now })).toBe(true);
  });

  it("creates only metadata-safe indexes without write queues or display-name uniqueness", () => {
    const sql = normalizeSql(migrationSql());

    for (const index of [
      "caseproof_external_exchange_drafts_source_account_idx ON caseproof_external_exchange_drafts (source_account_id)",
      "caseproof_external_exchange_drafts_target_lab_directory_idx ON caseproof_external_exchange_drafts (target_lab_directory_entry_id)",
      "caseproof_external_exchange_drafts_linked_caseproof_account_idx ON caseproof_external_exchange_drafts (linked_caseproof_account_id) WHERE linked_caseproof_account_id IS NOT NULL",
      "caseproof_external_exchange_drafts_state_deleted_idx ON caseproof_external_exchange_drafts (draft_state, deleted_at)",
      "caseproof_external_exchange_drafts_source_idempotency_idx ON caseproof_external_exchange_drafts (source_account_id, idempotency_key_digest)"
    ]) {
      expect(sql).toContain(index);
    }
    expect(sql).not.toMatch(/UNIQUE\s+INDEX[\s\S]{0,160}display_name/iu);
    expect(sql).not.toMatch(/UNIQUE\s*\([^)]*display_name/iu);
    expect(sql).not.toMatch(/caseproof_(?:delivery_jobs|status_events|lab_acceptances|public_links|attachments|ai_reviews)/iu);
  });

  it("does not store excluded PHI, payload, route, flag, write, or runtime fields", () => {
    const sql = migrationSql();
    const columns = new Set(tableColumnNames(createTableBody(sql, "caseproof_external_exchange_drafts")));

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
      "ai_model",
      "file_bytes",
      "image_base64",
      "credentialed_url",
      "public_link_token",
      "access_token",
      "refresh_token",
      "password",
      "payload",
      "provider_payload",
      "metadata_json",
      "status_body",
      "acceptance_body",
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
