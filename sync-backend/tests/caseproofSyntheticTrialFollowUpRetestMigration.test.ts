import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL(
    "../src/db/migrations/031_caseproof_synthetic_trial_follow_up_retests.sql",
    import.meta.url
  )
);

describe("CaseProof synthetic trial follow-up retest migration", () => {
  it("stores one bounded fixed-category retest without identity or free text", () => {
    const sql = readFileSync(migrationPath, "utf8");
    const retestTableSql = sql.slice(
      sql.indexOf("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_follow_up_retests"),
      sql.indexOf("ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events")
    );

    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_follow_up_retests"
    );
    expect(sql).toContain("workspace_id uuid PRIMARY KEY");
    expect(sql).toContain("account_kind = 'demo'");
    expect(sql).toContain("synthetic = TRUE");
    expect(sql).toContain("source_observation_version = 1");
    expect(sql).toContain("source_report_back_revision integer NOT NULL");
    expect(sql).toContain("attempt = 2");
    expect(sql).toContain("attempt_limit = 2");
    expect(sql).toContain("completed_at timestamptz");
    expect(sql).toContain("caseproof_synthetic_trial_follow_up_retests_completion_order");
    expect(sql).toContain("caseproof_synthetic_trial_follow_up_retests_has_focus");
    expect(sql).toContain("independent_human_identity = 'not_proven'");
    expect(sql).toContain("outside_lab_validation = 'not_claimed'");
    expect(sql).toContain("approval = 'not_granted'");
    expect(sql).toContain("production = 'closed'");
    expect(sql).toContain("phi = 'excluded'");
    expect(retestTableSql).not.toMatch(
      /(?:user_id|participant_id|actor_id|claim_code|email|name|note|comment|free_text|message|url|screenshot)/iu
    );
  });

  it("preserves append-only handoff evidence across exactly two attempts", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS attempt integer NOT NULL DEFAULT 1");
    expect(sql).toContain("caseproof_handoff_event_attempt_check");
    expect(sql).toContain("UNIQUE (workspace_id, user_id, summary_id, attempt, revision)");
    expect(sql).toContain("previous_event.attempt = NEW.attempt");
    expect(sql).toContain("retest.completed_at IS NULL");
    expect(sql).not.toMatch(/DELETE\s+FROM\s+caseproof_synthetic_trial_handoff_rehearsal_events/iu);
  });
});
