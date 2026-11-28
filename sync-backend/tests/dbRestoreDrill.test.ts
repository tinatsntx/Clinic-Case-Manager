import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type DrillModule = typeof import("../../scripts/web-sync-db-restore-drill.mjs");
const associationFingerprint = "a".repeat(32);

async function loadDrill(): Promise<DrillModule> {
  return import("../../scripts/web-sync-db-restore-drill.mjs") as Promise<DrillModule>;
}

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    ALLOW_SYNTHETIC_DB_DRILL: "true",
    NODE_ENV: "development",
    DATABASE_URL: "postgres://localhost:5433/ccm_sync_dev",
    ...overrides
  };
}

function failureNames(result: { failures: Array<{ name: string }> }) {
  return result.failures.map((failure) => failure.name);
}

function validVerificationCaptures(overrides: Record<string, string> = {}) {
  return {
    sourceCaseCount: "3",
    restoredCaseCount: "3",
    sourceLabWorkLogCount: "2",
    restoredLabWorkLogCount: "2",
    sourceCaseProofAccountCount: "0",
    restoredCaseProofAccountCount: "0",
    sourceCaseProofMembershipCount: "0",
    restoredCaseProofMembershipCount: "0",
    sourceCaseProofMembershipAssociationFingerprint: associationFingerprint,
    restoredCaseProofMembershipAssociationFingerprint: associationFingerprint,
    sourceCaseProofLabDirectoryCount: "0",
    restoredCaseProofLabDirectoryCount: "0",
    sourceCaseProofExternalExchangeDraftCount: "0",
    restoredCaseProofExternalExchangeDraftCount: "0",
    sourceCaseProofSyntheticTrialOnboardingProgressCount: "0",
    restoredCaseProofSyntheticTrialOnboardingProgressCount: "0",
    sourceCaseProofOnboardingAssociationFingerprint: associationFingerprint,
    restoredCaseProofOnboardingAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialReviewProgressCount: "0",
    restoredCaseProofSyntheticTrialReviewProgressCount: "0",
    sourceCaseProofReviewProgressAssociationFingerprint: associationFingerprint,
    restoredCaseProofReviewProgressAssociationFingerprint: associationFingerprint,
    sourceCaseProofMissingInformationResolutionCount: "0",
    restoredCaseProofMissingInformationResolutionCount: "0",
    sourceCaseProofMissingInformationResolutionAssociationFingerprint: associationFingerprint,
    restoredCaseProofMissingInformationResolutionAssociationFingerprint: associationFingerprint,
    sourceCaseProofProductionHoldChoiceCount: "0",
    restoredCaseProofProductionHoldChoiceCount: "0",
    sourceCaseProofProductionHoldChoiceAssociationFingerprint: associationFingerprint,
    restoredCaseProofProductionHoldChoiceAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialHandoffRehearsalCount: "0",
    restoredCaseProofSyntheticTrialHandoffRehearsalCount: "0",
    sourceCaseProofHandoffRehearsalAssociationFingerprint: associationFingerprint,
    restoredCaseProofHandoffRehearsalAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialHandoffRehearsalEventCount: "0",
    restoredCaseProofSyntheticTrialHandoffRehearsalEventCount: "0",
    sourceCaseProofHandoffRehearsalEventAssociationFingerprint: associationFingerprint,
    restoredCaseProofHandoffRehearsalEventAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticCaseSummaryCount: "0",
    restoredCaseProofSyntheticCaseSummaryCount: "0",
    sourceCaseProofCaseSummaryAssociationFingerprint: associationFingerprint,
    restoredCaseProofCaseSummaryAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialReportBackCount: "0",
    restoredCaseProofSyntheticTrialReportBackCount: "0",
    sourceCaseProofReportBackAssociationFingerprint: associationFingerprint,
    restoredCaseProofReportBackAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialEvaluationReceiptCount: "0",
    restoredCaseProofSyntheticTrialEvaluationReceiptCount: "0",
    sourceCaseProofEvaluationReceiptAssociationFingerprint: associationFingerprint,
    restoredCaseProofEvaluationReceiptAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialObservationCount: "0",
    restoredCaseProofSyntheticTrialObservationCount: "0",
    sourceCaseProofObservationAssociationFingerprint: associationFingerprint,
    restoredCaseProofObservationAssociationFingerprint: associationFingerprint,
    sourceCaseProofFacilitatedVisionObservationCount: "0",
    restoredCaseProofFacilitatedVisionObservationCount: "0",
    sourceCaseProofFacilitatedVisionObservationAssociationFingerprint: associationFingerprint,
    restoredCaseProofFacilitatedVisionObservationAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialFollowUpRetestCount: "0",
    restoredCaseProofSyntheticTrialFollowUpRetestCount: "0",
    sourceCaseProofFollowUpRetestAssociationFingerprint: associationFingerprint,
    restoredCaseProofFollowUpRetestAssociationFingerprint: associationFingerprint,
    sourceCaseProofSyntheticTrialInvitationCount: "0",
    restoredCaseProofSyntheticTrialInvitationCount: "0",
    sourceCaseProofInvitationAssociationFingerprint: associationFingerprint,
    restoredCaseProofInvitationAssociationFingerprint: associationFingerprint,
    sourceAuditEventCount: "3",
    restoredAuditEventCount: "3",
    sourceAuditActionSummary: "create:1,update:2",
    restoredAuditActionSummary: "create:1,update:2",
    sourceAuditAssociationFingerprint: associationFingerprint,
    restoredAuditAssociationFingerprint: associationFingerprint,
    sourceArchivedCaseCount: "1",
    restoredArchivedCaseCount: "1",
    sourceContactCount: "2",
    restoredContactCount: "2",
    sourceCaseFingerprint: "a".repeat(64),
    restoredCaseFingerprint: "a".repeat(64),
    sourceContactFingerprint: "b".repeat(64),
    restoredContactFingerprint: "b".repeat(64),
    rebaselineReceipt: JSON.stringify({
      status: "restore_rebaseline_complete", restampedRows: 3, epochsPublished: 1
    }),
    feedVerification: JSON.stringify({
      activeRows: 2, tombstoneRows: 1, contactRows: 2, epochlessPushRejections: 1
    }),
    ...overrides
  };
}

describe("web sync database restore drill", () => {
  it("accepts a local synthetic drill database", async () => {
    const { validateDrillEnv } = await loadDrill();

    const result = validateDrillEnv(validEnv());

    expect(result.ok).toBe(true);
    expect(result.source?.databaseName).toBe("ccm_sync_dev");
    expect(result.restore?.databaseName).toBe("ccm_sync_dev_restore_drill");
  });

  it("refuses without ALLOW_SYNTHETIC_DB_DRILL=true", async () => {
    const { validateDrillEnv } = await loadDrill();

    const result = validateDrillEnv(validEnv({ ALLOW_SYNTHETIC_DB_DRILL: "false" }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("ALLOW_SYNTHETIC_DB_DRILL");
  });

  it("refuses production-looking database hosts", async () => {
    const { validateDrillEnv } = await loadDrill();

    const result = validateDrillEnv(validEnv({ DATABASE_URL: "postgres://db.example.invalid/ccm_sync_staging" }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("DATABASE_URL");
  });

  it("refuses database names not marked dev, test, staging, synthetic, or drill", async () => {
    const { validateDrillEnv } = await loadDrill();

    const result = validateDrillEnv(validEnv({ DATABASE_URL: "postgres://localhost:5433/ccm_sync" }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("DATABASE_URL");
  });

  it("always refuses NODE_ENV=production", async () => {
    const { validateDrillEnv } = await loadDrill();

    const blocked = validateDrillEnv(validEnv({ NODE_ENV: "production" }));
    const stillBlocked = validateDrillEnv(validEnv({ NODE_ENV: "production", NON_PHI_DATABASE_CONFIRMED: "true" }));

    expect(blocked.ok).toBe(false);
    expect(failureNames(blocked)).toContain("NODE_ENV");
    expect(stillBlocked.ok).toBe(false);
    expect(failureNames(stillBlocked)).toContain("NODE_ENV");
  });

  it("refuses a restore target that resolves to the source database", async () => {
    const { buildDrillPlan, validateDrillEnv } = await loadDrill();
    const env = validEnv({
      DATABASE_URL: "postgres://source_user@LOCALHOST/ccm_sync_dev",
      RESTORE_DATABASE_URL: "postgresql://restore_user@localhost:5432/ccm_sync_dev"
    });

    const validation = validateDrillEnv(env);
    const plan = buildDrillPlan(env);

    expect(validation.ok).toBe(false);
    expect(failureNames(validation)).toContain("RESTORE_DATABASE_URL");
    expect(validation.failures.map((failure) => failure.action).join(" ")).toContain("different database target");
    expect(plan.ok).toBe(false);
    expect(plan.commands).toEqual([]);
  });

  it("redacts database passwords in output", async () => {
    const { buildDrillPlan, formatPlan } = await loadDrill();
    const databaseUrl = "postgres://drill_user:" + "secret-value" + "@localhost:5433/ccm_sync_dev";

    const report = formatPlan(buildDrillPlan(validEnv({ DATABASE_URL: databaseUrl })));

    expect(report).toContain("REDACTED");
    expect(report).not.toContain("secret-value");
  });

  it("uses an explicit restore admin database URL in the plan", async () => {
    const { buildDrillPlan } = await loadDrill();
    const adminUrl = "postgres://admin_user:" + "admin-password" + "@localhost:5433/postgres";

    const plan = buildDrillPlan(validEnv({
      RESTORE_DATABASE_URL: "postgres://localhost:5433/ccm_sync_dev_restore_drill",
      RESTORE_ADMIN_DATABASE_URL: adminUrl
    }));

    expect(plan.ok).toBe(true);
    expect(plan.adminUrl).toBe(adminUrl);
    expect(plan.admin?.databaseName).toBe("postgres");
    expect(plan.commands.some((command) => command.args.includes("$RESTORE_ADMIN_DATABASE_URL"))).toBe(true);
  });

  it("derives the restore admin URL from the restore database when no override is provided", async () => {
    const { buildDrillPlan } = await loadDrill();

    const plan = buildDrillPlan(validEnv({
      RESTORE_DATABASE_URL: "postgres://localhost:5433/ccm_sync_dev_restore_drill"
    }));

    expect(plan.ok).toBe(true);
    expect(plan.adminUrl).toBe("postgres://localhost:5433/postgres");
  });

  it("refuses unsafe explicit restore admin URLs", async () => {
    const { validateDrillEnv } = await loadDrill();

    const result = validateDrillEnv(validEnv({
      RESTORE_ADMIN_DATABASE_URL: "postgres://db.example.invalid/postgres"
    }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("RESTORE_ADMIN_DATABASE_URL");
  });

  it("redacts restore admin database passwords in output", async () => {
    const { buildDrillPlan, formatPlan } = await loadDrill();
    const password = "admin-password-value";
    const adminUrl = "postgres://admin_user:" + password + "@localhost:5433/postgres";

    const report = formatPlan(buildDrillPlan(validEnv({
      RESTORE_ADMIN_DATABASE_URL: adminUrl
    })));

    expect(report).toContain("REDACTED");
    expect(report).not.toContain(password);
    expect(report).not.toContain(adminUrl);
  });

  it("preserves explicit restore admin URL in execution env", async () => {
    const { buildDrillPlan, buildRunEnv } = await loadDrill();
    const adminUrl = "postgres://admin_user:" + "admin-password" + "@localhost:5433/postgres";
    const env = validEnv({ RESTORE_ADMIN_DATABASE_URL: adminUrl });
    const plan = buildDrillPlan(env);

    const runEnv = buildRunEnv({ RESTORE_ADMIN_DATABASE_URL: "postgres://localhost:5433/postgres" }, plan);

    expect(runEnv.RESTORE_ADMIN_DATABASE_URL).toBe(adminUrl);
  });

  it("generates backup and restore commands", async () => {
    const { buildDrillPlan } = await loadDrill();

    const plan = buildDrillPlan(validEnv(), { backupFile: "backup.dump" });
    const commandText = plan.commands.map((command) => `${command.command} ${command.args.join(" ")}`).join("\n");
    const reviewFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofReviewProgressAssociationFingerprint"
    );
    const reviewFingerprintSql = reviewFingerprintCommand?.args.at(-1) ?? "";
    const reportBackFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofReportBackAssociationFingerprint"
    );
    const reportBackFingerprintSql = reportBackFingerprintCommand?.args.at(-1) ?? "";
    const evaluationReceiptFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofEvaluationReceiptAssociationFingerprint"
    );
    const evaluationReceiptFingerprintSql = evaluationReceiptFingerprintCommand?.args.at(-1) ?? "";
    const observationFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofObservationAssociationFingerprint"
    );
    const observationFingerprintSql = observationFingerprintCommand?.args.at(-1) ?? "";
    const facilitatedObservationFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofFacilitatedVisionObservationAssociationFingerprint"
    );
    const facilitatedObservationFingerprintSql = facilitatedObservationFingerprintCommand?.args.at(-1) ?? "";
    const followUpRetestFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofFollowUpRetestAssociationFingerprint"
    );
    const followUpRetestFingerprintSql = followUpRetestFingerprintCommand?.args.at(-1) ?? "";
    const invitationFingerprintCommand = plan.commands.find(
      (command) => command.captureKey === "sourceCaseProofInvitationAssociationFingerprint"
    );
    const invitationFingerprintSql = invitationFingerprintCommand?.args.at(-1) ?? "";

    expect(plan.ok).toBe(true);
    expect(commandText).toContain("npm --prefix sync-backend run migrate");
    expect(commandText).toContain("npm --prefix sync-backend run seed");
    expect(commandText).toContain("pg_dump --format=custom");
    expect(commandText).not.toContain("DROP DATABASE");
    expect(plan.cleanup.args.at(-1)).toBe('DROP DATABASE "ccm_sync_dev_restore_drill";');
    expect(commandText).toContain("CREATE DATABASE");
    expect(commandText).toContain("pg_restore --dbname");
    expect(commandText).toContain("SELECT count(*) FROM cdl_cases;");
    expect(commandText).toContain("SELECT count(*) FROM lab_work_logs;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_accounts;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_account_memberships;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_lab_directory_entries;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_external_exchange_drafts;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_onboarding_progress;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_review_progress;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_case_summaries;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_report_back;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_evaluation_receipts;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_observations;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_vision_facilitated_observations;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_follow_up_retests;");
    expect(commandText).toContain("SELECT count(*) FROM caseproof_synthetic_trial_invitations;");
    expect(commandText).toContain("workflow_clarity");
    expect(commandText).toContain("packet_evidence_clarity");
    expect(commandText).toContain("missing_information_clarity");
    expect(commandText).toContain("route_owner_clarity");
    expect(commandText).toContain("trial_readout_clarity");
    expect(reportBackFingerprintSql).toContain("workspace_id");
    expect(reportBackFingerprintSql).toContain("account_kind");
    expect(reportBackFingerprintSql).toContain("synthetic");
    expect(reportBackFingerprintSql).toContain("user_id");
    expect(reportBackFingerprintSql).toContain("schema_version");
    expect(reportBackFingerprintSql).toContain("revision");
    expect(reportBackFingerprintSql).not.toContain("created_at");
    expect(reportBackFingerprintSql).not.toContain("updated_at");
    expect(evaluationReceiptFingerprintSql).toContain("workspace_id");
    expect(evaluationReceiptFingerprintSql).toContain("account_kind");
    expect(evaluationReceiptFingerprintSql).toContain("synthetic");
    expect(evaluationReceiptFingerprintSql).toContain("user_id");
    expect(evaluationReceiptFingerprintSql).toContain("schema_version");
    expect(evaluationReceiptFingerprintSql).toContain("evaluation_version");
    expect(evaluationReceiptFingerprintSql).toContain("status");
    expect(evaluationReceiptFingerprintSql).toContain("source_report_back_revision");
    expect(evaluationReceiptFingerprintSql).toContain("recorded_at");
    expect(evaluationReceiptFingerprintSql).toContain("ORDER BY workspace_id::text, user_id");
    expect(observationFingerprintSql).toContain("workspace_id");
    expect(observationFingerprintSql).toContain("source_report_back_revision");
    expect(observationFingerprintSql).toContain("trial_entry_friction");
    expect(observationFingerprintSql).toContain("participant_controlled_browser");
    expect(observationFingerprintSql).toContain("observation_scope");
    expect(observationFingerprintSql).toContain("outside_lab_validation");
    expect(observationFingerprintSql).not.toContain("user_id");
    expect(facilitatedObservationFingerprintSql).toContain("account_id");
    expect(facilitatedObservationFingerprintSql).toContain("fixture_set_version");
    expect(facilitatedObservationFingerprintSql).toContain("asset_acceptable_count");
    expect(facilitatedObservationFingerprintSql).toContain("comprehension_not_assessed_count");
    expect(facilitatedObservationFingerprintSql).toContain("owner_attested_observed_session");
    expect(facilitatedObservationFingerprintSql).toContain("workflow_completion_proof");
    expect(facilitatedObservationFingerprintSql).not.toContain("string_agg(id::text");
    expect(facilitatedObservationFingerprintSql).not.toContain("recorded_at");
    expect(facilitatedObservationFingerprintSql).not.toContain("closed_at");
    expect(facilitatedObservationFingerprintSql).not.toContain("user_id");
    expect(facilitatedObservationFingerprintSql).not.toContain("free_text");
    expect(followUpRetestFingerprintSql).toContain("workspace_id");
    expect(followUpRetestFingerprintSql).toContain("source_observation_version");
    expect(followUpRetestFingerprintSql).toContain("source_report_back_revision");
    expect(followUpRetestFingerprintSql).toContain("trial_entry_focus");
    expect(followUpRetestFingerprintSql).toContain("attempt_limit");
    expect(followUpRetestFingerprintSql).toContain("completed_at");
    expect(followUpRetestFingerprintSql).toContain("outside_lab_validation");
    expect(followUpRetestFingerprintSql).not.toContain("user_id");
    expect(invitationFingerprintSql).toContain("workspace_id");
    expect(invitationFingerprintSql).toContain("invitation_status");
    expect(invitationFingerprintSql).toContain("participant_role");
    expect(invitationFingerprintSql).toContain("created_by_user_id");
    expect(invitationFingerprintSql).toContain("accepted_by_user_id");
    expect(invitationFingerprintSql).toContain("claim_code_sha256");
    expect(invitationFingerprintSql).not.toContain("created_at");
    expect(invitationFingerprintSql).not.toContain("updated_at");
    expect(commandText).toContain("schema_version::text");
    expect(commandText).toContain("revision::text");
    expect(commandText).toContain("intake_reviewed::text");
    expect(commandText).toContain("evidence_reviewed::text");
    expect(commandText).toContain("missing_information_reviewed::text");
    expect(commandText).toContain("route_posture_reviewed::text");
    expect(commandText).toContain("human_ownership_reviewed::text");
    expect(reviewFingerprintSql).not.toContain("created_at");
    expect(reviewFingerprintSql).not.toContain("updated_at");
  });

  it("marks source and restored verification commands for capture", async () => {
    const { buildDrillPlan } = await loadDrill();

    const plan = buildDrillPlan(validEnv(), { backupFile: "backup.dump" });

    expect(plan.commands).toEqual(expect.arrayContaining([
      expect.objectContaining({ captureKey: "sourceCaseCount" }),
      expect.objectContaining({ captureKey: "sourceLabWorkLogCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofAccountCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofMembershipCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofMembershipAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofLabDirectoryCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofExternalExchangeDraftCount" }),
      expect.objectContaining({ captureKey: "sourceAuditEventCount" }),
      expect.objectContaining({ captureKey: "sourceAuditActionSummary" }),
      expect.objectContaining({ captureKey: "sourceAuditAssociationFingerprint" }),
      expect.objectContaining({ drillStep: "source" }),
      expect.objectContaining({ captureKey: "restoredCaseCount" }),
      expect.objectContaining({ captureKey: "restoredLabWorkLogCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofAccountCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofMembershipCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofMembershipAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofLabDirectoryCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofExternalExchangeDraftCount" }),
      expect.objectContaining({ captureKey: "restoredAuditEventCount" }),
      expect.objectContaining({ captureKey: "restoredAuditActionSummary" }),
      expect.objectContaining({ captureKey: "restoredAuditAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialOnboardingProgressCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofOnboardingAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialOnboardingProgressCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofOnboardingAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialReviewProgressCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofReviewProgressAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialReviewProgressCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofReviewProgressAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofMissingInformationResolutionCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofMissingInformationResolutionAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofMissingInformationResolutionCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofMissingInformationResolutionAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofProductionHoldChoiceCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofProductionHoldChoiceAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofProductionHoldChoiceCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofProductionHoldChoiceAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialHandoffRehearsalCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofHandoffRehearsalAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialHandoffRehearsalCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofHandoffRehearsalAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialHandoffRehearsalEventCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofHandoffRehearsalEventAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialHandoffRehearsalEventCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofHandoffRehearsalEventAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticCaseSummaryCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticCaseSummaryCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofCaseSummaryAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofCaseSummaryAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialReportBackCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofReportBackAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialReportBackCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofReportBackAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialEvaluationReceiptCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofEvaluationReceiptAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialEvaluationReceiptCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofEvaluationReceiptAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialObservationCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofObservationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialObservationCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofObservationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofFacilitatedVisionObservationCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofFacilitatedVisionObservationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofFacilitatedVisionObservationCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofFacilitatedVisionObservationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialFollowUpRetestCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofFollowUpRetestAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialFollowUpRetestCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofFollowUpRetestAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "sourceCaseProofSyntheticTrialInvitationCount" }),
      expect.objectContaining({ captureKey: "sourceCaseProofInvitationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "restoredCaseProofSyntheticTrialInvitationCount" }),
      expect.objectContaining({ captureKey: "restoredCaseProofInvitationAssociationFingerprint" }),
      expect.objectContaining({ captureKey: "feedVerification" })
    ]));
  });

  it("passes restore verification when source and restored values match", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofAccountCount: "1",
      restoredCaseProofAccountCount: "1",
      sourceCaseProofMembershipCount: "2",
      restoredCaseProofMembershipCount: "2",
      sourceCaseProofLabDirectoryCount: "3",
      restoredCaseProofLabDirectoryCount: "3",
      sourceCaseProofExternalExchangeDraftCount: "4",
      restoredCaseProofExternalExchangeDraftCount: "4",
      sourceCaseProofSyntheticTrialOnboardingProgressCount: "4",
      restoredCaseProofSyntheticTrialOnboardingProgressCount: "4",
      sourceCaseProofSyntheticTrialReviewProgressCount: "5",
      restoredCaseProofSyntheticTrialReviewProgressCount: "5",
      sourceCaseProofMissingInformationResolutionCount: "1",
      restoredCaseProofMissingInformationResolutionCount: "1",
      sourceCaseProofProductionHoldChoiceCount: "1",
      restoredCaseProofProductionHoldChoiceCount: "1",
      sourceCaseProofSyntheticTrialHandoffRehearsalCount: "6",
      restoredCaseProofSyntheticTrialHandoffRehearsalCount: "6",
      sourceCaseProofSyntheticTrialHandoffRehearsalEventCount: "12",
      restoredCaseProofSyntheticTrialHandoffRehearsalEventCount: "12",
      sourceCaseProofSyntheticCaseSummaryCount: "6",
      restoredCaseProofSyntheticCaseSummaryCount: "6",
      sourceCaseProofSyntheticTrialReportBackCount: "7",
      restoredCaseProofSyntheticTrialReportBackCount: "7",
      sourceCaseProofSyntheticTrialEvaluationReceiptCount: "8",
      restoredCaseProofSyntheticTrialEvaluationReceiptCount: "8",
      sourceCaseProofSyntheticTrialObservationCount: "1",
      restoredCaseProofSyntheticTrialObservationCount: "1",
      sourceCaseProofFacilitatedVisionObservationCount: "1",
      restoredCaseProofFacilitatedVisionObservationCount: "1",
      sourceCaseProofSyntheticTrialFollowUpRetestCount: "1",
      restoredCaseProofSyntheticTrialFollowUpRetestCount: "1",
      sourceCaseProofSyntheticTrialInvitationCount: "1",
      restoredCaseProofSyntheticTrialInvitationCount: "1",
      sourceAuditEventCount: "3",
      restoredAuditEventCount: "3",
      sourceAuditActionSummary: "create:1,update:2",
      restoredAuditActionSummary: "create:1,update:2",
    }));

    expect(result.ok).toBe(true);
    expect(formatRestoreVerificationResult(result)).toMatch(/^PASS/);
    expect(formatRestoreVerificationResult(result)).toContain("case SHA-256 " + "a".repeat(64));
    expect(formatRestoreVerificationResult(result)).toContain("contact SHA-256 " + "b".repeat(64));
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof synthetic trial onboarding progress count 4"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof synthetic trial review progress count 5"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof missing-information resolution count 1"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof production-hold choice count 1"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof synthetic trial handoff rehearsal count 6"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "CaseProof synthetic trial handoff rehearsal event count 12"
    );
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic case summary count 6");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic trial report-back count 7");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic trial evaluation receipt count 8");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic trial observation count 1");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof facilitated synthetic vision observation count 1");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic trial follow-up retest count 1");
    expect(formatRestoreVerificationResult(result)).toContain("CaseProof synthetic trial invitation count 1");
    expect(result).toMatchObject({
      sourceCaseProofSyntheticTrialEvaluationReceiptCount: "8",
      restoredCaseProofSyntheticTrialEvaluationReceiptCount: "8",
      sourceCaseProofEvaluationReceiptAssociationFingerprint: associationFingerprint,
      restoredCaseProofEvaluationReceiptAssociationFingerprint: associationFingerprint,
      sourceCaseProofSyntheticTrialObservationCount: "1",
      restoredCaseProofSyntheticTrialObservationCount: "1",
      sourceCaseProofObservationAssociationFingerprint: associationFingerprint,
      restoredCaseProofObservationAssociationFingerprint: associationFingerprint,
      sourceCaseProofFacilitatedVisionObservationCount: "1",
      restoredCaseProofFacilitatedVisionObservationCount: "1",
      sourceCaseProofFacilitatedVisionObservationAssociationFingerprint: associationFingerprint,
      restoredCaseProofFacilitatedVisionObservationAssociationFingerprint: associationFingerprint,
      sourceCaseProofSyntheticTrialFollowUpRetestCount: "1",
      restoredCaseProofSyntheticTrialFollowUpRetestCount: "1",
      sourceCaseProofFollowUpRetestAssociationFingerprint: associationFingerprint,
      restoredCaseProofFollowUpRetestAssociationFingerprint: associationFingerprint
    });
    expect(formatRestoreVerificationResult(result)).toContain(
      "metadata-only audit action summary create:1,update:2"
    );
    expect(formatRestoreVerificationResult(result)).toContain(
      "privacy-safe membership/onboarding/review-progress/missing-information-resolution/production-hold-choice/handoff-rehearsal/handoff-event/case-summary/report-back/evaluation-receipt/observation/facilitated-synthetic-vision-observation/follow-up-retest/invitation/audit association fingerprints"
    );
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched report-back evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialReportBackCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain("Source CaseProof synthetic trial report-back count was empty");

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofSyntheticTrialReportBackCount: "not-a-count"
    }));
    expect(nonnumeric.ok).toBe(false);
    expect(nonnumeric.failures.join(" ")).toContain("Restored CaseProof synthetic trial report-back count was not numeric");

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofReportBackAssociationFingerprint: "report-back-raw-user-value"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain("Source CaseProof report-back association fingerprint was invalid");
    expect(formatRestoreVerificationResult(malformed)).not.toContain("report-back-raw-user-value");

    const emptyFingerprint = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofReportBackAssociationFingerprint: ""
    }));
    expect(emptyFingerprint.ok).toBe(false);
    expect(emptyFingerprint.failures.join(" ")).toContain("Restored CaseProof report-back association fingerprint was empty");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialReportBackCount: "2",
      restoredCaseProofSyntheticTrialReportBackCount: "1",
      sourceCaseProofReportBackAssociationFingerprint: "a".repeat(32),
      restoredCaseProofReportBackAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain("CaseProof synthetic trial report-back counts differ");
    expect(mismatched.failures.join(" ")).toContain("CaseProof report-back associations differ");
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched evaluation receipt evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialEvaluationReceiptCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain("Source CaseProof synthetic trial evaluation receipt count was empty");

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofSyntheticTrialEvaluationReceiptCount: "not-a-count"
    }));
    expect(nonnumeric.ok).toBe(false);
    expect(nonnumeric.failures.join(" ")).toContain("Restored CaseProof synthetic trial evaluation receipt count was not numeric");

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofEvaluationReceiptAssociationFingerprint: "evaluation-receipt-raw-user-value"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain("Source CaseProof evaluation receipt association fingerprint was invalid");
    expect(formatRestoreVerificationResult(malformed)).not.toContain("evaluation-receipt-raw-user-value");

    const emptyFingerprint = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofEvaluationReceiptAssociationFingerprint: ""
    }));
    expect(emptyFingerprint.ok).toBe(false);
    expect(emptyFingerprint.failures.join(" ")).toContain("Restored CaseProof evaluation receipt association fingerprint was empty");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialEvaluationReceiptCount: "2",
      restoredCaseProofSyntheticTrialEvaluationReceiptCount: "1",
      sourceCaseProofEvaluationReceiptAssociationFingerprint: "a".repeat(32),
      restoredCaseProofEvaluationReceiptAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain("CaseProof synthetic trial evaluation receipt counts differ");
    expect(mismatched.failures.join(" ")).toContain("CaseProof evaluation receipt associations differ");
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched observation evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialObservationCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain("Source CaseProof synthetic trial observation count was empty");

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofSyntheticTrialObservationCount: "not-a-count"
    }));
    expect(nonnumeric.ok).toBe(false);
    expect(nonnumeric.failures.join(" ")).toContain("Restored CaseProof synthetic trial observation count was not numeric");

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofObservationAssociationFingerprint: "observation-raw-value"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain("Source CaseProof observation association fingerprint was invalid");
    expect(formatRestoreVerificationResult(malformed)).not.toContain("observation-raw-value");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialObservationCount: "2",
      restoredCaseProofSyntheticTrialObservationCount: "1",
      sourceCaseProofObservationAssociationFingerprint: "a".repeat(32),
      restoredCaseProofObservationAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain("CaseProof synthetic trial observation counts differ");
    expect(mismatched.failures.join(" ")).toContain("CaseProof observation associations differ");
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched facilitated vision observation evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofFacilitatedVisionObservationCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain(
      "Source CaseProof facilitated synthetic vision observation count was empty"
    );

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofFacilitatedVisionObservationCount: "not-a-count"
    }));
    expect(nonnumeric.ok).toBe(false);
    expect(nonnumeric.failures.join(" ")).toContain(
      "Restored CaseProof facilitated synthetic vision observation count was not numeric"
    );

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofFacilitatedVisionObservationAssociationFingerprint: "raw-account-or-free-text"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain(
      "Source CaseProof facilitated synthetic vision observation association fingerprint was invalid"
    );
    expect(formatRestoreVerificationResult(malformed)).not.toContain("raw-account-or-free-text");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofFacilitatedVisionObservationCount: "2",
      restoredCaseProofFacilitatedVisionObservationCount: "1",
      sourceCaseProofFacilitatedVisionObservationAssociationFingerprint: "a".repeat(32),
      restoredCaseProofFacilitatedVisionObservationAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain(
      "CaseProof facilitated synthetic vision observation counts differ"
    );
    expect(mismatched.failures.join(" ")).toContain(
      "CaseProof facilitated synthetic vision observation associations differ"
    );
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched follow-up retest evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialFollowUpRetestCount: ""
    }));
    expect(empty.failures.join(" ")).toContain(
      "Source CaseProof synthetic trial follow-up retest count was empty"
    );

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofSyntheticTrialFollowUpRetestCount: "not-a-count"
    }));
    expect(nonnumeric.failures.join(" ")).toContain(
      "Restored CaseProof synthetic trial follow-up retest count was not numeric"
    );

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofFollowUpRetestAssociationFingerprint: "retest-raw-value"
    }));
    expect(malformed.failures.join(" ")).toContain(
      "Source CaseProof follow-up retest association fingerprint was invalid"
    );
    expect(formatRestoreVerificationResult(malformed)).not.toContain("retest-raw-value");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialFollowUpRetestCount: "2",
      restoredCaseProofSyntheticTrialFollowUpRetestCount: "1",
      sourceCaseProofFollowUpRetestAssociationFingerprint: "a".repeat(32),
      restoredCaseProofFollowUpRetestAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.failures.join(" ")).toContain(
      "CaseProof synthetic trial follow-up retest counts differ"
    );
    expect(mismatched.failures.join(" ")).toContain(
      "CaseProof follow-up retest associations differ"
    );
  });

  it("fails closed for empty, nonnumeric, malformed, or mismatched invitation evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialInvitationCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain("Source CaseProof synthetic trial invitation count was empty");

    const nonnumeric = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofSyntheticTrialInvitationCount: "not-a-count"
    }));
    expect(nonnumeric.ok).toBe(false);
    expect(nonnumeric.failures.join(" ")).toContain("Restored CaseProof synthetic trial invitation count was not numeric");

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofInvitationAssociationFingerprint: "invitation-raw-user-value"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain("Source CaseProof invitation association fingerprint was invalid");
    expect(formatRestoreVerificationResult(malformed)).not.toContain("invitation-raw-user-value");

    const emptyFingerprint = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofInvitationAssociationFingerprint: ""
    }));
    expect(emptyFingerprint.ok).toBe(false);
    expect(emptyFingerprint.failures.join(" ")).toContain("Restored CaseProof invitation association fingerprint was empty");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialInvitationCount: "2",
      restoredCaseProofSyntheticTrialInvitationCount: "1",
      sourceCaseProofInvitationAssociationFingerprint: "a".repeat(32),
      restoredCaseProofInvitationAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain("CaseProof synthetic trial invitation counts differ");
    expect(mismatched.failures.join(" ")).toContain("CaseProof invitation associations differ");
  });

  it("fails restore verification when case counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseCount: "3",
      restoredCaseCount: "2",
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("case counts differ");
  });

  it("fails restore verification when lab work log counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceLabWorkLogCount: "2",
      restoredLabWorkLogCount: "1",
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("lab work log counts differ");
  });

  it("fails restore verification when CaseProof account counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofAccountCount: "2",
      restoredCaseProofAccountCount: "1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("CaseProof account counts differ");
  });

  it("fails restore verification when CaseProof membership counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofMembershipCount: "2",
      restoredCaseProofMembershipCount: "1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("CaseProof membership counts differ");
  });

  it("fails restore verification when CaseProof lab directory counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofLabDirectoryCount: "2",
      restoredCaseProofLabDirectoryCount: "1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("CaseProof lab directory counts differ");
  });

  it("fails restore verification when CaseProof external exchange draft counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofExternalExchangeDraftCount: "2",
      restoredCaseProofExternalExchangeDraftCount: "1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("CaseProof external exchange draft counts differ");
  });

  it("fails restore verification when CaseProof synthetic trial onboarding progress counts are empty", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialOnboardingProgressCount: ""
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("Source CaseProof synthetic trial onboarding progress count was empty");
  });

  it("fails restore verification when CaseProof synthetic trial onboarding progress counts are not numeric", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialOnboardingProgressCount: "not-a-count"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("Source CaseProof synthetic trial onboarding progress count was not numeric");
  });

  it("fails restore verification when CaseProof synthetic trial onboarding progress counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialOnboardingProgressCount: "2",
      restoredCaseProofSyntheticTrialOnboardingProgressCount: "1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("CaseProof synthetic trial onboarding progress counts differ");
  });

  it("fails closed for empty, malformed, or mismatched CaseProof review progress evidence", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();

    const empty = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialReviewProgressCount: ""
    }));
    expect(empty.ok).toBe(false);
    expect(empty.failures.join(" ")).toContain("Source CaseProof synthetic trial review progress count was empty");

    const malformed = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofReviewProgressAssociationFingerprint: "review-progress-user-raw-value"
    }));
    expect(malformed.ok).toBe(false);
    expect(malformed.failures.join(" ")).toContain("Source CaseProof review progress association fingerprint was invalid");
    expect(formatRestoreVerificationResult(malformed)).not.toContain("review-progress-user-raw-value");

    const mismatched = validateRestoreVerification(validVerificationCaptures({
      sourceCaseProofSyntheticTrialReviewProgressCount: "2",
      restoredCaseProofSyntheticTrialReviewProgressCount: "1",
      sourceCaseProofReviewProgressAssociationFingerprint: "a".repeat(32),
      restoredCaseProofReviewProgressAssociationFingerprint: "b".repeat(32)
    }));
    expect(mismatched.ok).toBe(false);
    expect(mismatched.failures.join(" ")).toContain("CaseProof synthetic trial review progress counts differ");
    expect(mismatched.failures.join(" ")).toContain("CaseProof review progress associations differ");
  });

  it("fails restore verification when audit event counts are empty", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceAuditEventCount: ""
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("Source audit event count was empty");
  });

  it("fails restore verification when audit event counts are not numeric", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      restoredAuditEventCount: "not-a-count"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("Restored audit event count was not numeric");
  });

  it("fails restore verification when audit event counts differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceAuditEventCount: "3",
      restoredAuditEventCount: "2"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("audit event counts differ");
  });

  it("fails restore verification when metadata-only audit action summaries differ", async () => {
    const { validateRestoreVerification } = await loadDrill();

    const result = validateRestoreVerification(validVerificationCaptures({
      sourceAuditActionSummary: "create:1,update:2",
      restoredAuditActionSummary: "create:2,update:1"
    }));

    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("audit action summaries differ");
  });

  it("fails restore verification when privacy-safe association fingerprints differ", async () => {
    const { validateRestoreVerification } = await loadDrill();
    const differentFingerprint = "b".repeat(32);

    const membership = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofMembershipAssociationFingerprint: differentFingerprint
    }));
    const onboarding = validateRestoreVerification(validVerificationCaptures({
      restoredCaseProofOnboardingAssociationFingerprint: differentFingerprint
    }));
    const audit = validateRestoreVerification(validVerificationCaptures({
      restoredAuditAssociationFingerprint: differentFingerprint
    }));

    expect(membership.failures.join(" ")).toContain("membership associations differ");
    expect(onboarding.failures.join(" ")).toContain("onboarding associations differ");
    expect(audit.failures.join(" ")).toContain("audit associations differ");
  });

  it("fails closed on malformed association fingerprints without printing them", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();
    const unsafeFingerprint = "actor-and-patient-values-must-not-print";

    const report = formatRestoreVerificationResult(validateRestoreVerification(validVerificationCaptures({
      sourceAuditAssociationFingerprint: unsafeFingerprint
    })));

    expect(report).toContain("Source audit association fingerprint was invalid");
    expect(report).not.toContain(unsafeFingerprint);
  });

  it("captures clinic contents around the dump and rebaselines before checking the feeds", async () => {
    const { buildDrillPlan } = await loadDrill();
    const { commands } = buildDrillPlan(validEnv(), { backupFile: "fictional.dump" });
    const dump = commands.findIndex(({ command }) => command === "pg_dump");
    const restore = commands.findIndex(({ command }) => command === "pg_restore");
    const rebaseline = commands.findIndex(({ drillStep }) => drillStep === "rebaseline");
    const verify = commands.findIndex(({ drillStep }) => drillStep === "verify");
    expect(commands[rebaseline].args).toEqual(["--confirm-writes-paused"]);
    expect(commands.findIndex(({ drillStep }) => drillStep === "source")).toBeLessThan(dump);
    expect(verify).toBeGreaterThan(rebaseline);
    for (const key of ["CaseFingerprint", "ContactFingerprint", "ArchivedCaseCount", "ContactCount"]) {
      const before = commands.findIndex(({ captureKey }) => captureKey === "source" + key);
      const after = commands.findIndex(({ captureKey }) => captureKey === "restored" + key);
      expect(before).toBeGreaterThanOrEqual(0);
      expect(before).toBeLessThan(dump);
      expect(after).toBeGreaterThan(restore);
      expect(after).toBeLessThan(rebaseline);
      expect(commands[before].args.at(-1)).toBe(commands[after].args.at(-1));
    }
    const caseSql = commands.find(({ captureKey }) => captureKey === "sourceCaseFingerprint").args.at(-1);
    const contactSql = commands.find(({ captureKey }) => captureKey === "sourceContactFingerprint").args.at(-1);
    expect(caseSql).toContain("ARRAY['sync_xid']");
    expect(caseSql).not.toContain("last_synced_at");
    expect(contactSql).toContain("ARRAY['sync_xid']");
    expect(caseSql).toContain("ORDER BY row.stable_id");
    expect(contactSql).toContain("ORDER BY row.stable_id");
  });

  it.each([
    ["restoredCaseFingerprint", "c".repeat(64), "case_content_fingerprint_mismatch"],
    ["restoredContactFingerprint", "malformed-private-value", "contact_content_fingerprint_mismatch"],
    ["restoredArchivedCaseCount", "2", "archived_case_count_mismatch"],
    ["restoredContactCount", "1", "contact_count_mismatch"],
    ["rebaselineReceipt", "", "restore_rebaseline_missing_or_invalid"],
    ["feedVerification", '{"activeRows":1,"tombstoneRows":1,"contactRows":2,"epochlessPushRejections":1}',
      "restored_feed_verification_mismatch"]
  ])("fails the drill with invalid %s evidence", async (key, value, label) => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();
    const report = formatRestoreVerificationResult(validateRestoreVerification(validVerificationCaptures({ [key]: value })));
    expect(report).toMatch(/^FAIL/);
    expect(report).toContain(label);
    expect(report).not.toContain("malformed-private-value");
  });

  it("does not print database passwords or URLs in restore verification failures", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();
    const password = "restore-password-value";
    const databaseUrl = "postgres://restore_user:" + password + "@localhost:5433/ccm_sync_dev";

    const report = formatRestoreVerificationResult(validateRestoreVerification(validVerificationCaptures({
      sourceCaseCount: "3",
      restoredCaseCount: "2",
      sourceCaseFingerprint: databaseUrl,
      restoredCaseFingerprint: ""
    })));

    expect(report).not.toContain(password);
    expect(report).not.toContain(databaseUrl);
    expect(report).toContain("FAIL");
  });

  it("does not print raw audit capture values in restore verification failures", async () => {
    const { formatRestoreVerificationResult, validateRestoreVerification } = await loadDrill();
    const rawAuditPayload = "actor-123 patient-I456 https://example.invalid/audit?token=secret-value";

    const report = formatRestoreVerificationResult(validateRestoreVerification(validVerificationCaptures({
      sourceAuditActionSummary: rawAuditPayload
    })));

    expect(report).not.toContain(rawAuditPayload);
    expect(report).not.toContain("patient-I456");
    expect(report).not.toContain("secret-value");
    expect(report).toContain("metadata-only aggregate evidence");
  });

  it("documents RPO, RTO, and owner signoff fields", () => {
    const doc = readFileSync(resolve(process.cwd(), "../docs/web-sync/database-backup-restore-drill.md"), "utf8");

    expect(doc).toContain("RPO");
    expect(doc).toContain("RTO");
    expect(doc).toContain("Owner Signoff");
    expect(doc).toContain("fresh iPhone `.ccmbackup`");
    expect(doc).toContain("SELECT count(*) FROM lab_work_logs;");
    expect(doc).toContain("SELECT count(*) FROM caseproof_accounts;");
    expect(doc).toContain("SELECT count(*) FROM caseproof_account_memberships;");
    expect(doc).toContain("SELECT count(*) FROM caseproof_lab_directory_entries;");
    expect(doc).toContain("SELECT count(*) FROM caseproof_external_exchange_drafts;");
    expect(doc).toContain("SELECT count(*) FROM caseproof_synthetic_trial_review_progress;");
    expect(doc).toContain("SELECT count(*) FROM audit_events;");
    expect(doc).toContain("metadata-only audit action summary");
    expect(doc).toContain("excludes timestamps and raw PHI/free text");
  });
});
