import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  new URL(
    "../src/db/migrations/032_caseproof_synthetic_trial_observation_context.sql",
    import.meta.url
  ),
  "utf8"
);

describe("CaseProof synthetic trial observation context migration", () => {
  it("adds one fixed legacy-safe context to observations and inherited retests", () => {
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS facilitated_session_context text NOT NULL DEFAULT 'not_recorded'");
    expect(sql).toContain("observation_version IN (1, 2)");
    expect(sql).toContain("source_observation_version IN (1, 2)");
    expect(sql).toContain(
      "DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_observation_observation_version_check"
    );
    expect(sql).toContain(
      "DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_foll_source_observation_version_check"
    );
    expect(sql).toContain("unfamiliar_dental_tester_observed");
    expect(sql).toContain("assisted_rehearsal");
    expect(sql).toContain("caseproof_synthetic_trial_observations_context_shape");
    expect(sql).toContain("caseproof_synthetic_trial_follow_up_retests_context_shape");
  });

  it("does not add identity, narrative, contact, browser, or protected-data fields", () => {
    expect(sql).not.toMatch(/\b(?:user_id|actor_id|participant_id|claim_code|email|phone|name)\b/iu);
    expect(sql).not.toMatch(/\b(?:note|notes|free_text|url|screenshot|user_agent|ip_address)\b/iu);
    expect(sql).not.toMatch(/\b(?:patient|phi|rx|photo)\b/iu);
    expect(sql).not.toMatch(/\bjsonb?\b/iu);
  });
});
