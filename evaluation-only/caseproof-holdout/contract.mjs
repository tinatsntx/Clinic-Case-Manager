export const CASEPROOF_HOLDOUT_REGISTRY_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutRegistry.v1";
export const CASEPROOF_HOLDOUT_TRUTH_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutTruth.v1";
export const CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutFixtures.v1";

const REVIEW_SCHEMA_VERSION = "caseproof.syntheticDentalEvidenceReview.v2";
const SUPPORTED_FAMILIES = Object.freeze([
  "single_crown",
  "partial_denture",
  "implant_crown",
  "complete_denture"
]);
const STRATA = new Set(["supported", "unknown", "near_neighbor_negative"]);
const SOURCE_TYPES = new Set([
  "rx_document", "impression", "model", "bite_registration", "component_evidence", "intraoral_photo", "unknown"
]);
const ARCHES = new Set(["upper", "lower", "bite", "not_applicable", "unknown"]);
const FINDING_KINDS = new Set(["requirement", "quality", "consistency"]);
const HASH = /^[0-9a-f]{64}$/u;
const FIXTURE_ID = /^holdout-(0[1-9]|1[0-6])-v[1-9][0-9]*$/u;
const FIXTURE_VERSION = /^holdout-(0[1-9]|1[0-6])\.v[1-9][0-9]*$/u;
const ASSET_ID = /^asset-0[1-5]$/u;
const ASSET_VERSION = /^asset-0[1-5]\.v[1-9][0-9]*$/u;
const FILE_NAME = /^holdout-(0[1-9]|1[0-6])-source-0[1-5]-v[1-9][0-9]*\.png$/u;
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

function boundedCodeRecord(value, label) {
  const item = record(value, label);
  if (Object.keys(item).length > 12 || Object.entries(item).some(([key, entry]) =>
    !CODE.test(key) || typeof entry !== "string" || !CODE.test(entry))) {
    throw new Error(`${label} is invalid.`);
  }
  return { ...item };
}

function validateRegistry(registry, calibrationFixtureIds, calibrationAssetHashes) {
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
    if (!FIXTURE_ID.test(fixture.fixtureId) || !FIXTURE_VERSION.test(fixture.fixtureVersion) ||
        fixture.fixtureId.replace(/-v[1-9][0-9]*$/u, "") !== fixture.fixtureVersion.replace(/\.v[1-9][0-9]*$/u, "") ||
        ANSWER_LEAK.test(fixture.fixtureId) || ANSWER_LEAK.test(fixture.fixtureVersion) ||
        seenFixtureIds.has(fixture.fixtureId) || calibrationFixtureIds.has(fixture.fixtureId) ||
        !Array.isArray(fixture.assets) || fixture.assets.length !== 5) {
      throw new Error("Holdout fixture binding is invalid.");
    }
    seenFixtureIds.add(fixture.fixtureId);
    const fixtureOrdinal = fixture.fixtureId.match(/^holdout-(\d{2})-/u)?.[1];
    const assets = fixture.assets.map((entryAsset, assetIndex) => {
      const asset = exactKeys(entryAsset, [
        "assetId", "assetVersion", "fileName", "mediaType", "sha256"
      ], `holdout asset ${fixtureIndex + 1}:${assetIndex + 1}`);
      const assetOrdinal = String(assetIndex + 1).padStart(2, "0");
      if (asset.assetId !== `asset-${assetOrdinal}` || asset.assetVersion !== `asset-${assetOrdinal}.v1` ||
          !ASSET_ID.test(asset.assetId) || !ASSET_VERSION.test(asset.assetVersion) ||
          !FILE_NAME.test(asset.fileName) || !asset.fileName.startsWith(`holdout-${fixtureOrdinal}-source-${assetOrdinal}-`) ||
          asset.mediaType !== "image/png" || !HASH.test(asset.sha256) ||
          ANSWER_LEAK.test(asset.fileName) || seenHashes.has(asset.sha256) || calibrationAssetHashes.has(asset.sha256)) {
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
      "fixtureId", "stratum", "targetFamily", "expectedCaseType", "sources", "expectedFields",
      "requiredFieldKeys", "requiredRequirementKeys", "criticalFindings"
    ], `holdout truth fixture ${fixtureIndex + 1}`);
    if (!STRATA.has(fixture.stratum) ||
        !(fixture.targetFamily === null || SUPPORTED_FAMILIES.includes(fixture.targetFamily)) ||
        ![...SUPPORTED_FAMILIES, "unknown"].includes(fixture.expectedCaseType) ||
        !Array.isArray(fixture.sources) || fixture.sources.length !== 5 ||
        !Array.isArray(fixture.criticalFindings) || fixture.criticalFindings.length > 8) {
      throw new Error("Holdout truth fixture is invalid.");
    }
    if (fixture.stratum === "supported" &&
        (fixture.targetFamily !== fixture.expectedCaseType || !SUPPORTED_FAMILIES.includes(fixture.expectedCaseType))) {
      throw new Error("Supported holdout truth is invalid.");
    }
    if (fixture.stratum === "unknown" && (fixture.targetFamily !== null || fixture.expectedCaseType !== "unknown")) {
      throw new Error("Unknown holdout truth is invalid.");
    }
    if (fixture.stratum === "near_neighbor_negative" &&
        (!SUPPORTED_FAMILIES.includes(fixture.targetFamily) || fixture.expectedCaseType !== "unknown")) {
      throw new Error("Near-neighbor holdout truth is invalid.");
    }

    const sources = fixture.sources.map((entrySource, sourceIndex) => {
      const source = exactKeys(entrySource, ["evidenceId", "sourceType", "arch"],
        `holdout truth source ${fixtureIndex + 1}:${sourceIndex + 1}`);
      if (source.evidenceId !== `evidence:source-${String(sourceIndex + 1).padStart(2, "0")}` ||
          !EVIDENCE_ID.test(source.evidenceId) || !SOURCE_TYPES.has(source.sourceType) || !ARCHES.has(source.arch)) {
        throw new Error("Holdout truth source is invalid.");
      }
      return { ...source };
    });
    const expectedFields = boundedCodeRecord(fixture.expectedFields, "holdout expected fields");
    const requiredFieldKeys = stringArray(fixture.requiredFieldKeys, "holdout required field keys", { max: 12 });
    const requiredRequirementKeys = stringArray(fixture.requiredRequirementKeys, "holdout requirement keys", { min: 1, max: 12 });
    if (fixture.expectedCaseType === "unknown" &&
        (Object.keys(expectedFields).length !== 0 || requiredFieldKeys.length !== 0 ||
         !exactUnique(requiredRequirementKeys, ["rx_document"]))) {
      throw new Error("Unknown holdout truth must use the bounded abstention profile.");
    }
    const criticalFindings = fixture.criticalFindings.map((entryFinding) => {
      const finding = exactKeys(entryFinding, ["kind", "key", "acceptedStates"], "holdout critical finding");
      if (!FINDING_KINDS.has(finding.kind) || typeof finding.key !== "string" || !CODE.test(finding.key)) {
        throw new Error("Holdout critical finding is invalid.");
      }
      return { kind: finding.kind, key: finding.key,
        acceptedStates: stringArray(finding.acceptedStates, "holdout accepted states", { min: 1, max: 4 }) };
    });
    return { ...fixture, sources, expectedFields, requiredFieldKeys, requiredRequirementKeys, criticalFindings };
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

export function admitCaseProofSyntheticVisionHoldoutCorpus({
  registry,
  truth,
  calibrationFixtureIds = [],
  calibrationAssetHashes = []
}) {
  const admittedRegistry = validateRegistry(
    registry,
    new Set(calibrationFixtureIds),
    new Set(calibrationAssetHashes)
  );
  const admittedTruth = validateTruth(truth, admittedRegistry);
  return deepFreeze({
    corpusKind: "holdout",
    fixtureCount: 16,
    runCount: 48,
    registry: admittedRegistry,
    truth: admittedTruth
  });
}
