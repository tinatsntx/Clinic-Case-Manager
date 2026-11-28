import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { caseInsensitiveEnv, reportFailureNames, runCliInProcess } from "./helpers/caseInsensitiveEnv";

type PhiGateModule = typeof import("../../scripts/web-sync-phi-production-gate.mjs");

const syntheticImprovementHashSecret = "synthetic-improvement-hash-secret-for-tests";

async function loadGate(): Promise<PhiGateModule> {
  return import("../../scripts/web-sync-phi-production-gate.mjs") as Promise<PhiGateModule>;
}

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    PHI_PRODUCTION_RESOURCE_CONFIRMATION: "true",
    PHI_OWNER_GO_NO_GO_CONFIRMED: "true",
    PHI_VENDOR_BAA_CONFIRMED: "true",
    PHI_BACKUP_RESTORE_CONFIRMED: "true",
    PHI_LOG_REVIEW_CONFIRMED: "true",
    PHI_DATABASE_CLEAN_START_CONFIRMED: "true",
    PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS: "true",
    PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS: "true",
    PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND: "true",
    IPHONE_SYNC_ENABLED: "false",
    IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false",
    LAB_WORKLOG_SYNC_ENABLED: "false",
    LAB_WORKLOG_IMPORT_ENABLED: "false",
    LAB_WORKLOG_IMPORT_SESSION_ENABLED: "false",
    EXECUTIVE_REPORT_API_ENABLED: "false",
    BACKEND_EXPORT_ENABLED: "false",
    DOCTOR_CONTACT_SYNC_ENABLED: "false",
    PENDING_REVIEW_SYNC_ENABLED: "false",
    PATIENT_SYNC_ENABLED: "false",
    TASK_ITEM_SYNC_ENABLED: "false",
    OPERATIONAL_ASSET_SYNC_ENABLED: "false",
    IMPROVEMENT_SYSTEM_ENABLED: "false",
    CASEPROOF_ACCOUNTS_ENABLED: "false",
    CASEPROOF_LAB_DIRECTORY_ENABLED: "false",
    CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false",
    CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TESTER_ENABLED: "false",
    CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false",
    AI_EXTRACT_ENABLED: "false",
    PHI_BACKEND_SERVICE_NAME: "clinic-case-manager-sync-backend-prod",
    PHI_WEB_SERVICE_NAME: "clinic-case-manager-web-prod",
    PHI_DATABASE_NAME: "clinic-case-manager-sync-prod-db",
    PHI_BACKEND_ORIGIN: "https://api.cliniccasemanager.app",
    PHI_WEB_ORIGIN: "https://www.cliniccasemanager.app",
    PHI_API_ORIGIN: "https://api.cliniccasemanager.app",
    PHI_CORS_ORIGIN: "https://www.cliniccasemanager.app",
    PHI_ENTRA_REDIRECT_URI: "https://www.cliniccasemanager.app/auth/callback",
    AUTH_MODE: "oidc",
    DEV_AUTH_ENABLED: "false",
    SYNTHETIC_OIDC_IDP_ENABLED: "false",
    OIDC_AUTH_DIAGNOSTICS_ENABLED: "false",
    SEED_SYNTHETIC_DATA: "false",
    RUN_MIGRATIONS_ON_START: "false",
    NODE_ENV: "production",
    ...overrides
  };
}

async function run(overrides: Record<string, string | undefined> = {}) {
  const { runPhiProductionGate } = await loadGate();
  return runPhiProductionGate(validEnv(overrides));
}

function failureNames(result: { failures: Array<{ name: string }> }) {
  return result.failures.map((failure) => failure.name);
}

const gateScriptPath = fileURLToPath(new URL("../../scripts/web-sync-phi-production-gate.mjs", import.meta.url));

function envFileText(fileEnv: Record<string, string | undefined>, extraLines: string[] = []) {
  const lines = Object.entries(fileEnv)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`);
  return `${[...lines, ...extraLines].join("\n")}\n`;
}

// Runs the gate CLI with --env-file holding `fileText` verbatim and only PATH plus `shellEnv` as the reviewer's shell.
function runGateCli(fileText: string, shellEnv: Record<string, string>) {
  const directory = mkdtempSync(join(tmpdir(), "ccm-phi-gate-cli-"));
  try {
    const envFile = join(directory, "target.env");
    writeFileSync(envFile, fileText);
    const result = spawnSync(process.execPath, [gateScriptPath, "--env-file", envFile], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", ...shellEnv }
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function cliFailureNames(stdout: string) {
  const failed = stdout.split("Failed checks:")[1] ?? "";
  return [...failed.matchAll(/^- ([A-Z0-9_]+):/gmu)].map((match) => match[1]);
}

describe("PHI production resource gate", () => {
  it("passes a separate clean PHI production environment", async () => {
    const result = await run();

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("rejects the known prod-rehearsal backend service", async () => {
    const result = await run({ PHI_BACKEND_SERVICE_NAME: "clinic-case-manager-sync-backend-prod-rehearsal" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_BACKEND_SERVICE_NAME");
  });

  it("rejects the known prod-rehearsal web service", async () => {
    const result = await run({ PHI_WEB_SERVICE_NAME: "clinic-case-manager-web-prod-rehearsal" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_WEB_SERVICE_NAME");
  });

  it("rejects the known prod-rehearsal database", async () => {
    const result = await run({ PHI_DATABASE_NAME: "clinic-case-manager-sync-prod-rehearsal-db" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_DATABASE_NAME");
  });

  it("rejects synthetic staging resources", async () => {
    const result = await run({
      PHI_WEB_SERVICE_NAME: "clinic-case-manager-web-synthetic-staging",
      PHI_BACKEND_ORIGIN: "https://clinic-case-manager-sync-backend-synthetic-staging.onrender.com"
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining(["PHI_WEB_SERVICE_NAME", "PHI_BACKEND_ORIGIN"]));
  });

  it("fails missing BAA confirmation", async () => {
    const result = await run({ PHI_VENDOR_BAA_CONFIRMED: "false" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_VENDOR_BAA_CONFIRMED");
  });

  it("fails missing owner go/no-go", async () => {
    const result = await run({ PHI_OWNER_GO_NO_GO_CONFIRMED: "" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_OWNER_GO_NO_GO_CONFIRMED");
  });

  it("fails if iPhone sync is enabled", async () => {
    const result = await run({ IPHONE_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("IPHONE_SYNC_ENABLED");
  });

  // Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) allows
  // IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true in this gate, recognizing her 2026-06-02 approval.
  it("passes with the backend iPhone bidirectional sync API explicitly enabled or disabled", async () => {
    for (const flag of ["true", "TRUE", "True", "1", "yes", "ON", "false", "0", "no", "off"]) {
      const result = await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag });

      expect(result.ok, flag).toBe(true);
      expect(result.failures, flag).toEqual([]);
    }
  });

  it("rejects whitespace-padded truthy iPhone bidirectional sync flags that config.ts reads as disabled", async () => {
    for (const flag of [" true ", "true ", " true", "\ttrue", " 1 ", " yes", "on\n"]) {
      const result = await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag });

      expect(result.ok, JSON.stringify(flag)).toBe(false);
      expect(failureNames(result)).toEqual(["IPHONE_BIDIRECTIONAL_SYNC_ENABLED"]);
      expect(result.failures[0].action).toContain("Remove surrounding whitespace");
    }
  });

  it("keeps the explicit-false report for the iPhone bidirectional sync flag unchanged", async () => {
    const { formatReport } = await loadGate();
    const disabled = formatReport(await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false" }));

    expect(disabled).toContain("Status: PASS");
    expect(disabled).not.toContain("IPHONE_BIDIRECTIONAL_SYNC_ENABLED");
  });

  it("passes with the bounded improvement runtime disabled", async () => {
    const result = await run();
    expect(result.ok).toBe(true);
    expect((await run({ IMPROVEMENT_HASH_SECRET: "too-short" })).ok).toBe(true);
  });

  it("allows the bounded improvement runtime only with a valid hash secret", async () => {
    const result = await run({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("passes a valid improvement switch-on with the recorded production iPhone bidirectional sync setting", async () => {
    // docs/web-sync/phi-production-runbook.md records IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true on the PHI backend
    // since 2026-06-02; that recorded env now passes with a valid improvement hash secret.
    const result = await run({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true"
    });

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("still requires IPHONE_SYNC_ENABLED=false when iPhone bidirectional sync is enabled", async () => {
    const result = await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true", IPHONE_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(["IPHONE_SYNC_ENABLED"]);
  });

  it("fails the enabled improvement runtime without a hash secret", async () => {
    for (const secret of [undefined, "", "   "]) {
      const result = await run({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: secret });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("IMPROVEMENT_HASH_SECRET");
      expect(failureNames(result)).not.toContain("IMPROVEMENT_SYSTEM_ENABLED");
    }
  });

  it("fails the enabled improvement runtime with a short hash secret", async () => {
    const thirtyOne = "s".repeat(31);
    for (const secret of ["too-short", thirtyOne, `  ${thirtyOne}       `]) {
      const result = await run({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: secret });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("IMPROVEMENT_HASH_SECRET");
    }
    expect((await run({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: "s".repeat(32) })).ok).toBe(true);
  });

  it("rejects whitespace-padded truthy improvement flags that config.ts reads as disabled", async () => {
    for (const flag of [" true ", "true ", " true", "\ttrue", " 1 ", " yes", "on\n"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED"]);
      expect(result.failures[0].action).toContain("Remove surrounding whitespace");
    }
    for (const flag of ["TRUE", "True", "1", "yes", "ON"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(true);
    }
  });

  it("still requires the improvement flag to be explicit", async () => {
    for (const flag of [undefined, "maybe"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("IMPROVEMENT_SYSTEM_ENABLED");
    }
  });

  it("keeps other gates closed when the improvement runtime is enabled", async () => {
    for (const name of ["BACKEND_EXPORT_ENABLED", "CASEPROOF_ACCOUNTS_ENABLED"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: "true",
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        [name]: "true"
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain(name);
    }
  });

  it("never reports the improvement hash secret", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    for (const secret of [syntheticImprovementHashSecret, "short-improvement-secret"]) {
      const result = runPhiProductionGate(validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: secret }));
      const report = formatReport(result);

      expect(report).not.toContain(secret);
      expect(JSON.stringify(result)).not.toContain(secret);
      if (secret !== syntheticImprovementHashSecret) {
        expect(report).toContain("IMPROVEMENT_HASH_SECRET");
      }
    }
  });

  it("requires the backend iPhone bidirectional sync API flag to be set explicitly", async () => {
    for (const flag of [undefined, "", "   ", "enabled", "maybe", "2"]) {
      const result = await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag });

      expect(result.ok, JSON.stringify(flag)).toBe(false);
      expect(failureNames(result)).toEqual(["IPHONE_BIDIRECTIONAL_SYNC_ENABLED"]);
      expect(result.failures[0].action).toContain("Set IPHONE_BIDIRECTIONAL_SYNC_ENABLED explicitly");
    }
  });

  it("fails if lab work log runtime flags are enabled without a separate owner window", async () => {
    const result = await run({
      LAB_WORKLOG_SYNC_ENABLED: "true",
      LAB_WORKLOG_IMPORT_ENABLED: "true",
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: "true"
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "LAB_WORKLOG_SYNC_ENABLED",
      "LAB_WORKLOG_IMPORT_ENABLED",
      "LAB_WORKLOG_IMPORT_SESSION_ENABLED"
    ]));
  });

  it("requires the executive report API flag to be explicitly disabled", async () => {
    const enabled = await run({ EXECUTIVE_REPORT_API_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("EXECUTIVE_REPORT_API_ENABLED");

    const missing = await run({ EXECUTIVE_REPORT_API_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("EXECUTIVE_REPORT_API_ENABLED");
  });

  it("requires the backend export flag to be explicitly disabled", async () => {
    const enabled = await run({ BACKEND_EXPORT_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("BACKEND_EXPORT_ENABLED");

    const missing = await run({ BACKEND_EXPORT_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("BACKEND_EXPORT_ENABLED");
  });

  it("allows device-record sync flags during the owner-approved device-record window", async () => {
    const result = await run({
      DOCTOR_CONTACT_SYNC_ENABLED: "true",
      PENDING_REVIEW_SYNC_ENABLED: "true",
      PATIENT_SYNC_ENABLED: "true",
      TASK_ITEM_SYNC_ENABLED: "true",
      OPERATIONAL_ASSET_SYNC_ENABLED: "true",
      DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("requires the doctor contact sync flag to be explicitly disabled", async () => {
    const enabled = await run({ DOCTOR_CONTACT_SYNC_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("DOCTOR_CONTACT_SYNC_ENABLED");

    const missing = await run({ DOCTOR_CONTACT_SYNC_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("DOCTOR_CONTACT_SYNC_ENABLED");
  });

  it("requires the pending review sync flag to be explicitly disabled", async () => {
    const enabled = await run({ PENDING_REVIEW_SYNC_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("PENDING_REVIEW_SYNC_ENABLED");

    const missing = await run({ PENDING_REVIEW_SYNC_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("PENDING_REVIEW_SYNC_ENABLED");
  });

  it("requires the patient sync flag to be explicitly disabled", async () => {
    const enabled = await run({ PATIENT_SYNC_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("PATIENT_SYNC_ENABLED");

    const missing = await run({ PATIENT_SYNC_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("PATIENT_SYNC_ENABLED");
  });

  it("requires the task-item sync flag to be explicitly disabled", async () => {
    const enabled = await run({ TASK_ITEM_SYNC_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("TASK_ITEM_SYNC_ENABLED");

    const missing = await run({ TASK_ITEM_SYNC_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("TASK_ITEM_SYNC_ENABLED");
  });

  it("requires the operational-asset sync flag to be explicitly disabled", async () => {
    const enabled = await run({ OPERATIONAL_ASSET_SYNC_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("OPERATIONAL_ASSET_SYNC_ENABLED");

    const missing = await run({ OPERATIONAL_ASSET_SYNC_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("OPERATIONAL_ASSET_SYNC_ENABLED");
  });

  it("requires the AI extract flag to be explicitly disabled", async () => {
    const enabled = await run({ AI_EXTRACT_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("AI_EXTRACT_ENABLED");

    const missing = await run({ AI_EXTRACT_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("AI_EXTRACT_ENABLED");
  });

  it("requires the CaseProof accounts flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_ACCOUNTS_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_ACCOUNTS_ENABLED");

    const missing = await run({ CASEPROOF_ACCOUNTS_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_ACCOUNTS_ENABLED");
  });

  it("requires the CaseProof lab-directory flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_LAB_DIRECTORY_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");

    const missing = await run({ CASEPROOF_LAB_DIRECTORY_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");
  });

  it("requires the CaseProof external exchange/send flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_EXTERNAL_EXCHANGE_ENABLED");

    const missing = await run({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_EXTERNAL_EXCHANGE_ENABLED");
  });

  it("requires the CaseProof synthetic trial-workspace flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED");
  });

  it("requires the CaseProof synthetic case-summary flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED");
  });

  it("requires the CaseProof synthetic trial review-progress flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED");
  });

  it("requires the CaseProof synthetic missing-information resolution flag to be explicitly disabled", async () => {
    const enabled = await run({
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true"
    });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain(
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED"
    );

    const missing = await run({
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: undefined
    });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain(
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED"
    );
  });

  it("requires the CaseProof synthetic trial handoff-rehearsal flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED");
  });

  it("requires the CaseProof synthetic-staging flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_STAGING_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_STAGING_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_STAGING_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_STAGING_ENABLED");
  });

  it("requires synthetic tester admission to be explicitly disabled", async () => {
    for (const key of ["CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED", "CASEPROOF_SYNTHETIC_TESTER_ENABLED"]) {
      for (const value of ["true", undefined]) {
        const result = await run({ [key]: value });
        expect(result.ok).toBe(false);
        expect(failureNames(result)).toContain(key);
      }
    }
  });

  it("requires the hosted human-trial flag to be explicitly disabled", async () => {
    const enabled = await run({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED");

    const missing = await run({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED");

    const window = await run({
      CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: "2026-07-15T15:00:00.000Z"
    });
    expect(window.ok).toBe(false);
    expect(failureNames(window)).toContain(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT"
    );
  });

  it("allows AI extract flag during the owner-approved AI extract window", async () => {
    const result = await run({
      AI_EXTRACT_ENABLED: "true",
      AI_EXTRACT_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("requires lab work log runtime flags to be explicitly disabled by default", async () => {
    const result = await run({
      LAB_WORKLOG_SYNC_ENABLED: undefined,
      LAB_WORKLOG_IMPORT_ENABLED: undefined,
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: undefined
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "LAB_WORKLOG_SYNC_ENABLED",
      "LAB_WORKLOG_IMPORT_ENABLED",
      "LAB_WORKLOG_IMPORT_SESSION_ENABLED"
    ]));
  });

  it("allows lab work log runtime flags only during a separate owner-approved lab row window", async () => {
    const result = await run({
      LAB_WORKLOG_SYNC_ENABLED: "true",
      LAB_WORKLOG_IMPORT_ENABLED: "true",
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: "true",
      LAB_WORKLOG_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("fails if OIDC diagnostics are enabled", async () => {
    const result = await run({ OIDC_AUTH_DIAGNOSTICS_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("OIDC_AUTH_DIAGNOSTICS_ENABLED");
  });

  it("fails if the synthetic IdP is enabled", async () => {
    const result = await run({ SYNTHETIC_OIDC_IDP_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SYNTHETIC_OIDC_IDP_ENABLED");
  });

  it("fails if synthetic seed data is enabled", async () => {
    const result = await run({ SEED_SYNTHETIC_DATA: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SEED_SYNTHETIC_DATA");
  });

  it("fails automatic migrations unless explicitly approved for this deploy", async () => {
    const result = await run({ RUN_MIGRATIONS_ON_START: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("RUN_MIGRATIONS_ON_START");
  });

  it("allows explicitly approved automatic migrations", async () => {
    const result = await run({
      RUN_MIGRATIONS_ON_START: "true",
      PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("fails HTTP origins", async () => {
    const result = await run({ PHI_WEB_ORIGIN: "http://www.cliniccasemanager.app" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_WEB_ORIGIN");
  });

  it("fails loopback origins", async () => {
    const result = await run({ PHI_API_ORIGIN: "https://localhost" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_API_ORIGIN");
  });

  it("fails IPv4-mapped IPv6 loopback origins", async () => {
    const result = await run({ PHI_API_ORIGIN: "https://[::ffff:127.0.0.1]" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_API_ORIGIN");
  });

  it("fails CORS/web origin mismatch", async () => {
    const result = await run({ PHI_CORS_ORIGIN: "https://cliniccasemanager.app" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_CORS_ORIGIN");
  });

  it("fails Entra callback mismatch", async () => {
    const result = await run({ PHI_ENTRA_REDIRECT_URI: "https://api.cliniccasemanager.app/auth/callback" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_ENTRA_REDIRECT_URI");
  });

  it("fails Entra callback paths outside /auth/callback", async () => {
    const result = await run({ PHI_ENTRA_REDIRECT_URI: "https://www.cliniccasemanager.app/foo/auth/callback" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PHI_ENTRA_REDIRECT_URI");
  });

  it("fails if API origin cutover to the PHI backend is not confirmed", async () => {
    const result = await run({
      PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND: "false",
      PHI_BACKEND_ORIGIN: "https://clinic-case-manager-sync-backend-prod.onrender.com",
      PHI_API_ORIGIN: "https://api.cliniccasemanager.app"
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(
      expect.arrayContaining(["PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND", "PHI_API_ORIGIN"])
    );
  });

  it("lets env-file values override ambient env values", async () => {
    const { loadEnvFile, mergeGateEnv, runPhiProductionGate } = await loadGate();
    const tempDir = mkdtempSync(join(tmpdir(), "ccm-phi-gate-"));
    const envPath = join(tempDir, ".env.phi-production.local");
    try {
      writeFileSync(envPath, "PHI_DATABASE_NAME=clinic-case-manager-sync-prod-rehearsal-db\n", "utf8");

      const result = runPhiProductionGate(mergeGateEnv(validEnv(), loadEnvFile(envPath)));

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("PHI_DATABASE_NAME");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // Astra round 11 P1: with --env-file on the enabled path, the reviewed file alone must supply the hash secret and
  // the other improvement-relevant variables; a shell-only value fails by name and never prints its value.
  it("fails an enabled --env-file target when only the reviewer's shell supplies an improvement-relevant variable", () => {
    const enabledFile: Record<string, string | undefined> = validEnv({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });

    const control = runGateCli(envFileText(enabledFile), {});
    expect(control.status, control.stdout + control.stderr).toBe(0);
    expect(control.stdout).toContain("Status: PASS");

    // The Astra repro: the file omits the secret and only the shell has a valid one.
    const shellSecret = runGateCli(envFileText({ ...enabledFile, IMPROVEMENT_HASH_SECRET: undefined }), {
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });
    expect(shellSecret.status, shellSecret.stdout).toBe(1);
    expect(cliFailureNames(shellSecret.stdout)).toEqual(["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_HASH_SECRET"]);
    expect(shellSecret.stdout).toContain("IMPROVEMENT_HASH_SECRET is set only in the reviewer's shell");
    expect(shellSecret.stdout + shellSecret.stderr).not.toContain(syntheticImprovementHashSecret);

    // A shell-only flag, PHI target, database declaration, or DATABASE_URL also fails and is named first.
    for (const name of [
      "IMPROVEMENT_SYSTEM_ENABLED",
      "PHI_API_ORIGIN",
      "PHI_WEB_ORIGIN",
      "PHI_CORS_ORIGIN",
      "PHI_ENTRA_REDIRECT_URI",
      "PHI_BACKEND_ORIGIN",
      "PHI_DATABASE_NAME",
      "PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND"
    ]) {
      const value = enabledFile[name] as string;
      const outcome = runGateCli(envFileText({ ...enabledFile, [name]: undefined }), { [name]: value });
      expect(outcome.status, name + outcome.stdout).toBe(1);
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
    }
    const shellDatabaseUrl = ["postgres://ccm_sync_phi", "synthetic-db-password@db.example.invalid:5432/ccm"].join(":");
    const shellOnlyDatabase = runGateCli(envFileText(enabledFile), { DATABASE_URL: shellDatabaseUrl, PGHOST: "db.example.invalid" });
    expect(cliFailureNames(shellOnlyDatabase.stdout)).toEqual(["DATABASE_URL", "PGHOST"]);
    for (const fragment of ["synthetic-db-password", "db.example.invalid", "ccm_sync_phi"]) {
      expect(shellOnlyDatabase.stdout + shellOnlyDatabase.stderr).not.toContain(fragment);
    }

    // The disabled path keeps the documented merge.
    const disabled = runGateCli(envFileText(validEnv()), { IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret, PGHOST: "db.example.invalid" });
    expect(disabled.status, disabled.stdout + disabled.stderr).toBe(0);
  });

  // Astra round 12 P1: on the enabled --env-file path every gate check is evaluated against the reviewed file alone,
  // so an approval or confirmation flag that only the reviewer's shell supplies can never satisfy it.
  it("evaluates every enabled --env-file check against the file alone, naming each shell-only variable", () => {
    const enabledFile: Record<string, string | undefined> = validEnv({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });
    expect(runGateCli(envFileText(enabledFile), {}).status).toBe(0);

    // The Astra repro: the file omits the per-deploy owner go/no-go and only the shell confirms it.
    const shellGoNoGo = runGateCli(envFileText({ ...enabledFile, PHI_OWNER_GO_NO_GO_CONFIRMED: undefined }), {
      PHI_OWNER_GO_NO_GO_CONFIRMED: "true"
    });
    expect(shellGoNoGo.status, shellGoNoGo.stdout).toBe(1);
    expect(cliFailureNames(shellGoNoGo.stdout)).toEqual(["PHI_OWNER_GO_NO_GO_CONFIRMED", "PHI_OWNER_GO_NO_GO_CONFIRMED"]);
    expect(shellGoNoGo.stdout).toContain("PHI_OWNER_GO_NO_GO_CONFIRMED is set only in the reviewer's shell");
    expect(shellGoNoGo.stdout).toContain("Owner go/no-go must be signed before PHI entry.");

    // A file value still overrides a conflicting shell value, and an unread shell-only variable is not a finding.
    expect(runGateCli(envFileText(enabledFile), { PHI_OWNER_GO_NO_GO_CONFIRMED: "false", AUTH_MODE: "token" }).status).toBe(0);
    expect(runGateCli(envFileText(enabledFile), { SYNTHETIC_UNRELATED_REVIEWER_SETTING: "1" }).status).toBe(0);

    // Generalised: moving ANY variable of the passing file to the shell fails, and the first finding names it.
    for (const [name, value] of Object.entries(enabledFile)) {
      if (value === undefined) continue;
      const outcome = runGateCli(envFileText({ ...enabledFile, [name]: undefined }), { [name]: value });
      expect(outcome.status, name + outcome.stdout).toBe(1);
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
      expect(outcome.stdout, name).toContain(`${name} is set only in the reviewer's shell`);
      expect(outcome.stdout + outcome.stderr, name).not.toContain(syntheticImprovementHashSecret);
    }

    // The disabled path keeps the documented merge: a shell-only approval still counts there.
    const disabled = runGateCli(envFileText({ ...validEnv(), PHI_OWNER_GO_NO_GO_CONFIRMED: undefined }), {
      PHI_OWNER_GO_NO_GO_CONFIRMED: "true"
    });
    expect(disabled.status, disabled.stdout + disabled.stderr).toBe(0);
  });

  // Astra round 13 P1: the standalone gate requires NODE_ENV=production on the enabled path, read from the reviewed
  // file alone. Omitting it (the backend boots as development) or setting another value fails by name.
  it("requires NODE_ENV=production in the reviewed --env-file when the improvement runtime is enabled", () => {
    const enabledFile: Record<string, string | undefined> = validEnv({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });
    const control = runGateCli(envFileText(enabledFile), {});
    expect(control.status, control.stdout + control.stderr).toBe(0);

    // The Astra repro: the file omits NODE_ENV and only the reviewer's shell supplies production.
    const shellOnly = runGateCli(envFileText({ ...enabledFile, NODE_ENV: undefined }), { NODE_ENV: "production" });
    expect(shellOnly.status, shellOnly.stdout).toBe(1);
    expect(cliFailureNames(shellOnly.stdout)).toEqual(["NODE_ENV", "NODE_ENV"]);
    expect(shellOnly.stdout).toContain("NODE_ENV is set only in the reviewer's shell");
    expect(shellOnly.stdout).toContain("Set NODE_ENV=production");

    // Omitted everywhere: the backend defaults to development.
    const omitted = runGateCli(envFileText({ ...enabledFile, NODE_ENV: undefined }), {});
    expect(omitted.status, omitted.stdout).toBe(1);
    expect(cliFailureNames(omitted.stdout)).toEqual(["NODE_ENV"]);

    // The Astra repro: the file explicitly sets a non-production NODE_ENV, even with production in the shell.
    for (const nodeEnv of ["staging", "development", "test", ""]) {
      for (const shellEnv of [{}, { NODE_ENV: "production" }]) {
        const outcome = runGateCli(envFileText({ ...enabledFile, NODE_ENV: nodeEnv }), shellEnv);
        expect(outcome.status, nodeEnv + outcome.stdout).toBe(1);
        expect(cliFailureNames(outcome.stdout), nodeEnv).toEqual(["NODE_ENV"]);
      }
    }

    // The disabled path is unchanged: the standalone gate does not check NODE_ENV there.
    const disabled = runGateCli(envFileText({ ...validEnv(), NODE_ENV: "staging" }), {});
    expect(disabled.status, disabled.stdout + disabled.stderr).toBe(0);
  });

  it("requires NODE_ENV=production for the enabled improvement runtime without --env-file", async () => {
    for (const nodeEnv of [undefined, "", "staging", "development"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: "true",
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        NODE_ENV: nodeEnv
      });
      expect(result.ok, String(nodeEnv)).toBe(false);
      expect(failureNames(result), String(nodeEnv)).toEqual(["NODE_ENV"]);
    }
    expect((await run({ NODE_ENV: undefined })).ok).toBe(true);
  });

  // Astra round 18 P1: on Windows a shell-only lowercase "pgoptions" is PGOPTIONS to pg, so the enabled --env-file
  // review must report it by name (never its value) although the gate itself never reads PGOPTIONS.
  it("reports a shell-only lowercase pgoptions under Windows env-name semantics on the enabled --env-file path", async () => {
    const { main } = await loadGate();
    const startupOptions = "-c role=ccm_sync_prod_rehearsal";
    const fileText = envFileText(
      validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret })
    );

    const control = runCliInProcess(main, caseInsensitiveEnv({}), { fileText, platform: "win32" });
    expect(control.status, control.stdout).toBe(0);

    const windows = runCliInProcess(main, caseInsensitiveEnv({ pgoptions: startupOptions }), { fileText, platform: "win32" });
    expect(windows.status, windows.stdout).toBe(1);
    expect(reportFailureNames(windows.stdout)).toEqual(["pgoptions"]);
    expect(windows.stdout).toContain("pgoptions is set only in the reviewer's shell");
    expect(windows.stdout).toContain("the shell's pgoptions is PGOPTIONS");
    expect(windows.stdout).not.toContain(startupOptions);
    expect(windows.stdout).not.toContain(syntheticImprovementHashSecret);

    // A shell-only lowercase improvement variable is named the same way.
    const lowercaseSecret = runCliInProcess(
      main,
      caseInsensitiveEnv({ improvement_hash_secret: syntheticImprovementHashSecret }),
      {
        fileText: envFileText(validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true" })),
        platform: "win32"
      }
    );
    expect(reportFailureNames(lowercaseSecret.stdout)).toEqual(["improvement_hash_secret", "IMPROVEMENT_HASH_SECRET"]);
    expect(lowercaseSecret.stdout).not.toContain(syntheticImprovementHashSecret);

    // A file entry spelled in another case covers the shell variable on Windows (file overrides shell).
    const coveredByFile = runCliInProcess(main, caseInsensitiveEnv({ PGOPTIONS: startupOptions }), {
      fileText: envFileText(validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret }), [
        "pgoptions="
      ]),
      platform: "win32"
    });
    expect(coveredByFile.status, coveredByFile.stdout).toBe(0);

    // pg on POSIX reads only the exact PGOPTIONS name, so a lowercase shell entry stays inert there.
    const posix = runCliInProcess(main, { pgoptions: startupOptions }, { fileText, platform: "linux" });
    expect(posix.status, posix.stdout).toBe(0);
  });

  // The disabled path's documented "file overrides shell" merge follows the same Windows name rule.
  it("merges a lowercase shell variable under Windows env-name semantics on the disabled --env-file path", async () => {
    const { main } = await loadGate();
    const fileText = envFileText(validEnv({ RUN_MIGRATIONS_ON_START: undefined }));

    const windows = runCliInProcess(main, caseInsensitiveEnv({ run_migrations_on_start: "true" }), { fileText, platform: "win32" });
    expect(windows.status, windows.stdout).toBe(1);
    expect(reportFailureNames(windows.stdout)).toEqual(["RUN_MIGRATIONS_ON_START"]);

    const posix = runCliInProcess(main, { run_migrations_on_start: "true" }, { fileText, platform: "linux" });
    expect(posix.status, posix.stdout).toBe(0);
  });

  // Astra round 18 P2: the standalone CLI checks the process environment in place, so on Windows (case-insensitive
  // process.env) a valid secret stored as "improvement_hash_secret" is honored, as config.ts would read it.
  it("checks the CLI process environment in place so a case-insensitive lowercase improvement_hash_secret is honored", async () => {
    const { main } = await loadGate();
    const lowercaseSecret = {
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: undefined,
      improvement_hash_secret: syntheticImprovementHashSecret
    };
    expect(caseInsensitiveEnv(validEnv(lowercaseSecret)).IMPROVEMENT_HASH_SECRET).toBe(syntheticImprovementHashSecret);

    const accepted = runCliInProcess(main, caseInsensitiveEnv(validEnv(lowercaseSecret)));
    expect(accepted.status, accepted.stdout).toBe(0);
    expect(accepted.stdout).toContain("Status: PASS");
    expect(accepted.stdout).not.toContain(syntheticImprovementHashSecret);

    // Control: a plain-object copy (what spreading process.env produces) loses the lookup and fails by name only.
    const copied = runCliInProcess(main, { ...caseInsensitiveEnv(validEnv(lowercaseSecret)) });
    expect(copied.status, copied.stdout).toBe(1);
    expect(reportFailureNames(copied.stdout)).toEqual(["IMPROVEMENT_HASH_SECRET"]);
    expect(copied.stdout).not.toContain(syntheticImprovementHashSecret);
  });

  // Astra round 11 P1: the gate parses --env-file with the backend's own dotenv, so an unquoted inline comment does
  // not count toward IMPROVEMENT_HASH_SECRET's length, while a quoted secret keeps its literal "#".
  it("parses --env-file with the backend's dotenv semantics for inline comments and quoted '#'", async () => {
    const { loadEnvFile } = await loadGate();
    const dotenv = createRequire(import.meta.url)("dotenv") as { parse: (source: string) => Record<string, string> };
    const shortSecret = "s5ynt";
    const hashQuotedSecret = "synthetic#improvement#hash#secret-0001";
    const commentLine = `IMPROVEMENT_HASH_SECRET=${shortSecret} # synthetic comment that is long enough to pass the old length check`;
    const quotedLine = `IMPROVEMENT_HASH_SECRET="${hashQuotedSecret}"`;

    const directory = mkdtempSync(join(tmpdir(), "ccm-phi-gate-dotenv-"));
    try {
      for (const line of [commentLine, quotedLine, "A=abc#def", "export B='x#y' # comment"]) {
        const envFile = join(directory, "target.env");
        writeFileSync(envFile, `${line}\n`);
        expect(loadEnvFile(envFile), line).toEqual(dotenv.parse(`${line}\n`));
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }

    const enabledFile = validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true" });
    const inlineComment = runGateCli(envFileText(enabledFile, [commentLine]), {});
    expect(inlineComment.status, inlineComment.stdout).toBe(1);
    expect(cliFailureNames(inlineComment.stdout)).toEqual(["IMPROVEMENT_HASH_SECRET"]);
    expect(inlineComment.stdout + inlineComment.stderr).not.toContain(shortSecret);

    const quoted = runGateCli(envFileText(enabledFile, [quotedLine]), {});
    expect(quoted.status, quoted.stdout + quoted.stderr).toBe(0);
    expect(quoted.stdout + quoted.stderr).not.toContain(hashQuotedSecret);
  });

  // Astra round 19 P1: dotenv.parse keeps an embedded NUL while the backend's dotenv.populate truncates the value at
  // that byte, so a secret measured as 36 characters by the gate would be 3 characters in config.ts. The shared
  // loader rejects NUL in any value, naming only the variable.
  // Astra round 20 P2: only NUL is rejected. Other control characters (U+0001, U+007F, U+0085, ...) survive into
  // process.env intact and config.ts accepts them, so the loader must accept them too.
  it("rejects an --env-file value containing NUL, naming only the variable, and accepts other control characters", async () => {
    const { loadEnvFile } = await loadGate();
    const beforeNul = "q7z";
    const afterNul = "synthetic-after-nul-value-000032";
    expect(afterNul).toHaveLength(32);
    const enabledFile = validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: undefined });

    // Positive control: the same file with the bytes after the NUL as the secret passes, and a quoted multiline or
    // tab-containing value is still accepted (process.env carries those intact).
    const control = runGateCli(envFileText({ ...enabledFile, IMPROVEMENT_HASH_SECRET: afterNul }, ['SYNTHETIC_NOTE="line one\nline\ttwo"']), {});
    expect(control.status, control.stdout + control.stderr).toBe(0);

    // The Astra repro: three characters, a NUL byte, then 32 more.
    const nulSecret = runGateCli(envFileText({ ...enabledFile, IMPROVEMENT_HASH_SECRET: `${beforeNul}\u0000${afterNul}` }), {});
    expect(nulSecret.status, nulSecret.stdout + nulSecret.stderr).toBe(1);
    expect(nulSecret.stdout).not.toContain("Status: PASS");
    expect(nulSecret.stderr).toContain("FAIL: The --env-file value of IMPROVEMENT_HASH_SECRET contains a NUL character.");
    for (const fragment of [beforeNul, afterNul, "\u0000"]) {
      expect(nulSecret.stdout + nulSecret.stderr).not.toContain(fragment);
    }

    // A backend-valid secret holding U+0001, U+007F, and U+0085 (trimmed length 34) passes the enabled gate.
    const controlSecret = `${afterNul.slice(0, 16)}\u0001\u007f${afterNul.slice(16)}\u0085`;
    expect(controlSecret.trim()).toHaveLength(35);
    const controlSecretRun = runGateCli(envFileText({ ...enabledFile, IMPROVEMENT_HASH_SECRET: controlSecret }), {});
    expect(controlSecretRun.status, controlSecretRun.stdout + controlSecretRun.stderr).toBe(0);
    expect(controlSecretRun.stdout).toContain("Status: PASS");
    expect(controlSecretRun.stdout + controlSecretRun.stderr).not.toContain(afterNul.slice(0, 16));

    // Non-NUL control characters in any value, quoted or not, load unchanged.
    const directory = mkdtempSync(join(tmpdir(), "ccm-phi-gate-control-"));
    try {
      const envFile = join(directory, "target.env");
      for (const [line, name, expected] of [
        ["SYNTHETIC_FLAG=a\u0001b", "SYNTHETIC_FLAG", "a\u0001b"],
        ['SYNTHETIC_ESC="x\u001by"', "SYNTHETIC_ESC", "x\u001by"],
        ["SYNTHETIC_DEL='x\u007fy'", "SYNTHETIC_DEL", "x\u007fy"],
        ["SYNTHETIC_C1=x\u0085y", "SYNTHETIC_C1", "x\u0085y"]
      ]) {
        writeFileSync(envFile, `OK_VALUE=fine\n${line}\n`);
        expect(loadEnvFile(envFile), line).toEqual({ OK_VALUE: "fine", [name]: expected });
      }
      // Only the NUL-bearing variables are named; the control-character value C does not make the list.
      writeFileSync(envFile, `A=x\u0000y\nB=fine\nC="p\u0002q"\nD=r\u0000s\n`);
      expect(() => loadEnvFile(envFile)).toThrow("The --env-file value of A, D contains a NUL character.");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("does not print secret values in reports", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    const databaseUrl = ["postgres://user", "super-secret-password", "db.example.invalid/ccm"].join(":").replace(
      "password:db",
      "password@db"
    );
    const jwtLikeToken = ["eyJaaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"].join(".");
    const bearerToken = ["Bearer", "secret-token-value-000000000000000"].join(" ");

    const result = runPhiProductionGate(validEnv({
      PHI_VENDOR_BAA_CONFIRMED: "false",
      DATABASE_URL: databaseUrl,
      SMOKE_OIDC_ACCESS_TOKEN: jwtLikeToken,
      AUTHORIZATION: bearerToken
    }));

    const report = formatReport(result);

    expect(report).not.toContain("super-secret-password");
    expect(report).not.toContain(jwtLikeToken);
    expect(report).not.toContain("secret-token-value-000000000000000");
    expect(report).toContain("PHI_VENDOR_BAA_CONFIRMED");
    expect(report).toContain("No secrets were printed.");
  });
});

const syntheticOwnerDeterminationRecord = "2026-11-24:synthetic owner determination record for tests";

// validEnv on the owner-determination path: the four replaced PHI_* attestations and PHI_VENDOR_BAA_CONFIRMED are
// unset; the CCM_* confirmations and the record are set. Every other variable is the strict fixture's.
function ownerNotPhiEnv(overrides: Record<string, string | undefined> = {}) {
  return validEnv({
    PHI_PRODUCTION_RESOURCE_CONFIRMATION: undefined,
    PHI_OWNER_GO_NO_GO_CONFIRMED: undefined,
    PHI_VENDOR_BAA_CONFIRMED: undefined,
    PHI_BACKUP_RESTORE_CONFIRMED: undefined,
    PHI_LOG_REVIEW_CONFIRMED: undefined,
    CCM_DATA_CLASSIFICATION: "owner_determined_not_phi",
    CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord,
    CCM_PRODUCTION_RESOURCE_CONFIRMED: "true",
    CCM_OWNER_GO_NO_GO_CONFIRMED: "true",
    CCM_BACKUP_RESTORE_CONFIRMED: "true",
    CCM_LOG_REVIEW_CONFIRMED: "true",
    ...overrides
  });
}

const validRecordLine =
  "- Record: CCM_DATA_CLASSIFICATION_RECORD is valid and dated 2026-11-24 (its source text stays in the reviewed env file and is not printed).";
const invalidRecordLine = "- Record: invalid; see failed checks.";

function ownerDeterminationBlock(recordLine = validRecordLine) {
  return [
    "Data classification: owner determination, not a BAA attestation",
    "- CCM_DATA_CLASSIFICATION=owner_determined_not_phi",
    recordLine,
    '- Tina Whatley, Nov 24, 2026, 10:14 AM CT: "CCM isn\'t PHI and doesn\'t need HIPPA workspace."',
    '- Tina Whatley, Nov 24, 2026, 10:40 AM CT, on whether real patient names or identifiers are in production: "not full names and not full ids"',
    "- This records the owner's own determination. It is not a Business Associate Agreement (BAA) and does not claim or imply one. PHI_VENDOR_BAA_CONFIRMED is not required and must be absent or false."
  ].join("\n");
}

const replacedPhiAttestations = [
  "PHI_PRODUCTION_RESOURCE_CONFIRMATION",
  "PHI_OWNER_GO_NO_GO_CONFIRMED",
  "PHI_VENDOR_BAA_CONFIRMED",
  "PHI_BACKUP_RESTORE_CONFIRMED",
  "PHI_LOG_REVIEW_CONFIRMED"
];

describe("PHI production resource gate: owner data-classification option", () => {
  it("leaves the strict PHI path unchanged when CCM_DATA_CLASSIFICATION is unset", async () => {
    const { formatReport } = await loadGate();
    const passing = await run();
    expect(passing.dataClassification).toEqual({ mode: "strict_phi", recordValid: false });
    // The strict report includes the pause status and omits the owner-determination block.
    const fixture = validEnv();
    const host = (name: keyof typeof fixture) => new URL(fixture[name] as string).hostname;
    expect(formatReport(passing)).toBe(
      [
        "PHI Production Resource Gate",
        "Status: PASS",
        "",
        "Verified:",
        `- backend service: ${fixture.PHI_BACKEND_SERVICE_NAME}`,
        `- web service: ${fixture.PHI_WEB_SERVICE_NAME}`,
        `- database: ${fixture.PHI_DATABASE_NAME}`,
        `- backend host: ${host("PHI_BACKEND_ORIGIN")}`,
        `- web host: ${host("PHI_WEB_ORIGIN")}`,
        `- API host: ${host("PHI_API_ORIGIN")}`,
        `- CORS host: ${host("PHI_CORS_ORIGIN")}`,
        `- Entra callback host: ${host("PHI_ENTRA_REDIRECT_URI")}`,
        "",
        "WRITES_PAUSED is off.",
        "No secrets were printed.",
        ""
      ].join("\n")
    );

    for (const option of [undefined]) {
      for (const baa of [undefined, "false"]) {
        const result = await run({ CCM_DATA_CLASSIFICATION: option, PHI_VENDOR_BAA_CONFIRMED: baa });
        expect(result.ok, `${JSON.stringify(option)} ${baa}`).toBe(false);
        expect(failureNames(result)).toEqual(["PHI_VENDOR_BAA_CONFIRMED"]);
        expect(result.failures[0].action).toBe("Confirm Render, Microsoft/Entra, logs, backups, and any processors are covered.");
        const report = formatReport(result);
        expect(report).not.toContain("Data classification");
        expect(report).toContain("Status: FAIL\n\nSafe values inspected:");
      }
    }
  });

  it("passes the owner-determination path without any BAA attestation and prints the determination block", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    // Only absent (undefined) or an explicit false passes; "" and blank values fail (see the next-but-one test).
    for (const baa of [undefined, "false", "FALSE", "0", "no", "off"]) {
      const result = runPhiProductionGate(ownerNotPhiEnv({ PHI_VENDOR_BAA_CONFIRMED: baa }));
      expect(result.ok, `${baa} ${JSON.stringify(result.failures)}`).toBe(true);
      expect(result.failures).toEqual([]);
      expect(result.dataClassification).toEqual({ mode: "owner_determined_not_phi", recordValid: true });

      const report = formatReport(result);
      expect(report).toContain(`Status: PASS\n\n${ownerDeterminationBlock()}\n\nVerified:\n`);
      expect(report).not.toContain(syntheticOwnerDeterminationRecord.slice("2026-11-24:".length));
      expect(report.match(/Data classification/g)).toHaveLength(1);
      for (const claim of ["BAA confirmed", "BAA attested", "BAA signed", "BAA in place", "is covered by a BAA", "_BAA_CONFIRMED=true", "=true"]) {
        expect(report, claim).not.toContain(claim);
      }
    }

    // With the improvement runtime enabled it passes too, and setting the ignored PHI_* originals is harmless.
    const enabled = runPhiProductionGate(
      ownerNotPhiEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret })
    );
    expect(enabled.ok, JSON.stringify(enabled.failures)).toBe(true);
    const originalsSet = runPhiProductionGate(
      ownerNotPhiEnv({
        PHI_PRODUCTION_RESOURCE_CONFIRMATION: "true",
        PHI_OWNER_GO_NO_GO_CONFIRMED: "false",
        PHI_BACKUP_RESTORE_CONFIRMED: "maybe",
        PHI_LOG_REVIEW_CONFIRMED: "true"
      })
    );
    expect(originalsSet.ok, JSON.stringify(originalsSet.failures)).toBe(true);

    // The record is valid from the later statement, 2026-11-24T16:40:00Z (10:40 AM CT), not from midnight UTC.
    expect(runPhiProductionGate(ownerNotPhiEnv(), { now: new Date("2026-11-24T16:40:00.000Z") }).ok).toBe(true);
    expect(runPhiProductionGate(ownerNotPhiEnv(), { now: new Date("2099-01-01T00:00:00.000Z") }).ok).toBe(true);
    for (const early of ["2026-11-24T16:39:59.999Z", "2026-11-24T00:00:00.000Z", "2026-11-23T23:59:59.000Z"]) {
      const result = runPhiProductionGate(ownerNotPhiEnv(), { now: new Date(early) });
      expect(result.failures, early).toEqual([
        {
          name: "CCM_DATA_CLASSIFICATION_RECORD",
          action:
            "CCM_DATA_CLASSIFICATION_RECORD must be YYYY-MM-DD:<source> whose date is a real calendar date equal to the recorded owner determination date 2026-11-24, and it is valid only at or after 2026-11-24T16:40:00.000Z (10:40 AM CT, the later owner statement)."
        }
      ]);
      expect(result.dataClassification, early).toEqual({ mode: "owner_determined_not_phi", recordValid: false });
    }
  });

  it("fails a missing or malformed CCM_DATA_CLASSIFICATION_RECORD by name without echoing the value", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    const longSource = "s".repeat(161);
    const cases: Array<[string, string | undefined]> = [
      ["missing", undefined],
      ["empty", ""],
      ["blank", "   "],
      ["no colon", "2026-11-24 synthetic owner determination record"],
      ["no date", ":synthetic owner determination record"],
      ["impossible date", "2026-02-30:synthetic owner determination record"],
      ["impossible month", "2026-13-01:synthetic owner determination record"],
      ["future date", "2099-01-01:synthetic owner determination record"],
      ["wrong date", "2026-11-23:synthetic owner determination record"],
      ["short date", "2026-1-24:synthetic owner determination record"],
      ["too-short source", "2026-11-24:shortsrc9"],
      ["too-long source", `2026-11-24:${longSource}`],
      ["leading space source", "2026-11-24: synthetic owner determination record"],
      ["trailing space source", "2026-11-24:synthetic owner determination record "],
      ["x plus nine spaces", `2026-11-24:x${" ".repeat(9)}`],
      ["padding at the 160 boundary", `2026-11-24:${"s".repeat(159)} `],
      ["BAA mention", "2026-11-24:synthetic owner chat, BAA pending"],
      ["lowercase baa mention", "2026-11-24:synthetic owner chat (baa)"],
      ["business associate mention", "2026-11-24:synthetic Business Associate note"],
      ["HIPAA mention", "2026-11-24:synthetic owner chat about hipaa"],
      ["hyphenated business associate", "2026-11-24:business-associate agreement signed"],
      ["double-spaced Business Associate", "2026-11-24:Business  Associate Agreement signed"],
      ["underscored business associate", "2026-11-24:synthetic business_associate note"],
      ["mixed separators business associate", "2026-11-24:synthetic Business -_ Associate note"],
      ["uppercase HIPAA", "2026-11-24:synthetic owner chat, HIPAA scope"],
      ["dotted B.A.A. acronym", "2026-11-24:B.A.A. signed"],
      ["dotted H.I.P.A.A. acronym", "2026-11-24:H.I.P.A.A. compliant"],
      ["hyphenated b-a-a acronym", "2026-11-24:b-a-a ok synthetic"],
      ["parenthesized B.A.A. acronym", "2026-11-24:Agreement signed (B.A.A.)"],
      ["hyphen-joined H.I.P.A.A. acronym", "2026-11-24:H.I.P.A.A.-compliant"],
      ["parenthesized H.I.P.A.A. acronym", "2026-11-24:synthetic note (H.I.P.A.A.)"],
      ["semicolon after B.A.A. acronym", "2026-11-24:synthetic B.A.A.; signed"],
      ["spaced B A A acronym", "2026-11-24:synthetic B A A note"],
      ["slash-joined Business/Associate", "2026-11-24:synthetic Business/Associate note"],
      ["hyphen-joined b-a-a-confirmed", "2026-11-24:synthetic b-a-a-confirmed note"],
      ["dotted plural B.A.A.s", "2026-11-24:synthetic B.A.A.s on file"],
      ["plural BAAs", "2026-11-24:synthetic BAAs on file"],
      ["possessive BAA's", "2026-11-24:synthetic BAA's scope"],
      ["hyphen-joined HIPAA-covered", "2026-11-24:synthetic HIPAA-covered note"],
      ["at sign", "2026-11-24:synthetic-owner@example.invalid record"],
      ["newline", "2026-11-24:synthetic owner record\nSYNTHETIC_SECOND_LINE=1"],
      ["credentialed URL", ["2026-11-24:postgres", "//u:p@h/db"].join(":")],
      ["surrounding whitespace", " 2026-11-24:synthetic owner determination record"],
      ["tab", "2026-11-24:synthetic owner\tdetermination record"]
    ];
    for (const [label, record] of cases) {
      const result = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: record }));
      expect(result.ok, label).toBe(false);
      expect(new Set(failureNames(result)), label).toEqual(new Set(["CCM_DATA_CLASSIFICATION_RECORD"]));
      expect(result.dataClassification, label).toEqual({ mode: "owner_determined_not_phi", recordValid: false });
      const report = formatReport(result);
      expect(report, label).toContain(`\n${invalidRecordLine}\n`);
      expect(report, label).not.toContain(validRecordLine);
      const source = record?.slice(record.indexOf(":") + 1).trim();
      if (source && source.length >= 5) {
        expect(report, label).not.toContain(source);
        expect(JSON.stringify(result.failures), label).not.toContain(source);
      }
      for (const fragment of ["u:p@h", "@example.invalid", "SYNTHETIC_SECOND_LINE"]) expect(report, label).not.toContain(fragment);
    }

    // A BAA/HIPAA mention gets its own finding (the source is otherwise well formed).
    const baaMention = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24:synthetic owner chat, BAA pending" }));
    expect(baaMention.failures).toEqual([
      {
        name: "CCM_DATA_CLASSIFICATION_RECORD",
        action:
          "CCM_DATA_CLASSIFICATION_RECORD <source> must not mention a BAA, business associate, or HIPAA; it records only where the owner's determination was made."
      }
    ]);
    // Each case and separator variant of "business associate" gets only that finding.
    for (const source of [
      "business-associate agreement signed",
      "Business  Associate Agreement signed",
      "synthetic business_associate note",
      "synthetic Business -_ Associate note"
    ]) {
      const variant = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: `2026-11-24:${source}` }));
      expect(variant.failures, source).toEqual(baaMention.failures);
    }
    // Letters-only check: with every character other than a-z removed (after lowercasing), the source must not contain
    // "baa", "hipaa", or "businessassociate", so spaced, punctuated, joined, plural, and possessive forms all fail.
    for (const source of [
      "B.A.A. signed",
      "H.I.P.A.A. compliant",
      "b-a-a ok synthetic",
      "synthetic note b_a_a",
      "Agreement signed (B.A.A.)",
      "H.I.P.A.A.-compliant",
      "synthetic note (H.I.P.A.A.)",
      "synthetic B.A.A.; signed",
      "synthetic B A A note",
      "synthetic Business/Associate note",
      "synthetic b-a-a-confirmed note",
      "synthetic B.A.A.s on file",
      "synthetic BAAs on file",
      "synthetic BAA's scope",
      "synthetic HIPAA-covered note"
    ]) {
      const variant = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: `2026-11-24:${source}` }));
      expect(variant.failures, source).toEqual(baaMention.failures);
    }
    // Her spelling "HIPPA", an ordinary source, and ordinary words that merely contain the letters are not forbidden.
    for (const source of [
      "synthetic chat, HIPPA workspace",
      "HIPPA workspace",
      "H.I.P.P.A. workspace note",
      "owner chat with Casey 10:14 and 10:40 AM CT",
      "synthetic bazaar notes, abacus ref",
      "bazaar",
      "abacus"
    ].map((source) => (source.length < 10 ? `synthetic ${source}` : source))) {
      const allowed = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: `2026-11-24:${source}` }));
      expect(allowed.ok, `${source}: ${JSON.stringify(allowed.failures)}`).toBe(true);
    }
    // Accepted false positive (fail closed by design): "Baader" contains the letters "baa", so it fails. The source is
    // never printed, so the operator only has to reword the note.
    const falsePositive = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24:owner chat Baader" }));
    expect(falsePositive.ok).toBe(false);
    expect(falsePositive.failures).toEqual(baaMention.failures);

    // Boundary lengths: 10 and 160 source characters pass, and an inner space is fine.
    for (const source of ["s".repeat(10), "s".repeat(160), `x${" ".repeat(8)}y`, `${"s".repeat(80)} ${"s".repeat(79)}`, "Owner chat (synthetic); ref 01/02, item_3 - ok.'"]) {
      expect(runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: `2026-11-24:${source}` })).ok, source).toBe(true);
    }
  });

  it("never prints or returns the CCM_DATA_CLASSIFICATION_RECORD value or its source", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    const secretLikeSource = "synthetic api key sk_test_0000000000";
    const secretLikeRecord = `2026-11-24:${secretLikeSource}`;
    const records = [
      secretLikeRecord,
      syntheticOwnerDeterminationRecord,
      "2026-11-24:synthetic owner chat, BAA pending",
      "2026-11-23:synthetic wrong-date record value",
      "2026-11-24:synthetic trailing space value "
    ];
    for (const record of records) {
      const source = record.slice("2026-11-24:".length).trim();
      const results = [
        runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: record })),
        runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: record }), { now: new Date("2026-11-24T16:39:59.999Z") }),
        runPhiProductionGate(validEnv({ CCM_DATA_CLASSIFICATION_RECORD: record })),
        runPhiProductionGate(validEnv({ CCM_DATA_CLASSIFICATION: "not_phi", CCM_DATA_CLASSIFICATION_RECORD: record }))
      ];
      for (const result of results) {
        expect(Object.keys(result.dataClassification).sort(), record).toEqual(["mode", "recordValid"]);
        for (const text of [JSON.stringify(result), formatReport(result)]) {
          expect(text, record).not.toContain(record);
          expect(text, record).not.toContain(source);
        }
      }
    }
    // The secret-like source is well formed, so it passes, and the report says only that the record is valid.
    const passing = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: secretLikeRecord }));
    expect(passing.ok, JSON.stringify(passing.failures)).toBe(true);
    expect(passing.dataClassification).toEqual({ mode: "owner_determined_not_phi", recordValid: true });
    for (const fragment of ["sk_test", "0000000000", "api key"]) {
      expect(formatReport(passing), fragment).not.toContain(fragment);
      expect(JSON.stringify(passing), fragment).not.toContain(fragment);
    }
    // The CLI output and usage text never contain it either.
    const cli = runGateCli(envFileText(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION_RECORD: secretLikeRecord })), {});
    expect(cli.status, cli.stdout).toBe(0);
    expect(cli.stdout + cli.stderr).not.toContain("sk_test");
    expect(cli.stdout).toContain(validRecordLine);
  });

  // The one place PHI_VENDOR_BAA_CONFIRMED is set to a truthy value together with the option: it must fail. A
  // present-but-empty or blank value is not "absent" and fails the same way.
  it("fails the owner-determination path when PHI_VENDOR_BAA_CONFIRMED is present and anything but false", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    for (const baa of ["true", "1", "yes", "on", "maybe", "", "   "]) {
      const result = runPhiProductionGate(ownerNotPhiEnv({ PHI_VENDOR_BAA_CONFIRMED: baa }));
      expect(result.ok, baa).toBe(false);
      expect(failureNames(result), baa).toEqual(["PHI_VENDOR_BAA_CONFIRMED"]);
      expect(result.failures[0].action).toBe(
        "PHI_VENDOR_BAA_CONFIRMED must be absent or an explicit false value (false, 0, no, or off; false is recommended) with CCM_DATA_CLASSIFICATION=owner_determined_not_phi; an empty or blank value fails. The owner determination is not a BAA attestation and cannot be combined with one."
      );
      expect(formatReport(result)).toContain("Status: FAIL");
    }
    // The same through --env-file: an empty line value (PHI_VENDOR_BAA_CONFIRMED=) is present, so it fails.
    const emptyBaa = runGateCli(envFileText(ownerNotPhiEnv(), ["PHI_VENDOR_BAA_CONFIRMED="]), {});
    expect(emptyBaa.status, emptyBaa.stdout).toBe(1);
    expect(cliFailureNames(emptyBaa.stdout)).toEqual(["PHI_VENDOR_BAA_CONFIRMED"]);
  });

  it("never requires the replaced PHI_* attestations on the option path and requires each CCM_* confirmation", async () => {
    const { runPhiProductionGate } = await loadGate();
    const passing = runPhiProductionGate(ownerNotPhiEnv());
    expect(passing.ok).toBe(true);
    for (const name of replacedPhiAttestations) expect(failureNames(passing)).not.toContain(name);

    for (const [name, action] of [
      [
        "CCM_PRODUCTION_RESOURCE_CONFIRMED",
        "Confirm the CCM production backend, web/static service, database, and env/secrets are the intended production resources, separate from rehearsal and staging."
      ],
      ["CCM_OWNER_GO_NO_GO_CONFIRMED", "Owner go/no-go must be signed for this production switch-on."],
      ["CCM_BACKUP_RESTORE_CONFIRMED", "Confirm the production backup/restore path is approved."],
      ["CCM_LOG_REVIEW_CONFIRMED", "Confirm production logs were reviewed and access/retention ownership is approved."]
    ]) {
      for (const value of [undefined, "", "false", "maybe"]) {
        const result = runPhiProductionGate(ownerNotPhiEnv({ [name]: value }));
        expect(result.ok, `${name}=${value}`).toBe(false);
        expect(result.failures, `${name}=${value}`).toEqual([{ name, action }]);
      }
    }
    // The PHI_* originals never substitute for a missing CCM_* confirmation.
    const original = runPhiProductionGate(
      ownerNotPhiEnv({ CCM_OWNER_GO_NO_GO_CONFIRMED: undefined, PHI_OWNER_GO_NO_GO_CONFIRMED: "true" })
    );
    expect(failureNames(original)).toEqual(["CCM_OWNER_GO_NO_GO_CONFIRMED"]);

    // The rehearsal-contamination and routing confirmations stay required on both paths.
    for (const name of [
      "PHI_DATABASE_CLEAN_START_CONFIRMED",
      "PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS",
      "PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS",
      "PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND"
    ]) {
      expect(failureNames(runPhiProductionGate(ownerNotPhiEnv({ [name]: undefined }))), name).toContain(name);
    }
    // Every other check is identical on the option path (for example resource names, AUTH_MODE, and CaseProof flags).
    expect(failureNames(runPhiProductionGate(ownerNotPhiEnv({ PHI_DATABASE_NAME: "clinic-case-manager-sync-prod-rehearsal-db" })))).toContain(
      "PHI_DATABASE_NAME"
    );
    expect(failureNames(runPhiProductionGate(ownerNotPhiEnv({ AUTH_MODE: "token" })))).toEqual(["AUTH_MODE"]);
    expect(failureNames(runPhiProductionGate(ownerNotPhiEnv({ CASEPROOF_ACCOUNTS_ENABLED: "true" })))).toEqual(["CASEPROOF_ACCOUNTS_ENABLED"]);
    expect(
      failureNames(runPhiProductionGate(ownerNotPhiEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", NODE_ENV: "staging", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret })))
    ).toEqual(["NODE_ENV"]);
  });

  it("fails closed with the strict PHI requirements for any other CCM_DATA_CLASSIFICATION value", async () => {
    const { formatReport, runPhiProductionGate } = await loadGate();
    const action = "CCM_DATA_CLASSIFICATION must be unset (strict PHI path) or exactly owner_determined_not_phi.";
    for (const option of [
      "something_else",
      "Owner_Determined_Not_PHI",
      "owner_determined_not_phi,strict",
      "not_phi",
      "",
      " ",
      "   ",
      " owner_determined_not_phi",
      "owner_determined_not_phi ",
      "  owner_determined_not_phi  ",
      "owner_determined_not_phi\n",
      "\towner_determined_not_phi"
    ]) {
      const strictFixture = runPhiProductionGate(validEnv({ CCM_DATA_CLASSIFICATION: option }));
      expect(strictFixture.failures, JSON.stringify(option)).toEqual([{ name: "CCM_DATA_CLASSIFICATION", action }]);
      expect(strictFixture.dataClassification).toEqual({ mode: "strict_phi", recordValid: false });
      expect(formatReport(strictFixture)).not.toContain("Data classification");

      const optionFixture = runPhiProductionGate(ownerNotPhiEnv({ CCM_DATA_CLASSIFICATION: option }));
      expect(failureNames(optionFixture), JSON.stringify(option)).toEqual([
        "CCM_DATA_CLASSIFICATION",
        "CCM_DATA_CLASSIFICATION_RECORD",
        ...replacedPhiAttestations
      ]);
    }
  });

  it("fails a CCM_DATA_CLASSIFICATION_RECORD that is set without the option", async () => {
    const { runPhiProductionGate } = await loadGate();
    const strayAction =
      "CCM_DATA_CLASSIFICATION_RECORD is set but CCM_DATA_CLASSIFICATION is not owner_determined_not_phi; unset it or set the option.";
    for (const option of [undefined, "", "   ", "something_else", " owner_determined_not_phi"]) {
      for (const record of [syntheticOwnerDeterminationRecord, "", "   "]) {
        const label = `${JSON.stringify(option)} ${JSON.stringify(record)}`;
        const result = runPhiProductionGate(validEnv({ CCM_DATA_CLASSIFICATION: option, CCM_DATA_CLASSIFICATION_RECORD: record }));
        expect(result.ok, label).toBe(false);
        expect(result.failures, label).toContainEqual({ name: "CCM_DATA_CLASSIFICATION_RECORD", action: strayAction });
        expect(failureNames(result), label).toEqual(
          option === undefined ? ["CCM_DATA_CLASSIFICATION_RECORD"] : ["CCM_DATA_CLASSIFICATION", "CCM_DATA_CLASSIFICATION_RECORD"]
        );
      }
    }
  });

  it("applies the option only from the reviewed --env-file on the enabled path", () => {
    const enabledFile: Record<string, string | undefined> = ownerNotPhiEnv({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });
    const control = runGateCli(envFileText(enabledFile), {});
    expect(control.status, control.stdout + control.stderr).toBe(0);
    expect(control.stdout).toContain(`Status: PASS\n\n${ownerDeterminationBlock()}\n\nVerified:\n`);
    expect(control.stdout).not.toContain(syntheticOwnerDeterminationRecord);

    // CCM_DATA_CLASSIFICATION only in the shell: reported by name, and the strict PHI path applies.
    const shellOption = runGateCli(envFileText({ ...enabledFile, CCM_DATA_CLASSIFICATION: undefined }), {
      CCM_DATA_CLASSIFICATION: "owner_determined_not_phi"
    });
    expect(shellOption.status, shellOption.stdout).toBe(1);
    expect(cliFailureNames(shellOption.stdout)).toEqual([
      "CCM_DATA_CLASSIFICATION",
      "CCM_DATA_CLASSIFICATION_RECORD",
      ...replacedPhiAttestations
    ]);
    expect(shellOption.stdout).toContain("CCM_DATA_CLASSIFICATION is set only in the reviewer's shell");
    expect(shellOption.stdout).not.toContain("Data classification");

    // Every option variable (and every other variable) of the passing file fails when only the shell has it.
    for (const [name, value] of Object.entries(enabledFile)) {
      if (value === undefined) continue;
      const outcome = runGateCli(envFileText({ ...enabledFile, [name]: undefined }), { [name]: value });
      expect(outcome.status, name + outcome.stdout).toBe(1);
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
      expect(outcome.stdout, name).toContain(`${name} is set only in the reviewer's shell`);
    }
    // A shell-only record's source (a unique synthetic marker, checked independently of the date) is never printed,
    // on the enabled path (reported by name) or the disabled path (merged and validated).
    const shellRecordMarker = "SYNTHETIC_SHELL_RECORD_MARKER_7Q3Z";
    const markerRecord = `2026-11-24:synthetic owner chat ${shellRecordMarker}`;
    for (const [label, file] of [
      ["enabled", { ...enabledFile, CCM_DATA_CLASSIFICATION_RECORD: undefined }],
      ["disabled", { ...ownerNotPhiEnv(), IMPROVEMENT_SYSTEM_ENABLED: "false", CCM_DATA_CLASSIFICATION_RECORD: undefined }]
    ] as Array<[string, Record<string, string | undefined>]>) {
      const outcome = runGateCli(envFileText(file), { CCM_DATA_CLASSIFICATION_RECORD: markerRecord });
      if (label === "enabled") expect(outcome.status, label + outcome.stdout).toBe(1);
      expect(outcome.stdout, label).not.toContain(shellRecordMarker);
      expect(outcome.stderr, label).not.toContain(shellRecordMarker);
    }
    // A shell-only CCM_* variable is reported even on the strict path, where no check reads it.
    for (const name of [
      "CCM_DATA_CLASSIFICATION_RECORD",
      "CCM_PRODUCTION_RESOURCE_CONFIRMED",
      "CCM_OWNER_GO_NO_GO_CONFIRMED",
      "CCM_BACKUP_RESTORE_CONFIRMED",
      "CCM_LOG_REVIEW_CONFIRMED"
    ]) {
      const strictFile = envFileText(validEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret }));
      const outcome = runGateCli(strictFile, { [name]: "true" });
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
      expect(outcome.status, name).toBe(1);
    }
  });

  it("reports any unrecognized shell-only CCM_* name on the enabled --env-file path", async () => {
    const { evaluateEnvFileTarget, isImprovementReviewedTargetVariable, runPhiProductionGate } = await loadGate();
    const unrecognized = ["CCM_LOG_REVIEW_CONFIRM", "CCM_SYNTHETIC_UNKNOWN_SETTING"];
    for (const name of unrecognized) expect(isImprovementReviewedTargetVariable(name), name).toBe(true);
    // Not a CCM_ prefix: an unrelated shell variable stays unreported unless a check reads it.
    expect(isImprovementReviewedTargetVariable("XCCM_LOG_REVIEW_CONFIRMED")).toBe(false);

    const enabled = { IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    for (const [label, fileEnv] of [
      ["strict path", validEnv(enabled)],
      ["owner path", ownerNotPhiEnv(enabled)]
    ] as Array<[string, Record<string, string | undefined>]>) {
      const fileOnly = Object.fromEntries(Object.entries(fileEnv).filter(([, value]) => value !== undefined)) as Record<string, string>;
      expect(runGateCli(envFileText(fileEnv), {}).status, label).toBe(0);
      for (const name of unrecognized) {
        // Evaluator: no check reads the name, yet it is reported first and the env fails.
        const evaluated = evaluateEnvFileTarget({ [name]: "true" }, fileOnly, (env: Record<string, string | undefined>) => runPhiProductionGate(env));
        expect(evaluated.ok, `${label} ${name}`).toBe(false);
        expect(failureNames(evaluated), `${label} ${name}`).toEqual([name]);
        // CLI.
        const outcome = runGateCli(envFileText(fileEnv), { [name]: "true" });
        expect(outcome.status, `${label} ${name}`).toBe(1);
        expect(cliFailureNames(outcome.stdout), `${label} ${name}`).toEqual([name]);
        expect(outcome.stdout, `${label} ${name}`).toContain(`${name} is set only in the reviewer's shell`);
      }
    }
    // With an explicit IMPROVEMENT_SYSTEM_ENABLED=false the documented merge applies and an unread name is ignored.
    expect(runGateCli(envFileText(ownerNotPhiEnv()), { CCM_LOG_REVIEW_CONFIRM: "true" }).status).toBe(0);
  });

  it("escapes control and non-ASCII characters in shell-only variable names before reporting them", async () => {
    const { escapeEnvNameForReport, evaluateEnvFileTarget, formatReport, runPhiProductionGate } = await loadGate();
    expect(escapeEnvNameForReport("CCM_X\nStatus: PASS")).toBe("CCM_X\\nStatus: PASS");
    expect(escapeEnvNameForReport("CCM_\r\t\u0007\u00e9\\Y")).toBe("CCM_\\r\\t\\u0007\\u00E9\\\\Y");
    expect(escapeEnvNameForReport("CCM_PLAIN_NAME")).toBe("CCM_PLAIN_NAME");

    const forgedKey = "CCM_X\nStatus: PASS";
    const fileEnv = Object.fromEntries(
      Object.entries(ownerNotPhiEnv({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret })).filter(
        ([, value]) => value !== undefined
      )
    ) as Record<string, string>;
    for (const platform of ["linux", "win32"]) {
      const evaluated = evaluateEnvFileTarget({ [forgedKey]: "true" }, fileEnv, (env: Record<string, string | undefined>) => runPhiProductionGate(env), {
        platform
      });
      expect(evaluated.ok, platform).toBe(false);
      // Matching used the raw key (CCM_ prefix); the reported name is the escaped form.
      expect(failureNames(evaluated), platform).toEqual(["CCM_X\\nStatus: PASS"]);
      const report = formatReport(evaluated);
      const lines = report.split("\n");
      expect(lines.filter((line) => /^status: pass/i.test(line)), platform).toEqual([]);
      expect(lines.filter((line) => line.startsWith("Status: ")), platform).toEqual(["Status: FAIL"]);
      expect(report, platform).toContain("CCM_X\\nStatus: PASS is set only in the reviewer's shell");
      expect(report, platform).not.toContain(forgedKey);
    }
  });
});

it.each([
  [" ON ", " TrUe ", "on", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["1", "1", "on", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["FaLsE", "0", "off", []],
  [undefined, undefined, "off", []],
  ["fictional-invalid-value", "fictional-invalid-value", "invalid", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["false", "", "invalid", ["WRITES_PAUSED"]]
] as const)("checks production support drill %j and write pause %j", async (drill, pause, status, failedFlags) => {
  const { formatReport, runPhiProductionGate } = await loadGate();
  const result = runPhiProductionGate(validEnv({ SUPPORT_FAILURE_DRILL_ENABLED: drill, WRITES_PAUSED: pause }));
  expect(result.failures.map(({ name }) => name)).toEqual(failedFlags);
  expect(result.ok).toBe(failedFlags.length === 0);
  expect(formatReport(result)).toContain("WRITES_PAUSED is " + status + ".");
  expect(formatReport(result)).not.toContain("fictional-invalid-value");
});
