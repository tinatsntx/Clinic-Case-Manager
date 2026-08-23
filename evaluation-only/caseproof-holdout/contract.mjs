import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import {
  CASEPROOF_REQUIRED_REQUIREMENT_KEYS,
  CASEPROOF_SYNTHETIC_VISION_CONTRACT,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION
} from "../../ai-proxy/src/caseproof-synthetic-vision.js";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURES
} from "../../ai-proxy/src/caseproof-synthetic-vision-fixtures.js";

export const CASEPROOF_HOLDOUT_REGISTRY_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutRegistry.v1";
export const CASEPROOF_HOLDOUT_TRUTH_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutTruth.v1";
export const CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutFixtures.v1";

const REVIEW_SCHEMA_VERSION = CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION;
const SUPPORTED_FAMILIES = Object.freeze(
  CASEPROOF_SYNTHETIC_VISION_CONTRACT.caseTypes.filter((value) => value !== "unknown")
);
const STRATA = new Set(["supported", "unknown", "near_neighbor_negative"]);
const SOURCE_TYPES = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.sourceTypes);
const ARCHES = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.arches);
const FINDING_KINDS = new Set(["requirement", "quality", "consistency"]);
const PRESENCE_STATES = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.presenceStates);
const QUALITY_STATES = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.qualityStates);
const CONSISTENCY_STATES = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.consistencyStates);
const REQUIREMENT_KEYS = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.requirementKeys);
const QUALITY_KEYS = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.qualityKeys);
const CONSISTENCY_KEYS = new Set(CASEPROOF_SYNTHETIC_VISION_CONTRACT.consistencyKeys);
const REQUIRED_FIELD_KEYS = CASEPROOF_SYNTHETIC_VISION_CONTRACT.requiredFieldKeys;
const REQUIRED_REQUIREMENTS = Object.freeze({
  ...CASEPROOF_REQUIRED_REQUIREMENT_KEYS,
  unknown: Object.freeze(["rx_document"])
});
const FIELD_VALUES = Object.freeze(Object.fromEntries(
  Object.entries(CASEPROOF_SYNTHETIC_VISION_CONTRACT.fieldValues)
    .map(([key, values]) => [key, new Set(values)])
));
const SUPPORTED_SOURCE_COUNTS = Object.freeze({
  single_crown: Object.freeze({ rx_document: 1, impression: 3, bite_registration: 1 }),
  partial_denture: Object.freeze({ rx_document: 1, model: 3, bite_registration: 1 }),
  implant_crown: Object.freeze({
    rx_document: 1, impression: 2, bite_registration: 1, component_evidence: 1
  }),
  complete_denture: Object.freeze({ rx_document: 1, model: 3, bite_registration: 1 })
});
const NEAR_NEIGHBOR_SOURCE_TYPES = Object.freeze([
  "model", "impression", "impression", "bite_registration", "unknown"
]);
const CALIBRATION_FIXTURE_IDS = new Set(Object.keys(CASEPROOF_SYNTHETIC_VISION_FIXTURES));
const CALIBRATION_ASSET_HASHES = new Set(Object.values(CASEPROOF_SYNTHETIC_VISION_FIXTURES)
  .flatMap((fixture) => fixture.assets.map((asset) => asset.sha256)));
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_FIXTURE_IMAGE_BYTES = 16 * 1024 * 1024;
const HASH = /^[0-9a-f]{64}$/u;
const FIXTURE_ID = /^holdout-(0[1-9]|1[0-6])-v([1-9][0-9]*)$/u;
const FIXTURE_VERSION = /^holdout-(0[1-9]|1[0-6])\.v([1-9][0-9]*)$/u;
const ASSET_ID = /^asset-0[1-5]$/u;
const ASSET_VERSION = /^asset-0[1-5]\.v[1-9][0-9]*$/u;
const FILE_NAME = /^holdout-(0[1-9]|1[0-6])-source-(0[1-5])-v([1-9][0-9]*)\.png$/u;
const EVIDENCE_ID = /^evidence:source-0[1-5]$/u;
const CODE = /^[a-z][a-z0-9_]{0,63}$/u;
const ANSWER_LEAK = /(crown|implant|partial|denture|upper|lower|bite|impression|model|rx|defect|conflict)/iu;

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
}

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

function exactUnique(values, expected) {
  return values.length === expected.length &&
    new Set(values).size === values.length &&
    expected.every((value) => values.includes(value));
}

function stringArray(value, label, { min = 0, max = 32 } = {}) {
  if (!Array.isArray(value) || value.length < min || value.length > max ||
      value.some((item) => typeof item !== "string" || !CODE.test(item)) ||
      new Set(value).size !== value.length) {
    throw new Error(`${label} is invalid.`);
  }
  return [...value];
}

function boundedFieldRecord(value, label) {
  const item = record(value, label);
  if (Object.keys(item).length > Object.keys(FIELD_VALUES).length || Object.entries(item).some(([key, entry]) =>
    !FIELD_VALUES[key]?.has(entry))) {
    throw new Error(`${label} is invalid.`);
  }
  return { ...item };
}

function sourceArchIsValid(sourceType, arch) {
  if (sourceType === "rx_document" || sourceType === "component_evidence") return arch === "not_applicable";
  if (sourceType === "bite_registration") return arch === "bite";
  if (sourceType === "impression" || sourceType === "model") return arch === "upper" || arch === "lower";
  return sourceType === "unknown" && arch === "unknown";
}

function findingContract(kind) {
  if (kind === "requirement") return { keys: REQUIREMENT_KEYS, states: PRESENCE_STATES };
  if (kind === "quality") return { keys: QUALITY_KEYS, states: QUALITY_STATES };
  if (kind === "consistency") return { keys: CONSISTENCY_KEYS, states: CONSISTENCY_STATES };
  return null;
}

function hasExactSourceCounts(caseType, sources) {
  const actual = sources.reduce((counts, source) => {
    counts[source.sourceType] = (counts[source.sourceType] ?? 0) + 1;
    return counts;
  }, {});
  const expected = SUPPORTED_SOURCE_COUNTS[caseType];
  if (!expected || Object.keys(actual).length !== Object.keys(expected).length ||
      Object.entries(expected).some(([key, count]) => actual[key] !== count)) return false;
  const physical = sources.filter((source) => source.sourceType === "impression" || source.sourceType === "model");
  return physical.some((source) => source.arch === "upper") && physical.some((source) => source.arch === "lower");
}

function acceptedStateIsBlocking(kind, key, state) {
  if (kind === "requirement") return state === "appears_missing" || state === "unclear";
  if (kind === "consistency") return state === "conflict" || state === "unclear";
  if (kind !== "quality") return false;
  if (["design_marking_visibility", "bite_capture", "component_label_legibility"].includes(key)) {
    return state === "not_observed" || state === "unclear";
  }
  return state === "observed" || state === "unclear";
}

function readAndVerifyAssets(assetsDirectory, registry) {
  if (typeof assetsDirectory !== "string" || !assetsDirectory.trim()) {
    throw new Error("Holdout assets directory is required.");
  }
  const directory = resolve(assetsDirectory);
  const expectedFiles = registry.fixtures.flatMap((fixture) => fixture.assets.map((asset) => asset.fileName)).sort();
  let actualFiles;
  try {
    const entries = readdirSync(directory, { withFileTypes: true });
    if (entries.some((entry) => !entry.isFile())) {
      throw new Error("unsupported directory entry");
    }
    actualFiles = entries.map((entry) => entry.name).sort();
  } catch {
    throw new Error("Holdout assets directory is unavailable.");
  }
  if (!exactUnique(actualFiles, expectedFiles)) {
    throw new Error("Holdout asset directory does not exactly match the registry.");
  }
  for (const fixture of registry.fixtures) {
    let fixtureBytes = 0;
    for (const asset of fixture.assets) {
      let bytes;
      try {
        bytes = readFileSync(resolve(directory, asset.fileName));
      } catch {
        throw new Error("Holdout asset bytes are unavailable.");
      }
      if (bytes.length < PNG_SIGNATURE.length || bytes.length > MAX_IMAGE_BYTES ||
          !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
          createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
        throw new Error("Holdout asset bytes do not match the registry.");
      }
      fixtureBytes += bytes.length;
    }
    if (fixtureBytes > MAX_FIXTURE_IMAGE_BYTES) {
      throw new Error("Holdout fixture image bytes exceed the provider request limit.");
    }
  }
}

function validateRegistry(registry) {
  const value = exactKeys(registry, [
    "registryVersion", "schemaVersion", "fixtureSetVersion", "syntheticOnly", "runsPerFixture", "fixtures"
  ], "holdout registry");
  if (value.registryVersion !== CASEPROOF_HOLDOUT_REGISTRY_VERSION ||
      value.schemaVersion !== REVIEW_SCHEMA_VERSION ||
      value.fixtureSetVersion !== CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION ||
      value.syntheticOnly !== true || value.runsPerFixture !== 3 ||
      !Array.isArray(value.fixtures) || value.fixtures.length !== 16) {
    throw new Error("Holdout registry header is invalid.");
  }

  const seenFixtureIds = new Set();
  const seenHashes = new Set();
  const fixtures = value.fixtures.map((entry, fixtureIndex) => {
    const fixture = exactKeys(entry, ["fixtureId", "fixtureVersion", "assets"], `holdout fixture ${fixtureIndex + 1}`);
    const fixtureIdMatch = FIXTURE_ID.exec(fixture.fixtureId);
    const fixtureVersionMatch = FIXTURE_VERSION.exec(fixture.fixtureVersion);
    if (!fixtureIdMatch || !fixtureVersionMatch ||
        fixtureIdMatch[1] !== fixtureVersionMatch[1] || fixtureIdMatch[2] !== fixtureVersionMatch[2] ||
        ANSWER_LEAK.test(fixture.fixtureId) || ANSWER_LEAK.test(fixture.fixtureVersion) ||
        seenFixtureIds.has(fixture.fixtureId) || CALIBRATION_FIXTURE_IDS.has(fixture.fixtureId) ||
        !Array.isArray(fixture.assets) || fixture.assets.length !== 5) {
      throw new Error("Holdout fixture binding is invalid.");
    }
    seenFixtureIds.add(fixture.fixtureId);
    const fixtureOrdinal = fixtureIdMatch[1];
    const assets = fixture.assets.map((entryAsset, assetIndex) => {
      const asset = exactKeys(entryAsset, [
        "assetId", "assetVersion", "fileName", "mediaType", "sha256"
      ], `holdout asset ${fixtureIndex + 1}:${assetIndex + 1}`);
      const assetOrdinal = String(assetIndex + 1).padStart(2, "0");
      const fileNameMatch = FILE_NAME.exec(asset.fileName);
      const expectedAssetVersion = fileNameMatch
        ? `asset-${assetOrdinal}.v${fileNameMatch[3]}`
        : null;
      if (asset.assetId !== `asset-${assetOrdinal}` || asset.assetVersion !== expectedAssetVersion ||
          !ASSET_ID.test(asset.assetId) || !ASSET_VERSION.test(asset.assetVersion) ||
          fileNameMatch?.[1] !== fixtureOrdinal || fileNameMatch?.[2] !== assetOrdinal ||
          asset.mediaType !== "image/png" || !HASH.test(asset.sha256) ||
          ANSWER_LEAK.test(asset.fileName) || seenHashes.has(asset.sha256) || CALIBRATION_ASSET_HASHES.has(asset.sha256)) {
        throw new Error("Holdout asset binding is invalid.");
      }
      seenHashes.add(asset.sha256);
      return { ...asset };
    });
    return { fixtureId: fixture.fixtureId, fixtureVersion: fixture.fixtureVersion, assets };
  });
  if (!exactUnique([...seenFixtureIds], Array.from({ length: 16 }, (_, index) =>
    `holdout-${String(index + 1).padStart(2, "0")}-v1`))) {
    throw new Error("Holdout fixture IDs must be the complete neutral v1 sequence.");
  }
  return { ...value, fixtures };
}

function validateTruth(truth, registry) {
  const value = exactKeys(truth, ["truthVersion", "schemaVersion", "fixtureSetVersion", "fixtures"], "holdout truth");
  if (value.truthVersion !== CASEPROOF_HOLDOUT_TRUTH_VERSION ||
      value.schemaVersion !== REVIEW_SCHEMA_VERSION ||
      value.fixtureSetVersion !== registry.fixtureSetVersion ||
      !Array.isArray(value.fixtures) || value.fixtures.length !== registry.fixtures.length) {
    throw new Error("Holdout truth header is invalid.");
  }

  const registryIds = registry.fixtures.map((fixture) => fixture.fixtureId);
  if (!exactUnique(value.fixtures.map((fixture) => fixture?.fixtureId), registryIds)) {
    throw new Error("Holdout truth does not match the registry.");
  }

  const fixtures = value.fixtures.map((entry, fixtureIndex) => {
    const fixture = exactKeys(entry, [
      "fixtureId", "stratum", "targetFamily", "caseType", "sources", "fields",
      "requiredFieldKeys", "requiredRequirements", "criticalFindings"
    ], `holdout truth fixture ${fixtureIndex + 1}`);
    if (!STRATA.has(fixture.stratum) ||
        !(fixture.targetFamily === null || SUPPORTED_FAMILIES.includes(fixture.targetFamily)) ||
        ![...SUPPORTED_FAMILIES, "unknown"].includes(fixture.caseType) ||
        !Array.isArray(fixture.sources) || fixture.sources.length !== 5 ||
        !Array.isArray(fixture.criticalFindings) || fixture.criticalFindings.length > 8) {
      throw new Error("Holdout truth fixture is invalid.");
    }
    if (fixture.stratum === "supported" &&
        (fixture.targetFamily !== fixture.caseType || !SUPPORTED_FAMILIES.includes(fixture.caseType))) {
      throw new Error("Supported holdout truth is invalid.");
    }
    if (fixture.stratum === "unknown" && (fixture.targetFamily !== null || fixture.caseType !== "unknown")) {
      throw new Error("Unknown holdout truth is invalid.");
    }
    if (fixture.stratum === "near_neighbor_negative" &&
        (!SUPPORTED_FAMILIES.includes(fixture.targetFamily) || fixture.caseType !== "unknown")) {
      throw new Error("Near-neighbor holdout truth is invalid.");
    }

    const sources = fixture.sources.map((entrySource, sourceIndex) => {
      const source = exactKeys(entrySource, ["evidenceId", "sourceType", "arch"],
        `holdout truth source ${fixtureIndex + 1}:${sourceIndex + 1}`);
      if (source.evidenceId !== `evidence:source-${String(sourceIndex + 1).padStart(2, "0")}` ||
          !EVIDENCE_ID.test(source.evidenceId) || !SOURCE_TYPES.has(source.sourceType) || !ARCHES.has(source.arch) ||
          !sourceArchIsValid(source.sourceType, source.arch)) {
        throw new Error("Holdout truth source is invalid.");
      }
      return { ...source };
    });
    if (fixture.stratum === "supported" && !hasExactSourceCounts(fixture.caseType, sources)) {
      throw new Error("Supported holdout sources are invalid.");
    }
    if (fixture.stratum === "unknown" && sources.some((source) => source.sourceType !== "unknown")) {
      throw new Error("Generic unknown holdout sources must be fully abstaining.");
    }
    if (fixture.stratum === "near_neighbor_negative" &&
        (sources.some((source, index) => source.sourceType !== NEAR_NEIGHBOR_SOURCE_TYPES[index]) ||
         sources[1].arch === sources[2].arch)) {
      throw new Error("Near-neighbor holdout sources are invalid.");
    }

    const fields = boundedFieldRecord(fixture.fields, "holdout fields");
    const requiredFieldKeys = stringArray(fixture.requiredFieldKeys, "holdout required field keys", { max: 12 });
    const requiredRequirements = stringArray(fixture.requiredRequirements, "holdout requirement keys", { min: 1, max: 12 });
    if (!exactUnique(requiredFieldKeys, REQUIRED_FIELD_KEYS[fixture.caseType]) ||
        !exactUnique(Object.keys(fields), REQUIRED_FIELD_KEYS[fixture.caseType]) ||
        !exactUnique(requiredRequirements, REQUIRED_REQUIREMENTS[fixture.caseType])) {
      throw new Error("Holdout fields or requirements do not match the live case contract.");
    }
    if (fixture.caseType === "unknown" && Object.keys(fields).length !== 0) {
      throw new Error("Unknown holdout truth must use the bounded abstention profile.");
    }
    const seenFindings = new Set();
    const criticalFindings = fixture.criticalFindings.map((entryFinding) => {
      const finding = exactKeys(entryFinding, ["kind", "key", "acceptedStates"], "holdout critical finding");
      const contract = findingContract(finding.kind);
      const acceptedStates = stringArray(finding.acceptedStates, "holdout accepted states", { min: 1, max: 4 });
      const findingId = `${finding.kind}:${finding.key}`;
      if (!FINDING_KINDS.has(finding.kind) || !contract?.keys.has(finding.key) ||
          acceptedStates.some((state) => !contract.states.has(state)) ||
          (finding.kind === "requirement" && !requiredRequirements.includes(finding.key)) ||
          acceptedStates.some((state) => !acceptedStateIsBlocking(finding.kind, finding.key, state)) ||
          seenFindings.has(findingId)) {
        throw new Error("Holdout critical finding is invalid.");
      }
      seenFindings.add(findingId);
      return { kind: finding.kind, key: finding.key, acceptedStates };
    });
    if (fixture.stratum === "supported" && criticalFindings.length < 1) {
      throw new Error("Supported holdout truth requires a deliberate critical finding.");
    }
    if (fixture.caseType === "unknown" &&
        (criticalFindings.length !== 1 || criticalFindings[0].kind !== "consistency" ||
         criticalFindings[0].key !== "case_type_match" ||
         !exactUnique(criticalFindings[0].acceptedStates, ["unclear"]))) {
      throw new Error("Unknown holdout truth must require explicit case-type abstention.");
    }
    return { ...fixture, sources, fields, requiredFieldKeys, requiredRequirements, criticalFindings };
  });

  const supported = fixtures.filter((fixture) => fixture.stratum === "supported");
  const unknown = fixtures.filter((fixture) => fixture.stratum === "unknown");
  const negatives = fixtures.filter((fixture) => fixture.stratum === "near_neighbor_negative");
  if (supported.length !== 8 || unknown.length !== 4 || negatives.length !== 4 ||
      SUPPORTED_FAMILIES.some((family) => supported.filter((fixture) => fixture.targetFamily === family).length !== 2) ||
      !exactUnique(negatives.map((fixture) => fixture.targetFamily), SUPPORTED_FAMILIES)) {
    throw new Error("Holdout strata are not family-balanced.");
  }
  return { ...value, fixtures };
}

export function admitCaseProofSyntheticVisionHoldoutCorpus(input) {
  const { registry, truth, assetsDirectory } = exactKeys(
    input, ["registry", "truth", "assetsDirectory"], "holdout admission input"
  );
  const admittedRegistry = validateRegistry(registry);
  readAndVerifyAssets(assetsDirectory, admittedRegistry);
  const admittedTruth = validateTruth(truth, admittedRegistry);
  return deepFreeze({
    corpusKind: "holdout",
    fixtureCount: 16,
    runCount: 48,
    registry: admittedRegistry,
    truth: admittedTruth
  });
}
