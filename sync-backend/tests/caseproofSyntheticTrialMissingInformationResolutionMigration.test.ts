import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "src",
    "db",
    "migrations",
    "033_caseproof_synthetic_trial_missing_information_resolutions.sql"
  ),
  "utf8"
);

describe("CaseProof synthetic trial missing-information resolution migration", () => {
  it("creates one idempotent participant, workspace, and summary scoped marker", () => {
    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(sql).toContain("PRIMARY KEY (workspace_id, user_id, summary_id)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, summary_id)");
    expect(sql).toContain(
      "REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)"
    );
    expect(sql).not.toContain("CREATE INDEX");
  });

  it("stores only fixed synthetic completion metadata", () => {
    for (const contract of [
      "CHECK (account_kind = 'demo')",
      "CHECK (synthetic = TRUE)",
      "CHECK (schema_version = 1)",
      "CHECK (revision = 1)",
      "CHECK (resolution_state = 'recorded')",
      "CHECK (source_review_revision >= 1)"
    ]) {
      expect(sql).toContain(contract);
    }
  });

  it("does not create free text, patient, delivery, decision, or payload fields", () => {
    for (const forbidden of [
      "notes",
      "comments",
      "answer",
      "approval",
      "decision",
      "patient",
      "provider",
      "email",
      "phone",
      "attachment",
      "ocr",
      "ai_output",
      "raw_payload",
      "claim_code",
      "send"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden);
    }
  });
});
