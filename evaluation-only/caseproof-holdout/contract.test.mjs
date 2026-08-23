import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import {
  admitCaseProofSyntheticVisionHoldoutCorpus,
  CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION,
  CASEPROOF_HOLDOUT_REGISTRY_VERSION,
  CASEPROOF_HOLDOUT_TRUTH_VERSION
} from "./contract.mjs";

const families = ["single_crown", "partial_denture", "implant_crown", "complete_denture"];
const requiredFields = {
  single_crown: ["tooth_or_site", "shade", "return_date_status", "material_or_design"],
  partial_denture: ["prescribed_arch", "return_date_status", "material_or_design"],
  implant_crown: ["tooth_or_site", "shade", "retention_mode", "return_date_status", "material_or_design"],
  complete_denture: ["prescribed_arch", "return_date_status", "material_or_design"]
};
const requirements = {
  single_crown: ["rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite", "impression_quality"],
  partial_denture: [
    "rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite",
    "partial_design", "rx_consistency"
  ],
  implant_crown: [
    "rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite",
    "implant_parts_confirmed", "impression_quality"
  ],
  complete_denture: [
    "rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite",
    "complete_design", "rx_consistency"
  ]
};
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const assetsDirectory = mkdtempSync(join(tmpdir(), "caseproof-holdout-"));

after(() => rmSync(assetsDirectory, { recursive: true, force: true }));

function fields(caseType) {
  if (caseType === "single_crown") {
    return {
      tooth_or_site: "tooth_14", shade: "shade_a2",
      return_date_status: "not_provided", material_or_design: "monolithic_zirconia"
    };
  }
  if (caseType === "partial_denture") {
    return {
      prescribed_arch: "lower", return_date_status: "not_provided",
      material_or_design: "cast_metal_framework"
    };
  }
  if (caseType === "implant_crown") {
    return {
      tooth_or_site: "site_19", shade: "shade_a3", retention_mode: "screw_retained",
      return_date_status: "not_provided", material_or_design: "monolithic_zirconia"
    };
  }
  return {
    prescribed_arch: "both_arches", return_date_status: "not_provided",
    material_or_design: "complete_denture_setup"
  };
}

function assetBytes(index) {
  return Buffer.concat([pngSignature, Buffer.from(`synthetic-holdout-asset-${index}`, "utf8")]);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function corpus() {
  const fixtures = Array.from({ length: 16 }, (_, index) => {
    const ordinal = String(index + 1).padStart(2, "0");
    return {
      fixtureId: `holdout-${ordinal}-v1`,
      fixtureVersion: `holdout-${ordinal}.v1`,
      assets: Array.from({ length: 5 }, (_, assetIndex) => {
        const source = String(assetIndex + 1).padStart(2, "0");
        const fileName = `holdout-${ordinal}-source-${source}-v1.png`;
        const bytes = assetBytes(index * 5 + assetIndex + 1);
        writeFileSync(join(assetsDirectory, fileName), bytes);
        return {
          assetId: `asset-${source}`,
          assetVersion: `asset-${source}.v1`,
          fileName,
          mediaType: "image/png",
          sha256: sha256(bytes)
        };
      })
    };
  });
  const truthFixtures = fixtures.map((fixture, index) => {
    const supported = index < 8;
    const genericUnknown = index >= 8 && index < 12;
    const family = supported ? families[Math.floor(index / 2)] : genericUnknown ? null : families[index - 12];
    const caseType = supported ? family : "unknown";
    const sourceTypes = genericUnknown
      ? ["unknown", "unknown", "unknown", "unknown", "unknown"]
      : supported
        ? family === "single_crown"
          ? ["rx_document", "impression", "impression", "bite_registration", "impression"]
          : family === "implant_crown"
            ? ["rx_document", "impression", "impression", "bite_registration", "component_evidence"]
            : ["rx_document", "model", "model", "bite_registration", "model"]
        : ["model", "impression", "impression", "bite_registration", "unknown"];
    return {
      fixtureId: fixture.fixtureId,
      stratum: supported ? "supported" : genericUnknown ? "unknown" : "near_neighbor_negative",
      targetFamily: family,
      caseType,
      sources: sourceTypes.map((sourceType, sourceIndex) => ({
        evidenceId: `evidence:source-${String(sourceIndex + 1).padStart(2, "0")}`,
        sourceType,
        arch: sourceType === "rx_document" || sourceType === "component_evidence"
          ? "not_applicable"
          : sourceType === "bite_registration"
            ? "bite"
            : sourceType === "unknown"
              ? "unknown"
              : sourceIndex % 2 === 0 ? "lower" : "upper"
      })),
      fields: supported ? fields(caseType) : {},
      requiredFieldKeys: supported ? [...requiredFields[caseType]] : [],
      requiredRequirements: supported ? [...requirements[caseType]] : ["rx_document"],
      criticalFindings: supported ? [{
        kind: "requirement", key: "requested_return_date", acceptedStates: ["appears_missing"]
      }] : [{ kind: "consistency", key: "case_type_match", acceptedStates: ["unclear"] }]
    };
  });
  return {
    assetsDirectory,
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
  value.registry.fixtures[0].assets[0].sha256 =
    "91d4062017a1621e989c8b9a4b292aef7745163ac72d956199136a081d074cd3";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(value), /asset binding/u);

  const optionalBypass = { ...corpus(), calibrationAssetHashes: [] };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(optionalBypass), /invalid shape/u);
});

test("binds every registry hash to an exact PNG file and rejects directory drift", () => {
  const wrongHash = corpus();
  wrongHash.registry.fixtures[0].assets[0].sha256 = sha256(Buffer.from("wrong", "utf8"));
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(wrongHash), /bytes do not match/u);

  const extraFile = join(assetsDirectory, "unexpected.png");
  writeFileSync(extraFile, pngSignature);
  try {
    assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(corpus()), /exactly match/u);
  } finally {
    rmSync(extraFile, { force: true });
  }
});

test("accepts a versioned replacement only when filename, metadata, and bytes agree", () => {
  const value = corpus();
  const asset = value.registry.fixtures[0].assets[0];
  const replacementName = "holdout-01-source-01-v2.png";
  const bytes = assetBytes(1);
  writeFileSync(join(assetsDirectory, replacementName), bytes);
  rmSync(join(assetsDirectory, asset.fileName));
  asset.fileName = replacementName;
  asset.assetVersion = "asset-01.v2";
  asset.sha256 = sha256(bytes);

  try {
    assert.doesNotThrow(() => admitCaseProofSyntheticVisionHoldoutCorpus(value));
  } finally {
    rmSync(join(assetsDirectory, replacementName), { force: true });
  }
});

test("rejects incomplete, unbalanced, or answer-leaking registries", () => {
  const incomplete = corpus();
  incomplete.registry.fixtures.pop();
  incomplete.truth.fixtures.pop();
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(incomplete), /registry header/u);

  const unbalanced = corpus();
  unbalanced.truth.fixtures[1].targetFamily = "partial_denture";
  unbalanced.truth.fixtures[1].caseType = "partial_denture";
  unbalanced.truth.fixtures[1].fields = fields("partial_denture");
  unbalanced.truth.fixtures[1].requiredFieldKeys = [...requiredFields.partial_denture];
  unbalanced.truth.fixtures[1].requiredRequirements = [...requirements.partial_denture];
  unbalanced.truth.fixtures[1].sources = [
    { evidenceId: "evidence:source-01", sourceType: "rx_document", arch: "not_applicable" },
    { evidenceId: "evidence:source-02", sourceType: "model", arch: "upper" },
    { evidenceId: "evidence:source-03", sourceType: "model", arch: "lower" },
    { evidenceId: "evidence:source-04", sourceType: "bite_registration", arch: "bite" },
    { evidenceId: "evidence:source-05", sourceType: "model", arch: "lower" }
  ];
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(unbalanced), /family-balanced/u);

  const leaked = corpus();
  leaked.registry.fixtures[0].assets[0].fileName = "holdout-crown-source-01-v1.png";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(leaked), /asset binding/u);

  const fileVersionDrift = corpus();
  fileVersionDrift.registry.fixtures[0].assets[0].fileName = "holdout-01-source-01-v2.png";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(fileVersionDrift), /asset binding/u);

  const declaredVersionDrift = corpus();
  declaredVersionDrift.registry.fixtures[0].assets[0].assetVersion = "asset-01.v2";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(declaredVersionDrift), /asset binding/u);

  const sourceOrdinalDrift = corpus();
  sourceOrdinalDrift.registry.fixtures[0].assets[0].fileName = "holdout-01-source-02-v1.png";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(sourceOrdinalDrift), /asset binding/u);

  const fixtureVersionDrift = corpus();
  fixtureVersionDrift.registry.fixtures[0].fixtureVersion = "holdout-01.v2";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(fixtureVersionDrift), /fixture binding/u);
});

test("requires unknown and near-neighbor fixtures to use the abstention profile", () => {
  const value = corpus();
  value.truth.fixtures[8].fields = { shade: "shade_a2" };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(value), /live case contract/u);

  const invalidNearNeighbor = corpus();
  invalidNearNeighbor.truth.fixtures[12].sources[4] = {
    evidenceId: "evidence:source-05",
    sourceType: "model",
    arch: "lower"
  };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(invalidNearNeighbor), /Near-neighbor/u);

  const duplicateImpressionArch = corpus();
  duplicateImpressionArch.truth.fixtures[12].sources[2].arch = "upper";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(duplicateImpressionArch), /Near-neighbor/u);
});

test("rejects extra keys and registry-truth drift", () => {
  const extra = corpus();
  extra.registry.fixtures[0].caseType = "single_crown";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(extra), /invalid shape/u);

  const drift = corpus();
  drift.truth.fixtures[0].fixtureId = "holdout-16-v1";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(drift), /does not match/u);
});

test("pins live field, requirement, source, and finding contracts", () => {
  const badField = corpus();
  badField.truth.fixtures[0].fields.tooth_or_site = "tooth_99";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badField), /fields is invalid/u);

  const badRequirements = corpus();
  badRequirements.truth.fixtures[0].requiredRequirements.pop();
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badRequirements), /live case contract/u);

  const badSource = corpus();
  badSource.truth.fixtures[0].sources[1].arch = "bite";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badSource), /truth source is invalid/u);

  const badFinding = corpus();
  badFinding.truth.fixtures[0].criticalFindings[0].acceptedStates = ["conflict"];
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badFinding), /critical finding is invalid/u);

  const impossibleRequirement = corpus();
  impossibleRequirement.truth.fixtures[0].criticalFindings[0].key = "complete_design";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(impossibleRequirement), /critical finding is invalid/u);

  const badComposition = corpus();
  badComposition.truth.fixtures[0].sources[4] = {
    evidenceId: "evidence:source-05", sourceType: "model", arch: "lower"
  };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badComposition), /Supported holdout sources/u);
});

test("requires explicit blockers for supported packets and exact abstention for unknowns", () => {
  const noBlocker = corpus();
  noBlocker.truth.fixtures[0].criticalFindings = [];
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(noBlocker), /deliberate critical finding/u);

  const nonBlocking = corpus();
  nonBlocking.truth.fixtures[0].criticalFindings[0].acceptedStates = ["appears_present"];
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(nonBlocking), /critical finding is invalid/u);

  const badUnknownFinding = corpus();
  badUnknownFinding.truth.fixtures[8].criticalFindings[0].key = "arch_match";
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(badUnknownFinding), /explicit case-type abstention/u);

  const prescriptionLeak = corpus();
  prescriptionLeak.truth.fixtures[12].sources[0] = {
    evidenceId: "evidence:source-01", sourceType: "rx_document", arch: "not_applicable"
  };
  assert.throws(() => admitCaseProofSyntheticVisionHoldoutCorpus(prescriptionLeak), /Near-neighbor/u);
});
