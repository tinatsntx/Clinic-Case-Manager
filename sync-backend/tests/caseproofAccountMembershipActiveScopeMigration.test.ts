import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(
    process.cwd(),
    "src",
    "db",
    "migrations",
    "037_caseproof_account_membership_active_scope.sql"
  ),
  "utf8"
);
const normalized = migration.replace(/\s+/gu, " ").trim();

describe("CaseProof active membership scope migration", () => {
  it("fails closed before adding account-user active uniqueness", () => {
    expect(normalized).toContain(
      "LOCK TABLE caseproof_account_memberships IN SHARE MODE"
    );
    expect(normalized).toContain(
      "GROUP BY account_id, user_id HAVING COUNT(*) > 1"
    );
    expect(normalized).toContain("ERRCODE = '23505'");

    expect(normalized).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS caseproof_account_memberships_account_user_active_idx"
    );
    expect(normalized).toContain("index_record.indisunique");
    expect(normalized).toContain("index_record.indisvalid");
    expect(normalized).toContain("index_record.indisready");
    expect(normalized).toContain("ARRAY['account_id', 'user_id']::name[]");
    expect(normalized).toContain("pg_get_expr(index_record.indpred, index_record.indrelid)");
    expect(normalized).toContain("ERRCODE = '55000'");
    expect(normalized).not.toContain("DROP INDEX");
  });

  it("allows one active role per account and user while preserving history", () => {
    expect(normalized).toContain(
      "ON caseproof_account_memberships (account_id, user_id) WHERE status = 'active' AND deleted_at IS NULL"
    );
    expect(normalized).not.toContain("(account_id, user_id, role)");
    expect(normalized).not.toMatch(/\b(?:DELETE|UPDATE)\s+caseproof_account_memberships\b/iu);
  });

  it("touches no account data columns, runtime flags, or PHI-shaped fields", () => {
    expect(normalized).not.toMatch(
      /\b(?:patient|date_of_birth|dob|ssn|email|phone|address|notes|ocr|image|rx|prompt|response|payload)\b/iu
    );
    expect(normalized).not.toMatch(/\bCASEPROOF_[A-Z0-9_]+\b/u);
    expect(normalized).not.toMatch(/\b(?:INSERT INTO|CREATE TABLE|ALTER TABLE)\b/iu);
  });
});
