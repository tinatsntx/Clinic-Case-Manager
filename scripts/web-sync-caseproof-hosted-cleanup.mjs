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

const WORKSPACE_PATH = "/v1/caseproof/synthetic-trial-workspace";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const CLEANUP_MUTATIONS = Object.freeze([
  "POST /synthetic-oidc/token",
  `DELETE ${WORKSPACE_PATH}`,
  "DELETE /v1/cdl-cases/:uuid"
]);
const CLEANUP_ROLES = Object.freeze(["operator", "admin"]);
const MAX_SMOKE_CASES = 5;

export function validateHostedSyntheticCleanupAuthorization(inputEnv = process.env) {
  const env = { ...inputEnv };
  const failures = caseProofHostedAdmissionReceiptFailures(env);
  if (
    typeof env.CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED !== "string" ||
    env.CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED.trim().toLowerCase() !== "true"
  ) {
    failures.push("CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED");
  }
  return { ok: failures.length === 0, failures: [...new Set(failures)].sort() };
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    throw new Error("invalid_cleanup_response");
  }
}

function requestHeaders(token, extra = {}) {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
    ...extra
  };
}

function smokeCaseIds(payload) {
  if (!Array.isArray(payload?.data)) throw new Error("case_list_invalid");
  const ids = payload.data
    .filter(
      (item) =>
        item?.record?.patientIdentifier === "SYNTHETIC, S9000" &&
        item?.record?.providerName === "Synthetic Smoke Provider" &&
        item?.record?.caseType === "Smoke Test" &&
        item?.sync?.sourceDeviceId === "synthetic-smoke-runner"
    )
    .map((item) => item?.sync?.stableId);
  if (ids.length > MAX_SMOKE_CASES || ids.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))) {
    throw new Error("case_scope_invalid");
  }
  return ids;
}

async function cleanupWorkspaces(plan, fetchImpl) {
  let resetCount = 0;
  let failureCount = 0;
  let adminToken;
  for (const role of CLEANUP_ROLES) {
    try {
      const token = await acquireSyntheticOidcToken(plan, role, fetchImpl);
      if (role === "admin") adminToken = token;
      const workspaceUrl = new URL(WORKSPACE_PATH, plan.backendUrl);
      const currentResponse = await fetchImpl(workspaceUrl, {
        method: "GET",
        redirect: "manual",
        headers: requestHeaders(token)
      });
      if (currentResponse.status !== 200) throw new Error("workspace_read_failed");
      const current = await readJson(currentResponse);
      if (current?.workspace === null) continue;

      const workspaceId = current?.workspace?.workspaceId;
      if (typeof workspaceId !== "string" || !UUID_PATTERN.test(workspaceId)) {
        throw new Error("workspace_scope_invalid");
      }
      const resetResponse = await fetchImpl(workspaceUrl, {
        method: "DELETE",
        redirect: "manual",
        headers: requestHeaders(token, { "If-Match": `"${workspaceId}"` })
      });
      if (resetResponse.status !== 204) throw new Error("workspace_reset_failed");
      await resetResponse.body?.cancel().catch(() => undefined);

      const verifiedResponse = await fetchImpl(workspaceUrl, {
        method: "GET",
        redirect: "manual",
        headers: requestHeaders(token)
      });
      if (verifiedResponse.status !== 200) throw new Error("workspace_verify_failed");
      const verified = await readJson(verifiedResponse);
      if (verified?.workspace !== null) throw new Error("workspace_remained_active");
      resetCount += 1;
    } catch {
      return { resetCount, failureCount: failureCount + 1, adminToken: undefined };
    }
  }
  return { resetCount, failureCount, adminToken };
}

async function cleanupSmokeCases(plan, fetchImpl, adminToken) {
  if (!adminToken) throw new Error("admin_token_unavailable");
  const casesUrl = new URL("/v1/cdl-cases", plan.backendUrl);
  const listedResponse = await fetchImpl(casesUrl, {
    method: "GET",
    redirect: "manual",
    headers: requestHeaders(adminToken)
  });
  if (listedResponse.status !== 200) throw new Error("case_list_failed");
  const ids = smokeCaseIds(await readJson(listedResponse));
  for (const id of ids) {
    const deletedResponse = await fetchImpl(new URL(`/v1/cdl-cases/${id}`, plan.backendUrl), {
      method: "DELETE",
      redirect: "manual",
      headers: requestHeaders(adminToken)
    });
    if (![200, 404].includes(deletedResponse.status)) throw new Error("case_delete_failed");
    await deletedResponse.body?.cancel().catch(() => undefined);
  }
  const verifiedResponse = await fetchImpl(casesUrl, {
    method: "GET",
    redirect: "manual",
    headers: requestHeaders(adminToken)
  });
  if (verifiedResponse.status !== 200) throw new Error("case_verify_failed");
  if (smokeCaseIds(await readJson(verifiedResponse)).length !== 0) {
    throw new Error("case_remained_active");
  }
  return ids.length;
}

export async function runHostedSyntheticCleanup(plan, fetchImpl) {
  if (!plan.ok || plan.mode !== "hosted_synthetic") {
    return { ok: false, status: "BLOCKED", reason: "TARGET_VALIDATION" };
  }

  const workspaceCleanup = await cleanupWorkspaces(plan, fetchImpl);
  if (workspaceCleanup.failureCount > 0) {
    return { ok: false, status: "FAIL", reason: "CLEANUP_FAILED" };
  }
  let caseResetCount = 0;
  let failureCount = 0;
  try {
    caseResetCount = await cleanupSmokeCases(plan, fetchImpl, workspaceCleanup.adminToken);
  } catch {
    failureCount += 1;
  }
  if (failureCount > 0) {
    return { ok: false, status: "FAIL", reason: "CLEANUP_FAILED" };
  }
  return {
    ok: true,
    status: workspaceCleanup.resetCount > 0 || caseResetCount > 0 ? "RESET" : "ALREADY_CLEAN"
  };
}

export function formatHostedSyntheticCleanupResult(result) {
  return [
    "CASEPROOF_HOSTED_SYNTHETIC_CLEANUP",
    `DECISION=${result.ok ? "PASS" : result.status === "BLOCKED" ? "BLOCKED" : "FAIL"}`,
    `STATUS=${result.status}`,
    ...(result.reason ? [`REASON=${result.reason}`] : [])
  ].join("\n") + "\n";
}

export async function main(
  inputEnv = process.env,
  fetchImpl = globalThis.fetch,
  approvedTargetsOverride,
  options = {}
) {
  if (!validateHostedSyntheticCleanupAuthorization(inputEnv).ok) {
    const result = { ok: false, status: "BLOCKED", reason: "ACCEPTANCE_AUTHORIZATION" };
    process.stdout.write(formatHostedSyntheticCleanupResult(result));
    return 2;
  }
  const verifyWorkflowAttestation =
    options.verifyWorkflowAttestation ?? verifyCaseProofHostedWorkflowAttestation;
  if (!(await verifyWorkflowAttestation(inputEnv))?.ok) {
    const result = { ok: false, status: "BLOCKED", reason: "WORKFLOW_ATTESTATION" };
    process.stdout.write(formatHostedSyntheticCleanupResult(result));
    return 2;
  }
  let approvedTargets = approvedTargetsOverride;
  if (!approvedTargets) {
    try {
      approvedTargets = await loadApprovedCaseProofTargets();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildSyntheticStagingSmokePlan(inputEnv, approvedTargets);
  if (!plan.ok || plan.mode !== "hosted_synthetic") {
    const result = { ok: false, status: "BLOCKED", reason: "TARGET_VALIDATION" };
    process.stdout.write(formatHostedSyntheticCleanupResult(result));
    return 2;
  }

  let cleanupFetch = fetchImpl;
  if (fetchImpl === globalThis.fetch) {
    try {
      cleanupFetch = await createPinnedCaseProofFetch(plan, {
        allowedMutations: CLEANUP_MUTATIONS
      });
    } catch {
      const result = { ok: false, status: "BLOCKED", reason: "TARGET_RESOLUTION" };
      process.stdout.write(formatHostedSyntheticCleanupResult(result));
      return 2;
    }
  }
  const result = await runHostedSyntheticCleanup(plan, cleanupFetch);
  process.stdout.write(formatHostedSyntheticCleanupResult(result));
  return result.ok ? 0 : result.status === "BLOCKED" ? 2 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => {
    process.exitCode = code;
  }).catch(() => {
    process.stderr.write(
      "CASEPROOF_HOSTED_SYNTHETIC_CLEANUP\nDECISION=BLOCKED\nSTATUS=STARTUP\n"
    );
    process.exitCode = 2;
  });
}
