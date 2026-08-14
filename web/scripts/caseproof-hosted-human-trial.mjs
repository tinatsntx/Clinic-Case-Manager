import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import {
  buildPinnedChromiumHostResolverRules,
  loadApprovedCaseProofTargets
} from "../../scripts/caseproof-hosted-synthetic-target.mjs";
import { loadHostedOidcTokenBundle } from "../../scripts/caseproof-hosted-oidc-token-bundle.mjs";
import {
  buildCaseProofBrowserSmokePlan,
  installHostedOidcBrowserSession
} from "./caseproof-synthetic-staging-browser-smoke.mjs";
import {
  assertHostedTrialActorSeparation,
  buildObservedTrialAttestationHtml,
  collectObservedTrialAttestation,
  prepareParticipantHandoffWithActorGuard,
  runObserverAssistedHumanTrialBrowser
} from "./caseproof-local-human-trial.mjs";

export {
  assertHostedTrialActorSeparation,
  buildObservedTrialAttestationHtml,
  collectObservedTrialAttestation,
  prepareParticipantHandoffWithActorGuard
};

const currentFile = fileURLToPath(import.meta.url);
const HOSTED_HUMAN_TRIAL_LOCK_PATH = resolve(
  tmpdir(),
  "ccm-caseproof-hosted-human-trial.lock"
);
const HOSTED_HUMAN_TRIAL_SESSION_NONCE_ENV = "CASEPROOF_HOSTED_TRIAL_SESSION_NONCE";
const HOSTED_HUMAN_TRIAL_PARENT_PID_ENV = "CASEPROOF_HOSTED_TRIAL_PARENT_PID";
const HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT_ENV =
  "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT";
const HOSTED_HUMAN_TRIAL_NONCE_PATTERN = /^[a-f0-9]{64}$/u;
const PROHIBITED_DEBUG_ENV_KEYS = Object.freeze([
  "DEBUG",
  "DEBUG_COLORS",
  "DEBUG_FD",
  "DEBUG_FILE",
  "NODE_DEBUG",
  "NODE_OPTIONS",
  "PWDEBUG"
]);

export const HOSTED_HUMAN_TRIAL_CONTRACT = Object.freeze({
  contractVersion: 2,
  sessionMode: "observer_assisted_hosted_synthetic_trial",
  dataBoundary: "synthetic_only",
  participantStart: "manual_code_prefilled_not_submitted",
  guidanceSource: "visible_in_app_only",
  runnerPosture: "approved_fixed_egress_interactive_workstation",
  externalDelivery: "none",
  observerAttestation: "fixed_choice_required_after_evaluation_receipt",
  independentHumanCompletion: false
});

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function fixedFailure(name) {
  return { name };
}

export function hasValidHostedHumanTrialParent(
  inputEnv = process.env,
  actualParentPid = process.ppid,
  readLock = readFileSync
) {
  const nonce = trim(inputEnv[HOSTED_HUMAN_TRIAL_SESSION_NONCE_ENV]);
  const parentPid = Number.parseInt(
    trim(inputEnv[HOSTED_HUMAN_TRIAL_PARENT_PID_ENV]),
    10
  );
  if (
    !HOSTED_HUMAN_TRIAL_NONCE_PATTERN.test(nonce) ||
    !Number.isSafeInteger(parentPid) ||
    parentPid <= 0 ||
    parentPid !== actualParentPid
  ) {
    return false;
  }
  try {
    const record = JSON.parse(readLock(HOSTED_HUMAN_TRIAL_LOCK_PATH, "utf8"));
    return (
      record?.version === 1 &&
      record?.pid === parentPid &&
      record?.nonce === nonce &&
      Object.keys(record).sort().join(",") === "nonce,pid,version"
    );
  } catch {
    return false;
  }
}

export function buildHostedHumanTrialBrowserPlan(
  inputEnv = process.env,
  argv = ["--run"],
  approvedTargets = { contractVersion: 1, targets: [] },
  verifyParent = hasValidHostedHumanTrialParent
) {
  const mode = argv.length === 0 ? "--run" : argv[0];
  const smokePlan = buildCaseProofBrowserSmokePlan(inputEnv, approvedTargets);
  const failures = smokePlan.failures.map((failure) => fixedFailure(failure.name));
  if (argv.length > 1 || mode !== "--run") {
    failures.push(fixedFailure("HOSTED_HUMAN_TRIAL_MODE"));
  }
  if (smokePlan.mode !== "hosted_synthetic") {
    failures.push(fixedFailure("HOSTED_HUMAN_TRIAL_APPROVED_TARGET_ONLY"));
  }
  if (PROHIBITED_DEBUG_ENV_KEYS.some((key) => trim(inputEnv[key]))) {
    failures.push(fixedFailure("HOSTED_HUMAN_TRIAL_DEBUG_OUTPUT"));
  }
  if (!verifyParent(inputEnv)) {
    failures.push(fixedFailure("HOSTED_HUMAN_TRIAL_PARENT_ATTESTATION"));
  }
  const hostedTrialWindowExpiresAt = trim(
    inputEnv[HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT_ENV]
  );
  const hostedTrialWindowExpiresAtMs = Date.parse(hostedTrialWindowExpiresAt);
  if (
    !Number.isFinite(hostedTrialWindowExpiresAtMs) ||
    new Date(hostedTrialWindowExpiresAtMs).toISOString() !== hostedTrialWindowExpiresAt
  ) {
    failures.push(fixedFailure("HOSTED_HUMAN_TRIAL_WINDOW_BINDING"));
  }
  return {
    ok: failures.length === 0,
    failures,
    mode,
    headless: false,
    webOrigin: smokePlan.webUrl?.origin,
    backendOrigin: smokePlan.backendUrl?.origin,
    allowedOrigins: smokePlan.allowedOrigins,
    hostedTargetPlan: smokePlan,
    hostedTrialWindowExpiresAt,
    checks: [
      "approved hosted synthetic target and pinned public DNS",
      "workflow-bound parent session attestation",
      "interactive fixed-egress trial workstation",
      "owner workspace and fixed review gate completed through visible UI",
      "fresh distinct synthetic participant OIDC/MFA session",
      "synthetic session lifetime exceeds the evaluator window",
      "manual claim code prefilled without submission, delivery, URL, storage, or log exposure",
      "participant retains control of the visible invite-to-readout journey",
      "fixed observer attestation follows the durable evaluation receipt",
      "bounded hosted cleanup remains separately required",
      "independent human completion remains not proven by automation"
    ]
  };
}

function safeResult(ok, status, checks, failures = []) {
  return { ok, status, checks: [...checks], failures: [...failures] };
}

export async function runHostedHumanTrialBrowser(
  inputEnv = process.env,
  argv = ["--run"],
  browserType = chromium,
  options = {}
) {
  let approvedTargets = options.approvedTargets;
  if (!approvedTargets) {
    try {
      approvedTargets = await (options.loadApprovedTargets ?? loadApprovedCaseProofTargets)();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildHostedHumanTrialBrowserPlan(
    inputEnv,
    argv,
    approvedTargets,
    options.verifyParent
  );
  if (!plan.ok) {
    return safeResult(false, "blocked", [], plan.failures.map((failure) => failure.name));
  }

  const hostedTokenBundle = options.hostedTokenBundle ?? loadHostedOidcTokenBundle(inputEnv);
  const windowExpiresAtMs = Date.parse(plan.hostedTrialWindowExpiresAt);
  if (
    !hostedTokenBundle.ok ||
    !Number.isFinite(windowExpiresAtMs) ||
    hostedTokenBundle.expiresAtMs < windowExpiresAtMs
  ) {
    return safeResult(false, "blocked", [], ["HOSTED_HUMAN_TRIAL_OIDC_HANDOFF_WINDOW"]);
  }

  try {
    const resolverRules = await buildPinnedChromiumHostResolverRules(
      plan.hostedTargetPlan,
      options.resolver ?? {}
    );
    const browserArgs = [
      "--no-proxy-server",
      "--ozone-platform=x11",
      `--host-resolver-rules=${resolverRules}`
    ];
    const runObserver =
      options.runObserverAssistedHumanTrialBrowser ??
      runObserverAssistedHumanTrialBrowser;
    return runObserver(plan, browserType, {
      failurePrefix: "hosted",
      ownerLaunchOptions: { headless: true, args: browserArgs },
      participantLaunchOptions: { headless: plan.headless, args: browserArgs },
      preserveCompletedWorkspace: true,
      deferOwnerCleanup: true,
      requireObservedTrialAttestation: true,
      requireDistinctAuthenticatedActors: true,
      authenticatePage: (page, role, identityRole) =>
        installHostedOidcBrowserSession(page, {
          bundle: hostedTokenBundle,
          webOrigin: plan.webOrigin,
          backendOrigin: plan.backendOrigin,
          role,
          identityRole
        })
    });
  } catch {
    return safeResult(false, "blocked", [], ["HOSTED_HUMAN_TRIAL_DNS_PINNING"]);
  }
}

export function formatHostedHumanTrialBrowserResult(result) {
  const headline = result.ok
    ? "PASS: CaseProof observer-assisted hosted synthetic trial reached its readout."
    : "FAIL: CaseProof observer-assisted hosted synthetic trial did not complete.";
  return `${[
    headline,
    ...result.checks.map((check) => `- ${check}`),
    ...result.failures.map((failure) => `- ${failure}`)
  ].join("\n")}\n`;
}

export async function main(argv = process.argv.slice(2), inputEnv = process.env) {
  const result = await runHostedHumanTrialBrowser(inputEnv, argv);
  process.stdout.write(formatHostedHumanTrialBrowserResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  });
}
