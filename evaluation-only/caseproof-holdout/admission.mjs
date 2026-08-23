import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { admitCaseProofSyntheticVisionHoldoutCorpus } from "./contract.mjs";

export const CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutAcceptance.v1";

const BASE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const HASH = /^[0-9a-f]{64}$/u;
const MAX_ACCEPTANCE_AGE_MS = 31 * 24 * 60 * 60 * 1000;
const EXPECTED_FIXTURE_IDS = Object.freeze(Array.from(
  { length: 16 },
  (_value, index) => `holdout-${String(index + 1).padStart(2, "0")}-v1`
));
const EXPECTED_BOUNDARIES = Object.freeze({
  providerEvaluation: "separate_explicit_gate_required",
  production: "closed",
  phi: "excluded",
  clinicalValidation: "not_claimed",
  outsideLabValidation: "not_claimed"
});
const EXPECTED_REVIEWER_GITHUB_LOGIN = "tinatsntx";

function record(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value;
}

function exactKeys(value, keys, label) {
  const item = record(value, label);
  const actual = Object.keys(item).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new Error(`${label} has an invalid shape.`);
  }
  return item;
}

function exactArray(value, expected, label) {
  if (!Array.isArray(value) || value.length !== expected.length ||
      value.some((entry, index) => entry !== expected[index])) {
    throw new Error(`${label} does not match the frozen corpus.`);
  }
  return [...value];
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function strictUtcTimestamp(value) {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) &&
    new Date(value).toISOString() === value
    ? Date.parse(value)
    : Number.NaN;
}

function jsonFile(fileName) {
  try {
    return JSON.parse(readFileSync(resolve(BASE_DIRECTORY, fileName), "utf8"));
  } catch {
    throw new Error(`CaseProof holdout ${fileName} is unavailable.`);
  }
}

function corpusBindings(corpus) {
  const fixtureIds = corpus.registry.fixtures.map((fixture) => fixture.fixtureId);
  const assetSha256 = corpus.registry.fixtures.flatMap((fixture) =>
    fixture.assets.map((asset) => asset.sha256));
  const assetManifest = corpus.registry.fixtures.flatMap((fixture) =>
    fixture.assets.map((asset) => ({
      fixtureId: fixture.fixtureId,
      fixtureVersion: fixture.fixtureVersion,
      assetId: asset.assetId,
      assetVersion: asset.assetVersion,
      fileName: asset.fileName,
      mediaType: asset.mediaType,
      sha256: asset.sha256
    })));
  return {
    registrySha256: sha256(canonicalJson(corpus.registry)),
    truthSha256: sha256(canonicalJson(corpus.truth)),
    assetManifestSha256: sha256(canonicalJson(assetManifest)),
    fixtureIds,
    assetSha256
  };
}

export function loadCaseProofHoldoutCandidateCorpus() {
  const registry = jsonFile("registry.v1.json");
  const truth = jsonFile("truth.v1.json");
  const corpus = admitCaseProofSyntheticVisionHoldoutCorpus({
    registry,
    truth,
    assetsDirectory: resolve(BASE_DIRECTORY, "assets")
  });
  const bindings = corpusBindings(corpus);
  return Object.freeze({
    status: "pending_tina_review",
    corpus,
    ...bindings
  });
}

export function caseProofHoldoutAcceptanceReceiptSha256(receipt) {
  return sha256(canonicalJson(receipt));
}

export function admitTinaAcceptedCaseProofHoldoutCorpus({
  receipt,
  expectedReceiptSha256,
  now = new Date()
}) {
  if (!HASH.test(String(expectedReceiptSha256 ?? ""))) {
    throw new Error("A protected Tina acceptance receipt digest is required.");
  }
  const candidate = loadCaseProofHoldoutCandidateCorpus();
  const value = exactKeys(receipt, [
    "receiptVersion", "fixtureSetVersion", "registrySha256", "truthSha256",
    "assetManifestSha256", "fixtureIds", "assetSha256", "decision", "reviewerGitHubLogin",
    "reviewedAt", "expiresAt", "syntheticOnly", "boundaries"
  ], "Tina acceptance receipt");
  if (value.receiptVersion !== CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION ||
      value.fixtureSetVersion !== candidate.corpus.registry.fixtureSetVersion ||
      value.registrySha256 !== candidate.registrySha256 ||
      value.truthSha256 !== candidate.truthSha256 ||
      value.assetManifestSha256 !== candidate.assetManifestSha256 ||
      value.decision !== "accepted" ||
      value.reviewerGitHubLogin !== EXPECTED_REVIEWER_GITHUB_LOGIN ||
      value.syntheticOnly !== true) {
    throw new Error("Tina acceptance receipt does not match the frozen corpus.");
  }
  exactArray(value.fixtureIds, EXPECTED_FIXTURE_IDS, "Tina acceptance fixture IDs");
  exactArray(value.assetSha256, candidate.assetSha256, "Tina acceptance asset hashes");
  const boundaries = exactKeys(value.boundaries, Object.keys(EXPECTED_BOUNDARIES), "acceptance boundaries");
  if (Object.entries(EXPECTED_BOUNDARIES).some(([key, expected]) => boundaries[key] !== expected)) {
    throw new Error("Tina acceptance boundaries are invalid.");
  }
  const reviewedAt = strictUtcTimestamp(value.reviewedAt);
  const expiresAt = strictUtcTimestamp(value.expiresAt);
  const nowMs = now instanceof Date ? now.getTime() : Number.NaN;
  if (!Number.isFinite(reviewedAt) || !Number.isFinite(expiresAt) || !Number.isFinite(nowMs) ||
      reviewedAt > nowMs || expiresAt <= nowMs || expiresAt <= reviewedAt ||
      expiresAt - reviewedAt > MAX_ACCEPTANCE_AGE_MS) {
    throw new Error("Tina acceptance receipt is expired or has an invalid review window.");
  }
  const receiptSha256 = caseProofHoldoutAcceptanceReceiptSha256(value);
  if (receiptSha256 !== expectedReceiptSha256) {
    throw new Error("Tina acceptance receipt digest does not match the protected value.");
  }
  return Object.freeze({
    status: "accepted_for_separately_gated_provider_evaluation",
    receiptSha256,
    corpus: candidate.corpus,
    registrySha256: candidate.registrySha256,
    truthSha256: candidate.truthSha256,
    assetManifestSha256: candidate.assetManifestSha256
  });
}
