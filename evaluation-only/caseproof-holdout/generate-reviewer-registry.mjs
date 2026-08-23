import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadCaseProofHoldoutCandidateCorpus } from "./admission.mjs";

const baseDirectory = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(baseDirectory, "reviewer-registry.v1.js");

export function buildReviewerRegistry() {
  const candidate = loadCaseProofHoldoutCandidateCorpus();
  return {
    registryVersion: candidate.corpus.registry.registryVersion,
    fixtureSetVersion: candidate.corpus.registry.fixtureSetVersion,
    registrySha256: candidate.registrySha256,
    truthSha256: candidate.truthSha256,
    assetManifestSha256: candidate.assetManifestSha256,
    fixtures: candidate.corpus.registry.fixtures.map((fixture) => ({
      fixtureId: fixture.fixtureId,
      assets: fixture.assets.map((asset) => ({
        assetId: asset.assetId,
        fileName: asset.fileName,
        sha256: asset.sha256
      }))
    }))
  };
}

export function reviewerRegistrySource() {
  return `/* Generated from the frozen holdout registry. Do not edit. */\n` +
    `globalThis.CASEPROOF_HOLDOUT_REVIEW_REGISTRY = ${JSON.stringify(buildReviewerRegistry(), null, 2)};\n`;
}

export async function writeReviewerRegistry() {
  await writeFile(outputPath, reviewerRegistrySource(), "utf8");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writeReviewerRegistry();
  const persisted = await readFile(outputPath, "utf8");
  if (persisted !== reviewerRegistrySource()) throw new Error("Reviewer registry generation failed.");
}
