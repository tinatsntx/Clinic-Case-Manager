import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../src/db/migrations/030_caseproof_synthetic_trial_observations.sql", import.meta.url)
);

describe("CaseProof synthetic trial observation migration", () => {
  it("stores one fixed-field synthetic observation without identity or free text", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_observations"
    );
    expect(sql).toContain("workspace_id uuid PRIMARY KEY");
    expect(sql).toContain("account_kind = 'demo'");
    expect(sql).toContain("synthetic = TRUE");
    expect(sql).toContain("source_report_back_revision integer NOT NULL");
    expect(sql).toContain("participant_controlled_browser boolean NOT NULL");
    expect(sql).toContain("visible_guidance_only boolean NOT NULL");
    expect(sql).toContain("synthetic_data_only boolean NOT NULL");
    expect(sql).toContain("independent_human_identity = 'not_proven'");
    expect(sql).toContain("outside_lab_validation = 'not_claimed'");
    expect(sql).toContain("approval = 'not_granted'");
    expect(sql).toContain("production = 'closed'");
    expect(sql).toContain("phi = 'excluded'");
    expect(sql).not.toMatch(/(?:user_id|participant_id|actor_id|claim_code|email|name|note|comment|free_text|message|url|screenshot)/iu);
  });
});
