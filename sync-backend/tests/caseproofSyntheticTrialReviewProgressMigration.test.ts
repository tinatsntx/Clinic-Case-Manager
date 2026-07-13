import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "src",
    "db",
    "migrations",
    "024_caseproof_synthetic_trial_review_progress.sql"
  ),
  "utf8"
);

describe("CaseProof synthetic trial review progress migration", () => {
  it("creates an idempotent actor, workspace, and summary scoped table", () => {
    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_review_progress"
    );
    expect(sql).toContain("PRIMARY KEY (workspace_id, user_id, summary_id)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, summary_id)");
    expect(sql).toContain(
      "REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)"
    );
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS");
  });

  it("stores only five fixed booleans and an optimistic revision", () => {
    for (const column of [
      "schema_version",
      "revision",
      "intake_reviewed",
      "evidence_reviewed",
      "missing_information_reviewed",
      "route_posture_reviewed",
      "human_ownership_reviewed"
    ]) {
      expect(sql).toContain(column);
    }
    expect(sql).toContain("CHECK (schema_version = 1)");
    expect(sql).toContain("CHECK (revision >= 1)");
  });

  it("does not create free text, identity, decision, or PHI-shaped fields", () => {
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
      "raw_payload"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden);
    }
  });
});
