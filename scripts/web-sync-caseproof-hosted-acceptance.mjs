import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_HOSTED_ADMISSION_RECEIPT_ENV,
  caseProofHostedAdmissionReceiptFailures,
  verifyCaseProofHostedWorkflowAttestation
} from "./caseproof-hosted-admission-receipt.mjs";
import { loadApprovedCaseProofTargets } from "./caseproof-hosted-synthetic-target.mjs";
import { buildCaseProofMonitorPlan } from "./web-sync-caseproof-runtime-monitor.mjs";
import { buildSyntheticStagingSmokePlan } from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ACCEPTANCE_APPROVAL_ENV = "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED";
const SYSTEM_ENV_KEYS = Object.freeze([
  "APPDATA",
  "CI",
  "GITHUB_ACTIONS",
  "GITHUB_EVENT_NAME",
  "GITHUB_JOB",
  "GITHUB_REF",
  "GITHUB_SHA",
  "HOME",
  "LANG",
  "LC_ALL",
  "LOCALAPPDATA",
  "PATH",
  "PLAYWRIGHT_BROWSERS_PATH",
  "PROGRAMDATA",
  "SystemRoot",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USERPROFILE",
  "WINDIR",
  "XDG_CACHE_HOME"
]);

const RAW_ADMISSION_SECRET_ENV_KEYS = Object.freeze([
  "CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID",
  "CASEPROOF_HOSTED_PROVIDER_PROJECT_ID",
  "CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID",
  "CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID",
  "CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID",
  "CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID",
  "CASEPROOF_HOSTED_BLUEPRINT_SHA256",
  "CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256",
  "CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL",
  "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256"
]);
const ATTESTATION_ENV_KEYS = Object.freeze([
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
  "ACTIONS_ID_TOKEN_REQUEST_URL",
  "GITHUB_REPOSITORY",
  "GITHUB_RUN_ATTEMPT",
  "GITHUB_RUN_ID"
]);

const MONITOR_ENV_KEYS = Object.freeze([
  ...ATTESTATION_ENV_KEYS,
  ACCEPTANCE_APPROVAL_ENV,
  CASEPROOF_HOSTED_ADMISSION_RECEIPT_ENV,
  "CASEPROOF_MONITOR_MODE",
  "CASEPROOF_MONITOR_ENVIRONMENT_LABEL",
  "CASEPROOF_MONITOR_WEB_URL",
  "CASEPROOF_MONITOR_BACKEND_URL",
  "CASEPROOF_MONITOR_HOSTED_APPROVED",
  "CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP"
]);

const SMOKE_ENV_KEYS = Object.freeze([
  "NODE_ENV",
  "CASEPROOF_SYNTHETIC_STAGING_PROFILE",
  "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED",
  "CASEPROOF_SYNTHETIC_STAGING_LABEL",
  "SMOKE_WEB_URL",
  "SMOKE_BACKEND_URL",
  "SMOKE_OIDC_ISSUER",
  "SMOKE_OIDC_CLIENT_ID",
  "SMOKE_OIDC_AUDIENCE"
]);
const CLEANUP_ENV_KEYS = Object.freeze([
  ...SMOKE_ENV_KEYS,
  ...ATTESTATION_ENV_KEYS,
  ACCEPTANCE_APPROVAL_ENV,
  CASEPROOF_HOSTED_ADMISSION_RECEIPT_ENV
]);

export const CASEPROOF_HOSTED_ACCEPTANCE_STEPS = Object.freeze([
  Object.freeze({
    id: "ADMISSION_PREFLIGHT",
    script: "scripts/caseproof-hosted-admission-preflight.mjs",
    args: Object.freeze(["--require-admitted"]),
    envKeys: Object.freeze([]),
    phase: "validated_gate",
    timeoutMs: 120_000
  }),
  Object.freeze({
    id: "PRE_RUNTIME_MONITOR",
    script: "scripts/web-sync-caseproof-runtime-monitor.mjs",
    args: Object.freeze([]),
    envKeys: MONITOR_ENV_KEYS,
    phase: "gate",
    timeoutMs: 180_000
  }),
  Object.freeze({
    id: "API_SMOKE",
    script: "scripts/web-sync-caseproof-synthetic-staging-smoke.mjs",
    args: Object.freeze([]),
    envKeys: SMOKE_ENV_KEYS,
    phase: "journey",
    timeoutMs: 720_000
  }),
  Object.freeze({
    id: "BROWSER_SMOKE",
    script: "web/scripts/caseproof-synthetic-staging-browser-smoke.mjs",
    args: Object.freeze([]),
    envKeys: SMOKE_ENV_KEYS,
    phase: "journey",
    timeoutMs: 1_200_000
  }),
  Object.freeze({
    id: "FINAL_CLEANUP",
    script: "scripts/web-sync-caseproof-hosted-cleanup.mjs",
    args: Object.freeze([]),
    envKeys: CLEANUP_ENV_KEYS,
    phase: "finalizer",
    timeoutMs: 600_000
  }),
  Object.freeze({
    id: "POST_RUNTIME_MONITOR",
    script: "scripts/web-sync-caseproof-runtime-monitor.mjs",
    args: Object.freeze([]),
    envKeys: MONITOR_ENV_KEYS,
    phase: "finalizer",
    timeoutMs: 180_000
  })
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function pickEnv(inputEnv, keys) {
  const output = {};
  for (const key of [...SYSTEM_ENV_KEYS, ...keys]) {
    if (typeof inputEnv[key] === "string" && inputEnv[key] !== "") output[key] = inputEnv[key];
  }
  return output;
}

function consistencyFailures(env) {
  const failures = [];
  const label = trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL);
  const webOrigin = trim(env.CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN).replace(/\/$/u, "");
  const backendOrigin = trim(env.CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN).replace(/\/$/u, "");

  if (trim(env.CASEPROOF_SYNTHETIC_STAGING_PROFILE).toLowerCase() !== "hosted_synthetic") {
    failures.push("CASEPROOF_SYNTHETIC_STAGING_PROFILE");
  }
  if (trim(env.CASEPROOF_MONITOR_MODE).toLowerCase() !== "hosted_synthetic") {
    failures.push("CASEPROOF_MONITOR_MODE");
  }
  if (label !== trim(env.CASEPROOF_MONITOR_ENVIRONMENT_LABEL)) {
    failures.push("CASEPROOF_HOSTED_ACCEPTANCE_LABEL_AGREEMENT");
  }
  if (webOrigin !== trim(env.SMOKE_WEB_URL).replace(/\/$/u, "") ||
      webOrigin !== trim(env.CASEPROOF_MONITOR_WEB_URL).replace(/\/$/u, "")) {
    failures.push("CASEPROOF_HOSTED_ACCEPTANCE_WEB_ORIGIN_AGREEMENT");
  }
  if (backendOrigin !== trim(env.SMOKE_BACKEND_URL).replace(/\/$/u, "") ||
      backendOrigin !== trim(env.CASEPROOF_MONITOR_BACKEND_URL).replace(/\/$/u, "")) {
    failures.push("CASEPROOF_HOSTED_ACCEPTANCE_BACKEND_ORIGIN_AGREEMENT");
  }
  return failures;
}

export function buildHostedAcceptanceStepEnv(step, inputEnv = process.env) {
  return pickEnv(inputEnv, step.envKeys);
}

export async function buildHostedAcceptancePlan(inputEnv = process.env, options = {}) {
  const env = { ...inputEnv };
  if (!trueValue(env[ACCEPTANCE_APPROVAL_ENV])) {
    return {
      ok: false,
      failures: [ACCEPTANCE_APPROVAL_ENV],
      steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS
    };
  }
  if ((options.platform ?? process.platform) !== "linux") {
    return {
      ok: false,
      failures: ["CASEPROOF_HOSTED_ACCEPTANCE_PLATFORM"],
      steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS
    };
  }
  const verifyWorkflowAttestation =
    options.verifyWorkflowAttestation ?? verifyCaseProofHostedWorkflowAttestation;
  const attestation = await verifyWorkflowAttestation(env);
  if (!attestation?.ok) {
    return {
      ok: false,
      failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"],
      steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS
    };
  }

  let approvedTargets;
  try {
    const loadTargets = options.loadApprovedTargets ?? loadApprovedCaseProofTargets;
    approvedTargets = await loadTargets();
  } catch {
    approvedTargets = { contractVersion: 0, targets: [] };
  }

  const failures = [...consistencyFailures(env)];
  failures.push(...caseProofHostedAdmissionReceiptFailures(env, {
    rawSecretKeys: RAW_ADMISSION_SECRET_ENV_KEYS
  }));

  const smokePlan = buildSyntheticStagingSmokePlan(pickEnv(env, SMOKE_ENV_KEYS), approvedTargets);
  failures.push(...smokePlan.failures.map((failure) => failure.name));

  const monitorPlan = buildCaseProofMonitorPlan(
    pickEnv(env, MONITOR_ENV_KEYS),
    "hosted_synthetic",
    approvedTargets
  );
  failures.push(...monitorPlan.failures.map((failure) => failure.name));

  return {
    ok: failures.length === 0,
    failures: uniqueSorted(failures),
    steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS
  };
}

export function formatHostedAcceptancePlan(plan) {
  const lines = [
    "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE",
    "PROFILE=HOSTED_SYNTHETIC",
    `DECISION=${plan.ok ? "READY" : "BLOCKED"}`,
    `STAGES=${plan.steps.map((step) => step.id).join(",")}`
  ];
  if (!plan.ok) lines.push(`REASONS=${uniqueSorted(plan.failures).join(",")}`);
  return `${lines.join("\n")}\n`;
}

export function formatHostedAcceptanceResult(result) {
  const lines = [
    "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE",
    `DECISION=${result.ok ? "PASS" : result.blocked ? "BLOCKED" : "FAIL"}`,
    `COMPLETED=${result.completed.length ? result.completed.join(",") : "NONE"}`
  ];
  if (result.failedStages?.length) {
    lines.push(`FAILED_STAGES=${result.failedStages.map((failure) => failure.id).join(",")}`);
    lines.push(
      `FAILURE_KINDS=${result.failedStages
        .map((failure) => `${failure.id}:${failure.code === 2 ? "BLOCKED" : "FAILED"}`)
        .join(",")}`
    );
  }
  if (result.failures?.length) lines.push(`REASONS=${uniqueSorted(result.failures).join(",")}`);
  return `${lines.join("\n")}\n`;
}

export function executeHostedAcceptanceStep(step, inputEnv = process.env, options = {}) {
  const spawnImpl = options.spawnImpl ?? spawn;
  const cwd = options.cwd ?? repoRoot;
  const scriptPath = resolve(cwd, step.script);
  return new Promise((resolveStep) => {
    let settled = false;
    let terminating = false;
    let escalationTimer;
    let reapTimer;
    let child;
    const platform = options.platform ?? process.platform;
    const killProcess = options.killProcess ?? process.kill;
    const linuxGroup = () =>
      platform === "linux" && Number.isInteger(child?.pid) && child.pid > 0;
    const groupStillRunning = () => {
      if (!linuxGroup()) return false;
      try {
        killProcess(-child.pid, 0);
        return true;
      } catch (error) {
        return error?.code !== "ESRCH";
      }
    };
    const signalChild = (signal) => {
      if (linuxGroup()) killProcess(-child.pid, signal);
      else child.kill(signal);
    };
    const removeSignalHandlers = () => {
      process.removeListener("SIGINT", onParentSignal);
      process.removeListener("SIGTERM", onParentSignal);
    };
    try {
      child = spawnImpl(process.execPath, [scriptPath, ...step.args], {
        cwd,
        detached: platform === "linux",
        env: buildHostedAcceptanceStepEnv(step, inputEnv),
        shell: false,
        stdio: "ignore",
        windowsHide: true
      });
    } catch {
      resolveStep(2);
      return;
    }
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(escalationTimer);
      clearTimeout(reapTimer);
      removeSignalHandlers();
      resolveStep(code);
    };
    const waitForGroupExit = () => {
      if (!groupStillRunning()) {
        finish(2);
        return;
      }
      reapTimer = setTimeout(waitForGroupExit, options.reapPollMs ?? 50);
    };
    const forceStop = () => {
      try {
        signalChild("SIGKILL");
      } catch {
        finish(2);
        return;
      }
      waitForGroupExit();
    };
    function onParentSignal() {
      if (settled || terminating) return;
      terminating = true;
      forceStop();
    }
    process.once("SIGINT", onParentSignal);
    process.once("SIGTERM", onParentSignal);
    const timer = setTimeout(() => {
      terminating = true;
      try {
        signalChild("SIGTERM");
      } catch {
        finish(2);
        return;
      }
      escalationTimer = setTimeout(forceStop, options.terminateGraceMs ?? 5_000);
    }, step.timeoutMs);
    child.once("error", () => {
      if (groupStillRunning()) {
        if (!terminating) {
          terminating = true;
          forceStop();
        }
        return;
      }
      finish(2);
    });
    child.once("exit", (code, signal) => {
      if (groupStillRunning()) {
        if (!terminating) {
          terminating = true;
          forceStop();
        }
        return;
      }
      if (terminating || signal) {
        finish(2);
      }
      else if (code === 0) finish(0);
      else if (code === 2) finish(2);
      else finish(1);
    });
  });
}

export async function runHostedAcceptancePlan(plan, inputEnv = process.env, options = {}) {
  if (!plan.ok) {
    return {
      ok: false,
      blocked: true,
      completed: [],
      failedStages: [{ id: "PLAN", code: 2 }],
      failures: plan.failures
    };
  }

  const completed = [];
  const failedStages = [];
  const executeStep = options.executeStep ?? executeHostedAcceptanceStep;
  const onStage = options.onStage ?? (() => undefined);
  const validatedGates = plan.steps.filter((step) => step.phase === "validated_gate");
  const gates = plan.steps.filter((step) => step.phase === "gate");
  const journeys = plan.steps.filter((step) => step.phase === "journey");
  const finalizers = plan.steps.filter((step) => step.phase === "finalizer");

  const runStep = async (step) => {
    onStage(`${step.id}=START`);
    const code = await executeStep(step, inputEnv, options);
    if (code !== 0) {
      failedStages.push({ id: step.id, code });
      onStage(`${step.id}=${code === 2 ? "BLOCKED" : "FAIL"}`);
      return false;
    }
    completed.push(step.id);
    onStage(`${step.id}=PASS`);
    return true;
  };

  for (const step of validatedGates) {
    onStage(`${step.id}=START`);
    completed.push(step.id);
    onStage(`${step.id}=PASS`);
  }

  for (const step of gates) {
    if (!(await runStep(step))) {
      return {
        ok: false,
        blocked: failedStages[0].code === 2,
        completed,
        failedStages,
        failures: []
      };
    }
  }

  for (const step of journeys) {
    if (!(await runStep(step))) break;
  }
  for (const step of finalizers) {
    await runStep(step);
  }
  return {
    ok: failedStages.length === 0,
    blocked: failedStages.some((failure) => failure.code === 2),
    completed,
    failedStages,
    failures: []
  };
}

function parseMode(argv) {
  if (argv.length !== 1) return undefined;
  if (argv[0] === "--plan-only") return "plan";
  if (argv[0] === "--run") return "run";
  return undefined;
}

export async function main(argv = process.argv.slice(2), inputEnv = process.env, options = {}) {
  const write = options.write ?? ((value) => process.stdout.write(value));
  const mode = parseMode(argv);
  if (!mode) {
    write(formatHostedAcceptanceResult({
      ok: false,
      blocked: true,
      completed: [],
      failedStages: [{ id: "INPUT", code: 2 }],
      failures: ["CASEPROOF_HOSTED_ACCEPTANCE_MODE"]
    }));
    return 2;
  }

  const plan = await buildHostedAcceptancePlan(inputEnv, options);
  if (mode === "plan" || !plan.ok) {
    write(formatHostedAcceptancePlan(plan));
    return plan.ok ? 0 : 2;
  }

  const result = await runHostedAcceptancePlan(plan, inputEnv, {
    ...options,
    onStage: (stage) => write(`STAGE=${stage}\n`)
  });
  write(formatHostedAcceptanceResult(result));
  return result.ok ? 0 : result.blocked ? 2 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  }).catch(() => {
    process.stderr.write(
      "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE\nDECISION=BLOCKED\nCOMPLETED=NONE\nFAILED_STAGES=STARTUP\nFAILURE_KINDS=STARTUP:BLOCKED\n"
    );
    process.exitCode = 2;
  });
}
