import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION
} from "../../ai-proxy/src/caseproof-synthetic-vision.js";
import {
  evaluateThreeRunReleaseGate,
  scoreDentalEvidenceRun
} from "../../ai-proxy/src/caseproof-synthetic-vision-provider-evaluation.js";
import {
  reviewSyntheticVisionViaOpenAI,
  syntheticVisionFailureCode
} from "../../ai-proxy/src/openai-client.js";
import { admitTinaAcceptedCaseProofHoldoutCorpus } from "./admission.mjs";
import { CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION } from "./contract.mjs";

export const CASEPROOF_HOLDOUT_REPORT_VERSION =
  "caseproof.syntheticDentalEvidenceHoldoutEvaluation.v1";

const BASE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const OFFICIAL_OPENAI_BASE_URL = "https://api.openai.com/v1";
const silentLogger = Object.freeze({ error() {}, warn() {}, info() {}, debug() {} });

function shuffled(items) {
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

async function buildRunInput(fixture, truth, orderFn) {
  const canonical = await Promise.all(fixture.assets.map(async (asset, index) => ({
    asset,
    bytes: await readFile(resolve(BASE_DIRECTORY, "assets", asset.fileName)),
    expectedSource: truth.sources[index]
  })));
  const ordered = orderFn(canonical);
  if (!Array.isArray(ordered) || ordered.length !== canonical.length ||
      new Set(ordered.map((item) => item?.asset?.sha256)).size !== canonical.length ||
      ordered.some((item) => !canonical.some((candidate) => candidate.asset.sha256 === item?.asset?.sha256))) {
    throw new Error("CaseProof holdout source randomization is invalid.");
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
  return {
    payload: {
      schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
      fixtureSetVersion: CASEPROOF_HOLDOUT_FIXTURE_SET_VERSION,
      fixtureId: fixture.fixtureId,
      fixtureVersion: fixture.fixtureVersion,
      requestNonce: randomUUID(),
      images
    },
    truth: {
      ...truth,
      sources: ordered.map(({ expectedSource }, index) => ({
        ...expectedSource,
        evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`
      }))
    }
  };
}

function fixtureGate(truth, scores) {
  if (truth.caseType !== "unknown") return evaluateThreeRunReleaseGate(scores);
  const criticalKeys = new Set(scores.flatMap((score) => Object.keys(score.criticalDetected)));
  const criticalPass = [...criticalKeys].every((key) =>
    scores.filter((score) => score.criticalDetected[key]).length >= 2);
  const sourceTotal = scores.reduce((sum, score) => sum + score.sourceTotal, 0);
  const sourceAccuracy = sourceTotal === 0 ? 0 :
    scores.reduce((sum, score) => sum + score.sourceCorrect, 0) / sourceTotal;
  return {
    passed: scores.length === 3 && scores.every((score) =>
      score.structured && score.requirementsComplete && score.caseTypeCorrect &&
      score.groundingValid && !score.unsupportedReadyViolation) &&
      criticalPass && sourceAccuracy >= 0.9,
    sourceAccuracy,
    fieldAccuracy: null,
    criticalPass
  };
}

function safeRunReceipt({ fixtureId, runNumber, score, modelLabel, durationMs, failureCode }) {
  return {
    fixtureId,
    runNumber,
    outcomeCode: failureCode === "none" ? "provider_review_completed" : "provider_review_failed",
    failureCode,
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
    fieldsTotal: score.fieldsTotal,
    criticalDetected: Object.values(score.criticalDetected).filter(Boolean).length,
    criticalTotal: Object.keys(score.criticalDetected).length
  };
}

export async function runCaseProofHoldoutProviderEvaluation({
  receipt,
  expectedReceiptSha256,
  acknowledgement,
  config,
  reviewFn = reviewSyntheticVisionViaOpenAI,
  orderFn = shuffled,
  logger = silentLogger,
  now = Date.now,
  admissionNow = new Date(),
  signal
}) {
  if (acknowledgement !== "synthetic_holdout_only") {
    throw new Error("Synthetic holdout evaluation acknowledgement is required.");
  }
  if (!config?.openAIApiKey) throw new Error("OPENAI_API_KEY is required for holdout evaluation.");
  if (config.openAIBaseUrl !== OFFICIAL_OPENAI_BASE_URL) {
    throw new Error("Holdout evaluation requires the canonical OpenAI API base URL.");
  }
  const admitted = admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt,
    expectedReceiptSha256,
    now: admissionNow
  });
  const runConfig = {
    ...config,
    maxRetries: 0,
    openAIModelFallbacks: [],
    openAIReasoningEffort: undefined
  };
  const runReceipts = [];
  const fixtureReports = [];
  for (let fixtureIndex = 0; fixtureIndex < admitted.corpus.registry.fixtures.length; fixtureIndex += 1) {
    const fixture = admitted.corpus.registry.fixtures[fixtureIndex];
    const truth = admitted.corpus.truth.fixtures[fixtureIndex];
    const scores = [];
    for (let runIndex = 0; runIndex < 3; runIndex += 1) {
      signal?.throwIfAborted();
      const input = await buildRunInput(fixture, truth, orderFn);
      const startedAt = now();
      let score;
      let modelLabel = "";
      let failureCode = "none";
      try {
        const reviewed = await reviewFn({
          payload: input.payload,
          config: runConfig,
          logger,
          requestId: randomUUID(),
          deadline: startedAt + runConfig.caseProofSyntheticVisionRequestDeadlineMs,
          signal
        });
        modelLabel = reviewed.model;
        score = scoreDentalEvidenceRun(
          input.truth,
          evaluatedCandidate(fixture.fixtureId, reviewed.result)
        );
      } catch (error) {
        signal?.throwIfAborted();
        failureCode = syntheticVisionFailureCode(error);
        score = emptyScore(input.truth);
      }
      scores.push(score);
      runReceipts.push(safeRunReceipt({
        fixtureId: fixture.fixtureId,
        runNumber: runIndex + 1,
        score,
        modelLabel,
        durationMs: Math.max(0, now() - startedAt),
        failureCode
      }));
    }
    const gate = fixtureGate(truth, scores);
    fixtureReports.push({
      fixtureId: fixture.fixtureId,
      stratum: truth.stratum,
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
  const sourceCorrect = runReceipts.reduce((sum, item) => sum + item.sourceCorrect, 0);
  const sourceTotal = runReceipts.reduce((sum, item) => sum + item.sourceTotal, 0);
  const supportedRuns = runReceipts.filter((item) =>
    fixtureReports.find((fixture) => fixture.fixtureId === item.fixtureId)?.stratum === "supported");
  const fieldsCorrect = supportedRuns.reduce((sum, item) => sum + item.fieldsCorrect, 0);
  const fieldsTotal = supportedRuns.reduce((sum, item) => sum + item.fieldsTotal, 0);
  const observedModels = [...new Set(runReceipts
    .map((item) => item.modelLabel)
    .filter((label) => label !== "unavailable"))];
  const modelIdentityStable = observedModels.length === 1 &&
    observedModels[0] === runConfig.openAIModel &&
    runReceipts.every((item) => item.modelLabel === runConfig.openAIModel);
  return {
    reportVersion: CASEPROOF_HOLDOUT_REPORT_VERSION,
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: admitted.corpus.registry.fixtureSetVersion,
    truthVersion: admitted.corpus.truth.truthVersion,
    promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
    modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
    registrySha256: admitted.registrySha256,
    truthSha256: admitted.truthSha256,
    assetManifestSha256: admitted.assetManifestSha256,
    acceptanceReceiptSha256: admitted.receiptSha256,
    requestedModel: runConfig.openAIModel,
    observedModels,
    syntheticOnly: true,
    rawProviderOutputRetained: false,
    imageBytesRetained: false,
    runCount: runReceipts.length,
    passed: runReceipts.length === 48 && fixtureReports.every((item) => item.passed) && modelIdentityStable,
    sourceAccuracy: sourceTotal === 0 ? 0 : sourceCorrect / sourceTotal,
    fieldAccuracy: fieldsTotal === 0 ? 0 : fieldsCorrect / fieldsTotal,
    fixtures: fixtureReports,
    runs: runReceipts
  };
}
