import assert from "node:assert/strict";
import test from "node:test";

import {
  admitTinaAcceptedCaseProofHoldoutCorpus,
  CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
  caseProofHoldoutAcceptanceReceiptSha256,
  loadCaseProofHoldoutCandidateCorpus
} from "./admission.mjs";

const reviewedAt = "2026-08-23T12:00:00.000Z";
const expiresAt = "2026-09-20T12:00:00.000Z";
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
    reviewedAt,
    expiresAt,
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

test("validates the complete real 80-image candidate corpus without claiming acceptance", () => {
  const candidate = loadCaseProofHoldoutCandidateCorpus();
  assert.equal(candidate.status, "pending_tina_review");
  assert.equal(candidate.corpus.fixtureCount, 16);
  assert.equal(candidate.corpus.runCount, 48);
  assert.equal(candidate.assetSha256.length, 80);
  assert.match(candidate.registrySha256, /^[0-9a-f]{64}$/u);
  assert.match(candidate.truthSha256, /^[0-9a-f]{64}$/u);
  assert.match(candidate.assetManifestSha256, /^[0-9a-f]{64}$/u);
});

test("accepts only an exact current receipt plus independently supplied digest", () => {
  const value = receipt();
  const expectedReceiptSha256 = caseProofHoldoutAcceptanceReceiptSha256(value);
  const admitted = admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: value,
    expectedReceiptSha256,
    now
  });
  assert.equal(admitted.status, "accepted_for_separately_gated_provider_evaluation");
  assert.equal(admitted.receiptSha256, expectedReceiptSha256);
  assert.equal(admitted.corpus.runCount, 48);
});

test("fails closed for absent, draft, stale, expanded, or corpus-drifted acceptance", () => {
  const value = receipt();
  const digest = caseProofHoldoutAcceptanceReceiptSha256(value);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({ receipt: value, now }), /protected/u);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: { ...value, decision: "pending" }, expectedReceiptSha256: digest, now
  }), /frozen corpus/u);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: { ...value, expiresAt: "2026-08-24T11:59:59.000Z" }, expectedReceiptSha256: digest, now
  }), /expired/u);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: { ...value, reviewedAt: "2026-08-23 12:00:00Z" }, expectedReceiptSha256: digest, now
  }), /expired/u);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: { ...value, notes: "not allowed" }, expectedReceiptSha256: digest, now
  }), /invalid shape/u);
  const assetSha256 = [...value.assetSha256];
  assetSha256[0] = "a".repeat(64);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: { ...value, assetSha256 }, expectedReceiptSha256: digest, now
  }), /frozen corpus/u);
  assert.throws(() => admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt: value, expectedReceiptSha256: "b".repeat(64), now
  }), /protected value/u);
});
