import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type MigrationModule = typeof import("../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs");

async function loadMigration(): Promise<MigrationModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs") as Promise<MigrationModule>;
}

function migrationFiles(): string[] {
  return readdirSync(resolve(process.cwd(), "src/db/migrations"));
}

function upgradeSqlSources(): string[] {
  return migrationFiles()
    .filter((fileName) => Number(fileName.slice(0, 3)) >= 18)
    .sort()
    .map((fileName) => readFileSync(resolve(process.cwd(), "src/db/migrations", fileName), "utf8"));
}

describe("CaseProof synthetic migration upgrade contract", () => {
  it("requires migration 025 and the report-back table", async () => {
    const { buildSyntheticMigrationUpgradePlan } = await loadMigration();
    const plan = buildSyntheticMigrationUpgradePlan(migrationFiles());

    expect(plan.ok).toBe(true);
    expect(plan.migrations.missing).toEqual([]);
    expect(plan.migrations.upgrade).toContain(
      "024_caseproof_synthetic_trial_review_progress.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "025_caseproof_synthetic_trial_report_back.sql"
    );
  });

  it("derives the review-progress columns, constraints, index, and summary foreign key", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toContain("caseproof_synthetic_trial_review_progress");
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_review_progress.workspace_id",
        "caseproof_synthetic_trial_review_progress.user_id",
        "caseproof_synthetic_trial_review_progress.summary_id",
        "caseproof_synthetic_trial_review_progress.revision",
        "caseproof_synthetic_trial_review_progress.human_ownership_reviewed"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_review_progress_workspace_fk",
        "caseproof_synthetic_trial_review_progress_summary_fk"
      ])
    );
    expect(contract.indexNames).toContain(
      "caseproof_synthetic_trial_review_progress_workspace_user_idx"
    );
  });

  it("derives the report-back columns, constraints, and index", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toContain("caseproof_synthetic_trial_report_back");
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_report_back.workspace_id",
        "caseproof_synthetic_trial_report_back.account_kind",
        "caseproof_synthetic_trial_report_back.synthetic",
        "caseproof_synthetic_trial_report_back.user_id",
        "caseproof_synthetic_trial_report_back.schema_version",
        "caseproof_synthetic_trial_report_back.revision",
        "caseproof_synthetic_trial_report_back.workflow_clarity",
        "caseproof_synthetic_trial_report_back.packet_evidence_clarity",
        "caseproof_synthetic_trial_report_back.missing_information_clarity",
        "caseproof_synthetic_trial_report_back.route_owner_clarity",
        "caseproof_synthetic_trial_report_back.trial_readout_clarity"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_report_back_workspace_fk"
      ])
    );
    expect(contract.indexNames).toContain(
      "caseproof_synthetic_trial_report_back_workspace_user_idx"
    );
  });
});
