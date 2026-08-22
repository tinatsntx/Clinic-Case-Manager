import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationsDir = resolve(repoRoot, "sync-backend/src/db/migrations");

const readinessDocPath = "docs/caseproof-external-exchange-draft-migration-readiness.md";
const futureMigrationFilename = "020_caseproof_external_exchange_drafts.sql";
const futureTableName = "caseproof_external_exchange_drafts";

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

describe("CaseProof external exchange draft migration readiness docs", () => {
  it("keeps the schema package present and concrete without runtime behavior", () => {
    expect(existsSync(resolve(repoRoot, readinessDocPath))).toBe(true);

    const source = readRepoFile(readinessDocPath);
    expect(source).toContain("schema-only migration implemented");
    expect(source).toContain(futureMigrationFilename);
    expect(source).toContain(futureTableName);
    expect(source).toContain("The external exchange draft table exists only as schema.");
    expect(source).toContain("not an idle owner-wait gate");
  });

  it("documents the exact metadata-only future table columns", () => {
    const source = readRepoFile(readinessDocPath);
    const futureColumns = [
      "id",
      "created_by_account_id",
      "source_account_id",
      "target_lab_id",
      "target_lab_directory_entry_id",
      "linked_caseproof_account_id",
      "reviewed_packet_id",
      "routing_decision_id",
      "routing_decision_version",
      "packet_review_version",
      "action_class",
      "delivery_channel",
      "draft_state",
      "idempotency_key_digest",
      "synthetic",
      "created_at",
      "updated_at",
      "confirmed_at",
      "cancelled_at",
      "deleted_at"
    ];

    for (const column of futureColumns) {
      expect(source).toContain(column);
    }
    expect(source).toContain("The table shape matches the pure Slice 110 row contract");
    expect(source).toContain(
      "No patient, note, OCR, raw payload, provider payload, delivery payload, webhook, URL, public-link, token, credential, attachment, file-byte, image, AI prompt, AI response, AI model, lab response, acceptance, hold, status body, or PHI-heavy column"
    );
  });

  it("pins draft constraints and foreign-key boundaries", () => {
    const source = readRepoFile(readinessDocPath);
    const requiredPhrases = [
      "`created_by_account_id` must match `source_account_id`.",
      "`action_class` is controlled to `caseproof_packet_submission`, `caseproof_missing_info_request`, `unmanaged_manual_packet_handoff`, `unmanaged_missing_info_request`, and `in_house_status_handoff`.",
      "`delivery_channel` is controlled to `caseproof_internal`, `manual_staff_handoff`, and `in_house_internal`.",
      "`draft_state` is controlled to `prepared`, `confirmed`, and `cancelled`.",
      "CaseProof action classes require `delivery_channel = caseproof_internal`.",
      "CaseProof action classes require `linked_caseproof_account_id`.",
      "Unmanaged action classes require `delivery_channel = manual_staff_handoff`.",
      "Unmanaged action classes must not carry `linked_caseproof_account_id`.",
      "In-house action classes require `delivery_channel = in_house_internal`.",
      "In-house action classes must not carry `linked_caseproof_account_id`.",
      "Prepared drafts must not carry `confirmed_at` or `cancelled_at`.",
      "Confirmed drafts require `confirmed_at` and must not carry `cancelled_at`.",
      "Cancelled drafts require `cancelled_at` and must not carry `confirmed_at`.",
      "`synthetic` is explicit.",
      "`deleted_at` provides soft delete state.",
      "Idempotency is metadata-only through `idempotency_key_digest`.",
      "`created_by_account_id` to `caseproof_accounts(id)`;",
      "`source_account_id` to `caseproof_accounts(id)`;",
      "`target_lab_directory_entry_id` to `caseproof_lab_directory_entries(id)`;",
      "`linked_caseproof_account_id` to `caseproof_accounts(id)`, when present.",
      "must not use display names as identity, permission, uniqueness, or routing boundaries"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents SQL tests without approving runtime behavior", () => {
    const source = readRepoFile(readinessDocPath);
    const requiredPhrases = [
      "creates only `caseproof_external_exchange_drafts`",
      "expected columns only",
      "valid prepared CaseProof draft insert",
      "valid prepared unmanaged draft insert",
      "valid prepared in-house draft insert",
      "created-by account must equal source account",
      "CaseProof action without linked CaseProof account fails",
      "unmanaged action with linked CaseProof account fails",
      "in-house action with linked CaseProof account fails",
      "prepared draft with terminal timestamps fails",
      "confirmed draft without `confirmed_at` fails",
      "cancelled draft without `cancelled_at` fails",
      "soft-delete row allowed",
      "idempotency key digest is metadata-only",
      "no lab-exchange, status-event, lab-acceptance, public-link, attachment, AI, or production PHI tables are added as side effects",
      "restore-drill count expectations include the future table before any runtime enablement"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    expect(source).toContain("runtime reads or runtime writes");
    expect(source).toContain("production flag enablement");
    expect(source).toContain("PHI behavior");
  });

  it("confirms the schema-only draft table and migration exist without side-effect tables", () => {
    const caseProofMigrations = migrationFiles().filter((entry) => /caseproof/i.test(entry));
    const sources = migrationSources();

    expect(caseProofMigrations).toEqual([
      "018_caseproof_accounts.sql",
      "019_caseproof_lab_directory.sql",
      futureMigrationFilename,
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
    expect(caseProofMigrations).toContain(futureMigrationFilename);
    expect(sources).toMatch(/CREATE TABLE IF NOT EXISTS caseproof_external_exchange_drafts/iu);
    expect(sources).toContain(futureTableName);
    expect(sources).toContain("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_report_back");
    for (const excludedTable of [
      "caseproof_lab_exchanges",
      "caseproof_status_events",
      "caseproof_lab_acceptances",
      "caseproof_delivery_jobs",
      "caseproof_public_links",
      "caseproof_attachments",
      "caseproof_ai_reviews"
    ]) {
      expect(sources).not.toContain(excludedTable);
    }
  });

  it("keeps this readiness guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofExternalExchangeDraftMigrationReadinessDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
