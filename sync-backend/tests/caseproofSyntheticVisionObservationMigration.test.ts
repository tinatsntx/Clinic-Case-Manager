import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL(
    "../src/db/migrations/036_caseproof_synthetic_vision_facilitated_observations.sql",
    import.meta.url
  )
);
const assetAcceptanceMigrationPath = fileURLToPath(
  new URL(
    "../src/db/migrations/038_caseproof_synthetic_vision_asset_acceptance.sql",
    import.meta.url
  )
);

describe("CaseProof facilitated synthetic vision observation migration", () => {
  it("constrains aggregate counts, one open receipt, and explicit non-production boundaries", () => {
    const sql = readFileSync(migrationPath, "utf8");
    expect(sql).toContain("caseproof_synthetic_vision_facilitated_observations");
    expect(sql).toContain("asset_acceptable_count + asset_needs_revision_count + asset_not_assessed_count = asset_count");
    expect(sql).toContain("comprehension_demonstrated_count + comprehension_needs_review_count + comprehension_not_assessed_count = 6");
    expect(sql).toContain("WHERE status = 'recorded'");
    expect(sql).toContain("independent_human_identity = 'not_proven'");
    expect(sql).toContain("outside_lab_validation = 'not_claimed'");
    expect(sql).toContain("approval = 'not_granted'");
    expect(sql).toContain("production = 'closed'");
    expect(sql).toContain("phi = 'excluded'");
    expect(sql).not.toMatch(/(?:tester_id|participant_id|actor_id|user_id|email|patient|case_id|image|ocr|prompt|model_output|note|comment|free_text|message|url)/iu);
  });
});

describe("CaseProof synthetic vision asset acceptance migration", () => {
  it("binds one immutable synthetic-only acceptance receipt to the fixed asset manifest", () => {
    const sql = readFileSync(assetAcceptanceMigrationPath, "utf8");
    expect(sql).toContain("caseproof_synthetic_vision_asset_acceptances");
    expect(sql).toContain("asset_manifest_sha256");
    expect(sql).toContain("owner_attested_aggregate_manifest_bound");
    expect(sql).toContain("asset_acceptable_count + asset_needs_revision_count + asset_not_assessed_count = asset_count");
    expect(sql).toContain("unfamiliar_user_validation = 'not_claimed'");
    expect(sql).toContain("outside_lab_validation = 'not_claimed'");
    expect(sql).toContain("production = 'closed'");
    expect(sql).toContain("phi = 'excluded'");
    expect(sql).not.toMatch(/(?:tester_id|participant_id|patient|case_id|image_data|ocr|prompt|model_output|note|comment|free_text|message|url)/iu);
  });
});
