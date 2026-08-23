import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { request as httpsRequest } from "node:https";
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
import {
  reviewSyntheticVisionViaOpenAI,
  syntheticVisionFailureCode
} from "./openai-client.js";
import { providerEvaluationAudience } from "./github-actions-oidc.js";
import { providerEvaluationTiming } from "./provider-evaluation-timing.js";

export { providerEvaluationTiming } from "./provider-evaluation-timing.js";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ASSET_DIRECTORY = resolve(REPO_ROOT, "sync-backend", "assets", "caseproof-synthetic-vision");
const TRUTH_PATH = resolve(
  REPO_ROOT,
  "sync-backend",
  "tests",
  "fixtures",
  "caseproof-synthetic-dental-evidence-truth.v2.json"
);
const PROVIDER_EVALUATION_PROXY_PATH = "/v1/caseproof/provider-evaluation";
const PROVIDER_EVALUATION_PROXY_HOST = "clinic-case-manager-ai-proxy.onrender.com";
const PROVIDER_EVALUATION_RESPONSE_LIMIT = 256 * 1024;
const PROVIDER_EVALUATION_REQUEST_TIMEOUT_MS = 30 * 1000;
const PROVIDER_EVALUATION_TOTAL_TIMEOUT_MS = providerEvaluationTiming.clientTotalTimeoutMs;
const OFFICIAL_OPENAI_BASE_URL = "https://api.openai.com/v1";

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
    "fixture-02-source-04-v3.png",
    "fixture-02-source-05-v2.png"
  ]),
  "synthetic-evidence-case-03-v2": Object.freeze([
    "fixture-03-source-01-v2.png",
    "fixture-03-source-02-v2.png",
    "fixture-03-source-03-v2.png",
    "fixture-03-source-04-v3.png",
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
  return Array.isArray(value) && value.every(isRecord) ? value : [];
}

function hasExactKeys(value, expected) {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return actual.length === sortedExpected.length && actual.every((key, index) => key === sortedExpected[index]);
}

function validProviderEvaluationProxyUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "https:" &&
      url.hostname === PROVIDER_EVALUATION_PROXY_HOST &&
      url.port === "" &&
      url.pathname === PROVIDER_EVALUATION_PROXY_PATH &&
      url.search === "" && url.hash === "" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

function validOidcRequestUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "https:" && url.hostname.endsWith(".actions.githubusercontent.com") &&
      !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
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
  if (fieldKey === "tooth_or_site") return /^(?:tooth|site)_(?:0[1-9]|[12][0-9]|3[0-2])$/u.test(valueCode);
  if (fieldKey === "shade") return /^shade_(?:a1|a2|a3|a3_5|a4|b[1-4]|c[1-4]|d[2-4]|bl[1-4])$/u.test(valueCode);
  if (fieldKey === "prescribed_arch") return ["upper", "lower", "both_arches"].includes(valueCode);
  if (fieldKey === "retention_mode") return ["screw_retained", "cement_retained"].includes(valueCode);
  if (fieldKey === "return_date_status") return ["provided", "not_provided"].includes(valueCode);
  if (fieldKey === "material_or_design") {
    return [
      "monolithic_zirconia", "cast_metal_framework", "pencil_design_visible",
      "complete_denture_setup", "other_visible"
    ].includes(valueCode);
  }
  return false;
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
    requirementsComplete: false,
    caseTypeCorrect: false,
    sourceCorrect: 0,
    sourceTotal: truth.sources.length,
    fieldsCorrect: 0,
    expectedFieldsTotal: Object.keys(truth.fields).length,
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
    fields.some((field) =>
      !hasExactKeys(field, ["fieldKey", "valueCode", "confidenceBand", "reasonCode", "evidence"]) ||
      !validBoundedField(field.fieldKey, field.valueCode) || !validEvidenceRefs(field.evidence, knownEvidence)
    )
  ) return false;

  const requirements = arrayRecords(candidate.requirements);
  if (
    requirements.length < 1 || requirements.length > 12 ||
    new Set(requirements.map((item) => item.requirementKey)).size !== requirements.length ||
    !exactUniqueValues(
      requirements.map((item) => item.requirementKey),
      truth.requiredRequirements
    ) ||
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
    ) && validGroundedArchMatch(truth, checks);
}

function validGroundedArchMatch(truth, checks) {
  if (truth.caseType !== "partial_denture" && truth.caseType !== "complete_denture") return true;
  const archMatch = checks.find((check) => check.checkKey === "arch_match");
  if (!archMatch || !Array.isArray(archMatch.evidence)) return false;
  const citedIds = new Set(archMatch.evidence.filter(isRecord).map((ref) => String(ref.evidenceId)));
  const citedSources = truth.sources.filter((source) => citedIds.has(source.evidenceId));
  const hasRx = citedSources.some((source) => source.sourceType === "rx_document");
  const physicalArches = new Set(
    citedSources
      .filter((source) => source.sourceType === "impression" || source.sourceType === "model")
      .map((source) => source.arch)
  );
  return hasRx && (truth.caseType === "complete_denture"
    ? physicalArches.has("upper") && physicalArches.has("lower")
    : physicalArches.has("upper") || physicalArches.has("lower"));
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
  const expectedFieldKeys = new Set(Object.keys(truth.fields));
  const requirementsComplete = exactUniqueValues(
    requirements.map((requirement) => requirement.requirementKey),
    truth.requiredRequirements
  );
  const unexpectedFieldCount = fieldSuggestions.filter(
    (field) => !expectedFieldKeys.has(String(field.fieldKey))
  ).length;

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
    requirementsComplete,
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
    expectedFieldsTotal: expectedFieldKeys.size,
    fieldsTotal: expectedFieldKeys.size + unexpectedFieldCount,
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
        score.requirementsComplete &&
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

const PROXY_TRUTH_BY_FIXTURE = new Map(
  (await loadTruthDocument()).fixtures.map((fixture) => [fixture.fixtureId, fixture])
);
const MAX_PROVIDER_FIELD_SUGGESTIONS = new Set(
  [...PROXY_TRUTH_BY_FIXTURE.values()].flatMap((fixture) => Object.keys(fixture.fields))
).size;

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

function safeRunReceipt({
  fixtureId,
  runNumber,
  score,
  modelLabel,
  durationMs,
  outcomeCode,
  failureCode,
  observedCaseType
}) {
  return {
    fixtureId,
    runNumber,
    outcomeCode,
    failureCode,
    observedCaseType,
    modelLabel: modelLabel || "unavailable",
    durationBucket: durationBucket(durationMs),
    structured: score.structured,
    requirementsComplete: score.requirementsComplete,
    caseTypeCorrect: score.caseTypeCorrect,
    groundingValid: score.groundingValid,
    unsupportedReadyViolation: score.unsupportedReadyViolation,
    sourceCorrect: score.sourceCorrect,
    sourceTotal: score.sourceTotal,
    fieldsCorrect: score.fieldsCorrect,
    unexpectedFieldCount: score.fieldsTotal - score.expectedFieldsTotal,
    fieldsTotal: score.fieldsTotal,
    criticalDetected: Object.values(score.criticalDetected).filter(Boolean).length,
    criticalTotal: Object.keys(score.criticalDetected).length,
    criticalFindingDetections: Object.values(score.criticalDetected)
  };
}

export function validateProviderEvaluationEnvironment(env = process.env) {
  if (env.CASEPROOF_PROVIDER_EVALUATION_ACK !== "synthetic_fixture_only") {
    return { ok: false, outcomeCode: "synthetic_fixture_ack_required" };
  }
  const configuredProviderBaseUrl = String(env.OPENAI_BASE_URL ?? OFFICIAL_OPENAI_BASE_URL).trim();
  if (configuredProviderBaseUrl !== OFFICIAL_OPENAI_BASE_URL) {
    return { ok: false, outcomeCode: "provider_base_url_invalid" };
  }
  const inGitHubActions = String(env.GITHUB_ACTIONS ?? "").toLowerCase() === "true";
  if (!inGitHubActions && typeof env.OPENAI_API_KEY === "string" && env.OPENAI_API_KEY.trim()) {
    return { ok: true, outcomeCode: "ready_direct" };
  }
  const endpoint = String(env.CASEPROOF_PROVIDER_EVALUATION_PROXY_URL ?? "").trim();
  if (!endpoint) {
    return { ok: false, outcomeCode: "provider_credentials_missing" };
  }
  if (!validProviderEvaluationProxyUrl(endpoint)) {
    return { ok: false, outcomeCode: "provider_proxy_url_invalid" };
  }
  const sha = String(env.GITHUB_SHA ?? "").trim().toLowerCase();
  if (!inGitHubActions ||
      env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
      env.GITHUB_REF !== "refs/heads/main" ||
      env.GITHUB_REPOSITORY !== "tinatsntx/Clinic-Case-Manager" ||
      !/^[0-9a-f]{40}$/u.test(sha) ||
      !validOidcRequestUrl(env.ACTIONS_ID_TOKEN_REQUEST_URL) ||
      typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN !== "string" ||
      !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN.trim()) {
    return { ok: false, outcomeCode: "github_oidc_context_missing" };
  }
  return { ok: true, outcomeCode: "ready_proxy" };
}

export async function runCaseProofProviderEvaluation({
  config = getConfig(),
  acknowledgement = process.env.CASEPROOF_PROVIDER_EVALUATION_ACK,
  reviewFn = reviewSyntheticVisionViaOpenAI,
  orderFn = randomizedOrder,
  truthPath = TRUTH_PATH,
  assetDirectory = ASSET_DIRECTORY,
  fixtureIds,
  logger = silentLogger,
  now = Date.now,
  signal
} = {}) {
  if (acknowledgement !== "synthetic_fixture_only") {
    throw new Error("Synthetic fixture evaluation acknowledgement is required.");
  }
  if (!config.openAIApiKey) throw new Error("OPENAI_API_KEY is required for direct provider evaluation.");
  if (config.openAIBaseUrl !== OFFICIAL_OPENAI_BASE_URL) {
    throw new Error("Provider evaluation requires the canonical OpenAI API base URL.");
  }
  const truthDocument = await loadTruthDocument(truthPath);
  const allFixtureIds = truthDocument.fixtures.map((fixture) => fixture.fixtureId);
  const selectedFixtureIds = fixtureIds === undefined ? allFixtureIds : [...fixtureIds];
  if (new Set(selectedFixtureIds).size !== selectedFixtureIds.length ||
      selectedFixtureIds.length < 1 ||
      selectedFixtureIds.some((fixtureId) => !allFixtureIds.includes(fixtureId))) {
    throw new Error("Provider evaluation fixture selection is invalid.");
  }
  const selectedFixtures = selectedFixtureIds.map((fixtureId) =>
    truthDocument.fixtures.find((fixture) => fixture.fixtureId === fixtureId)
  );
  const runReceipts = [];
  const fixtureReports = [];

  for (const fixtureTruth of selectedFixtures) {
    const scores = [];
    for (let runIndex = 0; runIndex < 3; runIndex += 1) {
      signal?.throwIfAborted();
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
      let failureCode = "none";
      let observedCaseType = "unavailable";
      try {
        const reviewed = await reviewFn({
          payload,
          config,
          logger,
          requestId: randomUUID(),
          deadline: startedAt + config.caseProofSyntheticVisionRequestDeadlineMs,
          signal
        });
        modelLabel = reviewed.model;
        observedCaseType = reviewed.result.caseClassification.caseType;
        score = scoreDentalEvidenceRun(
          truth,
          evaluatedCandidate(fixtureTruth.fixtureId, reviewed.result)
        );
      } catch (error) {
        signal?.throwIfAborted();
        outcomeCode = "provider_review_failed";
        failureCode = syntheticVisionFailureCode(error);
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
        outcomeCode,
        failureCode,
        observedCaseType
      }));
    }
    const gate = evaluateThreeRunReleaseGate(scores);
    fixtureReports.push({
      fixtureId: fixtureTruth.fixtureId,
      passed: gate.passed,
      structuredRuns: scores.filter((score) => score.structured).length,
      requirementsCompleteRuns: scores.filter((score) => score.requirementsComplete).length,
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
  const modelIdentityStable = observedModels.length === 1 &&
    observedModels[0] === config.openAIModel &&
    runReceipts.every((receipt) => receipt.modelLabel === config.openAIModel);
  return {
    reportVersion: "caseproof.syntheticDentalEvidenceProviderEvaluation.v5",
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
    passed: fixtureReports.every((fixture) => fixture.passed) && modelIdentityStable,
    requirementCoverage: runReceipts.length === 0
      ? 0
      : runReceipts.filter((receipt) => receipt.requirementsComplete).length / runReceipts.length,
    sourceAccuracy: sourceTotal === 0 ? 0 : sourceCorrect / sourceTotal,
    fieldAccuracy: fieldsTotal === 0 ? 0 : fieldsCorrect / fieldsTotal,
    fixtures: fixtureReports,
    runs: runReceipts
  };
}

async function readBoundedJson(response, maxBytes = 256 * 1024) {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > maxBytes) throw new Error("Provider evaluation response is too large.");
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new Error("Provider evaluation response is too large.");
  }
  return JSON.parse(text);
}

async function requestGitHubOidcToken(env, fetchFn) {
  const sha = String(env.GITHUB_SHA).trim().toLowerCase();
  const requestUrl = new URL(String(env.ACTIONS_ID_TOKEN_REQUEST_URL));
  requestUrl.searchParams.set("audience", providerEvaluationAudience(sha));
  const response = await fetchFn(requestUrl, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${String(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN).trim()}`
    },
    redirect: "error",
    signal: AbortSignal.timeout(10_000)
  });
  if (response.status !== 200) throw new Error("GitHub OIDC token request failed.");
  const body = await readBoundedJson(response, 32 * 1024);
  if (!isRecord(body) || typeof body.value !== "string" || !body.value || body.value.length > 32_768) {
    throw new Error("GitHub OIDC token response is invalid.");
  }
  return body.value;
}

export function requestProviderEvaluationAggregate(
  endpoint,
  oidcToken,
  { method = "POST", requestFn = httpsRequest } = {}
) {
  if (!validProviderEvaluationProxyUrl(endpoint) || !["GET", "POST"].includes(method)) {
    return Promise.reject(new Error("Provider evaluation proxy endpoint is invalid."));
  }
  return new Promise((resolveRequest, rejectRequest) => {
    let request;
    let settled = false;
    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      callback(value);
    };
    const rejectOnce = (error) => settle(rejectRequest, error);
    const resolveOnce = (value) => settle(resolveRequest, value);
    const deadline = setTimeout(() => {
      const error = new Error("Provider evaluation proxy request timed out.");
      rejectOnce(error);
      request?.destroy(error);
    }, PROVIDER_EVALUATION_REQUEST_TIMEOUT_MS);
    deadline.unref?.();

    try {
      const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${oidcToken}`
      };
      if (method === "POST") {
        headers["Content-Length"] = "2";
        headers["Content-Type"] = "application/json";
      }
      request = requestFn(new URL(endpoint), {
        method,
        headers
      }, (response) => {
        let responseEnded = false;
        response.on("error", rejectOnce);
        response.on("aborted", () => rejectOnce(new Error("Provider evaluation proxy response was aborted.")));
        response.on("close", () => {
          if (!responseEnded) rejectOnce(new Error("Provider evaluation proxy response closed early."));
        });
        if (![200, 202].includes(response.statusCode)) {
          rejectOnce(new Error("Provider evaluation proxy request failed."));
          response.resume();
          return;
        }
        const contentLength = Number(response.headers["content-length"] ?? "0");
        if (!Number.isFinite(contentLength) || contentLength < 0 ||
            contentLength > PROVIDER_EVALUATION_RESPONSE_LIMIT) {
          const error = new Error("Provider evaluation response is too large.");
          rejectOnce(error);
          response.destroy(error);
          return;
        }
        const chunks = [];
        let totalBytes = 0;
        response.on("data", (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > PROVIDER_EVALUATION_RESPONSE_LIMIT) {
            const error = new Error("Provider evaluation response is too large.");
            rejectOnce(error);
            response.destroy(error);
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          responseEnded = true;
          try {
            resolveOnce({
              statusCode: response.statusCode,
              body: JSON.parse(Buffer.concat(chunks, totalBytes).toString("utf8"))
            });
          } catch {
            rejectOnce(new Error("Provider evaluation proxy returned invalid JSON."));
          }
        });
      });
      request.setTimeout(PROVIDER_EVALUATION_REQUEST_TIMEOUT_MS, () => {
        const error = new Error("Provider evaluation proxy request timed out.");
        rejectOnce(error);
        request.destroy(error);
      });
      request.on("error", rejectOnce);
      request.end(method === "POST" ? "{}" : undefined);
    } catch (error) {
      rejectOnce(error);
    }
  });
}

const PROXY_RUN_KEYS = [
  "fixtureId", "runNumber", "outcomeCode", "failureCode", "observedCaseType", "modelLabel", "durationBucket",
  "structured", "requirementsComplete", "caseTypeCorrect", "groundingValid", "unsupportedReadyViolation",
  "sourceCorrect", "sourceTotal", "fieldsCorrect", "unexpectedFieldCount", "fieldsTotal",
  "criticalDetected", "criticalTotal", "criticalFindingDetections"
];
const PROXY_FIXTURE_KEYS = [
  "fixtureId", "passed", "structuredRuns", "requirementsCompleteRuns", "caseTypeCorrectRuns", "groundingValidRuns",
  "unsupportedReadyViolations", "sourceAccuracy", "fieldAccuracy", "criticalPass"
];
const SAFE_MODEL_LABEL = /^[a-zA-Z0-9._:-]{1,100}$/u;

function boundedInteger(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function boundedAccuracy(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function sameAccuracy(left, right) {
  return Math.abs(left - right) < 1e-12;
}

function validateProxyRuns(runs) {
  const durationBuckets = new Set(["under_10s", "10_to_30s", "30_to_60s", "60s_or_more"]);
  const outcomeCodes = new Set(["provider_review_completed", "provider_review_failed"]);
  const failureCodes = new Set([
    "none", "model_unavailable", "provider_rate_limited", "provider_rejected",
    "provider_timeout", "provider_unavailable", "response_invalid", "transport_failed", "unknown"
  ]);
  const observedCaseTypes = new Set([
    "single_crown", "partial_denture", "implant_crown", "complete_denture", "unknown", "unavailable"
  ]);
  return runs.every((run) => {
    const truth = isRecord(run) ? PROXY_TRUTH_BY_FIXTURE.get(run.fixtureId) : undefined;
    const expectedSourceTotal = truth?.sources.length;
    const expectedFieldsTotal = truth ? Object.keys(truth.fields).length : undefined;
    const expectedCriticalTotal = truth?.criticalFindings.length;
    const shapeValid = isRecord(run) && hasExactKeys(run, PROXY_RUN_KEYS) &&
      truth !== undefined &&
      boundedInteger(run.runNumber, 1, 3) && outcomeCodes.has(run.outcomeCode) &&
      failureCodes.has(run.failureCode) &&
      (run.outcomeCode === "provider_review_completed") === (run.failureCode === "none") &&
      observedCaseTypes.has(run.observedCaseType) &&
      (run.outcomeCode === "provider_review_completed") === (run.observedCaseType !== "unavailable") &&
      typeof run.modelLabel === "string" && SAFE_MODEL_LABEL.test(run.modelLabel) &&
      durationBuckets.has(run.durationBucket) &&
      [run.structured, run.requirementsComplete, run.caseTypeCorrect, run.groundingValid, run.unsupportedReadyViolation]
        .every((item) => typeof item === "boolean") &&
      run.sourceTotal === expectedSourceTotal && boundedInteger(run.sourceCorrect, 0, expectedSourceTotal) &&
      boundedInteger(run.unexpectedFieldCount, 0, MAX_PROVIDER_FIELD_SUGGESTIONS - expectedFieldsTotal) &&
      run.fieldsTotal === expectedFieldsTotal + run.unexpectedFieldCount &&
      boundedInteger(run.fieldsCorrect, 0, expectedFieldsTotal) &&
      run.criticalTotal === expectedCriticalTotal &&
      Array.isArray(run.criticalFindingDetections) &&
      run.criticalFindingDetections.length === expectedCriticalTotal &&
      run.criticalFindingDetections.every((item) => typeof item === "boolean") &&
      run.criticalDetected === run.criticalFindingDetections.filter(Boolean).length;
    if (!shapeValid || run.outcomeCode !== "provider_review_failed") return shapeValid;
    return run.modelLabel === "unavailable" && run.observedCaseType === "unavailable" &&
      run.structured === false && run.requirementsComplete === false && run.caseTypeCorrect === false &&
      run.groundingValid === false && run.unsupportedReadyViolation === true &&
      run.sourceCorrect === 0 && run.fieldsCorrect === 0 && run.unexpectedFieldCount === 0 &&
      run.criticalDetected === 0 && run.criticalFindingDetections.every((item) => item === false);
  });
}

function validateProxyFixture(fixture, runs) {
  if (!isRecord(fixture) || !hasExactKeys(fixture, PROXY_FIXTURE_KEYS) ||
      !Object.hasOwn(CASEPROOF_SYNTHETIC_VISION_FIXTURES, fixture.fixtureId) ||
      typeof fixture.passed !== "boolean" || typeof fixture.criticalPass !== "boolean" ||
      ![fixture.structuredRuns, fixture.requirementsCompleteRuns, fixture.caseTypeCorrectRuns, fixture.groundingValidRuns,
        fixture.unsupportedReadyViolations].every((item) => boundedInteger(item, 0, 3)) ||
      !boundedAccuracy(fixture.sourceAccuracy) || !boundedAccuracy(fixture.fieldAccuracy)) return false;
  const fixtureRuns = runs.filter((run) => run.fixtureId === fixture.fixtureId);
  const truth = PROXY_TRUTH_BY_FIXTURE.get(fixture.fixtureId);
  if (fixtureRuns.length !== 3 ||
      !truth || !exactUniqueValues(fixtureRuns.map((run) => run.runNumber), [1, 2, 3])) return false;
  const sourceTotal = fixtureRuns.reduce((total, run) => total + run.sourceTotal, 0);
  const fieldTotal = fixtureRuns.reduce((total, run) => total + run.fieldsTotal, 0);
  const sourceAccuracy = fixtureRuns.reduce((total, run) => total + run.sourceCorrect, 0) / sourceTotal;
  const fieldAccuracy = fixtureRuns.reduce((total, run) => total + run.fieldsCorrect, 0) / fieldTotal;
  const criticalPass = truth.criticalFindings.every((_finding, index) =>
    fixtureRuns.filter((run) => run.criticalFindingDetections[index]).length >= 2
  );
  const expectedPassed = fixture.structuredRuns === 3 && fixture.requirementsCompleteRuns === 3 &&
    fixture.caseTypeCorrectRuns === 3 &&
    fixture.groundingValidRuns === 3 && fixture.unsupportedReadyViolations === 0 &&
    criticalPass && sourceAccuracy >= 0.9 && fieldAccuracy >= 0.85;
  return fixture.structuredRuns === fixtureRuns.filter((run) => run.structured).length &&
    fixture.requirementsCompleteRuns === fixtureRuns.filter((run) => run.requirementsComplete).length &&
    fixture.caseTypeCorrectRuns === fixtureRuns.filter((run) => run.caseTypeCorrect).length &&
    fixture.groundingValidRuns === fixtureRuns.filter((run) => run.groundingValid).length &&
    fixture.unsupportedReadyViolations === fixtureRuns.filter((run) => run.unsupportedReadyViolation).length &&
    sameAccuracy(fixture.sourceAccuracy, sourceAccuracy) &&
    sameAccuracy(fixture.fieldAccuracy, fieldAccuracy) && fixture.criticalPass === criticalPass &&
    fixture.passed === expectedPassed;
}

function validatedProxyReport(value) {
  const reportKeys = [
    "reportVersion", "schemaVersion", "fixtureSetVersion", "truthVersion", "promptVersion",
    "modelPolicyVersion", "requestedModel", "observedModels", "syntheticOnly",
    "rawProviderOutputRetained", "imageBytesRetained", "runCount", "passed",
    "requirementCoverage", "sourceAccuracy", "fieldAccuracy", "fixtures", "runs"
  ];
  if (!isRecord(value) || !hasExactKeys(value, reportKeys) ||
      value.reportVersion !== "caseproof.syntheticDentalEvidenceProviderEvaluation.v5" ||
      value.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION ||
      value.fixtureSetVersion !== CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION ||
      value.truthVersion !== "caseproof.syntheticDentalEvidenceTruth.v2" ||
      value.promptVersion !== CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION ||
      value.modelPolicyVersion !== CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION ||
      value.syntheticOnly !== true || value.rawProviderOutputRetained !== false ||
      value.imageBytesRetained !== false || value.runCount !== 12 ||
      !Array.isArray(value.fixtures) || value.fixtures.length !== 4 ||
      !exactUniqueValues(
        value.fixtures.map((fixture) => fixture?.fixtureId),
        Object.keys(CASEPROOF_SYNTHETIC_VISION_FIXTURES)
      ) ||
      !Array.isArray(value.runs) || value.runs.length !== 12 ||
      value.runs.some((run) => !isRecord(run) ||
        !Object.hasOwn(CASEPROOF_SYNTHETIC_VISION_FIXTURES, run.fixtureId)) ||
      !Array.isArray(value.observedModels) || !exactUniqueValues(
        value.observedModels,
        [...new Set(value.runs.map((run) => run.modelLabel).filter((label) => label !== "unavailable"))]
      ) || value.observedModels.some((label) => typeof label !== "string" || !SAFE_MODEL_LABEL.test(label)) ||
      typeof value.requestedModel !== "string" || !SAFE_MODEL_LABEL.test(value.requestedModel) ||
      typeof value.passed !== "boolean" || !boundedAccuracy(value.requirementCoverage) ||
      !boundedAccuracy(value.sourceAccuracy) ||
      !boundedAccuracy(value.fieldAccuracy) || !validateProxyRuns(value.runs) ||
      value.fixtures.some((fixture) => !validateProxyFixture(fixture, value.runs))) {
    throw new Error("Provider evaluation proxy returned an invalid aggregate report.");
  }
  const sourceTotal = value.runs.reduce((total, run) => total + run.sourceTotal, 0);
  const fieldTotal = value.runs.reduce((total, run) => total + run.fieldsTotal, 0);
  const sourceAccuracy = value.runs.reduce((total, run) => total + run.sourceCorrect, 0) / sourceTotal;
  const fieldAccuracy = value.runs.reduce((total, run) => total + run.fieldsCorrect, 0) / fieldTotal;
  const requirementCoverage = value.runs.filter((run) => run.requirementsComplete).length / value.runs.length;
  const modelIdentityStable = value.observedModels.length === 1 &&
    value.observedModels[0] === value.requestedModel &&
    value.runs.every((run) => run.modelLabel === value.requestedModel);
  if (value.passed !== (value.fixtures.every((fixture) => fixture.passed) && modelIdentityStable) ||
      !sameAccuracy(value.requirementCoverage, requirementCoverage) ||
      !sameAccuracy(value.sourceAccuracy, sourceAccuracy) ||
      !sameAccuracy(value.fieldAccuracy, fieldAccuracy)) {
    throw new Error("Provider evaluation proxy returned an inconsistent aggregate report.");
  }
  return value;
}

export async function runCaseProofProviderEvaluationViaProxy({
  env = process.env,
  fetchFn = fetch,
  providerRequestFn = requestProviderEvaluationAggregate,
  sleepFn = (milliseconds) => new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds)),
  now = Date.now
} = {}) {
  const preflight = validateProviderEvaluationEnvironment(env);
  if (!preflight.ok || preflight.outcomeCode !== "ready_proxy") {
    throw new Error("Provider evaluation proxy environment is invalid.");
  }
  const endpoint = String(env.CASEPROOF_PROVIDER_EVALUATION_PROXY_URL).trim();
  const deadline = now() + PROVIDER_EVALUATION_TOTAL_TIMEOUT_MS;
  let method = "POST";
  while (now() < deadline) {
    const oidcToken = await requestGitHubOidcToken(env, fetchFn);
    const response = await providerRequestFn(endpoint, oidcToken, { method });
    if (response.statusCode === 200) return validatedProxyReport(response.body);
    if (response.statusCode !== 202 || !isRecord(response.body) ||
        !hasExactKeys(response.body, ["pollAfterMs", "status"]) ||
        response.body.status !== "running" ||
        !boundedInteger(response.body.pollAfterMs, 1_000, 30_000)) {
      throw new Error("Provider evaluation proxy returned an invalid job status.");
    }
    if (now() + response.body.pollAfterMs >= deadline) {
      throw new Error("Provider evaluation proxy polling timed out.");
    }
    await sleepFn(response.body.pollAfterMs);
    method = "GET";
  }
  throw new Error("Provider evaluation proxy polling timed out.");
}

export const providerEvaluationPaths = Object.freeze({
  assetDirectory: ASSET_DIRECTORY,
  truthPath: TRUTH_PATH
});
