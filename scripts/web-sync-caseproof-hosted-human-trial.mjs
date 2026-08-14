import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  caseProofHostedAdmissionReceiptFailures,
  caseProofHostedPreattestedMissionFailures
} from "./caseproof-hosted-admission-receipt.mjs";
import { caseProofHostedProcessIsolationFailures } from "./caseproof-hosted-process-isolation.mjs";
import { loadApprovedCaseProofTargets } from "./caseproof-hosted-synthetic-target.mjs";
import { acquireLocalHumanTrialLock } from "./web-sync-caseproof-local-human-trial.mjs";
import { buildSyntheticStagingSmokePlan } from "./web-sync-caseproof-synthetic-staging-smoke.mjs";
import { runProcess } from "./web-sync-caseproof-synthetic-staging.mjs";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const currentFile = fileURLToPath(import.meta.url);
const HOSTED_HUMAN_TRIAL_APPROVAL_ENV =
  "CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED";
const HOSTED_HUMAN_TRIAL_DISPLAY_APPROVAL_ENV =
  "CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED";
const HOSTED_HUMAN_TRIAL_RUNTIME_ENV = "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED";
const HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT_ENV =
  "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT";
const HOSTED_HUMAN_TRIAL_SESSION_NONCE_ENV = "CASEPROOF_HOSTED_TRIAL_SESSION_NONCE";
const HOSTED_HUMAN_TRIAL_PARENT_PID_ENV = "CASEPROOF_HOSTED_TRIAL_PARENT_PID";
const HOSTED_HUMAN_TRIAL_NONCE_PATTERN = /^[a-f0-9]{64}$/u;
const HOSTED_HUMAN_TRIAL_LOCK_PATH = resolve(
  tmpdir(),
  "ccm-caseproof-hosted-human-trial.lock"
);
const HOSTED_HUMAN_TRIAL_LOCK_PORT = 47_892;
const HOSTED_HUMAN_TRIAL_MINIMUM_WINDOW_MS = 15 * 60 * 1000;
const HOSTED_HUMAN_TRIAL_MAXIMUM_WINDOW_MS = 2 * 60 * 60 * 1000;
const TCP_X11_DISPLAY_PATTERN = /^127\.0\.0\.1:\d{1,5}(?:\.\d+)?$/u;

export const HOSTED_HUMAN_TRIAL_BROWSER_RUNNER = resolve(
  repoRoot,
  "web/scripts/caseproof-hosted-human-trial.mjs"
);
export const HOSTED_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE = resolve(
  repoRoot,
  "web/node_modules/playwright/package.json"
);
export const HOSTED_HUMAN_TRIAL_TIMEOUT_MS = 75 * 60 * 1000;
export const HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE = 125;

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
  "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256",
  "CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256",
  "CASEPROOF_HOSTED_OIDC_ISSUER",
  "CASEPROOF_HOSTED_OIDC_AUDIENCE",
  "CASEPROOF_HOSTED_OIDC_JWKS_URL",
  "CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY",
  "CASEPROOF_HOSTED_OIDC_CLIENT_ID",
  "CASEPROOF_HOSTED_OIDC_REDIRECT_URI",
  "CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE",
  "CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256"
]);
const SAFE_CHILD_ENV_KEYS = Object.freeze([
  "APPDATA",
  "DISPLAY",
  "HOME",
  "LANG",
  "LC_ALL",
  "LOCALAPPDATA",
  "NODE_ENV",
  "PATH",
  "PLAYWRIGHT_BROWSERS_PATH",
  "PROGRAMDATA",
  "SystemRoot",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USERPROFILE",
  "WINDIR",
  "XAUTHORITY",
  "XDG_CACHE_HOME",
  "XDG_RUNTIME_DIR",
  "CASEPROOF_SYNTHETIC_STAGING_PROFILE",
  "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED",
  "CASEPROOF_SYNTHETIC_STAGING_LABEL",
  "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
  "SMOKE_WEB_URL",
  "SMOKE_BACKEND_URL",
  "SMOKE_OIDC_ISSUER",
  "SMOKE_OIDC_CLIENT_ID",
  "SMOKE_OIDC_AUDIENCE"
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function fixedFailure(name) {
  return { name };
}

function copyAllowlistedEnv(inputEnv, keys) {
  const output = {};
  for (const key of keys) {
    if (typeof inputEnv[key] === "string" && inputEnv[key] !== "") {
      output[key] = inputEnv[key];
    }
  }
  return output;
}

function targetConsistencyFailures(env) {
  const failures = [];
  const webOrigin = trim(env.CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN).replace(/\/$/u, "");
  const backendOrigin = trim(env.CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN).replace(/\/$/u, "");
  if (webOrigin !== trim(env.SMOKE_WEB_URL).replace(/\/$/u, "")) {
    failures.push("HOSTED_HUMAN_TRIAL_WEB_ORIGIN_AGREEMENT");
  }
  if (backendOrigin !== trim(env.SMOKE_BACKEND_URL).replace(/\/$/u, "")) {
    failures.push("HOSTED_HUMAN_TRIAL_BACKEND_ORIGIN_AGREEMENT");
  }
  return failures;
}

export async function buildHostedHumanTrialLauncherPlan(
  argv = [],
  inputEnv = process.env,
  options = {}
) {
  const mode = argv.length === 0 ? "--run" : argv[0];
  const failures = [];
  if (argv.length > 1 || mode !== "--run") {
    failures.push("HOSTED_HUMAN_TRIAL_MODE");
  }
  failures.push(...caseProofHostedProcessIsolationFailures(inputEnv, options));
  if (!trueValue(inputEnv[HOSTED_HUMAN_TRIAL_APPROVAL_ENV])) {
    failures.push(HOSTED_HUMAN_TRIAL_APPROVAL_ENV);
  }
  if (!trueValue(inputEnv[HOSTED_HUMAN_TRIAL_DISPLAY_APPROVAL_ENV])) {
    failures.push(HOSTED_HUMAN_TRIAL_DISPLAY_APPROVAL_ENV);
  }
  if (!trueValue(inputEnv[HOSTED_HUMAN_TRIAL_RUNTIME_ENV])) {
    failures.push(HOSTED_HUMAN_TRIAL_RUNTIME_ENV);
  }
  if (trim(inputEnv.GITHUB_RUN_ATTEMPT) !== "1") {
    failures.push("HOSTED_HUMAN_TRIAL_FRESH_RUN");
  }
  const nowMs = options.nowMs ?? Date.now();
  const windowExpiresAtValue = trim(inputEnv[HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT_ENV]);
  const windowExpiresAt = Date.parse(windowExpiresAtValue);
  if (
    !windowExpiresAtValue ||
    !Number.isFinite(windowExpiresAt) ||
    new Date(windowExpiresAt).toISOString() !== windowExpiresAtValue ||
    windowExpiresAt < nowMs + HOSTED_HUMAN_TRIAL_MINIMUM_WINDOW_MS ||
    windowExpiresAt > nowMs + HOSTED_HUMAN_TRIAL_MAXIMUM_WINDOW_MS
  ) {
    failures.push(HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT_ENV);
  }
  if ((options.platform ?? process.platform) !== "linux") {
    failures.push("HOSTED_HUMAN_TRIAL_PLATFORM");
  }
  if (
    mode === "--run" &&
    !TCP_X11_DISPLAY_PATTERN.test(trim(inputEnv.DISPLAY))
  ) {
    failures.push("HOSTED_HUMAN_TRIAL_INTERACTIVE_DISPLAY");
  }
  const nodeMajor = Number.parseInt(
    String(options.nodeVersion ?? process.versions.node).split(".")[0] ?? "",
    10
  );
  if (!Number.isSafeInteger(nodeMajor) || nodeMajor < 20) {
    failures.push("HOSTED_HUMAN_TRIAL_NODE_RUNTIME");
  }
  const pathExists = options.pathExists ?? existsSync;
  if (!pathExists(HOSTED_HUMAN_TRIAL_BROWSER_RUNNER)) {
    failures.push("HOSTED_HUMAN_TRIAL_BROWSER_RUNNER");
  }
  if (!pathExists(HOSTED_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE)) {
    failures.push("HOSTED_HUMAN_TRIAL_PLAYWRIGHT_DEPENDENCY");
  }
  if (failures.length) {
    return { ok: false, failures: [...new Set(failures)].sort(), mode, checks: [] };
  }

  const attestation = options.verifyWorkflowAttestation
    ? await options.verifyWorkflowAttestation(inputEnv, {
        expectedJob: "hosted-acceptance"
      })
    : { ok: caseProofHostedPreattestedMissionFailures(inputEnv).length === 0 };
  if (!attestation?.ok) {
    failures.push("CASEPROOF_HOSTED_WORKFLOW_ATTESTATION");
  }
  failures.push(
    ...caseProofHostedAdmissionReceiptFailures(inputEnv, {
      expectedJob: "hosted-acceptance",
      rawSecretKeys: RAW_ADMISSION_SECRET_ENV_KEYS
    })
  );
  failures.push(...targetConsistencyFailures(inputEnv));

  let approvedTargets;
  try {
    approvedTargets = await (options.loadApprovedTargets ?? loadApprovedCaseProofTargets)();
  } catch {
    approvedTargets = { contractVersion: 0, targets: [] };
  }
  const smokePlan = buildSyntheticStagingSmokePlan(inputEnv, approvedTargets);
  failures.push(...smokePlan.failures.map((failure) => failure.name));

  return {
    ok: failures.length === 0,
    failures: [...new Set(failures)].sort(),
    mode,
    browserCommand: {
      executable: process.execPath,
      args: [HOSTED_HUMAN_TRIAL_BROWSER_RUNNER, mode]
    },
    checks: [
      "separately approved hosted human-trial mission",
      "strict two-hour maximum token-issuance window",
      "main-only protected workflow attestation and admission receipt",
      "exact approved hosted synthetic target",
      "isolated X11-only fixed-egress runner display",
      "headed participant browser at unsubmitted manual-code join",
      "fixed observer attestation required after durable evaluation receipt",
      "Linux subreaper cage owns every browser descendant before API cleanup",
      "no delivery, public link, PHI, production, exchange, upload, or AI behavior",
      "independent human completion remains separately observed evidence"
    ]
  };
}

export function buildHostedHumanTrialChildEnv(inputEnv, sessionNonce) {
  if (!HOSTED_HUMAN_TRIAL_NONCE_PATTERN.test(sessionNonce)) {
    throw new Error("Invalid hosted human-trial session nonce.");
  }
  return {
    ...copyAllowlistedEnv(inputEnv, SAFE_CHILD_ENV_KEYS),
    [HOSTED_HUMAN_TRIAL_SESSION_NONCE_ENV]: sessionNonce,
    [HOSTED_HUMAN_TRIAL_PARENT_PID_ENV]: String(process.pid)
  };
}

export function formatHostedHumanTrialLauncherPlan(plan) {
  const lines = [
    "CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL",
    `DECISION=${plan.ok ? "READY" : "BLOCKED"}`,
    "PROFILE=HOSTED_SYNTHETIC",
    "PARTICIPANT_START=MANUAL_CODE_PREFILLED_NOT_SUBMITTED",
    "OBSERVER_ATTESTATION=FIXED_CHOICE_REQUIRED",
    "INDEPENDENT_HUMAN_COMPLETION=NOT_INFERRED"
  ];
  if (!plan.ok) lines.push(`REASONS=${plan.failures.join(",")}`);
  else lines.push(...plan.checks.map((check) => `CHECK=${check}`));
  return `${lines.join("\n")}\n`;
}

export async function main(
  argv = process.argv.slice(2),
  inputEnv = process.env,
  run = runProcess,
  writeOutput = (value) => process.stdout.write(value),
  dependencies = {}
) {
  const plan = await buildHostedHumanTrialLauncherPlan(argv, inputEnv, dependencies);
  writeOutput(formatHostedHumanTrialLauncherPlan(plan));
  if (!plan.ok) return 2;

  const acquireLock = dependencies.acquireLock ?? (() =>
    acquireLocalHumanTrialLock(HOSTED_HUMAN_TRIAL_LOCK_PATH, {
      lockPort: HOSTED_HUMAN_TRIAL_LOCK_PORT
    }));
  const sessionLock = await acquireLock();
  if (!sessionLock.ok || !HOSTED_HUMAN_TRIAL_NONCE_PATTERN.test(sessionLock.nonce)) {
    writeOutput("DECISION=BLOCKED\nREASONS=HOSTED_HUMAN_TRIAL_SESSION_LOCK\n");
    return 3;
  }

  const signalTarget = dependencies.signalTarget ?? process;
  const runController = new AbortController();
  let interruptedCode;
  const removeSignalHandlers = () => {
    signalTarget.removeListener("SIGINT", onSigint);
    signalTarget.removeListener("SIGTERM", onSigterm);
  };
  const interrupt = (code) => {
    if (interruptedCode !== undefined) return;
    interruptedCode = code;
    removeSignalHandlers();
    runController.abort(code);
  };
  const onSigint = () => interrupt(130);
  const onSigterm = () => interrupt(143);
  signalTarget.once("SIGINT", onSigint);
  signalTarget.once("SIGTERM", onSigterm);

  try {
    const childEnv = buildHostedHumanTrialChildEnv(inputEnv, sessionLock.nonce);
    const runOptions = {
      env: childEnv,
      signal: runController.signal,
      suppressStderr: true,
      timeoutMs: HOSTED_HUMAN_TRIAL_TIMEOUT_MS,
      verifyProcessTreeOnExit: true
    };
    let browserCode;
    try {
      browserCode = await run(
        plan.browserCommand.executable,
        plan.browserCommand.args,
        runOptions
      );
    } catch {
      browserCode = 1;
    }
    if (browserCode === 0) {
      return 0;
    }
    if (browserCode === HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE) {
      writeOutput(
        "DECISION=BLOCKED\nREASONS=HOSTED_HUMAN_TRIAL_PROCESS_TREE_UNVERIFIED\n"
      );
      return HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE;
    }
    return interruptedCode ?? browserCode;
  } catch {
    writeOutput("DECISION=FAIL\nREASONS=HOSTED_HUMAN_TRIAL_LAUNCHER_FAILURE\n");
    return interruptedCode ?? 1;
  } finally {
    removeSignalHandlers();
    await sessionLock.release();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stderr.write(
        "CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL\nDECISION=BLOCKED\nREASONS=HOSTED_HUMAN_TRIAL_STARTUP\n"
      );
      process.exitCode = 2;
    }
  );
}
