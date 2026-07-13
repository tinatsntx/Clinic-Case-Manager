import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCaseProofMonitorPlan,
  runCaseProofMonitorPlan
} from "./web-sync-caseproof-runtime-monitor.mjs";
import {
  runSyntheticMigrationUpgradeRehearsal,
  validateSyntheticMigrationUpgradeEnv
} from "./web-sync-caseproof-synthetic-migration-upgrade.mjs";

const CURRENT_FILE = fileURLToPath(import.meta.url);
const INVALID_MONITOR_AUTHORIZATION = `Bearer ${["invalid", "caseproof", "monitor", "token"].join("-")}`;
const REQUIRED_KILL_SCENARIOS = Object.freeze([
  Object.freeze({ check: "backend_health_kill", reason: "backend_unhealthy" }),
  Object.freeze({ check: "viewer_auth_kill", reason: "authentication_failed" }),
  Object.freeze({ check: "runtime_posture_kill", reason: "runtime_posture_drift" })
]);
const PASS_CHECKS = Object.freeze([
  "pre_caseproof_baseline",
  "caseproof_upgrade",
  "handoff_rehearsal_schema_catalog",
  "idempotent_replay",
  "failed_migration_rollback",
  "rehearsal_cleanup",
  ...REQUIRED_KILL_SCENARIOS.map((scenario) => scenario.check),
  "healthy_runtime_restore"
]);
const EXTERNAL_GATES = Object.freeze([
  "hosted_synthetic_staging",
  "named_support_ownership",
  "production_phi_owner_approval"
]);

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function requestAuthorization(init = {}) {
  return new Headers(init.headers).get("Authorization");
}

function faultFetch(baseFetch, scenario) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    if (scenario === "backend_health_kill" && url.pathname === "/health") {
      return jsonResponse({ ok: false }, 503);
    }
    if (
      scenario === "viewer_auth_kill" &&
      url.pathname === "/v1/me" &&
      requestAuthorization(init) &&
      requestAuthorization(init) !== INVALID_MONITOR_AUTHORIZATION
    ) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    if (scenario === "runtime_posture_kill" && url.pathname === "/v1/internal/caseproof/runtime-posture") {
      return jsonResponse({
        contractVersion: 1,
        environment: "synthetic_staging",
        dataBoundary: "synthetic_only",
        auth: { mode: "oidc", mfa: "verified" },
        gates: {
          accountsEnabled: true,
          labDirectoryEnabled: false,
          externalExchangeEnabled: false,
          syntheticTrialWorkspaceEnabled: true,
          syntheticCaseSummariesEnabled: true,
          syntheticTrialReviewProgressEnabled: true,
          syntheticTrialHandoffRehearsalEnabled: true,
          productionEnabled: false
        },
        actions: {
          workspaceResetAvailable: true,
          sendingAvailable: true,
          uploadsAvailable: false,
          aiAvailable: false
        }
      });
    }
    return baseFetch(input, init);
  };
}

export function buildControlledPilotRehearsalPlan(inputEnv = process.env) {
  const migrationValidation = validateSyntheticMigrationUpgradeEnv(inputEnv);
  const monitorPlan = buildCaseProofMonitorPlan(inputEnv, "exact_local");
  return Object.freeze({
    ok: migrationValidation.ok && monitorPlan.ok,
    checks: PASS_CHECKS,
    externalGates: EXTERNAL_GATES,
    migrationValidation,
    monitorPlan
  });
}

export async function runControlledPilotRehearsal(options = {}) {
  const baseEnv = options.baseEnv ?? process.env;
  const baseFetch = options.fetchImpl ?? globalThis.fetch;
  const migrationRunner = options.migrationRunner ?? runSyntheticMigrationUpgradeRehearsal;
  const monitorRunner = options.monitorRunner ?? runCaseProofMonitorPlan;
  const plan = buildControlledPilotRehearsalPlan(baseEnv);
  const checks = [];

  if (!plan.ok) {
    return Object.freeze({
      ok: false,
      decision: "BLOCKED",
      checks: Object.freeze(checks),
      failure: "target_validation_failed",
      externalGates: EXTERNAL_GATES
    });
  }

  const migration = await migrationRunner();
  if (!migration.ok) {
    return Object.freeze({
      ok: false,
      decision: "BLOCKED",
      checks: Object.freeze([...migration.checks]),
      failure: migration.failure ?? "migration_rehearsal_failed",
      externalGates: EXTERNAL_GATES
    });
  }
  checks.push(...migration.checks);

  for (const scenario of REQUIRED_KILL_SCENARIOS) {
    const result = await monitorRunner(plan.monitorPlan, faultFetch(baseFetch, scenario.check));
    if (
      result.ok ||
      result.decision !== "KILL" ||
      result.killReasons.length !== 1 ||
      result.killReasons[0] !== scenario.reason
    ) {
      return Object.freeze({
        ok: false,
        decision: "BLOCKED",
        checks: Object.freeze(checks),
        failure: `${scenario.check}_failed`,
        externalGates: EXTERNAL_GATES
      });
    }
    checks.push(scenario.check);
  }

  const healthy = await monitorRunner(plan.monitorPlan, baseFetch);
  if (!healthy.ok || healthy.decision !== "CONTINUE" || healthy.killReasons.length !== 0) {
    return Object.freeze({
      ok: false,
      decision: "BLOCKED",
      checks: Object.freeze(checks),
      failure: "healthy_runtime_restore_failed",
      externalGates: EXTERNAL_GATES
    });
  }
  checks.push("healthy_runtime_restore");

  return Object.freeze({
    ok: PASS_CHECKS.every((check) => checks.includes(check)),
    decision: "BLOCKED",
    checks: Object.freeze(checks),
    failure: null,
    externalGates: EXTERNAL_GATES
  });
}

export function formatControlledPilotRehearsalResult(result) {
  const lines = [
    result.ok
      ? "PASS: CaseProof controlled-pilot synthetic rehearsal passed."
      : "FAIL: CaseProof controlled-pilot synthetic rehearsal failed.",
    ...PASS_CHECKS.map((check) => `- ${check}: ${result.checks.includes(check) ? "PASS" : "FAIL"}`),
    `- pilot decision: ${result.decision}`,
    ...result.externalGates.map((gate) => `- remaining external gate: ${gate}`)
  ];
  if (result.failure) lines.push(`- failure: ${result.failure}`);
  return `${lines.join("\n")}\n`;
}

export async function main(argv = process.argv.slice(2), baseEnv = process.env) {
  if (argv.length !== 0) {
    process.stderr.write("Usage: node scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs\n");
    return 2;
  }
  const result = await runControlledPilotRehearsal({ baseEnv });
  process.stdout.write(formatControlledPilotRehearsalResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(CURRENT_FILE)) {
  main().then((code) => {
    process.exitCode = code;
  }).catch(() => {
    process.stderr.write("FAIL: CaseProof controlled-pilot synthetic rehearsal could not start.\n");
    process.exitCode = 2;
  });
}
