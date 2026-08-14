import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  caseProofHostedAdmissionReceiptFailures,
  verifyCaseProofHostedWorkflowAttestation
} from "./caseproof-hosted-admission-receipt.mjs";
import {
  createPinnedCaseProofFetch,
  loadApprovedCaseProofTargets
} from "./caseproof-hosted-synthetic-target.mjs";
import {
  acquireSyntheticOidcToken,
  buildSyntheticStagingSmokePlan
} from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const OBSERVED_TRIAL_MISSION = "observer_assisted_human_trial";
const PARTICIPANT_REPORT_BACK_PATH =
  "/v1/caseproof/synthetic-trial-workspace/participant-report-back";
const ADMISSION_EVIDENCE_URL = new URL(
  "../deploy/caseproof-hosted-admission-evidence.json",
  import.meta.url
);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/u;
const OWNER_HELD_LABEL_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/u;
const MAXIMUM_TRIAL_WINDOW_MS = 2 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const ANSWERED_CHOICES = new Set(["clear", "needs_follow_up"]);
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
const PARTICIPANT_KEYS = Object.freeze([
  "evaluationReceipt",
  "observation",
  "participantStatus",
  "reportBack",
  "stage",
  "workspaceId"
]);
const REPORT_BACK_KEYS = Object.freeze([
  "missingInformationClarity",
  "packetEvidenceClarity",
  "revision",
  "routeOwnerClarity",
  "trialReadoutClarity",
  "workflowClarity",
  "workspaceId"
]);
const RECEIPT_KEYS = Object.freeze([
  "approval",
  "contractVersion",
  "evaluationVersion",
  "humanVerification",
  "phi",
  "production",
  "receiptType",
  "recordedAt",
  "sourceReportBackRevision",
  "staging",
  "status",
  "synthetic",
  "workspaceId"
]);
const OPERATIONS_KEYS = Object.freeze([
  "evidenceOwnerRole",
  "monitorOwnerRole",
  "ownerHeldEvidenceLabel",
  "resumeAuthorityRole",
  "rollbackOwnerRole",
  "supportEvidenceSha256",
  "supportOwnerRole"
]);
const REQUIRED_OPERATIONS = Object.freeze({
  monitorOwnerRole: "synthetic-monitor-owner",
  supportOwnerRole: "synthetic-support-owner",
  rollbackOwnerRole: "synthetic-rollback-owner",
  resumeAuthorityRole: "synthetic-resume-authority",
  evidenceOwnerRole: "synthetic-evidence-owner"
});
const READ_MUTATIONS = Object.freeze(["POST /synthetic-oidc/token"]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function exactKeys(value, keys) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === [...keys].sort().join(",")
  );
}

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonicalValue(value[key])])
  );
}

function digest(value) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalValue(value)), "utf8")
    .digest("hex");
}

function uniqueFailures(failures) {
  return [...new Set(failures)].sort();
}

function answeredReportBack(reportBack, workspaceId) {
  if (!exactKeys(reportBack, REPORT_BACK_KEYS)) return false;
  const choices = [
    reportBack.workflowClarity,
    reportBack.packetEvidenceClarity,
    reportBack.missingInformationClarity,
    reportBack.routeOwnerClarity,
    reportBack.trialReadoutClarity
  ];
  return (
    reportBack.workspaceId === workspaceId &&
    Number.isSafeInteger(reportBack.revision) &&
    reportBack.revision >= 1 &&
    choices.every((choice) => ANSWERED_CHOICES.has(choice))
  );
}

function validEvaluationReceipt(receipt, workspaceId, reportBackRevision, inputEnv, nowMs) {
  if (!exactKeys(receipt, RECEIPT_KEYS)) return false;
  const recordedAt = Date.parse(receipt.recordedAt);
  const windowExpiresAt = Date.parse(
    trim(inputEnv.CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT)
  );
  return (
    receipt.workspaceId === workspaceId &&
    receipt.contractVersion === 1 &&
    receipt.receiptType === "synthetic_trial_evaluation" &&
    receipt.status === "recorded" &&
    receipt.evaluationVersion === 1 &&
    receipt.synthetic === true &&
    receipt.sourceReportBackRevision === reportBackRevision &&
    Number.isFinite(recordedAt) &&
    new Date(recordedAt).toISOString() === receipt.recordedAt &&
    Number.isFinite(windowExpiresAt) &&
    recordedAt >= windowExpiresAt - MAXIMUM_TRIAL_WINDOW_MS &&
    recordedAt <= windowExpiresAt &&
    recordedAt <= nowMs + CLOCK_SKEW_MS &&
    receipt.approval === "not_granted" &&
    receipt.humanVerification === "not_proven" &&
    receipt.staging === "not_started" &&
    receipt.production === "closed" &&
    receipt.phi === "excluded"
  );
}

function validOperationsEvidence(evidence) {
  const operations = evidence?.operations;
  return (
    evidence?.contractVersion === 1 &&
    evidence?.status === "reviewed" &&
    typeof evidence.environmentLabel === "string" &&
    evidence.environmentLabel.length >= 3 &&
    /^\d{4}-\d{2}-\d{2}$/u.test(trim(evidence.reviewedAt)) &&
    exactKeys(operations, OPERATIONS_KEYS) &&
    Object.entries(REQUIRED_OPERATIONS).every(
      ([key, value]) => operations[key] === value
    ) &&
    OWNER_HELD_LABEL_PATTERN.test(trim(operations.ownerHeldEvidenceLabel)) &&
    SHA256_PATTERN.test(trim(operations.supportEvidenceSha256))
  );
}

export function hostedObservedTrialAuthorizationFailures(inputEnv = process.env) {
  const failures = caseProofHostedAdmissionReceiptFailures(inputEnv, {
    expectedJob: "hosted-acceptance",
    rawSecretKeys: RAW_ADMISSION_SECRET_ENV_KEYS
  });
  if (!trueValue(inputEnv.CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED)) {
    failures.push("CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED");
  }
  if (trim(inputEnv.CASEPROOF_HOSTED_MISSION) !== OBSERVED_TRIAL_MISSION) {
    failures.push("CASEPROOF_HOSTED_OBSERVED_TRIAL_MISSION");
  }
  if (!trueValue(inputEnv.CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED)) {
    failures.push("CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED");
  }
  if (!POSITIVE_INTEGER_PATTERN.test(trim(inputEnv.GITHUB_RUN_ID))) {
    failures.push("CASEPROOF_HOSTED_OBSERVED_TRIAL_RUN_ID");
  }
  if (trim(inputEnv.GITHUB_RUN_ATTEMPT) !== "1") {
    failures.push("CASEPROOF_HOSTED_OBSERVED_TRIAL_FRESH_RUN");
  }
  const trialWindow = trim(
    inputEnv.CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT
  );
  const operationsWindow = trim(
    inputEnv.CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT
  );
  if (
    !trialWindow ||
    operationsWindow !== trialWindow ||
    !Number.isFinite(Date.parse(operationsWindow)) ||
    new Date(Date.parse(operationsWindow)).toISOString() !== operationsWindow
  ) {
    failures.push("CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT");
  }
  return uniqueFailures(failures);
}

export function buildHostedObservedTrialRunSha256({
  inputEnv,
  receiptSha256,
  operationsSha256
}) {
  return digest({
    contractVersion: 1,
    evidenceType: "hosted_observed_synthetic_trial",
    repository: trim(inputEnv.GITHUB_REPOSITORY),
    workflow: ".github/workflows/caseproof-hosted-acceptance.yml",
    ref: trim(inputEnv.GITHUB_REF),
    commitSha: trim(inputEnv.GITHUB_SHA).toLowerCase(),
    runId: trim(inputEnv.GITHUB_RUN_ID),
    runAttempt: trim(inputEnv.GITHUB_RUN_ATTEMPT),
    mission: OBSERVED_TRIAL_MISSION,
    observerAttestation: {
      externalUnfamiliarParticipant: "observer_attested",
      participantControlledBrowser: "observer_attested",
      visibleGuidanceOnly: "observer_attested",
      syntheticNoPhi: "observer_attested",
      independentHumanIdentity: "not_proven"
    },
    receiptSha256,
    operationsSha256
  });
}

export function buildHostedObservedTrialEvidence({
  inputEnv,
  participantReportBack,
  admissionEvidence,
  nowMs = Date.now()
}) {
  const failures = [];
  const workspaceId = participantReportBack?.workspaceId;
  if (
    !exactKeys(participantReportBack, PARTICIPANT_KEYS) ||
    typeof workspaceId !== "string" ||
    !UUID_PATTERN.test(workspaceId) ||
    participantReportBack.participantStatus !== "joined" ||
    participantReportBack.stage !== "readout" ||
    participantReportBack.observation !== null
  ) {
    failures.push("OBSERVED_TRIAL_PARTICIPANT_STATE");
  }
  const reportBack = participantReportBack?.reportBack;
  if (!answeredReportBack(reportBack, workspaceId)) {
    failures.push("OBSERVED_TRIAL_REPORT_BACK");
  }
  const receipt = participantReportBack?.evaluationReceipt;
  if (
    !validEvaluationReceipt(
      receipt,
      workspaceId,
      reportBack?.revision,
      inputEnv,
      nowMs
    )
  ) {
    failures.push("OBSERVED_TRIAL_EVALUATION_RECEIPT");
  }
  if (!validOperationsEvidence(admissionEvidence)) {
    failures.push("OBSERVED_TRIAL_OPERATIONS_EVIDENCE");
  }
  if (failures.length > 0) {
    return { ok: false, failures: uniqueFailures(failures) };
  }

  const receiptSha256 = digest({ reportBack, receipt });
  const operationsSha256 = digest({
    environmentLabel: admissionEvidence.environmentLabel,
    reviewedAt: admissionEvidence.reviewedAt,
    operations: admissionEvidence.operations,
    trialWindowExpiresAt: trim(
      inputEnv.CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT
    ),
    runId: trim(inputEnv.GITHUB_RUN_ID),
    runAttempt: trim(inputEnv.GITHUB_RUN_ATTEMPT),
    receiptSha256
  });
  const runSha256 = buildHostedObservedTrialRunSha256({
    inputEnv,
    receiptSha256,
    operationsSha256
  });
  return {
    ok: true,
    receiptSha256,
    operationsSha256,
    runSha256
  };
}

export function formatHostedObservedTrialEvidence(result) {
  if (!result.ok) {
    return [
      "CASEPROOF_HOSTED_OBSERVED_TRIAL_EVIDENCE",
      "DECISION=BLOCKED",
      `REASONS=${uniqueFailures(result.failures ?? ["OBSERVED_TRIAL_EVIDENCE"]).join(",")}`
    ].join("\n") + "\n";
  }
  return [
    "CASEPROOF_HOSTED_OBSERVED_TRIAL_EVIDENCE",
    "DECISION=READY",
    `RUN_SHA256=${result.runSha256}`,
    `RECEIPT_SHA256=${result.receiptSha256}`,
    `OPERATIONS_SHA256=${result.operationsSha256}`
  ].join("\n") + "\n";
}

async function readJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    throw new Error("invalid_observed_trial_response");
  }
}

export async function main(
  inputEnv = process.env,
  fetchImpl = globalThis.fetch,
  approvedTargetsOverride,
  options = {}
) {
  const authorizationFailures = hostedObservedTrialAuthorizationFailures(inputEnv);
  if (authorizationFailures.length > 0) {
    process.stdout.write(
      formatHostedObservedTrialEvidence({
        ok: false,
        failures: authorizationFailures
      })
    );
    return 2;
  }
  const verifyWorkflowAttestation =
    options.verifyWorkflowAttestation ?? verifyCaseProofHostedWorkflowAttestation;
  if (!(await verifyWorkflowAttestation(inputEnv, { expectedJob: "hosted-acceptance" }))?.ok) {
    process.stdout.write(
      formatHostedObservedTrialEvidence({
        ok: false,
        failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
      })
    );
    return 2;
  }

  let approvedTargets = approvedTargetsOverride;
  if (!approvedTargets) {
    try {
      approvedTargets = await (options.loadApprovedTargets ?? loadApprovedCaseProofTargets)();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildSyntheticStagingSmokePlan(inputEnv, approvedTargets);
  if (!plan.ok || plan.mode !== "hosted_synthetic") {
    process.stdout.write(
      formatHostedObservedTrialEvidence({
        ok: false,
        failures: ["OBSERVED_TRIAL_TARGET_VALIDATION"]
      })
    );
    return 2;
  }

  let evidenceFetch = fetchImpl;
  if (fetchImpl === globalThis.fetch) {
    try {
      evidenceFetch = await (options.createPinnedFetch ?? createPinnedCaseProofFetch)(plan, {
        allowedMutations: READ_MUTATIONS
      });
    } catch {
      process.stdout.write(
        formatHostedObservedTrialEvidence({
          ok: false,
          failures: ["OBSERVED_TRIAL_TARGET_RESOLUTION"]
        })
      );
      return 2;
    }
  }

  let participantReportBack;
  try {
    const token = await (options.acquireToken ?? acquireSyntheticOidcToken)(
      plan,
      "operator",
      evidenceFetch
    );
    const response = await evidenceFetch(
      new URL(PARTICIPANT_REPORT_BACK_PATH, plan.backendUrl),
      {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`
        }
      }
    );
    if (response.status !== 200) throw new Error("participant_report_back_unavailable");
    participantReportBack = await readJsonResponse(response);
  } catch {
    process.stdout.write(
      formatHostedObservedTrialEvidence({
        ok: false,
        failures: ["OBSERVED_TRIAL_RECEIPT_READ"]
      })
    );
    return 2;
  }

  let admissionEvidence;
  try {
    admissionEvidence = options.admissionEvidence ??
      JSON.parse(await readFile(ADMISSION_EVIDENCE_URL, "utf8"));
  } catch {
    process.stdout.write(
      formatHostedObservedTrialEvidence({
        ok: false,
        failures: ["OBSERVED_TRIAL_OPERATIONS_EVIDENCE"]
      })
    );
    return 2;
  }
  const result = buildHostedObservedTrialEvidence({
    inputEnv,
    participantReportBack,
    admissionEvidence,
    nowMs: options.nowMs
  });
  process.stdout.write(formatHostedObservedTrialEvidence(result));
  return result.ok ? 0 : 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stderr.write(
        "CASEPROOF_HOSTED_OBSERVED_TRIAL_EVIDENCE\nDECISION=BLOCKED\nREASONS=OBSERVED_TRIAL_STARTUP\n"
      );
      process.exitCode = 2;
    }
  );
}
