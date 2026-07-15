import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL(
    "../src/db/migrations/029_caseproof_synthetic_trial_evaluation_receipts.sql",
    import.meta.url
  )
);

describe("CaseProof synthetic trial evaluation receipt migration", () => {
  it("persists only a bounded synthetic terminal receipt tied to saved report-back", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_evaluation_receipts"
    );
    expect(sql).toContain("PRIMARY KEY (workspace_id, user_id)");
    expect(sql).toContain("account_kind = 'demo'");
    expect(sql).toContain("synthetic = TRUE");
    expect(sql).toContain("evaluation_version integer NOT NULL DEFAULT 1");
    expect(sql).toContain("status text NOT NULL DEFAULT 'recorded'");
    expect(sql).toContain("source_report_back_revision integer NOT NULL");
    expect(sql).toContain("FOREIGN KEY (workspace_id, user_id)");
    expect(sql).toContain(
      "REFERENCES caseproof_synthetic_trial_report_back (workspace_id, user_id)"
    );
    expect(sql).toMatch(
      /REFERENCES caseproof_synthetic_trial_report_back \(workspace_id, user_id\)\s+ON UPDATE RESTRICT\s+ON DELETE CASCADE/iu
    );
    expect(sql).not.toMatch(
      /(?:patient|clinic|email|name|note|comment|free_text|message|score|outcome|approval)\s+text/iu
    );
  });
});
