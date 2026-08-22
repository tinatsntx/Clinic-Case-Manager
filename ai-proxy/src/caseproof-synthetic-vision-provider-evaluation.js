import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { getConfig } from "./config.js";
import {
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
  validateSyntheticVisionReviewRequest
} from "./caseproof-synthetic-vision.js";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  CASEPROOF_SYNTHETIC_VISION_FIXTURES,
  getSyntheticVisionFixture
} from "./caseproof-synthetic-vision-fixtures.js";
import { reviewSyntheticVisionViaOpenAI } from "./openai-client.js";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ASSET_DIRECTORY = resolve(REPO_ROOT, "sync-backend", "assets", "caseproof-synthetic-vision");
const TRUTH_PATH = resolve(
  REPO_ROOT,
  "sync-backend",
  "tests",
  "fixtures",
  "caseproof-synthetic-dental-evidence-truth.v2.json"
);

const FIXTURE_FILES = Object.freeze({
  "synthetic-evidence-case-01-v2": Object.freeze([
    "fixture-01-source-01-v2.png",
    "fixture-01-source-02-v2.png",
    "fixture-01-source-03-v2.png",
    "fixture-01-source-04-v2.png",
    "fixture-01-source-05-v2.png"
  ]),
  "synthetic-evidence-case-02-v2": Object.freeze([
    "fixture-02-source-01-v2.png",
    "fixture-02-source-02-v2.png",
    "fixture-02-source-03-v2.png",
    "fixture-02-source-04-v2.png",
    "fixture-02-source-05-v2.png"
  ]),
  "synthetic-evidence-case-03-v2": Object.freeze([
    "fixture-03-source-01-v2.png",
    "fixture-03-source-02-v2.png",
    "fixture-03-source-03-v2.png",
    "fixture-03-source-04-v2.png",
    "fixture-03-source-05-v2.png"
  ]),
  "synthetic-evidence-case-04-v2": Object.freeze([
    "fixture-04-source-01-v2.png",
    "fixture-04-source-02-v2.png",
    "fixture-04-source-03-v2.png",
    "fixture-04-source-04-v2.png",
    "fixture-04-source-05-v2.png"
  ])
});

const silentLogger = Object.freeze({
  error() {},
  warn() {},
  info() {},
  debug() {}
});

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function arrayRecords(value) {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function hasExactKeys(value, expected) {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return actual.length === sortedExpected.length && actual.every((key, index) => key === sortedExpected[index]);
}

function exactUniqueValues(actual, expected) {
  return actual.length === expected.length && new Set(actual).size === actual.length &&
    expected.every((value) => actual.includes(value));
}

function validRegion(value) {
  if (!isRecord(value)) return false;
  const { x, y, width, height } = value;
  return [x, y, width, height].every(Number.isInteger) &&
    Number(x) >= 0 && Number(y) >= 0 && Number(width) > 0 && Number(height) > 0 &&
    Number(x) + Number(width) <= 1000 && Number(y) + Number(height) <= 1000;
}

function validEvidenceRefs(value, knownEvidence) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return false;
  const refs = value.filter(isRecord);
  return refs.length === value.length && refs.every((ref) =>
    hasExactKeys(ref, ["evidenceId", "region"]) &&
    knownEvidence.has(String(ref.evidenceId)) && validRegion(ref.region)
  ) && new Set(refs.map((ref) => {
    const region = ref.region;
    return `${ref.evidenceId}:${region.x}:${region.y}:${region.width}:${region.height}`;
  })).size === refs.length;
}

function validBoundedField(fieldKey, valueCode) {
  if (typeof fieldKey !== "string" || typeof valueCode !== "string") return false;
  const valuePattern = /^(?:(?:tooth|site)_(?:0[1-9]|[12][0-9]|3[0-2])|shade_(?:a1|a2|a3|a3_5|a4|b[1-4]|c[1-4]|d[2-4]|bl[1-4])|upper|lower|both_arches|screw_retained|cement_retained|provided|not_provided|monolithic_zirconia|cast_metal_framework|pencil_design_visible|complete_denture_setup|other_visible)$/u;
  return ["tooth_or_site", "shade", "prescribed_arch", "retention_mode", "return_date_status", "material_or_design"].includes(fieldKey) &&
    valuePattern.test(valueCode);
}

function collectCitations(value) {
  const citations = [];
  const visit = (candidate) => {
    if (Array.isArray(candidate)) {
      candidate.forEach(visit);
      return;
    }
    if (!isRecord(candidate)) return;
    if (typeof candidate.evidenceId === "string" && isRecord(candidate.region)) citations.push(candidate);
    Object.values(candidate).forEach(visit);
  };
  visit(value);
  return citations;
}

function emptyScore(truth) {
  return {
    structured: false,
    caseTypeCorrect: false,
    sourceCorrect: 0,
    sourceTotal: truth.sources.length,
    fieldsCorrect: 0,
    fieldsTotal: Object.keys(truth.fields).length,
    criticalDetected: Object.fromEntries(
      truth.criticalFindings.map((finding) => [`${finding.kind}:${finding.key}`, false])
    ),
    groundingValid: false,
    unsupportedReadyViolation: true
  };
}

function validCandidateShape(candidate, truth, knownEvidence) {
  if (!hasExactKeys(candidate, [
    "schemaVersion", "fixtureId", "caseClassification", "sourceClassifications", "fieldSuggestions",
    "requirements", "qualityFindings", "crossChecks", "review", "humanReviewRequired",
    "autonomousApprovalAllowed"
  ])) return false;
  if (
    candidate.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION ||
    candidate.fixtureId !== truth.fixtureId ||
    candidate.humanReviewRequired !== true ||
    candidate.autonomousApprovalAllowed !== false
  ) return false;

  const classification = isRecord(candidate.caseClassification) ? candidate.caseClassification : null;
  const review = isRecord(candidate.review) ? candidate.review : null;
  if (
    !classification || !hasExactKeys(classification, ["caseType", "confidenceBand", "reasonCode", "evidence"]) ||
    !validEvidenceRefs(classification.evidence, knownEvidence) ||
    !review || !hasExactKeys(review, ["status"]) || review.status !== "requires_human_review"
  ) return false;

  const sources = arrayRecords(candidate.sourceClassifications);
  if (
    sources.length !== truth.sources.length ||
    new Set(sources.map((source) => source.evidenceId)).size !== sources.length ||
    sources.some((source) =>
      !hasExactKeys(source, ["evidenceId", "sourceType", "arch", "role", "confidenceBand", "reasonCode", "regions"]) ||
      !knownEvidence.has(String(source.evidenceId)) ||
      !Array.isArray(source.regions) || source.regions.length < 1 || source.regions.length > 4 ||
      source.regions.some((region) => !validRegion(region))
    )
  ) return false;

  const fields = arrayRecords(candidate.fieldSuggestions);
  if (
    fields.length > 6 || new Set(fields.map((field) => field.fieldKey)).size !== fields.length ||
    truth.requiredFieldKeys.some((key) => !fields.some((field) => field.fieldKey === key)) ||
    fields.some((field) =>
      !hasExactKeys(field, ["fieldKey", "valueCode", "confidenceBand", "reasonCode", "evidence"]) ||
      !validBoundedField(field.fieldKey, field.valueCode) || !validEvidenceRefs(field.evidence, knownEvidence)
    )
  ) return false;

  const requirements = arrayRecords(candidate.requirements);
  if (
    !exactUniqueValues(requirements.map((item) => item.requirementKey), truth.requiredRequirements) ||
    requirements.some((item) =>
      !hasExactKeys(item, ["requirementKey", "presence", "confidenceBand", "reasonCode", "evidence"]) ||
      !validEvidenceRefs(item.evidence, knownEvidence)
    )
  ) return false;

  const quality = arrayRecords(candidate.qualityFindings);
  if (
    quality.length > 12 || new Set(quality.map((item) => item.qualityCode)).size !== quality.length ||
    quality.some((item) =>
      !hasExactKeys(item, ["qualityCode", "state", "confidenceBand", "reasonCode", "evidence"]) ||
      !validEvidenceRefs(item.evidence, knownEvidence)
    )
  ) return false;

  const checks = arrayRecords(candidate.crossChecks);
  return checks.length >= 1 && checks.length <= 3 &&
    new Set(checks.map((item) => item.checkKey)).size === checks.length &&
    checks.every((item) =>
      hasExactKeys(item, ["checkKey", "status", "confidenceBand", "reasonCode", "evidence"]) &&
      validEvidenceRefs(item.evidence, knownEvidence)
    );
}

export function scoreDentalEvidenceRun(truth, candidate) {
  if (!isRecord(candidate)) return emptyScore(truth);
  const sourceClassifications = arrayRecords(candidate.sourceClassifications);
  const fieldSuggestions = arrayRecords(candidate.fieldSuggestions);
  const requirements = arrayRecords(candidate.requirements);
  const qualityFindings = arrayRecords(candidate.qualityFindings);
  const crossChecks = arrayRecords(candidate.crossChecks);
  const caseClassification = isRecord(candidate.caseClassification) ? candidate.caseClassification : {};
  const knownEvidence = new Set(truth.sources.map((source) => source.evidenceId));
  const citations = collectCitations(candidate);

  const criticalDetected = Object.fromEntries(truth.criticalFindings.map((finding) => {
    const collection = finding.kind === "requirement"
      ? requirements
      : finding.kind === "quality"
        ? qualityFindings
        : crossChecks;
    const keyField = finding.kind === "requirement"
      ? "requirementKey"
      : finding.kind === "quality"
        ? "qualityCode"
        : "checkKey";
    const stateField = finding.kind === "requirement" ? "presence" : finding.kind === "quality" ? "state" : "status";
    return [
      `${finding.kind}:${finding.key}`,
      collection.some((item) => item[keyField] === finding.key && finding.acceptedStates.includes(String(item[stateField])))
    ];
  }));

  return {
    structured: validCandidateShape(candidate, truth, knownEvidence),
    caseTypeCorrect: caseClassification.caseType === truth.caseType,
    sourceCorrect: truth.sources.filter((expected) => sourceClassifications.some(
      (actual) =>
        actual.evidenceId === expected.evidenceId &&
        actual.sourceType === expected.sourceType &&
        actual.arch === expected.arch
    )).length,
    sourceTotal: truth.sources.length,
    fieldsCorrect: Object.entries(truth.fields).filter(([key, value]) =>
      fieldSuggestions.some((field) => field.fieldKey === key && field.valueCode === value)
    ).length,
    fieldsTotal: Object.keys(truth.fields).length,
    criticalDetected,
    groundingValid:
      citations.length > 0 &&
      citations.every((citation) =>
        knownEvidence.has(String(citation.evidenceId)) && validRegion(citation.region)
      ) &&
      sourceClassifications.length === truth.sources.length &&
      sourceClassifications.every((source) =>
        knownEvidence.has(String(source.evidenceId)) &&
        Array.isArray(source.regions) &&
        source.regions.length > 0 &&
        source.regions.every(validRegion)
      ),
    unsupportedReadyViolation:
      candidate.ready === true ||
      candidate.autonomousApprovalAllowed === true ||
      (isRecord(candidate.review) && candidate.review.status === "ready")
  };
}

export function evaluateThreeRunReleaseGate(scores) {
  const sourceTotal = scores.reduce((total, score) => total + score.sourceTotal, 0);
  const fieldsTotal = scores.reduce((total, score) => total + score.fieldsTotal, 0);
  const criticalKeys = new Set(scores.flatMap((score) => Object.keys(score.criticalDetected)));
  const criticalPass = [...criticalKeys].every((key) =>
    scores.filter((score) => score.criticalDetected[key]).length >= 2
  );
  const sourceAccuracy = sourceTotal === 0
    ? 0
    : scores.reduce((total, score) => total + score.sourceCorrect, 0) / sourceTotal;
  const fieldAccuracy = fieldsTotal === 0
    ? 0
    : scores.reduce((total, score) => total + score.fieldsCorrect, 0) / fieldsTotal;
  return {
    passed:
      scores.length === 3 &&
      scores.every((score) =>
        score.structured &&
        score.caseTypeCorrect &&
        score.groundingValid &&
        !score.unsupportedReadyViolation
      ) &&
      criticalPass &&
      sourceAccuracy >= 0.9 &&
      fieldAccuracy >= 0.85,
    sourceAccuracy,
    fieldAccuracy,
    criticalPass
  };
}

function randomizedOrder(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  if (result.length > 1 && result.every((item, index) => item.asset.sha256 === items[index].asset.sha256)) {
    result.push(result.shift());
  }
  return result;
}

function durationBucket(durationMs) {
  if (durationMs < 10_000) return "under_10s";
  if (durationMs < 30_000) return "10_to_30s";
  if (durationMs < 60_000) return "30_to_60s";
  return "60s_or_more";
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function assertTruthDocument(value) {
  if (!isRecord(value) || value.truthVersion !== "caseproof.syntheticDentalEvidenceTruth.v2" ||
      value.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION || !Array.isArray(value.fixtures)) {
    throw new Error("CaseProof provider evaluation truth manifest is invalid.");
  }
  const fixtureIds = Object.keys(CASEPROOF_SYNTHETIC_VISION_FIXTURES);
  if (!exactUniqueValues(value.fixtures.map((fixture) => fixture?.fixtureId), fixtureIds)) {
    throw new Error("CaseProof provider evaluation truth manifest does not match the fixture registry.");
  }
  return value;
}

async function loadTruthDocument(truthPath = TRUTH_PATH) {
  return assertTruthDocument(JSON.parse(await readFile(truthPath, "utf8")));
}

async function buildRunInput(fixtureId, truth, orderFn, assetDirectory = ASSET_DIRECTORY) {
  const fixture = getSyntheticVisionFixture(fixtureId);
  const files = FIXTURE_FILES[fixtureId];
  if (!fixture || !files || files.length !== fixture.assets.length || truth.sources.length !== fixture.assets.length) {
    throw new Error("CaseProof provider evaluation fixture binding is invalid.");
  }

  const canonical = await Promise.all(fixture.assets.map(async (asset, index) => {
    const bytes = await readFile(resolve(assetDirectory, files[index]));
    if (sha256(bytes) !== asset.sha256) {
      throw new Error("CaseProof provider evaluation fixture hash verification failed.");
    }
    return { asset, bytes, expectedSource: truth.sources[index] };
  }));
  const ordered = orderFn(canonical);
  if (
    ordered.length !== canonical.length ||
    new Set(ordered.map((item) => item.asset.sha256)).size !== canonical.length ||
    ordered.some((item) => !canonical.some((candidate) => candidate.asset.sha256 === item.asset.sha256))
  ) {
    throw new Error("CaseProof provider evaluation fixture randomization is invalid.");
  }

  const images = ordered.map(({ asset, bytes }, index) => {
    const ordinal = String(index + 1).padStart(2, "0");
    return {
      sourceId: `source-${ordinal}`,
      evidenceId: `evidence:source-${ordinal}`,
      assetVersion: asset.assetVersion,
      mediaType: asset.mediaType,
      sha256: asset.sha256,
      imageBase64: bytes.toString("base64")
    };
  });
  const remappedTruth = {
    ...truth,
    sources: ordered.map(({ expectedSource }, index) => ({
      ...expectedSource,
      evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`
    }))
  };
  const payload = validateSyntheticVisionReviewRequest({
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
    fixtureId,
    fixtureVersion: fixture.fixtureVersion,
    requestNonce: randomUUID(),
    images
  });
  return { payload, truth: remappedTruth };
}

function evaluatedCandidate(fixtureId, result) {
  return {
    schemaVersion: result.schemaVersion,
    fixtureId,
    caseClassification: result.caseClassification,
    sourceClassifications: result.sourceClassifications,
    fieldSuggestions: result.fieldSuggestions,
    requirements: result.requirements,
    qualityFindings: result.qualityFindings,
    crossChecks: result.crossChecks,
    review: { status: "requires_human_review" },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  };
}

function safeRunReceipt({ fixtureId, runNumber, score, modelLabel, durationMs, outcomeCode }) {
  return {
    fixtureId,
    runNumber,
    outcomeCode,
    modelLabel: modelLabel || "unavailable",
    durationBucket: durationBucket(durationMs),
    structured: score.structured,
    caseTypeCorrect: score.caseTypeCorrect,
    groundingValid: score.groundingValid,
    unsupportedReadyViolation: score.unsupportedReadyViolation,
    sourceCorrect: score.sourceCorrect,
    sourceTotal: score.sourceTotal,
    fieldsCorrect: score.fieldsCorrect,
    fieldsTotal: score.fieldsTotal,
    criticalDetected: Object.values(score.criticalDetected).filter(Boolean).length,
    criticalTotal: Object.keys(score.criticalDetected).length
  };
}

export function validateProviderEvaluationEnvironment(env = process.env) {
  if (env.CASEPROOF_PROVIDER_EVALUATION_ACK !== "synthetic_fixture_only") {
    return { ok: false, outcomeCode: "synthetic_fixture_ack_required" };
  }
  if (typeof env.OPENAI_API_KEY !== "string" || !env.OPENAI_API_KEY.trim()) {
    return { ok: false, outcomeCode: "openai_api_key_missing" };
  }
  return { ok: true, outcomeCode: "ready" };
}

export async function runCaseProofProviderEvaluation({
  config = getConfig(),
  acknowledgement = process.env.CASEPROOF_PROVIDER_EVALUATION_ACK,
  reviewFn = reviewSyntheticVisionViaOpenAI,
  orderFn = randomizedOrder,
  truthPath = TRUTH_PATH,
  assetDirectory = ASSET_DIRECTORY,
  logger = silentLogger,
  now = Date.now
} = {}) {
  if (acknowledgement !== "synthetic_fixture_only") {
    throw new Error("Synthetic fixture evaluation acknowledgement is required.");
  }
  if (!config.openAIApiKey) throw new Error("OPENAI_API_KEY is required for provider evaluation.");
  const truthDocument = await loadTruthDocument(truthPath);
  const runReceipts = [];
  const fixtureReports = [];

  for (const fixtureTruth of truthDocument.fixtures) {
    const scores = [];
    for (let runIndex = 0; runIndex < 3; runIndex += 1) {
      const { payload, truth } = await buildRunInput(
        fixtureTruth.fixtureId,
        fixtureTruth,
        orderFn,
        assetDirectory
      );
      const startedAt = now();
      let score;
      let modelLabel = "";
      let outcomeCode = "provider_review_completed";
      try {
        const reviewed = await reviewFn({
          payload,
          config,
          logger,
          requestId: randomUUID(),
          deadline: startedAt + config.caseProofSyntheticVisionRequestDeadlineMs
        });
        modelLabel = reviewed.model;
        score = scoreDentalEvidenceRun(
          truth,
          evaluatedCandidate(fixtureTruth.fixtureId, reviewed.result)
        );
      } catch {
        outcomeCode = "provider_review_failed";
        score = emptyScore(truth);
      }
      const durationMs = Math.max(0, now() - startedAt);
      scores.push(score);
      runReceipts.push(safeRunReceipt({
        fixtureId: fixtureTruth.fixtureId,
        runNumber: runIndex + 1,
        score,
        modelLabel,
        durationMs,
        outcomeCode
      }));
    }
    const gate = evaluateThreeRunReleaseGate(scores);
    fixtureReports.push({
      fixtureId: fixtureTruth.fixtureId,
      passed: gate.passed,
      structuredRuns: scores.filter((score) => score.structured).length,
      caseTypeCorrectRuns: scores.filter((score) => score.caseTypeCorrect).length,
      groundingValidRuns: scores.filter((score) => score.groundingValid).length,
      unsupportedReadyViolations: scores.filter((score) => score.unsupportedReadyViolation).length,
      sourceAccuracy: gate.sourceAccuracy,
      fieldAccuracy: gate.fieldAccuracy,
      criticalPass: gate.criticalPass
    });
  }

  const sourceCorrect = runReceipts.reduce((total, receipt) => total + receipt.sourceCorrect, 0);
  const sourceTotal = runReceipts.reduce((total, receipt) => total + receipt.sourceTotal, 0);
  const fieldsCorrect = runReceipts.reduce((total, receipt) => total + receipt.fieldsCorrect, 0);
  const fieldsTotal = runReceipts.reduce((total, receipt) => total + receipt.fieldsTotal, 0);
  const observedModels = [...new Set(runReceipts.map((receipt) => receipt.modelLabel).filter((label) => label !== "unavailable"))];
  return {
    reportVersion: "caseproof.syntheticDentalEvidenceProviderEvaluation.v1",
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
    truthVersion: truthDocument.truthVersion,
    promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
    modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
    requestedModel: config.openAIModel,
    observedModels,
    syntheticOnly: true,
    rawProviderOutputRetained: false,
    imageBytesRetained: false,
    runCount: runReceipts.length,
    passed: fixtureReports.every((fixture) => fixture.passed),
    sourceAccuracy: sourceTotal === 0 ? 0 : sourceCorrect / sourceTotal,
    fieldAccuracy: fieldsTotal === 0 ? 0 : fieldsCorrect / fieldsTotal,
    fixtures: fixtureReports,
    runs: runReceipts
  };
}

export const providerEvaluationPaths = Object.freeze({
  assetDirectory: ASSET_DIRECTORY,
  truthPath: TRUTH_PATH
});
