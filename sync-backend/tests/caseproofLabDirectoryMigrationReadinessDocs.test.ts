import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationsDir = resolve(repoRoot, "sync-backend/src/db/migrations");

const readinessDocPath = "docs/caseproof-lab-directory-migration-readiness.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-migration-owner-review.md";
const futureMigrationFilename = "019_caseproof_lab_directory.sql";
const futureTableName = "caseproof_lab_directory_entries";
const exactApprovalPhrase =
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.";

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function migrationFiles(): string[] {
  return readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
}

function migrationSources(): string {
  return migrationFiles()
    .map((entry) => readRepoFile(`sync-backend/src/db/migrations/${entry}`))
    .join("\n");
}

describe("CaseProof lab directory migration readiness docs", () => {
  it("keeps the lab directory readiness and owner-review docs present", () => {
    expect(existsSync(resolve(repoRoot, readinessDocPath))).toBe(true);
    expect(existsSync(resolve(repoRoot, ownerReviewDocPath))).toBe(true);
  });

  it("documents the exact migration identity and recorded approval phrase", () => {
    const docs = [readRepoFile(readinessDocPath), readRepoFile(ownerReviewDocPath)].join("\n");

    expect(docs).toContain(futureMigrationFilename);
    expect(docs).toContain(futureTableName);
    expect(docs).toContain(exactApprovalPhrase);
    expect(docs).toContain("The approval named the concrete migration filename and table name");
    expect(docs).toContain("Approval that says only \"the plan\", \"the runbook\", \"the implementation\", or keeps placeholders remains insufficient");
  });

  it("documents the approved table columns without approving runtime behavior", () => {
    const source = readRepoFile(readinessDocPath);
    const futureColumns = [
      "id",
      "created_by_account_id",
      "entry_kind",
      "display_name",
      "connection_status",
      "caseproof_verification_status",
      "owning_account_id",
      "linked_caseproof_account_id",
      "synthetic",
      "created_at",
      "updated_at",
      "deleted_at"
    ];

    for (const column of futureColumns) {
      expect(source).toContain(column);
    }
    expect(source).toContain("The migration creates only `caseproof_lab_directory_entries`.");
    expect(source).toContain(
      "No case packet, missing-info draft, routing decision, attachment, OCR, AI, raw payload, photo, file-byte, credential, token, public-link, notes, patient, or PHI-heavy columns are approved"
    );
  });

  it("documents future constraints and future SQL test expectations", () => {
    const source = readRepoFile(readinessDocPath);
    const requiredPhrases = [
      "`entry_kind` is controlled to `caseproof_lab`, `unmanaged_lab`, and `in_house_lab`.",
      "`connection_status` is controlled to `active`, `inactive`, `pending_invite`, `blocked`, and `not_connected`.",
      "`caseproof_verification_status` is controlled to `verified`, `pending`, `revoked`, and `not_applicable`.",
      "`caseproof_lab` rows require `linked_caseproof_account_id`.",
      "`caseproof_lab` rows cannot use `caseproof_verification_status = not_applicable`.",
      "Non-CaseProof entries must use `caseproof_verification_status = not_applicable`.",
      "Non-CaseProof entries cannot link a CaseProof account.",
      "`in_house_lab` rows require `owning_account_id`.",
      "External `caseproof_lab` and `unmanaged_lab` rows must not use `owning_account_id`.",
      "Blank `display_name` values fail after trimming.",
      "`display_name` is never identity proof, authorization input, or a uniqueness boundary.",
      "`created_by_account_id` is required.",
      "`synthetic` is explicit.",
      "`deleted_at` provides soft delete state.",
      "No global display-name uniqueness is allowed.",
      "creates only `caseproof_lab_directory_entries`",
      "expected columns only",
      "valid unmanaged lab inserts",
      "valid in-house lab inserts",
      "verified CaseProof lab requires linked account",
      "CaseProof lab without linked account fails",
      "CaseProof lab with `not_applicable` verification status fails",
      "non-CaseProof pending, revoked, or verified status fails",
      "non-CaseProof linked CaseProof account fails",
      "in-house lab without owning account fails",
      "external lab with owning account fails",
      "blank display name fails",
      "soft-delete row allowed",
      "display names are not globally unique",
      "no case packet, missing-info, routing, attachment, AI, OCR, or file-byte columns",
      "unrelated later-phase tables still absent"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps this slice explicitly docs/static only with no runtime behavior", () => {
    const docs = [readRepoFile(readinessDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const boundaryPhrases = [
      "schema-only SQL migration implemented",
      "metadata-only restore-drill count coverage",
      "runtime routes",
      "store methods",
      "service wiring",
      "UI",
      "auth or config behavior changes",
      "writes or seeds",
      "production flag enablement",
      "public or no-login links",
      "lab exchange",
      "uploads or storage",
      "AI/model calls",
      "PHI behavior"
    ];

    for (const phrase of boundaryPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("confirms only the approved CaseProof SQL migrations and tables exist", () => {
    const caseProofMigrations = migrationFiles().filter((entry) => /caseproof/i.test(entry));
    const sources = migrationSources();

    expect(caseProofMigrations).toEqual([
      "018_caseproof_accounts.sql",
      futureMigrationFilename,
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
    expect(sources).toContain(`CREATE TABLE IF NOT EXISTS ${futureTableName}`);
    expect(sources).toContain("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_report_back");
    expect(sources).not.toMatch(
      /CREATE TABLE IF NOT EXISTS caseproof_(?:case_packets?|case_packet_requirements?|missing_info|routing_decisions?|attachments?|ai_reviews?|public_links?)/iu
    );
  });

  it("keeps this readiness guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryMigrationReadinessDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
