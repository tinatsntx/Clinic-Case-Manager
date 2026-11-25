import http from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";

import { getConfig } from "./config.js";
import { createLogger } from "./logging.js";
import { normalizeExtractionOutput } from "./normalize.js";
import { extractFieldsViaOpenAI, reviewSyntheticVisionViaOpenAI } from "./openai-client.js";
import {
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  validateSyntheticVisionReviewRequest
} from "./caseproof-synthetic-vision.js";
import { CASEPROOF_SYNTHETIC_VISION_FIXTURES } from "./caseproof-synthetic-vision-fixtures.js";
import { verifyProviderEvaluationOidcToken } from "./github-actions-oidc.js";
import { providerEvaluationTiming } from "./provider-evaluation-timing.js";
import { HttpError, readJsonBody, validateExtractionRequest } from "./validate.js";

const CASEPROOF_PROVIDER_EVALUATION_PATH = "/v1/caseproof/provider-evaluation";
const CASEPROOF_SYNTHETIC_VISION_READINESS_PATH = "/v1/caseproof/synthetic-vision-readiness";
const PROVIDER_EVALUATION_DEADLINE_MS = providerEvaluationTiming.serverDeadlineMs;
const PROVIDER_EVALUATION_RETENTION_SECONDS = providerEvaluationTiming.receiptRetentionSeconds;
const PROVIDER_EVALUATION_POLL_LEASE_MS = 60 * 1000;
const PROVIDER_EVALUATION_BODY_TIMEOUT_MS = 5 * 1000;

async function runProviderEvaluationOnDemand(options) {
  const { runCaseProofProviderEvaluation } = await import(
    "./caseproof-synthetic-vision-provider-evaluation.js"
  );
  return runCaseProofProviderEvaluation(options);
}

function writeJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function errorResponse(res, statusCode, message, requestId) {
  writeJson(res, statusCode, {
    error: message,
    request_id: requestId
  });
}

function unauthorizedResponse(res, requestId) {
  const body = JSON.stringify({
    error: "Unauthorized.",
    request_id: requestId
  });
  res.writeHead(401, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "WWW-Authenticate": 'Bearer realm="clinic-case-manager-ai-proxy"'
  });
  res.end(body);
}

function isJsonRequest(req) {
  const header = String(req.headers["content-type"] ?? "").toLowerCase();
  return header.includes("application/json");
}

function readBearerToken(req) {
  const authorization = String(req.headers.authorization ?? "");
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left ?? ""), "utf8");
  const rightBuffer = Buffer.from(String(right ?? ""), "utf8");
  if (leftBuffer.length !== rightBuffer.length || leftBuffer.length === 0) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function isAuthorized(req, config) {
  if (!config.aiProxyBearerToken) {
    return false;
  }
  return constantTimeEqual(readBearerToken(req), config.aiProxyBearerToken);
}

async function handleExtract(req, res, requestId, config, logger, admission, extract) {
  const startedAt = Date.now();

  if (!isAuthorized(req, config)) {
    logger.warn("extract.unauthorized", {
      requestId
    });
    unauthorizedResponse(res, requestId);
    return;
  }
  if (!config.aiFallbackEnabled) {
    errorResponse(res, 503, "AI import fallback is disabled.", requestId);
    return;
  }
  if (!config.openAIApiKey) {
    errorResponse(res, 503, "Server is missing OPENAI_API_KEY.", requestId);
    return;
  }
  if (!isJsonRequest(req)) {
    errorResponse(res, 415, "Content-Type must be application/json.", requestId);
    return;
  }

  const now = Date.now();
  admission.starts = admission.starts.filter((started) => now - started < 60_000);
  if (admission.inFlight >= (config.clinicalExtractMaxConcurrent ?? 4) ||
      admission.starts.length >= (config.clinicalExtractRequestsPerMinute ?? 60)) {
    res.setHeader("Retry-After", "4");
    errorResponse(res, 429, "Scan service is busy. Try again shortly.", requestId);
    return;
  }
  admission.inFlight += 1;
  admission.starts.push(now);

  try {
    const body = await readJsonBody(req, config.maxBodyBytes);
    const payload = validateExtractionRequest(body, {
      maxImageBytes: config.maxImageBytes
    });

    logger.info("extract.request", {
      requestId,
      requiredFieldCount: payload.requiredFields.length,
      ocrChars: payload.ocrText.length,
      imageBytes: payload.imageBytes
    });

    const rawExtraction = await extract({
      payload,
      config,
      logger,
      requestId
    });
    const responsePayload = normalizeExtractionOutput(rawExtraction, payload.draftFields);

    logger.info("extract.success", {
      requestId,
      durationMs: Date.now() - startedAt,
      returnedFields: Object.keys(responsePayload).filter(
        (field) => !["confidence_by_field", "source_by_field"].includes(field)
      )
    });

    writeJson(res, 200, responsePayload);
  } catch (error) {
    const statusCode =
      error instanceof HttpError
        ? error.statusCode
        : 500;
    logger.error("extract.failure", {
      requestId,
      durationMs: Date.now() - startedAt,
      statusCode,
      message: "Extraction failed."
    });
    errorResponse(res, statusCode, statusCode >= 500
      ? "Extraction failed. Please retry later."
      : error?.message ?? "Invalid extraction request.", requestId);
  } finally {
    admission.inFlight -= 1;
  }
}

function deadlineError() {
  return new HttpError(502, "Synthetic vision request deadline exceeded.");
}

async function withDeadline(operation, deadline) {
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) {
    throw deadlineError();
  }
  let timer;
  try {
    return await Promise.race([
      operation(),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(deadlineError()), remainingMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function handleSyntheticVisionReview(req, res, requestId, config, logger, reviewState) {
  const startedAt = Date.now();
  if (!config.caseProofSyntheticVisionDemoEnabled) {
    errorResponse(res, 404, "Not found.", requestId);
    return;
  }
  if (!config.caseProofSyntheticVisionProxyBearerToken) {
    errorResponse(res, 503, "Synthetic vision review is unavailable.", requestId);
    return;
  }
  if (!constantTimeEqual(readBearerToken(req), config.caseProofSyntheticVisionProxyBearerToken)) {
    logger.warn("synthetic_vision.unauthorized", { requestId });
    unauthorizedResponse(res, requestId);
    return;
  }
  if (!config.openAIApiKey) {
    errorResponse(res, 503, "Synthetic vision review is unavailable.", requestId);
    return;
  }
  if (!isJsonRequest(req)) {
    errorResponse(res, 415, "Content-Type must be application/json.", requestId);
    return;
  }
  if (reviewState.inFlight) {
    res.setHeader("Retry-After", "1");
    errorResponse(res, 409, "Synthetic vision review is already in progress.", requestId);
    return;
  }
  reviewState.inFlight = true;
  const deadline = startedAt + config.caseProofSyntheticVisionRequestDeadlineMs;
  try {
    const payload = validateSyntheticVisionReviewRequest(
      await withDeadline(() => readJsonBody(req, config.maxBodyBytes), deadline)
    );
    logger.info("synthetic_vision.request", {
      requestId,
      imageCount: payload.images.length,
      imageBytes: payload.totalImageBytes
    });
    const reviewed = await withDeadline(
      () => reviewSyntheticVisionViaOpenAI({
        payload,
        config,
        logger,
        requestId,
        deadline
      }),
      deadline
    );
    logger.info("synthetic_vision.success", {
      requestId,
      durationMs: Date.now() - startedAt,
      modelLabel: reviewed.model,
      sourceCount: reviewed.result.sourceClassifications.length,
      fieldCount: reviewed.result.fieldSuggestions.length,
      requirementCount: reviewed.result.requirements.length,
      qualityFindingCount: reviewed.result.qualityFindings.length,
      crossCheckCount: reviewed.result.crossChecks.length
    });
    writeJson(res, 200, {
      schemaVersion: reviewed.result.schemaVersion,
      fixtureSetVersion: payload.fixtureSetVersion,
      fixtureId: payload.fixtureId,
      fixtureVersion: payload.fixtureVersion,
      requestNonce: payload.requestNonce,
      assetReceipts: payload.assetReceipts,
      providerLabel: "openai",
      modelLabel: reviewed.model,
      modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
      promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
      caseClassification: reviewed.result.caseClassification,
      sourceClassifications: reviewed.result.sourceClassifications,
      fieldSuggestions: reviewed.result.fieldSuggestions,
      requirements: reviewed.result.requirements,
      qualityFindings: reviewed.result.qualityFindings,
      crossChecks: reviewed.result.crossChecks
    });
  } catch (error) {
    const statusCode = error instanceof HttpError && error.statusCode === 400 ? 400 : 502;
    logger.error("synthetic_vision.failure", {
      requestId,
      durationMs: Date.now() - startedAt,
      statusCode
    });
    errorResponse(
      res,
      statusCode,
      statusCode === 400 ? "Invalid synthetic vision request." : "Synthetic vision review failed.",
      requestId
    );
  } finally {
    reviewState.inFlight = false;
  }
}

function handleSyntheticVisionReadiness(req, res, requestId, config, logger) {
  if (!config.caseProofSyntheticVisionDemoEnabled) {
    errorResponse(res, 404, "Not found.", requestId);
    return;
  }
  if (!config.caseProofSyntheticVisionProxyBearerToken) {
    errorResponse(res, 503, "Synthetic vision runtime is unavailable.", requestId);
    return;
  }
  if (!constantTimeEqual(readBearerToken(req), config.caseProofSyntheticVisionProxyBearerToken)) {
    logger.warn("synthetic_vision_readiness.unauthorized", { requestId });
    unauthorizedResponse(res, requestId);
    return;
  }
  if (!config.openAIApiKey) {
    errorResponse(res, 503, "Synthetic vision runtime is unavailable.", requestId);
    return;
  }
  writeJson(res, 200, {
    schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
    status: "ready",
    syntheticOnly: true,
    providerCallMade: false
  });
}

async function handleProviderEvaluation(
  req,
  res,
  requestId,
  config,
  logger,
  reviewState,
  verifyOidcToken,
  runEvaluation,
  pollLeaseMs,
  bodyTimeoutMs
) {
  const startedAt = Date.now();
  if (!config.caseProofProviderEvaluationEnabled) {
    errorResponse(res, 404, "Not found.", requestId);
    return;
  }
  if (!config.openAIApiKey || !/^[0-9a-f]{40}$/u.test(config.renderGitCommit)) {
    errorResponse(res, 503, "Provider evaluation is unavailable.", requestId);
    return;
  }
  let evaluationIdentity = null;
  try {
    evaluationIdentity = await verifyOidcToken(readBearerToken(req), {
      expectedSha: config.renderGitCommit
    });
  } catch {
    evaluationIdentity = null;
  }
  if (!evaluationIdentity || typeof evaluationIdentity.runId !== "string" ||
      typeof evaluationIdentity.runAttempt !== "string" ||
      !Number.isInteger(evaluationIdentity.expiresAtSeconds)) {
    logger.warn("provider_evaluation.unauthorized", { requestId });
    unauthorizedResponse(res, requestId);
    return;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  for (const [key, receipt] of reviewState.providerEvaluationRuns) {
    if (receipt.expiresAtSeconds < nowSeconds) {
      receipt.controller?.abort(new Error("Provider evaluation receipt expired."));
      reviewState.providerEvaluationRuns.delete(key);
    }
  }
  const runKey = `${evaluationIdentity.runId}:${evaluationIdentity.runAttempt}`;
  const existing = reviewState.providerEvaluationRuns.get(runKey);

  if (req.method === "GET") {
    if (!existing) {
      errorResponse(res, 404, "Provider evaluation run was not found.", requestId);
    } else if (existing.status === "running") {
      existing.lastPollMs = Date.now();
      writeJson(res, 202, { status: "running", pollAfterMs: 10_000 });
    } else if (existing.status === "complete") {
      writeJson(res, 200, existing.report);
    } else {
      errorResponse(res, 502, "Provider evaluation failed.", requestId);
    }
    return;
  }

  if (req.method !== "POST") {
    errorResponse(res, 404, "Not found.", requestId);
    return;
  }
  if (!isJsonRequest(req)) {
    errorResponse(res, 415, "Content-Type must be application/json.", requestId);
    return;
  }
  if (reviewState.inFlight) {
    res.setHeader("Retry-After", "1");
    errorResponse(res, 409, "Synthetic vision review is already in progress.", requestId);
    return;
  }
  reviewState.inFlight = true;

  let body;
  let bodyTimer;
  let bodyTimedOut = false;
  try {
    body = await Promise.race([
      readJsonBody(req, 4 * 1024),
      new Promise((_resolve, reject) => {
        bodyTimer = setTimeout(
          () => {
            bodyTimedOut = true;
            const error = new Error("Provider evaluation request body timed out.");
            req.destroy(error);
            reject(error);
          },
          bodyTimeoutMs
        );
        bodyTimer.unref();
      })
    ]);
  } catch {
    reviewState.inFlight = false;
    if (!bodyTimedOut) {
      errorResponse(res, 400, "Invalid provider evaluation request.", requestId);
    }
    return;
  } finally {
    clearTimeout(bodyTimer);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 0) {
    reviewState.inFlight = false;
    errorResponse(res, 400, "Invalid provider evaluation request.", requestId);
    return;
  }
  if (existing) {
    reviewState.inFlight = false;
    errorResponse(res, 409, "Provider evaluation run attempt is already used.", requestId);
    return;
  }
  const controller = new AbortController();
  const receipt = {
    expiresAtSeconds: nowSeconds + PROVIDER_EVALUATION_RETENTION_SECONDS,
    status: "running",
    report: null,
    controller,
    lastPollMs: Date.now()
  };
  reviewState.providerEvaluationRuns.set(runKey, receipt);
  writeJson(res, 202, { status: "running", pollAfterMs: 10_000 });
  const deadline = setTimeout(
    () => controller.abort(new Error("Provider evaluation deadline exceeded.")),
    PROVIDER_EVALUATION_DEADLINE_MS
  );
  deadline.unref();
  const lease = setInterval(() => {
    if (Date.now() - receipt.lastPollMs >= pollLeaseMs) {
      controller.abort(new Error("Provider evaluation polling lease expired."));
    }
  }, Math.min(10_000, pollLeaseMs));
  lease.unref();
  setImmediate(async () => {
    try {
      logger.info("provider_evaluation.request", { requestId, fixtureCount: Object.keys(CASEPROOF_SYNTHETIC_VISION_FIXTURES).length });
      const report = await runEvaluation({
        acknowledgement: "synthetic_fixture_only",
        config: {
          ...config,
          maxRetries: 0,
          openAIModelFallbacks: [],
          openAIReasoningEffort: undefined
        },
        logger,
        signal: controller.signal
      });
      if (controller.signal.aborted) {
        throw controller.signal.reason ?? new Error("Provider evaluation was aborted.");
      }
      receipt.status = "complete";
      receipt.report = report;
      logger.info("provider_evaluation.success", {
        requestId,
        fixtureCount: report.fixtures.length,
        durationMs: Date.now() - startedAt,
        passed: report.passed
      });
    } catch {
      receipt.status = "failed";
      logger.error("provider_evaluation.failure", {
        requestId,
        durationMs: Date.now() - startedAt
      });
    } finally {
      clearTimeout(deadline);
      clearInterval(lease);
      delete receipt.controller;
      delete receipt.lastPollMs;
      reviewState.inFlight = false;
    }
  });
}

export function createServer({
  config = getConfig(),
  logger = createLogger(config.logLevel),
  providerEvaluationVerifier = verifyProviderEvaluationOidcToken,
  providerEvaluationRunner = runProviderEvaluationOnDemand,
  clinicalExtractor = extractFieldsViaOpenAI,
  providerEvaluationPollLeaseMs = PROVIDER_EVALUATION_POLL_LEASE_MS,
  providerEvaluationBodyTimeoutMs = PROVIDER_EVALUATION_BODY_TIMEOUT_MS
} = {}) {
  const syntheticVisionReviewState = { inFlight: false, providerEvaluationRuns: new Map() };
  const clinicalAdmission = { inFlight: 0, starts: [] };
  return http.createServer(async (req, res) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);

    if (!req.url || !req.method) {
      errorResponse(res, 400, "Invalid request.", requestId);
      return;
    }

    let url;
    try {
      // Routing needs only the request target; Host is untrusted and irrelevant.
      url = new URL(req.url, "http://localhost");
    } catch {
      errorResponse(res, 400, "Invalid request.", requestId);
      return;
    }
    if (req.method === "GET" && url.pathname === "/health") {
      writeJson(res, 200, {
        ok: true,
        service: "cdl-ai-proxy",
        timestamp: new Date().toISOString()
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/cdl/extract-fields") {
      await handleExtract(req, res, requestId, config, logger, clinicalAdmission, clinicalExtractor);
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/caseproof/synthetic-vision-review") {
      await handleSyntheticVisionReview(
        req,
        res,
        requestId,
        config,
        logger,
        syntheticVisionReviewState
      );
      return;
    }

    if (req.method === "GET" && url.pathname === CASEPROOF_SYNTHETIC_VISION_READINESS_PATH) {
      handleSyntheticVisionReadiness(req, res, requestId, config, logger);
      return;
    }

    if (["GET", "POST"].includes(req.method) && url.pathname === CASEPROOF_PROVIDER_EVALUATION_PATH) {
      await handleProviderEvaluation(
        req,
        res,
        requestId,
        config,
        logger,
        syntheticVisionReviewState,
        providerEvaluationVerifier,
        providerEvaluationRunner,
        providerEvaluationPollLeaseMs,
        providerEvaluationBodyTimeoutMs
      );
      return;
    }

    errorResponse(res, 404, "Not found.", requestId);
  });
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  return import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMainModule()) {
  const config = getConfig();
  const logger = createLogger(config.logLevel);
  const server = createServer({ config, logger });

  server.listen(config.port, () => {
    logger.info("server.started", {
      port: config.port,
      aiFallbackEnabled: config.aiFallbackEnabled
    });
  });
}
