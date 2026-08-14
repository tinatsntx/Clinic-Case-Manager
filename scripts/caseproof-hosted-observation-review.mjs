import { fileURLToPath } from "node:url";

import {
  caseProofHostedAdmissionReceiptFailures,
  verifyCaseProofHostedWorkflowAttestation
} from "./caseproof-hosted-admission-receipt.mjs";
import {
  buildHostedObservedTrialRunSha256
} from "./caseproof-hosted-observed-trial-evidence.mjs";

const OBSERVED_TRIAL_MISSION = "observer_assisted_human_trial";
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]{0,19}$/u;
const EXPECTED_REPOSITORY = "tinatsntx/Clinic-Case-Manager";
const GITHUB_API_VERSION = "2026-03-10";
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REVIEW_RECORDS = 100;
const REQUEST_TIMEOUT_MS = 10_000;
export const CASEPROOF_HOSTED_OBSERVATION_ENVIRONMENT =
  "caseproof-synthetic-staging-observation";
export const CASEPROOF_HOSTED_OBSERVATION_REVIEW_COMMENT =
  "CASEPROOF OBSERVER V1: external-unfamiliar; participant-controlled; visible-guidance-only; synthetic-no-phi";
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

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function uniqueFailures(failures) {
  return [...new Set(failures)].sort();
}

async function readBoundedJson(response) {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (!Number.isFinite(contentLength) || contentLength > MAX_RESPONSE_BYTES) {
    throw new Error("response_too_large");
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
    throw new Error("response_too_large");
  }
  return JSON.parse(text);
}

export function hostedObservationReviewFailures(inputEnv = process.env) {
  const failures = caseProofHostedAdmissionReceiptFailures(inputEnv, {
    expectedJob: "observation-review",
    rawSecretKeys: RAW_ADMISSION_SECRET_ENV_KEYS
  });
  if (trim(inputEnv.CASEPROOF_HOSTED_MISSION) !== OBSERVED_TRIAL_MISSION) {
    failures.push("CASEPROOF_HOSTED_OBSERVATION_REVIEW_MISSION");
  }
  if (
    trim(inputEnv.CASEPROOF_HOSTED_OBSERVER_SESSION_ATTESTATION) !==
    "fixed_choice_confirmed"
  ) {
    failures.push("CASEPROOF_HOSTED_OBSERVER_SESSION_ATTESTATION");
  }
  for (const [key, failure] of [
    [
      "CASEPROOF_HOSTED_OBSERVED_RUN_SHA256",
      "CASEPROOF_HOSTED_OBSERVED_RUN_SHA256"
    ],
    [
      "CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256",
      "CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256"
    ],
    [
      "CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256",
      "CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256"
    ]
  ]) {
    if (!SHA256_PATTERN.test(trim(inputEnv[key]))) failures.push(failure);
  }
  if (
    SHA256_PATTERN.test(trim(inputEnv.CASEPROOF_HOSTED_OBSERVED_RUN_SHA256)) &&
    SHA256_PATTERN.test(trim(inputEnv.CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256)) &&
    SHA256_PATTERN.test(trim(inputEnv.CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256)) &&
    trim(inputEnv.CASEPROOF_HOSTED_OBSERVED_RUN_SHA256) !==
      buildHostedObservedTrialRunSha256({
        inputEnv,
        receiptSha256: trim(
          inputEnv.CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256
        ),
        operationsSha256: trim(
          inputEnv.CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256
        )
      })
  ) {
    failures.push("CASEPROOF_HOSTED_OBSERVER_REVIEW_RUN_BINDING");
  }
  const githubToken = trim(inputEnv.CASEPROOF_HOSTED_GITHUB_TOKEN);
  if (
    trim(inputEnv.GITHUB_REPOSITORY) !== EXPECTED_REPOSITORY ||
    !POSITIVE_INTEGER_PATTERN.test(trim(inputEnv.GITHUB_RUN_ID)) ||
    trim(inputEnv.GITHUB_RUN_ATTEMPT) !== "1" ||
    !POSITIVE_INTEGER_PATTERN.test(trim(inputEnv.GITHUB_ACTOR_ID)) ||
    !githubToken ||
    githubToken.length > 8192
  ) {
    failures.push("CASEPROOF_HOSTED_OBSERVER_REVIEW_CONTEXT");
  }
  return uniqueFailures(failures);
}

export async function verifyDistinctHostedObservationReview(
  inputEnv = process.env,
  options = {}
) {
  const env = { ...inputEnv };
  const contextFailures = hostedObservationReviewFailures(env);
  if (contextFailures.length > 0) {
    return { ok: false, failures: contextFailures };
  }
  try {
    const runId = trim(env.GITHUB_RUN_ID);
    const url =
      `https://api.github.com/repos/${EXPECTED_REPOSITORY}/actions/runs/${runId}/approvals`;
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    const response = await fetchImpl(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${trim(env.CASEPROOF_HOSTED_GITHUB_TOKEN)}`,
        "User-Agent": "Clinic-Case-Manager-CaseProof-Observer-Review",
        "X-GitHub-Api-Version": GITHUB_API_VERSION
      },
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS)
    });
    if (response.status !== 200) throw new Error("review_history_failed");
    const reviews = await readBoundedJson(response);
    if (!Array.isArray(reviews) || reviews.length > MAX_REVIEW_RECORDS) {
      throw new Error("invalid_review_history");
    }
    const environmentReviews = reviews.filter((review) =>
      Array.isArray(review?.environments) &&
      review.environments.some(
        (environment) =>
          environment?.name === CASEPROOF_HOSTED_OBSERVATION_ENVIRONMENT
      )
    );
    if (environmentReviews.length !== 1) {
      throw new Error("ambiguous_review_history");
    }
    const review = environmentReviews[0];
    const environmentNames = review.environments.map(
      (environment) => environment?.name
    );
    if (
      environmentNames.length !== 1 ||
      environmentNames[0] !== CASEPROOF_HOSTED_OBSERVATION_ENVIRONMENT ||
      review.state !== "approved" ||
      review.comment !== CASEPROOF_HOSTED_OBSERVATION_REVIEW_COMMENT ||
      review.user?.type !== "User" ||
      !Number.isSafeInteger(review.user?.id) ||
      review.user.id <= 0
    ) {
      throw new Error("invalid_observer_review");
    }
    if (String(review.user.id) === trim(env.GITHUB_ACTOR_ID)) {
      return {
        ok: false,
        failures: ["CASEPROOF_HOSTED_OBSERVER_REVIEW_SELF_APPROVAL"]
      };
    }
    return { ok: true, failures: [] };
  } catch {
    return {
      ok: false,
      failures: ["CASEPROOF_HOSTED_OBSERVER_REVIEW_HISTORY"]
    };
  }
}

export function formatHostedObservationReview(result) {
  if (!result.ok) {
    return [
      "CASEPROOF_HOSTED_OBSERVATION_REVIEW",
      "DECISION=BLOCKED",
      `REASONS=${uniqueFailures(result.failures ?? ["OBSERVATION_REVIEW"]).join(",")}`
    ].join("\n") + "\n";
  }
  return [
    "CASEPROOF_HOSTED_OBSERVED_TRIAL",
    "DECISION=PASS",
    `RUN_SHA256=${result.runSha256}`,
    `RECEIPT_SHA256=${result.receiptSha256}`,
    `OPERATIONS_SHA256=${result.operationsSha256}`,
    "SESSION_ATTESTATION=FIXED_CHOICES_CONFIRMED",
    "CLEANUP=PASS",
    "POST_MONITOR=PASS",
    "OBSERVER_REVIEW=DISTINCT_PROTECTED_REVIEW_VERIFIED",
    "INDEPENDENT_HUMAN_IDENTITY=NOT_PROVEN"
  ].join("\n") + "\n";
}

export async function main(
  inputEnv = process.env,
  options = {},
  write = (value) => process.stdout.write(value)
) {
  const failures = hostedObservationReviewFailures(inputEnv);
  if (failures.length > 0) {
    write(formatHostedObservationReview({ ok: false, failures }));
    return 2;
  }
  const verifyWorkflowAttestation =
    options.verifyWorkflowAttestation ?? verifyCaseProofHostedWorkflowAttestation;
  const attestation = await verifyWorkflowAttestation(inputEnv, {
    profile: "observation_review"
  });
  if (!attestation?.ok) {
    write(
      formatHostedObservationReview({
        ok: false,
        failures: ["CASEPROOF_HOSTED_OBSERVATION_REVIEW_ATTESTATION"]
      })
    );
    return 2;
  }
  const observationReview = await verifyDistinctHostedObservationReview(
    inputEnv,
    {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs
    }
  );
  if (!observationReview.ok) {
    write(
      formatHostedObservationReview({
        ok: false,
        failures: observationReview.failures
      })
    );
    return 2;
  }
  write(
    formatHostedObservationReview({
      ok: true,
      runSha256: trim(inputEnv.CASEPROOF_HOSTED_OBSERVED_RUN_SHA256),
      receiptSha256: trim(
        inputEnv.CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256
      ),
      operationsSha256: trim(
        inputEnv.CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256
      )
    })
  );
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stderr.write(
        "CASEPROOF_HOSTED_OBSERVATION_REVIEW\nDECISION=BLOCKED\nREASONS=OBSERVATION_REVIEW_STARTUP\n"
      );
      process.exitCode = 2;
    }
  );
}
