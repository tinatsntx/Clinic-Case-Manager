import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationsDir = resolve(repoRoot, "sync-backend/src/db/migrations");

const planDocPath = "docs/caseproof-future-schema-migration-plan.md";
const ownerReviewDocPath = "docs/caseproof-future-schema-migration-owner-review.md";
const approvalPhrase =
  "Approved: create the schema-only CaseProof migration <exact migration filename> for tables <exact table names>, with no runtime routes, writes, UI, production enablement, or PHI behavior.";

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function migrationFiles(): string[] {
  return readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
}

function section(source: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = source.indexOf(heading);
  expect(start, `${heading} should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start + heading.length);
  const nextHeading = afterStart.search(nextHeadingPattern);
  return nextHeading === -1 ? afterStart : afterStart.slice(0, nextHeading);
}

describe("CaseProof future schema migration planning docs", () => {
  it("keeps the future schema migration plan and owner-review docs present", () => {
    expect(existsSync(resolve(repoRoot, planDocPath))).toBe(true);
    expect(existsSync(resolve(repoRoot, ownerReviewDocPath))).toBe(true);
  });

  it("pins the current SQL boundary to approved schema-only tables", () => {
    const source = readRepoFile(planDocPath);
    const boundarySection = section(source, "## Current SQL Boundary", /\n## /u);

    expect(source).toContain(
      "Status: implemented for local, test, development, and isolated synthetic staging behind production-forbidden gates; production execution remains unapproved."
    );
    expect(boundarySection).toContain("`018_caseproof_accounts.sql`");
    expect(boundarySection).toContain("`019_caseproof_lab_directory.sql`");
    expect(boundarySection).toContain("`020_caseproof_external_exchange_drafts.sql`");
    expect(boundarySection).toContain("`022_caseproof_synthetic_trial_onboarding_progress.sql`");
    expect(boundarySection).toContain("`023_caseproof_synthetic_trial_case_summaries.sql`");
    expect(boundarySection).toContain("`caseproof_accounts`");
    expect(boundarySection).toContain("`caseproof_account_memberships`");
    expect(boundarySection).toContain("`caseproof_lab_directory_entries`");
    expect(boundarySection).toContain("`caseproof_external_exchange_drafts`");
    expect(boundarySection).toContain("`caseproof_synthetic_trial_onboarding_progress`");
    expect(boundarySection).toContain("`caseproof_synthetic_trial_case_summaries`");
    expect(boundarySection).toContain("authorized local/test/dev/synthetic-staging capability");
    expect(boundarySection).toContain("none records or authorizes a production migration run");
    expect(boundarySection).toContain("No additional CaseProof migration beyond these bounded files is approved by this plan.");
  });

  it("documents future schema phase gates without approving SQL", () => {
    const source = readRepoFile(planDocPath);
    const phaseSection = section(source, "## Future Schema Phase Gates", /\n## /u);
    const requiredPhrases = [
      "Every future CaseProof schema phase requires a separate exact owner-approved migration slice before SQL is added.",
      "`caseproof_lab_directory_entries`",
      "`caseproof_external_exchange_drafts`",
      "`caseproof_case_packets`",
      "`caseproof_case_packet_requirements`",
      "`caseproof_missing_info_drafts`",
      "`caseproof_routing_decisions`",
      "`caseproof_attachments`",
      "`caseproof_ai_reviews`",
      "`caseproof_public_links`",
      "no lab lookup, onboarding, exchange, send, or public directory",
      "no route consumer, runtime write, dispatch, lab exchange, status event, public link, or production enablement",
      "no packet generation route, storage upload, send, or public link",
      "no model call, prompt/response storage, or diagnostic claim"
    ];

    for (const phrase of requiredPhrases) {
      expect(phaseSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("requires exact migration design package and hard schema boundaries", () => {
    const source = readRepoFile(planDocPath);
    const packageSection = section(source, "## Required Migration Design Package", /\n## /u);
    const boundarySection = section(source, "## Hard Schema Boundaries", /\n## /u);
    const requiredPhrases = [
      "exact migration ID and filename",
      "exact table names",
      "exact columns, types, constraints, indexes, and foreign keys",
      "account boundary fields and account-kind checks",
      "synthetic/demo separation rules",
      "PHI-bearing versus metadata-only columns",
      "restore-drill count expectations",
      "rollback and drop safety before enablement",
      "use display name as identity or permission input",
      "mix Tina's VA account data",
      "create case/lab/packet data without an account boundary",
      "store raw OCR, raw AI prompts/responses, photo bytes, file bytes, notes, credentialed URLs, tokens, JWTs, or raw request payloads",
      "seed real accounts, real labs, real cases, or real PHI",
      "enable runtime reads/writes by creating tables"
    ];

    for (const phrase of requiredPhrases) {
      expect(packageSection.includes(phrase) || boundarySection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents required future SQL tests and owner approval phrase", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "only the exact approved migration file is added",
      "only exact approved table names are created",
      "excluded later-phase table names are absent",
      "excluded PHI/raw-payload columns are absent unless specifically approved",
      "account boundary columns and foreign keys are present where required",
      "restore-drill counts include the new tables",
      "rollback/drop procedure is documented",
      "no route, UI, auth, config, seed, runtime read/write, production flag, or PHI behavior is added by the schema-only slice",
      "[ ] Approve the exact migration ID and filename?",
      "[ ] Approve the exact table names?",
      "[ ] Confirm the slice is schema-only?",
      "[ ] Confirm no later-phase tables are added as side effects?",
      "[ ] Confirm no production migration run is approved by the schema-only implementation slice?",
      approvalPhrase,
      "The placeholders must be replaced with concrete identifiers in Tina's approval message.",
      'says only "the implementation plan"',
      "This owner-review record does not approve implementation."
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("confirms only approved CaseProof SQL migrations exist", () => {
    const caseProofMigrations = migrationFiles().filter((entry) => /caseproof/i.test(entry));

    expect(caseProofMigrations).toEqual([
      "018_caseproof_accounts.sql",
      "019_caseproof_lab_directory.sql",
      "020_caseproof_external_exchange_drafts.sql",
      "022_caseproof_synthetic_trial_onboarding_progress.sql",
      "023_caseproof_synthetic_trial_case_summaries.sql",
      "024_caseproof_synthetic_trial_review_progress.sql",
      "025_caseproof_synthetic_trial_report_back.sql",
      "026_caseproof_synthetic_trial_invitations.sql",
      "027_caseproof_synthetic_trial_handoff_rehearsals.sql",
      "029_caseproof_synthetic_trial_evaluation_receipts.sql",
      "030_caseproof_synthetic_trial_observations.sql",
      "031_caseproof_synthetic_trial_follow_up_retests.sql",
      "032_caseproof_synthetic_trial_observation_context.sql",
      "033_caseproof_synthetic_trial_missing_information_resolutions.sql",
      "034_caseproof_synthetic_trial_production_hold_choices.sql",
      "036_caseproof_synthetic_vision_facilitated_observations.sql",
      "037_caseproof_account_membership_active_scope.sql",
      "038_caseproof_synthetic_vision_asset_acceptance.sql"
    ]);
  });
});
