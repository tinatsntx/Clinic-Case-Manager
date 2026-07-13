import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve(
  process.cwd(),
  "src",
  "db",
  "migrations",
  "023_caseproof_synthetic_trial_case_summaries.sql"
);

describe("CaseProof synthetic trial case summaries migration", () => {
  const sql = readFileSync(migrationPath, "utf8");

  it("creates an idempotent synthetic-only workspace-owned table", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_case_summaries");
    expect(sql).toContain("CHECK (account_kind = 'demo')");
    expect(sql).toContain("CHECK (synthetic = TRUE)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    expect(sql).toContain("PRIMARY KEY (workspace_id, summary_id)");
    expect(sql).toContain("UNIQUE (workspace_id, display_order)");
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS");
  });

  it("stores only minimized non-PHI summary fields", () => {
    for (const field of [
      "summary_id",
      "display_order",
      "summary_label",
      "case_type",
      "workflow_status",
      "priority",
      "readiness_status"
    ]) {
      expect(sql).toContain(field);
    }
    for (const forbidden of [
      "patient_identifier",
      "provider_name",
      "doctor_case_id",
      "notes",
      "attachment",
      "ocr",
      "ai_output",
      "raw_payload"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("pins the exact three-card synthetic workflow vocabulary", () => {
    expect(sql).toContain("display_order BETWEEN 1 AND 3");
    expect(sql).toContain("'needs_review', 'ready', 'completed'");
    expect(sql).toContain("'missing_information', 'ready_for_review', 'reference_complete'");
    expect(sql).toContain("(summary_status = 'active' AND deleted_at IS NULL)");
  });
});
