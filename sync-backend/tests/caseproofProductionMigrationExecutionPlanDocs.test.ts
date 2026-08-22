import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationsDir = resolve(repoRoot, "sync-backend/src/db/migrations");

const planDocPath = "docs/caseproof-production-migration-execution-plan.md";
const ownerReviewDocPath = "docs/caseproof-production-migration-execution-owner-review.md";
const approvalPhrase =
  "Approved: execute the CaseProof production migration window for <environment/database> using migrations <exact migration filenames> during <approved start/end window>, with RUN_MIGRATIONS_ON_START and migration approval variables cleared afterward, and with no runtime routes, runtime writes, UI, production flag enablement, or PHI behavior enabled.";

const runtimeBoundaryFiles = [
  "sync-backend/src/config.ts",
  "sync-backend/src/app.ts",
  "sync-backend/src/server.ts",
  "sync-backend/.env.example",
  "scripts/web-sync-production-preflight.mjs",
  "scripts/web-sync-phi-production-gate.mjs",
  "web/src/App.tsx",
  "web/src/api/client.ts",
  "web/src/config.ts",
  "render.yaml",
  "docker-compose.web-sync.yml"
];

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

describe("CaseProof production migration execution planning docs", () => {
  it("keeps the production migration execution plan and owner-review docs present", () => {
    expect(existsSync(resolve(repoRoot, planDocPath))).toBe(true);
    expect(existsSync(resolve(repoRoot, ownerReviewDocPath))).toBe(true);
  });

  it("states production execution remains closed", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "Status: production execution remains closed.",
      "does not run a production migration",
      "does not approve running it or any later CaseProof migration in production",
      "This owner-review record does not approve execution.",
      "Every production migration run requires a separate exact approval before execution."
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents one-off production window policy and steady-state false behavior", () => {
    const source = readRepoFile(planDocPath);
    const schemaPlan = readRepoFile("docs/caseproof-schema-migration-plan.md");
    const windowSection = section(source, "## One-Off Production Window Policy", /\n## /u);
    const requiredPhrases = [
      "bounded deploy-window event, not a steady-state setting",
      "exact target environment and database class",
      "exact migration IDs and filenames",
      "approved start and end window",
      "backup or snapshot identifier stored outside the repository",
      "pre-window production preflight command and expected PASS result",
      "pre-window PHI gate command and expected PASS result",
      "post-window schema and table-count verification",
      "proof that `RUN_MIGRATIONS_ON_START=false` after the window",
      "proof that automatic migration approval variables are cleared after the window",
      "`RUN_MIGRATIONS_ON_START=true`",
      "`ALLOW_AUTO_MIGRATIONS=true`",
      "`PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY=true`",
      "Steady state after the window must be `RUN_MIGRATIONS_ON_START=false`.",
      "Schema migration approval is separate from runtime feature flag approval."
    ];

    for (const phrase of requiredPhrases) {
      expect(windowSection.includes(phrase), phrase).toBe(true);
    }
    expect(schemaPlan).toContain("No production migration runs outside the approved window.");
  });

  it("requires metadata-only restore evidence and explicit abort criteria", () => {
    const source = readRepoFile(planDocPath);
    const restoreSection = section(source, "## Restore And Rollback Evidence", /\n## /u);
    const requiredPhrases = [
      "Production execution proof must remain metadata-only",
      "row counts by table",
      "PASS/FAIL command summaries",
      "must not include display names, user IDs, patient identifiers, OCR, images, notes, prompts, responses, file bytes, credentialed URLs, tokens, JWTs, raw request payloads, screenshots, database dumps, or row bodies",
      "missing owner approval",
      "migration filename mismatch",
      "target environment mismatch",
      "missing backup or snapshot proof",
      "failed production preflight or PHI gate",
      "unexpected CaseProof migration file",
      "unexpected table or column outside the approved schema-only slice",
      "route, UI, auth, runtime read/write, seed, feature-flag, production flag, or PHI behavior change in the same deploy",
      "Drop-based rollback is only acceptable before runtime enablement"
    ];

    for (const phrase of requiredPhrases) {
      expect(restoreSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps owner approval language exact and identifier-bearing", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "[ ] Approve the exact target environment and database?",
      "[ ] Approve the exact migration IDs and filenames?",
      "[ ] Approve the exact start and end window?",
      "[ ] Confirm `RUN_MIGRATIONS_ON_START=false` after the window?",
      "[ ] Confirm runtime feature flag approval is separate from schema migration execution approval?",
      approvalPhrase,
      "The placeholders must be replaced with concrete identifiers in Tina's approval message.",
      'says only "the runbook"',
      "omits the environment/database",
      "omits migration filenames",
      "omits the window"
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("does not introduce unapproved CaseProof SQL migrations", () => {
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

  it("does not wire production migration execution policy into runtime files", () => {
    const forbiddenRuntimePatterns = [
      /caseproof-production-migration-execution/u,
      /CaseProof production migration window/u,
      /execute the CaseProof production migration window/u
    ];

    for (const relativePath of runtimeBoundaryFiles) {
      const source = readRepoFile(relativePath);
      for (const pattern of forbiddenRuntimePatterns) {
        expect(source, relativePath).not.toMatch(pattern);
      }
    }
  });

  it("keeps the shared production Blueprint migration-disabled at steady state", () => {
    const blueprint = readRepoFile("deploy/render/web-sync-render.yaml");
    expect(blueprint).toMatch(
      /- key: RUN_MIGRATIONS_ON_START\s+value: "false"/u
    );
    expect(blueprint).not.toMatch(
      /- key: RUN_MIGRATIONS_ON_START\s+value: "true"/u
    );
  });
});
