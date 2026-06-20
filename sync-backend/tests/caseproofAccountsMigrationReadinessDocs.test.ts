import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationsDir = resolve(repoRoot, "sync-backend/src/db/migrations");

const readinessDocPath = "docs/caseproof-accounts-migration-readiness.md";
const ownerReviewDocPath = "docs/caseproof-accounts-migration-owner-review.md";

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function migrationFiles(): string[] {
  return readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
}

describe("CaseProof accounts migration readiness docs", () => {
  it("keeps the owner-review readiness docs present", () => {
    expect(existsSync(resolve(repoRoot, readinessDocPath))).toBe(true);
    expect(existsSync(resolve(repoRoot, ownerReviewDocPath))).toBe(true);
  });

  it("pins Phase 1 to accounts and memberships only", () => {
    const source = readRepoFile(readinessDocPath);
    const requiredPhrases = [
      "Phase 1 is accounts plus memberships only.",
      "`018_caseproof_accounts.sql`",
      "`caseproof_accounts`, `caseproof_account_memberships`",
      "`caseproof_lab_directory_entries`",
      "`caseproof_case_packets`, `caseproof_case_packet_requirements`",
      "`caseproof_missing_info_drafts`",
      "`caseproof_routing_decisions`",
      "not create lab directory, case packet, requirement, missing-info, routing, attachment, AI, public-link, send, route, config, seed, preflight, PHI gate, or production behavior"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents the proposed Phase 1 columns, enums, and DB invariants", () => {
    const source = readRepoFile(readinessDocPath);
    const requiredPhrases = [
      "### `caseproof_accounts`",
      "`id`",
      "`kind`",
      "`display_name`",
      "`environment`",
      "`synthetic`",
      "`status`",
      "`created_at`",
      "`updated_at`",
      "`deleted_at`",
      "`va_clinic`",
      "`doctor_office`",
      "`dental_lab`",
      "`demo`",
      "`platform_admin`",
      "`production`",
      "`test`",
      "### `caseproof_account_memberships`",
      "`account_id`",
      "`account_kind`",
      "`synthetic`",
      "`user_id`",
      "`role`",
      "`status`",
      "`owner`",
      "`admin`",
      "`operator`",
      "`viewer`",
      "`revoked`",
      "Membership rows must reference an account with a database-level foreign key.",
      "VA account kind cannot be changed silently",
      "Display name is never an authorization boundary.",
      "Account ID is the authorization boundary.",
      "account-scoped IDs and enums only",
      "count/status/reason-code only",
      "Restore drill count expectations are documented before any production migration window.",
      "Rollback plan is documented before SQL approval."
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps owner-review questions explicit before later SQL can start", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredQuestions = [
      "[ ] Approve creating schema-only CaseProof accounts tables?",
      "[ ] Confirm Phase 1 includes accounts plus memberships only?",
      "[ ] Confirm no lab directory, case packets, missing-info, routing, attachment, AI, public-link, send, route, UI, auth, config, preflight, or PHI behavior yet?",
      "[ ] Confirm Tina's VA account separation is the primary safety invariant?",
      "[ ] Confirm account ID and account kind are the authorization boundary?",
      "[ ] Confirm display name/account label is never identity proof or permission input?",
      "[ ] Confirm demo/synthetic separation cannot be inferred from display name?",
      "[ ] Confirm no real PHI should be inserted after migration?",
      "[ ] Confirm audit metadata remains fixed safe vocabulary and cannot encode PHI, raw images, OCR, notes, prompts, responses, file bytes, or credentialed URLs?",
      "[ ] Confirm Codex must stop unless the next instruction explicitly approves SQL?"
    ];

    for (const question of requiredQuestions) {
      expect(source.includes(question), question).toBe(true);
    }
    expect(source).toContain("Approved: create the schema-only CaseProof accounts migration.");
  });

  it("keeps the readiness package free of runtime enablement claims", () => {
    const docs = [readRepoFile(readinessDocPath), readRepoFile(ownerReviewDocPath)];
    const requiredBoundaryPhrases = [
      "No runtime routes",
      "no runtime writes",
      "no seed of real accounts",
      "no real PHI is inserted after migration",
      "Codex must stop before any later CaseProof runtime or schema slice unless Tina explicitly approves it"
    ];

    for (const phrase of requiredBoundaryPhrases) {
      expect(docs.some((source) => source.includes(phrase)), phrase).toBe(true);
    }
  });

  it("confirms approved Phase 1 and Phase 2 CaseProof SQL migrations exist", () => {
    const phaseOneMigrations = migrationFiles().filter((entry) => /caseproof_accounts/i.test(entry));
    const phaseTwoMigrations = migrationFiles().filter((entry) => /caseproof_lab_directory/i.test(entry));
    const laterCaseProofMigrationPattern =
      /caseproof_case_packets?|caseproof_case_packet_requirements?|caseproof_missing_info|caseproof_routing_decisions?|caseproof_attachments?|caseproof_ai|caseproof_public/i;
    const laterMigrationFiles = migrationFiles().filter((entry) => laterCaseProofMigrationPattern.test(entry));

    expect(phaseOneMigrations).toEqual(["018_caseproof_accounts.sql"]);
    expect(phaseTwoMigrations).toEqual(["019_caseproof_lab_directory.sql"]);
    expect(laterMigrationFiles).toEqual([]);
  });
});
