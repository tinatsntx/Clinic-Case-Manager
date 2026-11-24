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
  it("requires migrations through the bounded follow-up retest record", async () => {
    const { buildSyntheticMigrationUpgradePlan } = await loadMigration();
    const plan = buildSyntheticMigrationUpgradePlan(migrationFiles());
    const withoutEvaluationReceipt = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) => fileName !== "029_caseproof_synthetic_trial_evaluation_receipts.sql"
      )
    );
    const withoutObservation = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) => fileName !== "030_caseproof_synthetic_trial_observations.sql"
      )
    );
    const withoutFollowUpRetest = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) => fileName !== "031_caseproof_synthetic_trial_follow_up_retests.sql"
      )
    );
    const withoutObservationContext = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) => fileName !== "032_caseproof_synthetic_trial_observation_context.sql"
      )
    );
    const withoutMissingInformationResolution = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) =>
          fileName !==
          "033_caseproof_synthetic_trial_missing_information_resolutions.sql"
      )
    );
    const withoutProductionHoldChoice = buildSyntheticMigrationUpgradePlan(
      migrationFiles().filter(
        (fileName) =>
          fileName !== "034_caseproof_synthetic_trial_production_hold_choices.sql"
      )
    );

    expect(plan.ok).toBe(true);
    expect(plan.migrations.missing).toEqual([]);
    expect(plan.migrations.upgrade).toContain(
      "024_caseproof_synthetic_trial_review_progress.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "025_caseproof_synthetic_trial_report_back.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "026_caseproof_synthetic_trial_invitations.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "027_caseproof_synthetic_trial_handoff_rehearsals.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "029_caseproof_synthetic_trial_evaluation_receipts.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "030_caseproof_synthetic_trial_observations.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "031_caseproof_synthetic_trial_follow_up_retests.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "032_caseproof_synthetic_trial_observation_context.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "033_caseproof_synthetic_trial_missing_information_resolutions.sql"
    );
    expect(plan.migrations.upgrade).toContain(
      "034_caseproof_synthetic_trial_production_hold_choices.sql"
    );
    expect(withoutEvaluationReceipt.ok).toBe(false);
    expect(withoutEvaluationReceipt.migrations.missing).toContain(29);
    expect(withoutObservation.ok).toBe(false);
    expect(withoutObservation.migrations.missing).toContain(30);
    expect(withoutFollowUpRetest.ok).toBe(false);
    expect(withoutFollowUpRetest.migrations.missing).toContain(31);
    expect(withoutObservationContext.ok).toBe(false);
    expect(withoutObservationContext.migrations.missing).toContain(32);
    expect(withoutMissingInformationResolution.ok).toBe(false);
    expect(withoutMissingInformationResolution.migrations.missing).toContain(33);
    expect(withoutProductionHoldChoice.ok).toBe(false);
    expect(withoutProductionHoldChoice.migrations.missing).toContain(34);
  });

  it("derives the production-hold choice table contract", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toContain(
      "caseproof_synthetic_trial_production_hold_choices"
    );
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_production_hold_choices.workspace_id",
        "caseproof_synthetic_trial_production_hold_choices.user_id",
        "caseproof_synthetic_trial_production_hold_choices.summary_id",
        "caseproof_synthetic_trial_production_hold_choices.choice",
        "caseproof_synthetic_trial_production_hold_choices.source_review_revision",
        "caseproof_synthetic_trial_production_hold_choices.source_resolution_revision"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_production_hold_choice_workspace_fk",
        "caseproof_synthetic_trial_production_hold_choice_summary_fk"
      ])
    );
    expect(contract.indexNames).not.toContain(
      "caseproof_synthetic_trial_production_hold_choice_actor_idx"
    );
  });

  it("derives the missing-information resolution table contract", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toContain(
      "caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_missing_information_resolutions.workspace_id",
        "caseproof_synthetic_trial_missing_information_resolutions.user_id",
        "caseproof_synthetic_trial_missing_information_resolutions.summary_id",
        "caseproof_synthetic_trial_missing_information_resolutions.resolution_state",
        "caseproof_synthetic_trial_missing_information_resolutions.source_review_revision"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_missing_info_resolution_workspace_fk",
        "caseproof_synthetic_trial_missing_info_resolution_summary_fk"
      ])
    );
    expect(contract.indexNames).not.toContain(
      "caseproof_synthetic_trial_missing_info_resolution_actor_idx"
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

  it("derives the invitation columns, constraints, and indexes", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toContain("caseproof_synthetic_trial_invitations");
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_invitations.id",
        "caseproof_synthetic_trial_invitations.workspace_id",
        "caseproof_synthetic_trial_invitations.claim_code_sha256",
        "caseproof_synthetic_trial_invitations.invitation_status",
        "caseproof_synthetic_trial_invitations.participant_role",
        "caseproof_synthetic_trial_invitations.delivery",
        "caseproof_synthetic_trial_invitations.public_link",
        "caseproof_synthetic_trial_invitations.created_by_user_id",
        "caseproof_synthetic_trial_invitations.accepted_by_user_id",
        "caseproof_synthetic_trial_invitations.accepted_at"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_invitations_workspace_fk",
        "caseproof_synthetic_trial_invitations_status_shape"
      ])
    );
    expect(contract.indexNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_invitations_workspace_active_idx",
        "caseproof_synthetic_trial_invitations_claim_code_sha256_idx",
        "caseproof_synthetic_trial_invitations_workspace_status_idx"
      ])
    );
  });

  it("derives handoff current-state and immutable-event schema contracts", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());

    expect(contract.tableNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_handoff_rehearsals",
        "caseproof_synthetic_trial_handoff_rehearsal_events"
      ])
    );
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_handoff_rehearsals.summary_id",
        "caseproof_synthetic_trial_handoff_rehearsals.lab_directory_entry_id",
        "caseproof_synthetic_trial_handoff_rehearsals.state",
        "caseproof_synthetic_trial_handoff_rehearsals.follow_up_required",
        "caseproof_synthetic_trial_handoff_rehearsal_events.from_state",
        "caseproof_synthetic_trial_handoff_rehearsal_events.to_state",
        "caseproof_synthetic_trial_handoff_rehearsal_events.attempt",
        "caseproof_synthetic_trial_handoff_rehearsal_events.revision"
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_handoff_rehearsals_state_revision",
        "caseproof_synthetic_trial_handoff_rehearsal_events_transition",
        "caseproof_handoff_event_attempt_check",
        "caseproof_handoff_event_actor_packet_revision_unique"
      ])
    );
  });

  it("fails closed on evaluation receipt columns, foreign keys, index, and checks", async () => {
    const {
      assertEvaluationReceiptSchemaContract,
      caseProofSchemaContractFromMigrationSql
    } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const tableName = "caseproof_synthetic_trial_evaluation_receipts";

    expect(contract.tableNames).toContain(tableName);
    expect(contract.columnKeys.filter((key) => key.startsWith(`${tableName}.`))).toEqual(
      [
        "workspace_id",
        "account_kind",
        "synthetic",
        "user_id",
        "schema_version",
        "evaluation_version",
        "status",
        "source_report_back_revision",
        "recorded_at"
      ].map((column) => `${tableName}.${column}`).sort()
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_evaluation_receipts_workspace_fk",
        "caseproof_synthetic_trial_evaluation_receipts_report_back_fk"
      ])
    );
    expect(contract.indexNames).toContain(
      "caseproof_synthetic_trial_evaluation_receipts_workspace_user_idx"
    );
    expect(
      contract.checkConstraintColumnKeys.filter((key) => key.startsWith(`${tableName}.`))
    ).toEqual(
      [
        "account_kind",
        "synthetic",
        "user_id",
        "schema_version",
        "evaluation_version",
        "status",
        "source_report_back_revision"
      ].map((column) => `${tableName}.${column}`).sort()
    );
    expect(() => assertEvaluationReceiptSchemaContract(contract)).not.toThrow();
    expect(() => assertEvaluationReceiptSchemaContract({
      ...contract,
      columnKeys: contract.columnKeys.filter((key) => key !== `${tableName}.status`)
    })).toThrow("caseproof_evaluation_receipt_schema_contract_changed");
    expect(() => assertEvaluationReceiptSchemaContract({
      ...contract,
      constraintNames: contract.constraintNames.filter(
        (name) => name !== "caseproof_synthetic_trial_evaluation_receipts_report_back_fk"
      )
    })).toThrow("caseproof_evaluation_receipt_schema_contract_changed");
    expect(() => assertEvaluationReceiptSchemaContract({
      ...contract,
      indexNames: contract.indexNames.filter(
        (name) => name !== "caseproof_synthetic_trial_evaluation_receipts_workspace_user_idx"
      )
    })).toThrow("caseproof_evaluation_receipt_schema_contract_changed");
    expect(() => assertEvaluationReceiptSchemaContract({
      ...contract,
      checkConstraintColumnKeys: contract.checkConstraintColumnKeys.filter(
        (key) => key !== `${tableName}.status`
      )
    })).toThrow("caseproof_evaluation_receipt_schema_contract_changed");
  });

  it("fails closed on observation columns, workspace binding, index, and checks", async () => {
    const {
      assertObservationSchemaContract,
      caseProofSchemaContractFromMigrationSql
    } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const tableName = "caseproof_synthetic_trial_observations";

    expect(contract.tableNames).toContain(tableName);
    expect(contract.columnKeys.filter((key) => key.startsWith(`${tableName}.`))).toEqual(
      [
        "workspace_id",
        "account_kind",
        "synthetic",
        "schema_version",
        "observation_version",
        "status",
        "source_report_back_revision",
        "facilitated_session_context",
        "trial_entry_friction",
        "workspace_setup_friction",
        "packet_review_friction",
        "report_back_friction",
        "readout_next_action_friction",
        "participant_controlled_browser",
        "visible_guidance_only",
        "synthetic_data_only",
        "observation_scope",
        "independent_human_identity",
        "outside_lab_validation",
        "approval",
        "production",
        "phi",
        "recorded_at"
      ].map((column) => `${tableName}.${column}`).sort()
    );
    expect(contract.constraintNames).toContain(
      "caseproof_synthetic_trial_observations_workspace_fk"
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_observations_observation_version_check",
        "caseproof_synthetic_trial_observations_context_shape"
      ])
    );
    expect(contract.indexNames).toContain(
      "caseproof_synthetic_trial_observations_workspace_revision_idx"
    );
    expect(() => assertObservationSchemaContract(contract)).not.toThrow();
    expect(() => assertObservationSchemaContract({
      ...contract,
      columnKeys: contract.columnKeys.filter((key) => key !== `${tableName}.status`)
    })).toThrow("caseproof_observation_schema_contract_changed");
    expect(() => assertObservationSchemaContract({
      ...contract,
      constraintNames: contract.constraintNames.filter(
        (name) => name !== "caseproof_synthetic_trial_observations_workspace_fk"
      )
    })).toThrow("caseproof_observation_schema_contract_changed");
    expect(() => assertObservationSchemaContract({
      ...contract,
      indexNames: contract.indexNames.filter(
        (name) => name !== "caseproof_synthetic_trial_observations_workspace_revision_idx"
      )
    })).toThrow("caseproof_observation_schema_contract_changed");
    expect(() => assertObservationSchemaContract({
      ...contract,
      checkConstraintColumnKeys: contract.checkConstraintColumnKeys.filter(
        (key) => key !== `${tableName}.observation_scope`
      )
    })).toThrow("caseproof_observation_schema_contract_changed");
  });

  it("fails closed on follow-up retest columns, workspace binding, focus checks, and index", async () => {
    const {
      assertFollowUpRetestSchemaContract,
      caseProofSchemaContractFromMigrationSql
    } = await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const tableName = "caseproof_synthetic_trial_follow_up_retests";

    expect(contract.tableNames).toContain(tableName);
    expect(contract.columnKeys).toEqual(
      expect.arrayContaining([
        `${tableName}.workspace_id`,
        `${tableName}.source_observation_version`,
        `${tableName}.source_report_back_revision`,
        `${tableName}.facilitated_session_context`,
        `${tableName}.trial_entry_focus`,
        `${tableName}.readout_next_action_focus`,
        `${tableName}.attempt`,
        `${tableName}.attempt_limit`,
        `${tableName}.prepared_at`,
        `${tableName}.completed_at`
      ])
    );
    expect(contract.constraintNames).toEqual(
      expect.arrayContaining([
        "caseproof_synthetic_trial_follow_up_retests_workspace_fk",
        "caseproof_synthetic_trial_follow_up_retests_has_focus",
        "caseproof_synthetic_trial_follow_up_retests_completion_order",
        "caseproof_synthetic_trial_follow_up_retests_source_observation_version_check",
        "caseproof_synthetic_trial_follow_up_retests_context_shape"
      ])
    );
    expect(contract.indexNames).toContain(
      "caseproof_synthetic_trial_follow_up_retests_workspace_revision_idx"
    );
    expect(() => assertFollowUpRetestSchemaContract(contract)).not.toThrow();
    expect(() =>
      assertFollowUpRetestSchemaContract({
        ...contract,
        columnKeys: contract.columnKeys.filter((key) => key !== `${tableName}.attempt_limit`)
      })
    ).toThrow("caseproof_follow_up_retest_schema_contract_changed");
    expect(() =>
      assertFollowUpRetestSchemaContract({
        ...contract,
        constraintNames: contract.constraintNames.filter(
          (name) => name !== "caseproof_synthetic_trial_follow_up_retests_has_focus"
        )
      })
    ).toThrow("caseproof_follow_up_retest_schema_contract_changed");
    expect(() =>
      assertFollowUpRetestSchemaContract({
        ...contract,
        indexNames: contract.indexNames.filter(
          (name) => name !== "caseproof_synthetic_trial_follow_up_retests_workspace_revision_idx"
        )
      })
    ).toThrow("caseproof_follow_up_retest_schema_contract_changed");
    expect(() =>
      assertFollowUpRetestSchemaContract({
        ...contract,
        checkConstraintColumnKeys: contract.checkConstraintColumnKeys.filter(
          (key) => key !== `${tableName}.attempt_limit`
        )
      })
    ).toThrow("caseproof_follow_up_retest_schema_contract_changed");
  });

  it("does not scan SQL comments for constraint, index, or table names", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const migration041 = readFileSync(
      resolve(process.cwd(), "src/db/migrations", "041_improvement_event_receipt_retention.sql"),
      "utf8"
    );
    const migration042 = readFileSync(
      resolve(process.cwd(), "src/db/migrations", "042_improvement_event_replay_keys.sql"),
      "utf8"
    );
    // Guard the fixture: 041 prose must still contain the phrases that used to leak.
    expect(migration041).toMatch(/CHECK constraint from 035/u);
    expect(migration041).toMatch(/ADD CONSTRAINT take an/u);

    for (const sources of [[migration041], [migration041, migration042], upgradeSqlSources()]) {
      const contract = caseProofSchemaContractFromMigrationSql(sources);
      expect(contract.constraintNames).not.toContain("from");
      expect(contract.constraintNames).not.toContain("take");
      expect(contract.constraintNames).toContain("improvement_events_expiry");
    }
    const full = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    expect(full.constraintNames).toContain("improvement_event_replay_keys_account_fk");
    expect(full.constraintNames.every((name) => name.includes("_"))).toBe(true);
  });

  it("strips line and nested block comments but keeps top-level literals and DO body code", async () => {
    const { caseProofSchemaContractFromMigrationSql, stripSqlComments } = await loadMigration();
    const sql = [
      "-- CREATE TABLE IF NOT EXISTS caseproof_comment_only_table (id text);",
      "/* outer /* CONSTRAINT nested_fake */ CREATE INDEX IF NOT EXISTS block_fake_idx */",
      "CREATE TABLE IF NOT EXISTS caseproof_fixture (",
      "  -- CONSTRAINT inline_fake CHECK (true)",
      "  id text PRIMARY KEY, -- CONSTRAINT trailing_fake",
      "  note text NOT NULL DEFAULT '-- not a comment',",
      "  CONSTRAINT caseproof_fixture_note_check CHECK (note <> '/* still text */')",
      ");",
      "CREATE INDEX IF NOT EXISTS caseproof_fixture_note_idx ON caseproof_fixture (note);",
      "DO $body$ BEGIN RAISE NOTICE '%', '-- kept'; END $body$;"
    ].join("\n");
    const stripped = stripSqlComments(sql);
    expect(stripped.split("\n")).toHaveLength(sql.split("\n").length);
    expect(stripped).toContain("DEFAULT '-- not a comment'");
    expect(stripped).toContain("'/* still text */'");
    // DO body code is kept; its string literal contents are blanked (quotes and length kept).
    expect(stripped).toContain("$body$ BEGIN RAISE NOTICE ' ', '       '; END $body$");
    expect(stripped).not.toMatch(/fake/u);

    const contract = caseProofSchemaContractFromMigrationSql([sql]);
    expect(contract.tableNames).toEqual(["caseproof_fixture"]);
    expect(contract.constraintNames).toEqual(["caseproof_fixture_note_check"]);
    expect(contract.indexNames).toEqual(["caseproof_fixture_note_idx"]);
    expect(contract.columnKeys).toEqual(["caseproof_fixture.id", "caseproof_fixture.note"]);

    expect(() => stripSqlComments("SELECT 1; /* open")).toThrow("caseproof_upgrade_sql_unterminated_comment");
    expect(() => stripSqlComments("SELECT 'open")).toThrow("caseproof_upgrade_sql_unterminated_literal");
    expect(() => stripSqlComments("SELECT $x$ open")).toThrow("caseproof_upgrade_sql_unterminated_literal");
  });

  it("does not scan comments or literal text inside DO bodies but keeps their executable DDL", async () => {
    const { caseProofSchemaContractFromMigrationSql, stripSqlComments } = await loadMigration();
    const sql = [
      "CREATE TABLE IF NOT EXISTS caseproof_fixture (",
      "  id text PRIMARY KEY,",
      "  CONSTRAINT caseproof_fixture_id_check CHECK (id <> '')",
      ");",
      "DO $body$",
      "BEGIN",
      "  -- CHECK constraint from 035; ADD CONSTRAINT take an ACCESS EXCLUSIVE lock",
      "  -- ALTER TABLE caseproof_fixture ADD CONSTRAINT body_line_comment_fake CHECK (true);",
      "  /* outer /* CONSTRAINT body_nested_comment_fake */ CREATE INDEX IF NOT EXISTS body_block_fake_idx */",
      "  RAISE NOTICE 'CONSTRAINT body_literal_fake';",
      "  PERFORM E'CONSTRAINT body_escaped_fake \\' CONSTRAINT body_escaped_tail_fake';",
      "  EXECUTE $inner$ALTER TABLE caseproof_fixture ADD CONSTRAINT body_dollar_fake CHECK (true)$inner$;",
      "  ALTER TABLE caseproof_fixture ADD CONSTRAINT caseproof_fixture_body_check CHECK (id <> ''); -- CONSTRAINT body_trailing_fake",
      "END",
      "$body$;",
      "DO LANGUAGE plpgsql $$ BEGIN /* CONSTRAINT lang_comment_fake */",
      "  ALTER TABLE caseproof_fixture ADD CONSTRAINT caseproof_fixture_lang_check CHECK (true);",
      "  RAISE NOTICE 'CONSTRAINT lang_literal_fake'; END $$;"
    ].join("\n");
    const stripped = stripSqlComments(sql);
    expect(stripped.split("\n")).toHaveLength(sql.split("\n").length);
    expect(stripped).not.toMatch(/fake|from 035|take an/u);
    expect(stripped).toContain("$inner$");
    expect(stripped).toContain("ADD CONSTRAINT caseproof_fixture_body_check CHECK (id <> '')");

    const contract = caseProofSchemaContractFromMigrationSql([sql]);
    expect(contract.constraintNames).toEqual([
      "caseproof_fixture_body_check",
      "caseproof_fixture_id_check",
      "caseproof_fixture_lang_check"
    ]);
    expect(contract.indexNames).toEqual([]);
    expect(contract.tableNames).toEqual(["caseproof_fixture"]);
  });

  it("keeps 041 prose out of the contract when it is moved into a 037/042-style DO block", async () => {
    const { caseProofSchemaContractFromMigrationSql } = await loadMigration();
    const read = (fileName: string) =>
      readFileSync(resolve(process.cwd(), "src/db/migrations", fileName), "utf8");
    const migration037 = read("037_caseproof_account_membership_active_scope.sql");
    const migration041 = read("041_improvement_event_receipt_retention.sql");
    const migration042 = read("042_improvement_event_replay_keys.sql");
    expect(migration037).toMatch(/^DO \$caseproof_active_membership_scope\$$/mu);
    expect(migration042).toMatch(/^DO \$replay_key_cutover\$$/mu);

    const proseLines = migration041.split("\n").filter((line) => line.startsWith("--"));
    const ddl = migration041.split("\n").filter((line) => !line.startsWith("--")).join("\n");
    expect(proseLines.join("\n")).toMatch(/CHECK constraint from 035/u);
    expect(proseLines.join("\n")).toMatch(/ADD CONSTRAINT take an/u);
    const movedIntoBody = [
      "DO $moved_prose$",
      "BEGIN",
      ...proseLines.map((line) => `  ${line}`),
      "  RAISE NOTICE 'CHECK constraint from 035; ADD CONSTRAINT take an';",
      "  NULL;",
      "END",
      "$moved_prose$;",
      ddl
    ].join("\n");

    for (const sources of [
      [movedIntoBody],
      [movedIntoBody, migration042],
      [migration037, movedIntoBody, migration042]
    ]) {
      const contract = caseProofSchemaContractFromMigrationSql(sources);
      expect(contract.constraintNames).not.toContain("from");
      expect(contract.constraintNames).not.toContain("take");
      expect(contract.constraintNames).toContain("improvement_events_expiry");
    }

    // The live DO-block migrations still yield their real names.
    expect(caseProofSchemaContractFromMigrationSql([migration037]).indexNames).toEqual([
      "caseproof_account_memberships_account_user_active_idx"
    ]);
    const contract042 = caseProofSchemaContractFromMigrationSql([migration042]);
    expect(contract042.constraintNames).toEqual(["improvement_event_replay_keys_account_fk"]);
    expect(contract042.indexNames).toEqual(["improvement_event_replay_keys_retention_idx"]);
  });
});
