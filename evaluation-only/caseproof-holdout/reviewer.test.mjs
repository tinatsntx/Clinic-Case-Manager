import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import {
  admitTinaAcceptedCaseProofHoldoutCorpus,
  caseProofHoldoutAcceptanceReceiptSha256
} from "./admission.mjs";
import { reviewerRegistrySource } from "./generate-reviewer-registry.mjs";

const baseDirectory = dirname(fileURLToPath(import.meta.url));

async function source(fileName) {
  return readFile(resolve(baseDirectory, fileName), "utf8");
}

async function browserContracts() {
  const context = vm.createContext({ crypto: webcrypto, TextEncoder });
  await vm.runInContext(await source("reviewer-registry.v1.js"), context);
  await vm.runInContext(await source("reviewer-core.js"), context);
  return {
    registry: context.CASEPROOF_HOLDOUT_REVIEW_REGISTRY,
    core: context.CaseProofHoldoutReviewerCore
  };
}

test("generated reviewer registry stays exact, neutral, and truth-free", async () => {
  const persisted = await source("reviewer-registry.v1.js");
  assert.equal(persisted, reviewerRegistrySource());
  const { registry, core } = await browserContracts();
  const assets = core.registryAssets(registry);
  assert.equal(registry.fixtures.length, 16);
  assert.equal(assets.length, 80);
  assert.equal(new Set(assets.map((asset) => asset.sha256)).size, 80);
  assert.doesNotMatch(persisted, /stratum|targetFamily|caseType|criticalFindings|requiredRequirements|acceptedStates/u);
  assert.doesNotMatch(persisted, /single[_ -]?crown|partial[_ -]?denture|implant[_ -]?crown|complete[_ -]?denture/iu);
});

test("creates an admissible exact receipt only after 80 explicit accept decisions", async () => {
  const { registry, core } = await browserContracts();
  const accepted = Array(80).fill("accepted");
  const reviewedAt = "2026-08-23T12:00:00.000Z";
  const receipt = core.buildAcceptanceReceipt(registry, accepted, reviewedAt);
  const browserDigest = await core.receiptSha256(receipt);
  const nodeDigest = createHash("sha256").update(core.canonicalJson(receipt)).digest("hex");
  assert.equal(browserDigest, nodeDigest);
  assert.equal(browserDigest, caseProofHoldoutAcceptanceReceiptSha256(receipt));
  assert.equal(receipt.expiresAt, "2026-09-22T12:00:00.000Z");
  assert.equal(receipt.assetSha256.length, 80);
  assert.equal(receipt.fixtureIds.length, 16);
  const admitted = admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt,
    expectedReceiptSha256: browserDigest,
    now: new Date("2026-08-24T12:00:00.000Z")
  });
  assert.equal(admitted.status, "accepted_for_separately_gated_provider_evaluation");

  assert.throws(() => core.buildAcceptanceReceipt(registry, Array(80).fill(null), reviewedAt),
    /Every image must be explicitly accepted/u);
  const rejected = [...accepted];
  rejected[39] = "replacement_required";
  assert.throws(() => core.buildAcceptanceReceipt(registry, rejected, reviewedAt),
    /Every image must be explicitly accepted/u);
  assert.throws(() => core.buildAcceptanceReceipt(registry, accepted.slice(0, 79), reviewedAt),
    /review state is invalid/u);
});

test("standalone reviewer is offline, memory-only, and has no hidden acceptance path", async () => {
  const files = await Promise.all([
    source("reviewer.html"),
    source("reviewer.js"),
    source("reviewer-core.js"),
    source("reviewer-registry.v1.js")
  ]);
  const combined = files.join("\n");
  assert.doesNotMatch(combined,
    /fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|document\.cookie/iu);
  assert.doesNotMatch(combined, /https?:\/\//iu);
  assert.doesNotMatch(combined, /truth\.v1\.json|import\s+.*truth/iu);
  assert.match(files[0], /<script src="reviewer-registry\.v1\.js"><\/script>/u);
  assert.match(files[1], /Array\(assets\.length\)\.fill\(null\)/u);
  assert.match(files[1], /addEventListener\("load", markImageReady\)/u);
  assert.match(files[1], /decide\("accepted"\)/u);
  assert.match(files[1], /decide\("replacement_required"\)/u);
  assert.match(files[1], /link\.download = "tina-acceptance\.v1\.json"/u);
});
