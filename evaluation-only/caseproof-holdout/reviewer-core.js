(function initializeCaseProofHoldoutReviewer(root) {
  "use strict";

  const ACCEPTANCE_RECEIPT_VERSION = "caseproof.syntheticDentalEvidenceHoldoutAcceptance.v1";
  const EXPECTED_FIXTURE_SET_VERSION = "caseproof.syntheticDentalEvidenceHoldoutFixtures.v1";
  const REVIEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
  const EXPECTED_BOUNDARIES = Object.freeze({
    providerEvaluation: "separate_explicit_gate_required",
    production: "closed",
    phi: "excluded",
    clinicalValidation: "not_claimed",
    outsideLabValidation: "not_claimed"
  });

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  function canonicalJson(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) =>
        `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  function registryAssets(registry) {
    requireValue(registry && typeof registry === "object", "The frozen review registry is unavailable.");
    requireValue(registry.fixtureSetVersion === EXPECTED_FIXTURE_SET_VERSION,
      "The fixture-set version is invalid.");
    requireValue(Array.isArray(registry.fixtures) && registry.fixtures.length === 16,
      "The review must contain exactly 16 packets.");
    const assets = registry.fixtures.flatMap((fixture, fixtureIndex) => {
      requireValue(fixture.fixtureId === `holdout-${String(fixtureIndex + 1).padStart(2, "0")}-v1`,
        "The neutral packet sequence is invalid.");
      requireValue(Array.isArray(fixture.assets) && fixture.assets.length === 5,
        "Every packet must contain exactly five images.");
      return fixture.assets.map((asset, assetIndex) => {
        requireValue(asset.assetId === `asset-${String(assetIndex + 1).padStart(2, "0")}` &&
          typeof asset.fileName === "string" && /^[0-9a-f]{64}$/u.test(asset.sha256),
        "The frozen image binding is invalid.");
        return { ...asset, fixtureIndex, assetIndex };
      });
    });
    requireValue(assets.length === 80 && new Set(assets.map((asset) => asset.sha256)).size === 80,
      "The review must contain exactly 80 unique images.");
    return assets;
  }

  function reviewStatus(decisions, total) {
    requireValue(Array.isArray(decisions) && Number.isInteger(total) && total > 0 && decisions.length === total,
      "The review state is invalid.");
    const accepted = decisions.filter((decision) => decision === "accepted").length;
    const replacement = decisions.filter((decision) => decision === "replacement_required").length;
    const remaining = total - accepted - replacement;
    requireValue(remaining >= 0 && decisions.every((decision) =>
      decision === null || decision === "accepted" || decision === "replacement_required"),
    "The review contains an unsupported decision.");
    return Object.freeze({ accepted, replacement, remaining, canCreateReceipt: accepted === total });
  }

  function buildAcceptanceReceipt(registry, decisions, reviewedAt) {
    const assets = registryAssets(registry);
    const status = reviewStatus(decisions, assets.length);
    requireValue(status.canCreateReceipt, "Every image must be explicitly accepted before receipt creation.");
    const reviewedAtMs = Date.parse(reviewedAt);
    requireValue(Number.isFinite(reviewedAtMs) && new Date(reviewedAtMs).toISOString() === reviewedAt,
      "The review timestamp is invalid.");
    return {
      receiptVersion: ACCEPTANCE_RECEIPT_VERSION,
      fixtureSetVersion: registry.fixtureSetVersion,
      registrySha256: registry.registrySha256,
      truthSha256: registry.truthSha256,
      assetManifestSha256: registry.assetManifestSha256,
      fixtureIds: registry.fixtures.map((fixture) => fixture.fixtureId),
      assetSha256: assets.map((asset) => asset.sha256),
      decision: "accepted",
      reviewerGitHubLogin: "tinatsntx",
      reviewedAt,
      expiresAt: new Date(reviewedAtMs + REVIEW_WINDOW_MS).toISOString(),
      syntheticOnly: true,
      boundaries: { ...EXPECTED_BOUNDARIES }
    };
  }

  async function receiptSha256(receipt) {
    requireValue(root.crypto?.subtle && typeof root.TextEncoder === "function",
      "Secure receipt hashing is unavailable in this browser.");
    const bytes = new root.TextEncoder().encode(canonicalJson(receipt));
    const digest = await root.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  root.CaseProofHoldoutReviewerCore = Object.freeze({
    buildAcceptanceReceipt,
    canonicalJson,
    receiptSha256,
    registryAssets,
    reviewStatus
  });
})(globalThis);
