import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../src/db/migrations/025_caseproof_synthetic_trial_report_back.sql", import.meta.url)
);

describe("CaseProof synthetic trial report-back migration", () => {
  it("persists only fixed synthetic choices with demo-account ownership", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_report_back");
    expect(sql).toContain("PRIMARY KEY (workspace_id, user_id)");
    expect(sql).toContain("schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    for (const column of [
      "workflow_clarity",
      "packet_evidence_clarity",
      "missing_information_clarity",
      "route_owner_clarity",
      "trial_readout_clarity"
    ]) {
      expect(sql).toContain(`${column} text NOT NULL CHECK (${column} IN ('unanswered', 'clear', 'needs_follow_up'))`);
    }
    expect(sql).not.toMatch(/(?:note|comment|free_text|message)\s+text/iu);
  });
});
