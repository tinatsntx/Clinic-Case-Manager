import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

type MigrationModule = typeof import("../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs");
type RehearsalModule = typeof import("../../scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs");

const safeEnv = {
  CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging"
};
const syntheticViewerAccessToken = "synthetic-viewer-access-token-long-enough";
const subprocessTestTimeoutMs = process.platform === "win32" ? 15_000 : 5_000;

async function loadMigration(): Promise<MigrationModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs") as Promise<MigrationModule>;
}

async function loadRehearsal(): Promise<RehearsalModule> {
  return import("../../scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs") as Promise<RehearsalModule>;
}

function trackedMigrationFiles(): string[] {
  return readdirSync(resolve(process.cwd(), "src/db/migrations"));
}

const caseProofTables = [
  "caseproof_account_memberships",
  "caseproof_accounts",
  "caseproof_external_exchange_drafts",
  "caseproof_lab_directory_entries",
  "caseproof_synthetic_trial_case_summaries",
  "caseproof_synthetic_trial_evaluation_receipts",
  "caseproof_synthetic_trial_follow_up_retests",
  "caseproof_synthetic_trial_handoff_rehearsal_events",
  "caseproof_synthetic_trial_handoff_rehearsals",
  "caseproof_synthetic_trial_invitations",
  "caseproof_synthetic_trial_missing_information_resolutions",
  "caseproof_synthetic_trial_observations",
  "caseproof_synthetic_trial_onboarding_progress",
  "caseproof_synthetic_trial_production_hold_choices",
  "caseproof_synthetic_trial_report_back",
  "caseproof_synthetic_trial_review_progress",
  "caseproof_synthetic_vision_asset_acceptances",
  "caseproof_synthetic_vision_facilitated_observations"
];

const catalogOutputs = {
  columns: "columns-definition",
  constraints: "constraints-definition",
  indexes: "indexes-definition",
  altered: "altered-definition",
  owners: "owners-definition"
};

const catalogFingerprints = Object.fromEntries(
  Object.entries(catalogOutputs).map(([name, value]) => [
    name,
    createHash("sha256").update(value).digest("hex")
  ])
);

function upgradeSqlSources(): string[] {
  return trackedMigrationFiles()
    .filter((fileName) => Number(fileName.slice(0, 3)) >= 18)
    .sort()
    .map((fileName) => readFileSync(resolve(process.cwd(), "src/db/migrations", fileName), "utf8"));
}

function successfulMigrationExecutor(contract: {
  columnKeys: readonly string[];
  constraintNames: readonly string[];
  indexNames: readonly string[];
  alteredColumnKeys: readonly string[];
}) {
  const calls: Array<{ args: string[]; input: string }> = [];
  let concurrentAcceptCallCount = 0;
  let acceptRevokeCallCount = 0;
  let concurrentMembershipCallCount = 0;
  let activeMembershipMigrationAttemptCount = 0;
  let activeMembershipAdoptionStateCount = 0;
  const executor = vi.fn(async (args: string[], input = "") => {
    calls.push({ args, input });
    if (args[0] === "compose" && args.includes("--services")) {
      return {
        code: 0,
        stdout: [
          "caseproof-synthetic-staging-ai-proxy",
          "caseproof-synthetic-staging-backend",
          "caseproof-synthetic-staging-postgres",
          "caseproof-synthetic-staging-web"
        ].join("\n"),
        stderr: ""
      };
    }
    if (args[0] === "compose" && args.includes("-q")) {
      return { code: 0, stdout: "0123456789abcdef0123456789abcdef\n", stderr: "" };
    }
    if (args[0] === "inspect") {
      if (args[2]?.includes(".Mounts")) {
        return {
          code: 0,
          stdout:
            "ccm-caseproof-synthetic-staging_ccm-caseproof-synthetic-staging-postgres-data\n",
          stderr: ""
        };
      }
      if (args[2] === "{{.Config.Image}}") {
        return {
          code: 0,
          stdout:
            "postgres:16-alpine@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777\n",
          stderr: ""
        };
      }
      return {
        code: 0,
        stdout:
          "ccm-caseproof-synthetic-staging|caseproof-synthetic-staging-postgres\n",
        stderr: ""
      };
    }
    if (input.includes("caseproof_rehearsal_expected_failure")) {
      return {
        code: 3,
        stdout: "",
        stderr: "ERROR: caseproof_rehearsal_expected_failure"
      };
    }
    if (
      input.includes("CaseProof active membership scope is ambiguous") &&
      input.startsWith("BEGIN;")
    ) {
      activeMembershipMigrationAttemptCount += 1;
      if (activeMembershipMigrationAttemptCount === 1) {
        return {
          code: 3,
          stdout: "",
          stderr: "ERROR: CaseProof active membership scope is ambiguous"
        };
      }
    }
    if (
      input.includes("membership-migration-adoption") &&
      input.includes("to_regclass('public.caseproof_account_memberships_account_user_active_idx')")
    ) {
      activeMembershipAdoptionStateCount += 1;
      return activeMembershipAdoptionStateCount === 1
        ? { code: 0, stdout: "absent|2\n", stderr: "" }
        : { code: 0, stdout: "present|1\n", stderr: "" };
    }
    if (input.includes("caseproof_invitation_constraints_verified")) {
      return { code: 0, stdout: "caseproof_invitation_constraints_verified\n", stderr: "" };
    }
    if (input.includes("caseproof_handoff_event_constraints_verified")) {
      return { code: 0, stdout: "caseproof_handoff_event_constraints_verified\n", stderr: "" };
    }
    if (
      input.includes("00000000-0000-4000-8000-000000000d21") ||
      input.includes("SET status = 'active' WHERE id = '00000000-0000-4000-8000-000000000d12'")
    ) {
      return {
        code: 3,
        stdout: "",
        stderr: "ERROR: caseproof_account_memberships_account_user_active_idx"
      };
    }
    if (
      input.includes("00000000-0000-4000-8000-000000000d31") ||
      input.includes("00000000-0000-4000-8000-000000000d32")
    ) {
      concurrentMembershipCallCount += 1;
      return concurrentMembershipCallCount % 2 === 1
        ? { code: 0, stdout: "", stderr: "" }
        : {
            code: 3,
            stdout: "",
            stderr: "ERROR: caseproof_account_memberships_account_user_active_idx"
          };
    }
    if (input.includes("membership-scope-concurrent") && input.includes("::text || '|'")) {
      return { code: 0, stdout: "1|4|1|1\n", stderr: "" };
    }
    if (
      input.includes("00000000-0000-4000-8000-000000000b31") ||
      input.includes("00000000-0000-4000-8000-000000000b32")
    ) {
      concurrentAcceptCallCount += 1;
      return concurrentAcceptCallCount % 2 === 1
        ? { code: 0, stdout: "", stderr: "" }
        : { code: 3, stdout: "", stderr: "ERROR: caseproof_invitation_accept_lost" };
    }
    if (
      input.includes("00000000-0000-4000-8000-000000000c31") ||
      input.includes("caseproof_invitation_revoke_lost")
    ) {
      acceptRevokeCallCount += 1;
      return acceptRevokeCallCount % 2 === 1
        ? { code: 0, stdout: "", stderr: "" }
        : { code: 3, stdout: "", stderr: "ERROR: caseproof_invitation_revoke_lost" };
    }
    if (input.includes("WHERE id = '00000000-0000-4000-8000-000000000b11'")) {
      return { code: 0, stdout: "accepted|true|1\n", stderr: "" };
    }
    if (input.includes("WHERE id = '00000000-0000-4000-8000-000000000c11'")) {
      return { code: 0, stdout: "accepted|true|1\n", stderr: "" };
    }
    if (input.includes("to_regclass('public.caseproof_rehearsal_partial_marker')")) {
      return { code: 0, stdout: "absent\n", stderr: "" };
    }
    if (input.includes("string_agg(table_name")) {
      return { code: 0, stdout: `${caseProofTables.join(",")}\n`, stderr: "" };
    }
    if (input.includes("SELECT 'caseproof_account_memberships:'")) {
      return {
        code: 0,
        stdout: `${caseProofTables.map((table) => `${table}:0`).join("\n")}\n`,
        stderr: ""
      };
    }
    if (input.includes("current_database() || '|' || current_user")) {
      return {
        code: 0,
        stdout: "caseproof_synthetic_staging|caseproof_synthetic_staging\n",
        stderr: ""
      };
    }
    if (input.includes("data_type") && input.includes("table_name LIKE 'caseproof_%'")) {
      return { code: 0, stdout: `${catalogOutputs.columns}\n`, stderr: "" };
    }
    if (
      input.includes("pg_get_constraintdef") &&
      !input.includes("FROM pg_constraint WHERE conname IN")
    ) {
      return { code: 0, stdout: `${catalogOutputs.constraints}\n`, stderr: "" };
    }
    if (/AS (?:sync_feed|audit_paging|archived_page|active_page)_index_verified/u.test(input)) {
      return { code: 0, stdout: "t\n", stderr: "" };
    }
    if (input.includes("indexdef")) {
      return { code: 0, stdout: `${catalogOutputs.indexes}\n`, stderr: "" };
    }
    if (input.includes("data_type") && input.includes("cdl_partial_return_records")) {
      return { code: 0, stdout: `${catalogOutputs.altered}\n`, stderr: "" };
    }
    if (input.includes("pg_get_userbyid")) {
      return { code: 0, stdout: `${catalogOutputs.owners}\n`, stderr: "" };
    }
    if (input.includes("FROM pg_constraint WHERE conname IN")) {
      return {
        code: 0,
        stdout: `${contract.constraintNames.map((name) => name.slice(0, 63)).join("\n")}\n`,
        stderr: ""
      };
    }
    if (input.includes("FROM pg_indexes")) {
      return {
        code: 0,
        stdout: `${contract.indexNames.map((name) => name.slice(0, 63)).join("\n")}\n`,
        stderr: ""
      };
    }
    if (input.includes("table_name || '.' || column_name") && input.includes(" IN (")) {
      return { code: 0, stdout: `${contract.alteredColumnKeys.join("\n")}\n`, stderr: "" };
    }
    if (input.includes("table_name || '.' || column_name")) {
      return { code: 0, stdout: `${contract.columnKeys.join("\n")}\n`, stderr: "" };
    }
    if (input.includes("table_name LIKE 'caseproof_%'")) {
      return { code: 0, stdout: "0\n", stderr: "" };
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  return { calls, executor };
}

function healthyBaseFetch(input: URL | RequestInfo, init: RequestInit = {}) {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/.well-known/openid-configuration")) {
    return Promise.resolve(
      new Response(
        JSON.stringify({
          issuer: "http://localhost:8789/synthetic-oidc",
          authorization_endpoint: "http://localhost:8789/synthetic-oidc/authorize",
          token_endpoint: "http://localhost:8789/synthetic-oidc/token"
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  }
  if (url.pathname === "/synthetic-oidc/authorize/complete") {
    return Promise.resolve(
      new Response(null, {
        status: 302,
        headers: {
          Location: `http://localhost:5174/auth/callback?state=${url.searchParams.get("state")}&code=synthetic-code`
        }
      })
    );
  }
  if (url.pathname === "/synthetic-oidc/token") {
    return Promise.resolve(
      new Response(JSON.stringify({ access_token: syntheticViewerAccessToken }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
    );
  }
  if (url.pathname === "/health") {
    return Promise.resolve(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
    );
  }
  if (url.pathname === "/v1/me") {
    const authorization = new Headers(init.headers).get("Authorization");
    const invalidAuthorization = ["Bearer", ["invalid", "caseproof", "monitor", "token"].join("-")].join(" ");
    const status = authorization === invalidAuthorization ? 401 : 200;
    return Promise.resolve(
      new Response(JSON.stringify({ id: "synthetic-viewer-actor", authMode: "oidc", role: "viewer" }), {
        status,
        headers: { "Content-Type": "application/json" }
      })
    );
  }
  if (url.pathname === "/v1/internal/caseproof/runtime-posture") {
    return Promise.resolve(
      new Response(
        JSON.stringify({
          contractVersion: 1,
          environment: "synthetic_staging",
          dataBoundary: "synthetic_only",
          auth: { mode: "oidc", mfa: "verified" },
          gates: {
            accountsEnabled: true,
            labDirectoryEnabled: true,
            externalExchangeEnabled: false,
            syntheticTrialWorkspaceEnabled: true,
            syntheticCaseSummariesEnabled: true,
            syntheticTrialReviewProgressEnabled: true,
            syntheticTrialMissingInformationResolutionEnabled: true,
            syntheticTrialProductionHoldChoiceEnabled: true,
            syntheticTrialHandoffRehearsalEnabled: true,
            productionEnabled: false
          },
          actions: {
            workspaceResetAvailable: true,
            sendingAvailable: false,
            uploadsAvailable: false,
            aiAvailable: false
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  }
  return Promise.resolve(
    new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } })
  );
}

describe("CaseProof synthetic controlled-pilot rehearsal", () => {
  it("classifies a pre-CaseProof baseline and the complete ordered upgrade", async () => {
    const {
      buildSyntheticMigrationUpgradePlan,
      caseProofSchemaContractFromMigrationSql,
      EXPECTED_SCHEMA_FINGERPRINTS,
      validateSyntheticMigrationUpgradeEnv
    } =
      await loadMigration();
    const plan = buildSyntheticMigrationUpgradePlan(trackedMigrationFiles());

    expect(validateSyntheticMigrationUpgradeEnv(safeEnv)).toEqual({ ok: true, failures: [] });
    expect(validateSyntheticMigrationUpgradeEnv({
      ...safeEnv,
      NODE_ENV: "production"
    }).ok).toBe(false);
    expect(plan.ok).toBe(true);
    expect(EXPECTED_SCHEMA_FINGERPRINTS).toEqual({
      columns: "16c98747b57a45161fe91068051aa53613db9e9db4dfd95b19ea70e0e920f2ea",
      constraints: "c9bdcdf7c473e7855c06cbff0db695c489af36988545e7a0032c712ebc8cd425",
      indexes: "47a501b8cc54903204d2504e44368c6f18de8e48205a3b2e020b252481697524",
      altered: "2e62a063910cb8b09d1ef834e84ce90c9c17063dc427021940f275ca1c12d994",
      owners: "132898209b980823165b1af29206936d69990ead547164cea72ae6af4b6e2c58"
    });
    expect(buildSyntheticMigrationUpgradePlan([...trackedMigrationFiles(), "untracked.sql"]).ok).toBe(false);
    expect(plan.migrations.baseline.at(-1)).toBe("017_patient_task_item_web_write_audit_actions.sql");
    expect(plan.migrations.upgrade.slice(0, 21)).toEqual([
      "018_caseproof_accounts.sql",
      "019_caseproof_lab_directory.sql",
      "020_caseproof_external_exchange_drafts.sql",
      "021_cdl_partial_return_records.sql",
      "022_caseproof_synthetic_trial_onboarding_progress.sql",
      "023_caseproof_synthetic_trial_case_summaries.sql",
      "024_caseproof_synthetic_trial_review_progress.sql",
      "025_caseproof_synthetic_trial_report_back.sql",
      "026_caseproof_synthetic_trial_invitations.sql",
      "027_caseproof_synthetic_trial_handoff_rehearsals.sql",
      "028_iphone_dashboard_snapshot_v2.sql",
      "029_caseproof_synthetic_trial_evaluation_receipts.sql",
      "030_caseproof_synthetic_trial_observations.sql",
      "031_caseproof_synthetic_trial_follow_up_retests.sql",
      "032_caseproof_synthetic_trial_observation_context.sql",
      "033_caseproof_synthetic_trial_missing_information_resolutions.sql",
      "034_caseproof_synthetic_trial_production_hold_choices.sql",
      "035_bounded_improvement_system.sql",
      "036_caseproof_synthetic_vision_facilitated_observations.sql",
      "037_caseproof_account_membership_active_scope.sql",
      "038_caseproof_synthetic_vision_asset_acceptance.sql"
    ]);
    expect(plan.checks).toEqual([
      "pre_caseproof_baseline",
      "caseproof_upgrade",
      "handoff_rehearsal_schema_catalog",
      "idempotent_replay",
      "failed_migration_rollback",
      "rehearsal_cleanup"
    ]);
    const reportBackContract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    expect(reportBackContract.tableNames).toContain("caseproof_synthetic_trial_report_back");
    expect(reportBackContract.columnKeys).toEqual(expect.arrayContaining([
      "caseproof_synthetic_trial_report_back.workspace_id",
      "caseproof_synthetic_trial_report_back.user_id",
      "caseproof_synthetic_trial_report_back.schema_version",
      "caseproof_synthetic_trial_report_back.revision",
      "caseproof_synthetic_trial_report_back.workflow_clarity",
      "caseproof_synthetic_trial_report_back.packet_evidence_clarity",
      "caseproof_synthetic_trial_report_back.missing_information_clarity",
      "caseproof_synthetic_trial_report_back.route_owner_clarity",
      "caseproof_synthetic_trial_report_back.trial_readout_clarity"
    ]));
    expect(reportBackContract.constraintNames).toContain(
      "caseproof_synthetic_trial_report_back_workspace_fk"
    );
    expect(reportBackContract.indexNames).toContain(
      "caseproof_synthetic_trial_report_back_workspace_user_idx"
    );
    expect(
      caseProofSchemaContractFromMigrationSql([
        "CREATE TABLE IF NOT EXISTS caseproof_zeta (id integer);",
        "create table if not exists caseproof_alpha (id integer);"
      ]).tableNames
    ).toEqual(["caseproof_alpha", "caseproof_zeta"]);
  });

  it("rehearses baseline, upgrade, replay, failed-transaction rollback, and cleanup", async () => {
    const { caseProofSchemaContractFromMigrationSql, runSyntheticMigrationUpgradeRehearsal } =
      await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const { calls, executor } = successfulMigrationExecutor(contract);
    const result = await runSyntheticMigrationUpgradeRehearsal({
      executor,
      fileNames: trackedMigrationFiles(),
      schemaFingerprints: catalogFingerprints
    });

    expect(result).toEqual({
      ok: true,
      checks: [
        "pre_caseproof_baseline",
        "caseproof_upgrade",
        "handoff_rehearsal_schema_catalog",
        "idempotent_replay",
        "failed_migration_rollback",
        "rehearsal_cleanup"
      ],
      failure: null
    });
    expect(calls[0]?.args).toContain("--services");
    expect(calls.some((call) => call.args[0] === "inspect" && call.args[2]?.includes(".Mounts"))).toBe(true);
    expect(calls.some((call) => call.input.includes("CREATE DATABASE caseproof_synthetic_upgrade_rehearsal"))).toBe(true);
    expect(calls.some((call) => call.input.includes("caseproof_rehearsal_expected_failure"))).toBe(true);
    expect(calls.some((call) => call.input.includes("membership-migration-adoption"))).toBe(true);
    expect(calls.some((call) =>
      call.input.includes("DROP TABLE caseproof_synthetic_trial_invitations") &&
      call.input.includes("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_invitations")
    )).toBe(true);
    expect(calls.some((call) => call.input.includes("caseproof_invitation_constraints_verified"))).toBe(true);
    expect(calls.some((call) => call.input.includes("caseproof_handoff_event_constraints_verified"))).toBe(true);
    expect(calls.some((call) => call.input.includes("membership-scope-concurrent"))).toBe(true);
    expect(calls.some((call) => call.input.includes("caseproof_invitation_accept_lost"))).toBe(true);
    expect(calls.some((call) => call.input.includes("caseproof_invitation_revoke_lost"))).toBe(true);
    expect(calls.at(-1)?.input).toContain("DROP DATABASE IF EXISTS caseproof_synthetic_upgrade_rehearsal");
    const concurrentCreates = calls.filter((call) => call.input.includes("CREATE INDEX CONCURRENTLY cdl_cases_sync_feed_idx"));
    expect(concurrentCreates).toHaveLength(1);
    expect(concurrentCreates[0].input).toMatch(/^-- ccm:no-transaction\n/u);
    const replayChecks = calls.filter((call) => call.input.includes("AS sync_feed_index_verified"));
    expect(replayChecks).toHaveLength(1);
    expect(calls.indexOf(replayChecks[0])).toBeGreaterThan(calls.indexOf(concurrentCreates[0]));
    const auditCreates = calls.filter((call) => call.input.includes("CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_events_action_timestamp_id_idx"));
    expect(auditCreates).toHaveLength(1);
    expect(calls.filter((call) => call.input.includes("AS audit_paging_index_verified"))).toHaveLength(1);
    for (const page of ["archived_page", "active_page"]) {
      const creates = calls.filter((call) =>
        call.input.includes("CREATE INDEX CONCURRENTLY IF NOT EXISTS cdl_cases_" + page + "_idx"));
      const verifies = calls.filter((call) => call.input.includes("AS " + page + "_index_verified"));
      expect(creates).toHaveLength(1);
      expect(verifies).toHaveLength(1);
      expect(calls.indexOf(verifies[0])).toBeGreaterThan(calls.indexOf(creates[0]));
    }
    const ordinarySql = readFileSync(resolve(process.cwd(), "src/db/migrations/039_cdl_case_sync_changed_at.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${ordinarySql}\nCOMMIT;\n`)).toHaveLength(2);
    const triggerSql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/048_cdl_case_sync_xid_update_trigger.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${triggerSql}\nCOMMIT;\n`)).toHaveLength(2);
    const clinicSettingsSql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/049_clinic_settings.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${clinicSettingsSql}\nCOMMIT;\n`)).toHaveLength(2);
    const deviceRecordAuditSql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/050_device_record_push_audit_actions.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${deviceRecordAuditSql}\nCOMMIT;\n`)).toHaveLength(2);
    const doctorContactAuthoritySql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/051_doctor_contact_authority.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${doctorContactAuthoritySql}\nCOMMIT;\n`)).toHaveLength(2);
    const clinicStaffLinksSql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/052_clinic_staff_links.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${clinicStaffLinksSql}\nCOMMIT;\n`)).toHaveLength(2);
    const archiveAdmissionsSql = readFileSync(resolve(process.cwd(),
      "src/db/migrations/053_iphone_archive_admissions.sql"), "utf8").replace(/\r\n?/gu, "\n").trim();
    expect(calls.filter((call) => call.input === `BEGIN;\n${archiveAdmissionsSql}\nCOMMIT;\n`)).toHaveLength(2);
  });

  it("fails closed for a wrong container identity before creating a rehearsal database", async () => {
    const { runSyntheticMigrationUpgradeRehearsal } = await loadMigration();
    const executor = vi.fn(async (args: string[], input = "") => {
      if (args[0] === "compose" && args.includes("--services")) {
        return {
          code: 0,
          stdout: [
            "caseproof-synthetic-staging-ai-proxy",
            "caseproof-synthetic-staging-backend",
            "caseproof-synthetic-staging-postgres",
            "caseproof-synthetic-staging-web"
          ].join("\n"),
          stderr: ""
        };
      }
      if (args[0] === "compose" && args.includes("-q")) {
        return { code: 0, stdout: "0123456789abcdef0123456789abcdef\n", stderr: "" };
      }
      if (args[0] === "inspect") {
        return { code: 0, stdout: "wrong-project|postgres\n", stderr: "" };
      }
      return { code: 0, stdout: "", stderr: input };
    });
    const result = await runSyntheticMigrationUpgradeRehearsal({
      executor,
      fileNames: trackedMigrationFiles(),
      schemaFingerprints: catalogFingerprints
    });

    expect(result).toEqual({
      ok: false,
      checks: [],
      failure: "unsafe_synthetic_migration_container"
    });
    expect(executor).toHaveBeenCalledTimes(3);
  });

  it("drops the temporary database after a post-create migration failure", async () => {
    const { caseProofSchemaContractFromMigrationSql, runSyntheticMigrationUpgradeRehearsal } =
      await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const { calls, executor: healthyExecutor } = successfulMigrationExecutor(contract);
    let databaseCreated = false;
    const executor = vi.fn(async (args: string[], input = "") => {
      if (input.includes("CREATE DATABASE caseproof_synthetic_upgrade_rehearsal")) {
        databaseCreated = true;
        return { code: 0, stdout: "", stderr: "" };
      }
      if (databaseCreated && input.startsWith("BEGIN;") && !input.includes("DROP DATABASE")) {
        return { code: 3, stdout: "", stderr: "expected migration failure" };
      }
      return healthyExecutor(args, input);
    });

    const result = await runSyntheticMigrationUpgradeRehearsal({
      executor,
      fileNames: trackedMigrationFiles(),
      schemaFingerprints: catalogFingerprints
    });

    expect(result).toEqual({
      ok: false,
      checks: ["rehearsal_cleanup"],
      failure: "synthetic_migration_command_failed"
    });
    expect(executor.mock.calls.at(-1)?.[1]).toContain(
      "DROP DATABASE IF EXISTS caseproof_synthetic_upgrade_rehearsal"
    );
  });

  it("fails closed and cleans up when the replay index verification fails", async () => {
    const { caseProofSchemaContractFromMigrationSql, runSyntheticMigrationUpgradeRehearsal } =
      await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const { executor: healthyExecutor } = successfulMigrationExecutor(contract);
    const executor = vi.fn(async (args: string[], input = "") => {
      if (input.includes("AS sync_feed_index_verified")) {
        return { code: 0, stdout: "f\n", stderr: "" };
      }
      return healthyExecutor(args, input);
    });

    const result = await runSyntheticMigrationUpgradeRehearsal({
      executor,
      fileNames: trackedMigrationFiles(),
      schemaFingerprints: catalogFingerprints
    });

    expect(result).toEqual({
      ok: false,
      checks: [
        "pre_caseproof_baseline",
        "caseproof_upgrade",
        "handoff_rehearsal_schema_catalog",
        "rehearsal_cleanup"
      ],
      failure: "synthetic_migration_replay_index_mismatch:040_cdl_case_sync_feed_index.sql"
    });
    expect(result.checks).not.toContain("idempotent_replay");
    expect(result.checks).not.toContain("failed_migration_rollback");
    expect(executor.mock.calls.at(-1)?.[1]).toContain(
      "DROP DATABASE IF EXISTS caseproof_synthetic_upgrade_rehearsal"
    );
  });

  it("does not count an unrelated command failure as the intentional rollback proof", async () => {
    const { caseProofSchemaContractFromMigrationSql, runSyntheticMigrationUpgradeRehearsal } =
      await loadMigration();
    const contract = caseProofSchemaContractFromMigrationSql(upgradeSqlSources());
    const { executor: healthyExecutor } = successfulMigrationExecutor(contract);
    const executor = vi.fn(async (args: string[], input = "") => {
      if (input.includes("caseproof_rehearsal_expected_failure")) {
        return { code: 125, stdout: "", stderr: "container transport failed" };
      }
      return healthyExecutor(args, input);
    });

    const result = await runSyntheticMigrationUpgradeRehearsal({
      executor,
      fileNames: trackedMigrationFiles(),
      schemaFingerprints: catalogFingerprints
    });

    expect(result).toEqual({
      ok: false,
      checks: [
        "pre_caseproof_baseline",
        "caseproof_upgrade",
        "handoff_rehearsal_schema_catalog",
        "idempotent_replay",
        "rehearsal_cleanup"
      ],
      failure: "synthetic_migration_unexpected_failure"
    });
  }, subprocessTestTimeoutMs);

  it("proves exact deterministic KILL reasons through the real monitor and a healthy final run", async () => {
    const { formatControlledPilotRehearsalResult, runControlledPilotRehearsal } =
      await loadRehearsal();
    const migrationRunner = vi.fn(async () => ({
      ok: true,
      checks: [
        "pre_caseproof_baseline",
        "caseproof_upgrade",
        "handoff_rehearsal_schema_catalog",
        "idempotent_replay",
        "failed_migration_rollback",
        "rehearsal_cleanup"
      ],
      failure: null
    }));
    const result = await runControlledPilotRehearsal({
      baseEnv: safeEnv,
      fetchImpl: healthyBaseFetch,
      migrationRunner
    });
    const output = formatControlledPilotRehearsalResult(result);

    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(result.decision).toBe("BLOCKED");
    expect(result.checks).toHaveLength(12);
    expect(result.operatorResponses).toEqual([
      {
        killReason: "web_unavailable",
        entryPosture: "hold",
        evidenceBoundary: "metadata_only",
        recovery: "restore_web",
        resumePosture: "separate_authority_required"
      },
      {
        killReason: "backend_unhealthy",
        entryPosture: "hold",
        evidenceBoundary: "metadata_only",
        recovery: "restore_backend",
        resumePosture: "separate_authority_required"
      },
      {
        killReason: "authentication_failed",
        entryPosture: "hold",
        evidenceBoundary: "metadata_only",
        recovery: "restore_auth",
        resumePosture: "separate_authority_required"
      },
      {
        killReason: "runtime_posture_drift",
        entryPosture: "hold",
        evidenceBoundary: "metadata_only",
        recovery: "restore_safe_posture",
        resumePosture: "separate_authority_required"
      },
      {
        killReason: "invalid_token_accepted",
        entryPosture: "hold",
        evidenceBoundary: "metadata_only",
        recovery: "restore_token_rejection",
        resumePosture: "separate_authority_required"
      }
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.checks)).toBe(true);
    expect(Object.isFrozen(result.operatorResponses)).toBe(true);
    expect(result.operatorResponses.every((response) => Object.isFrozen(response))).toBe(true);
    expect(output).toContain("PASS: CaseProof controlled-pilot synthetic rehearsal passed.");
    expect(output).toContain(
      "- operator response invalid_token_accepted: hold | metadata_only | restore_token_rejection | separate_authority_required"
    );
    expect(output).toContain("- pilot decision: BLOCKED");
    expect(output).not.toContain(syntheticViewerAccessToken);
    expect(output).not.toMatch(/https?:|authorization|database URL/iu);
  });

  it("reports a minimized blocked result when migration proof fails", async () => {
    const { formatControlledPilotRehearsalResult, runControlledPilotRehearsal } =
      await loadRehearsal();
    const result = await runControlledPilotRehearsal({
      baseEnv: safeEnv,
      migrationRunner: async () => ({
        ok: false,
        checks: ["pre_caseproof_baseline"],
        failure: "migration_rehearsal_failed"
      })
    });
    const output = formatControlledPilotRehearsalResult(result);

    expect(result).toMatchObject({
      ok: false,
      decision: "BLOCKED",
      failure: "migration_rehearsal_failed"
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.operatorResponses)).toBe(true);
    expect(result.operatorResponses).toEqual([]);
    expect(output).toContain("FAIL: CaseProof controlled-pilot synthetic rehearsal failed.");
    expect(output).not.toMatch(/https?:|token|identity|payload|raw log/iu);
  });
});
