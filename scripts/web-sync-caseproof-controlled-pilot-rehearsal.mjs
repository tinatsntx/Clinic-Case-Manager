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
const MONITOR_CHECKS = Object.freeze([
  "web_root",
  "backend_health",
  "authenticated_viewer",
  "runtime_posture",
  "invalid_token_rejection"
]);
const REQUIRED_KILL_SCENARIOS = Object.freeze([
  Object.freeze({
    check: "web_root_kill",
    monitorCheck: "web_root",
    reason: "web_unavailable",
    recovery: "restore_web"
  }),
  Object.freeze({
    check: "backend_health_kill",
    monitorCheck: "backend_health",
    reason: "backend_unhealthy",
    recovery: "restore_backend"
  }),
  Object.freeze({
    check: "viewer_auth_kill",
    monitorCheck: "authenticated_viewer",
    reason: "authentication_failed",
    recovery: "restore_auth"
  }),
  Object.freeze({
    check: "runtime_posture_kill",
    monitorCheck: "runtime_posture",
    reason: "runtime_posture_drift",
    recovery: "restore_safe_posture"
  }),
  Object.freeze({
    check: "invalid_credential_rejection_kill",
    monitorCheck: "invalid_token_rejection",
    reason: "invalid_token_accepted",
    recovery: "restore_token_rejection"
  })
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

function operatorResponse(scenario) {
  return Object.freeze({
    killReason: scenario.reason,
    entryPosture: "hold",
    evidenceBoundary: "metadata_only",
    recovery: scenario.recovery,
    resumePosture: "separate_authority_required"
  });
}

function hasExactMonitorChecks(result, failedCheck = null) {
  if (!Array.isArray(result?.checks) || result.checks.length !== MONITOR_CHECKS.length) return false;
  return MONITOR_CHECKS.every((name, index) => {
    const expectedStatus =
      name === failedCheck
        ? "FAIL"
        : failedCheck === "authenticated_viewer" && name === "runtime_posture"
          ? "SKIP"
          : "PASS";
    return result.checks[index]?.name === name && result.checks[index]?.status === expectedStatus;
  });
}

function faultFetch(baseFetch, scenario) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    if (scenario === "web_root_kill" && url.pathname === "/" && url.port === "5174") {
      return new Response("unavailable", { status: 503, headers: { "Content-Type": "text/plain" } });
    }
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
    if (
      scenario === "invalid_credential_rejection_kill" &&
      url.pathname === "/v1/me" &&
      requestAuthorization(init) === INVALID_MONITOR_AUTHORIZATION
    ) {
      return jsonResponse({ authMode: "oidc", role: "viewer" });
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
  const operatorResponses = [];

  if (!plan.ok) {
    return Object.freeze({
      ok: false,
      decision: "BLOCKED",
      checks: Object.freeze(checks),
      operatorResponses: Object.freeze(operatorResponses),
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
      operatorResponses: Object.freeze(operatorResponses),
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
      result.killReasons[0] !== scenario.reason ||
      !hasExactMonitorChecks(result, scenario.monitorCheck)
    ) {
      return Object.freeze({
        ok: false,
        decision: "BLOCKED",
        checks: Object.freeze(checks),
        operatorResponses: Object.freeze(operatorResponses),
        failure: `${scenario.check}_failed`,
        externalGates: EXTERNAL_GATES
      });
    }
    checks.push(scenario.check);
    operatorResponses.push(operatorResponse(scenario));
  }

  const healthy = await monitorRunner(plan.monitorPlan, baseFetch);
  if (
    !healthy.ok ||
    healthy.decision !== "CONTINUE" ||
    healthy.killReasons.length !== 0 ||
    !hasExactMonitorChecks(healthy)
  ) {
    return Object.freeze({
      ok: false,
      decision: "BLOCKED",
      checks: Object.freeze(checks),
      operatorResponses: Object.freeze(operatorResponses),
      failure: "healthy_runtime_restore_failed",
      externalGates: EXTERNAL_GATES
    });
  }
  checks.push("healthy_runtime_restore");

  return Object.freeze({
    ok:
      PASS_CHECKS.every((check) => checks.includes(check)) &&
      operatorResponses.length === REQUIRED_KILL_SCENARIOS.length,
    decision: "BLOCKED",
    checks: Object.freeze(checks),
    operatorResponses: Object.freeze(operatorResponses),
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
    ...result.operatorResponses.map(
      (response) =>
        `- operator response ${response.killReason}: ${response.entryPosture} | ${response.evidenceBoundary} | ${response.recovery} | ${response.resumePosture}`
    ),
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
