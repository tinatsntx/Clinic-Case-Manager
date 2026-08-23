import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";

import {
  CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
  caseProofHoldoutAcceptanceReceiptSha256,
  loadCaseProofHoldoutCandidateCorpus
} from "./admission.mjs";
import {
  caseProofHoldoutWorkflowReceiptPath,
  cleanupCaseProofHoldoutWorkflowReceipt,
  materializeCaseProofHoldoutWorkflowReceipt
} from "./workflow-receipt.mjs";

const now = new Date("2026-08-24T12:00:00.000Z");

function receipt() {
  const candidate = loadCaseProofHoldoutCandidateCorpus();
  return {
    receiptVersion: CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
    fixtureSetVersion: candidate.corpus.registry.fixtureSetVersion,
    registrySha256: candidate.registrySha256,
    truthSha256: candidate.truthSha256,
    assetManifestSha256: candidate.assetManifestSha256,
    fixtureIds: candidate.corpus.registry.fixtures.map((fixture) => fixture.fixtureId),
    assetSha256: [...candidate.assetSha256],
    decision: "accepted",
    reviewerGitHubLogin: "tinatsntx",
    reviewedAt: "2026-08-23T12:00:00.000Z",
    expiresAt: "2026-09-22T12:00:00.000Z",
    syntheticOnly: true,
    boundaries: {
      providerEvaluation: "separate_explicit_gate_required",
      production: "closed",
      phi: "excluded",
      clinicalValidation: "not_claimed",
      outsideLabValidation: "not_claimed"
    }
  };
}

function workflowEnvironment(runnerTemp, value = receipt()) {
  return {
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_ACTOR: "tinatsntx",
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "12345",
    GITHUB_RUN_ATTEMPT: "1",
    CASEPROOF_HOLDOUT_EVALUATION_ACK: "synthetic_holdout_only",
    CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64: Buffer.from(
      `${JSON.stringify(value, null, 2)}\n`,
      "utf8"
    ).toString("base64"),
    CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256:
      caseProofHoldoutAcceptanceReceiptSha256(value),
    RUNNER_TEMP: runnerTemp
  };
}

test("materializes exact protected receipt bytes only in runner temp and removes them", async (context) => {
  const runnerTemp = await mkdtemp(resolve(tmpdir(), "caseproof-workflow-receipt-"));
  context.after(() => rm(runnerTemp, { recursive: true, force: true }));
  const value = receipt();
  const environment = workflowEnvironment(runnerTemp, value);
  const targetPath = caseProofHoldoutWorkflowReceiptPath(environment);

  assert.deepEqual(await materializeCaseProofHoldoutWorkflowReceipt({ environment, now }), {
    status: "materialized",
    syntheticOnly: true
  });
  assert.deepEqual(JSON.parse(await readFile(targetPath, "utf8")), value);
  await assert.rejects(
    () => materializeCaseProofHoldoutWorkflowReceipt({ environment, now }),
    /already materialized/u
  );
  assert.equal((await cleanupCaseProofHoldoutWorkflowReceipt(environment)).status, "removed");
  await assert.rejects(() => access(targetPath));
  assert.equal((await cleanupCaseProofHoldoutWorkflowReceipt(environment)).status, "absent");
});

test("rejects missing, malformed, mismatched, and unauthorized protected receipt input", async (context) => {
  const runnerTemp = await mkdtemp(resolve(tmpdir(), "caseproof-workflow-receipt-"));
  context.after(() => rm(runnerTemp, { recursive: true, force: true }));
  const environment = workflowEnvironment(runnerTemp);

  await assert.rejects(() => materializeCaseProofHoldoutWorkflowReceipt({
    environment: { ...environment, CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64: "" }, now
  }), /unavailable/u);
  await assert.rejects(() => materializeCaseProofHoldoutWorkflowReceipt({
    environment: {
      ...environment,
      CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64:
        `${environment.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64}\n`
    },
    now
  }), /unavailable/u);
  await assert.rejects(() => materializeCaseProofHoldoutWorkflowReceipt({
    environment: { ...environment, CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256: "b".repeat(64) },
    now
  }), /protected value/u);
  await assert.rejects(() => materializeCaseProofHoldoutWorkflowReceipt({
    environment: { ...environment, GITHUB_ACTOR: "another-user" }, now
  }), /not authorized/u);
  assert.throws(() => caseProofHoldoutWorkflowReceiptPath({
    ...environment,
    RUNNER_TEMP: "."
  }), /unavailable/u);
});
