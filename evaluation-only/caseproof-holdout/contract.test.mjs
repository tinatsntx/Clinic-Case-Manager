import assert from "node:assert/strict";
import test from "node:test";

import {
  admitCaseProofSyntheticVisionHoldoutCorpus,
  CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION,
  CASEPROOF_HOLDOUT_REGISTRY_VERSION,
  CASEPROOF_HOLDOUT_TRUTH_VERSION
} from "./contract.mjs";

const families = ["single_crown", "partial_denture", "implant_crown", "complete_denture"];

function sha256(index) {
  return index.toString(16).padStart(64, "0");
}

function corpus() {
  const fixtures = Array.from({ length: 16 }, (_, index) => {
    const ordinal = String(index + 1).padStart(2, "0");
    return {
      fixtureId: `holdout-${ordinal}-v1`,
      fixtureVersion: `holdout-${ordinal}.v1`,
      assets: Array.from({ length: 5 }, (_, assetIndex) => {
        const source = String(assetIndex + 1).padStart(2, "0");
        return {
          assetId: `asset-${source}`,
          assetVersion: `asset-${source}.v1`,
          fileName: `holdout-${ordinal}-source-${source}-v1.png`,
          mediaType: "image/png",
          sha256: sha256(index * 5 + assetIndex + 1)
        };
      })
    };
  });
  const truthFixtures = fixtures.map((fixture, index) => {
    const supported = index < 8;
    const genericUnknown = index >= 8 && index < 12;
    const family = supported ? families[Math.floor(index / 2)] : genericUnknown ? null : families[index - 12];
    return {
      fixtureId: fixture.fixtureId,
      stratum: supported ? "supported" : genericUnknown ? "unknown" : "near_neighbor_negative",
      targetFamily: family,
      expectedCaseType: supported ? family : "unknown",
      sources: Array.from({ length: 5 }, (_, sourceIndex) => ({
        evidenceId: `evidence:source-${String(sourceIndex + 1).padStart(2, "0")}`,
        sourceType: sourceIndex === 0 ? "rx_document" : "unknown",
        arch: sourceIndex === 0 ? "not_applicable" : "unknown"
      })),
      expectedFields: supported ? { return_date_status: "provided" } : {},
      requiredFieldKeys: supported ? ["return_date_status"] : [],
      requiredRequirementKeys: supported ? ["rx_document", "requested_return_date"] : ["rx_document"],
      criticalFindings: supported ? [{
        kind: "requirement", key: "requested_return_date", acceptedStates: ["appears_present"]
      }] : [{ kind: "consistency", key: "case_type_match", acceptedStates: ["unclear"] }]
    };
  });
  return {
    registry: {
      registryVersion: CASEPROOF_HOLDOUT_REGISTRY_VERSION,
      schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
      fixtureSetVersion: CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION,
      syntheticOnly: true,
      runsPerFixture: 3,
      fixtures
    },
    truth: {
      truthVersion: CASEPROOF_HOLDOUT_TRUTH_VERSION,
      schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
      fixtureSetVersion: CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION,
      fixtures: truthFixtures
    }
  };
}

test("admits only the complete balanced 16-fixture holdout contract", () => {
  const admitted = admitCaseProofSyntheticVisionHoldoutCorpus(corpus());
  assert.equal(admitted.corpusKind, "holdout");
  assert.equal(admitted.fixtureCount, 16);
  assert.equal(admitted.runCount, 48);
  assert.throws(() => {
    admitted.registry.fixtures[0].fixtureId = "holdout-16-v1";
  }, TypeError);
});

test("rejects a holdout that overlaps a live fixture ID or asset hash", () => {
  const value = corpus();
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus({
    ...value,
    calibrationFixtureIds: [value.registry.fixtures[0].fixtureId]
  }), /fixture binding/u);
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus({
    ...value,
    calibrationAssetHashes: [value.registry.fixtures[0].assets[0].sha256]
  }), /asset binding/u);
});

test("rejects incomplete, unbalanced, or answer-leaking registries", () => {
  const incomplete = corpus();
  incomplete.registry.fixtures.pop();
  incomplete.truth.fixtures.pop();
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(incomplete), /registry header/u);

  const unbalanced = corpus();
  unbalanced.truth.fixtures[1].targetFamily = "partial_denture";
  unbalanced.truth.fixtures[1].expectedCaseType = "partial_denture";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(unbalanced), /family-balanced/u);

  const leaked = corpus();
  leaked.registry.fixtures[0].assets[0].fileName = "holdout-crown-source-01-v1.png";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(leaked), /asset binding/u);
});

test("requires unknown and near-neighbor fixtures to use the abstention profile", () => {
  const value = corpus();
  value.truth.fixtures[8].expectedFields = { shade: "shade_a2" };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(value), /abstention profile/u);
});

test("rejects extra keys and registry-truth drift", () => {
  const extra = corpus();
  extra.registry.fixtures[0].expectedCaseType = "single_crown";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(extra), /invalid shape/u);

  const drift = corpus();
  drift.truth.fixtures[0].fixtureId = "holdout-16-v1";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(drift), /does not match/u);
});
