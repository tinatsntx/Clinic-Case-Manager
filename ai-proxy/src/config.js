import { readFileSync } from "node:fs";

import {
  MAX_BODY_BYTES_DEFAULT,
  MAX_IMAGE_BYTES_DEFAULT
} from "./constants.js";

const DISABLED_PROVIDER_SECRET = "synthetic-provider-disabled";

function normalizeRuntimeSecret(value) {
  const secret = String(value ?? "").trim();
  return secret === DISABLED_PROVIDER_SECRET ? "" : secret;
}

function readRuntimeSecret(value, filePath) {
  const direct = normalizeRuntimeSecret(value);
  if (direct) return direct;
  const path = String(filePath ?? "").trim();
  if (!path) return "";
  try {
    return normalizeRuntimeSecret(readFileSync(path, "utf8"));
  } catch {
    return "";
  }
}

function parseBoolean(input, fallback) {
  if (typeof input !== "string") {
    return fallback;
  }
  const normalized = input.trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "n", "off"].includes(normalized)) {
    return false;
  }
  return fallback;
}

function parseIntSafe(input, fallback, { min, max } = {}) {
  const value = Number.parseInt(String(input ?? ""), 10);
  if (!Number.isFinite(value)) {
    return fallback;
  }
  if (Number.isFinite(min) && value < min) {
    return fallback;
  }
  if (Number.isFinite(max) && value > max) {
    return fallback;
  }
  return value;
}

// Card extraction is transcription, so the lowest effort the model offers is
// the right default; "" or "default" opts out and leaves the model's own
// default in place.
function parseReasoningEffort(input) {
  const value = String(input ?? "none").trim().toLowerCase();
  const allowed = ["none", "minimal", "low", "medium", "high"];
  return allowed.includes(value) ? value : undefined;
}

function parseModelList(input) {
  return String(input ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function getConfig() {
  return {
    port: parseIntSafe(process.env.PORT, 8787, { min: 1, max: 65535 }),
    aiFallbackEnabled: parseBoolean(process.env.AI_IMPORT_FALLBACK_ENABLED, true),
    aiProxyBearerToken: (process.env.AI_PROXY_BEARER_TOKEN ?? "").trim(),
    caseProofSyntheticVisionDemoEnabled: parseBoolean(
      process.env.CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED,
      false
    ),
    caseProofSyntheticVisionProxyBearerToken: (process.env.CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN ?? "").trim(),
    caseProofProviderEvaluationEnabled: parseBoolean(
      process.env.CASEPROOF_PROVIDER_EVALUATION_ENABLED,
      false
    ),
    renderGitCommit: (process.env.RENDER_GIT_COMMIT ?? "").trim().toLowerCase(),
    openAIApiKey: readRuntimeSecret(process.env.OPENAI_API_KEY, process.env.OPENAI_API_KEY_FILE),
    openAIModel: (process.env.OPENAI_MODEL ?? "gpt-5.6-luna").trim(),
    openAIModelFallbacks: parseModelList(process.env.OPENAI_MODEL_FALLBACKS ?? "gpt-5.6-terra"),
    openAIReasoningEffort: parseReasoningEffort(process.env.OPENAI_REASONING_EFFORT),
    openAIBaseUrl: (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").trim(),
    requestTimeoutMs: parseIntSafe(process.env.REQUEST_TIMEOUT_MS, 15_000, { min: 1_000, max: 120_000 }),
    caseProofSyntheticVisionRequestDeadlineMs: parseIntSafe(
      process.env.CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS,
      90_000,
      { min: 5_000, max: 90_000 }
    ),
    maxRetries: parseIntSafe(process.env.MAX_RETRIES, 0, { min: 0, max: 5 }),
    clinicalExtractMaxConcurrent: parseIntSafe(process.env.CLINICAL_EXTRACT_MAX_CONCURRENT, 4, { min: 1, max: 16 }),
    clinicalExtractRequestsPerMinute: parseIntSafe(process.env.CLINICAL_EXTRACT_REQUESTS_PER_MINUTE, 60, { min: 1, max: 600 }),
    maxImageBytes: parseIntSafe(process.env.MAX_IMAGE_BYTES, MAX_IMAGE_BYTES_DEFAULT, { min: 128 * 1024, max: 20 * 1024 * 1024 }),
    maxBodyBytes: parseIntSafe(process.env.MAX_BODY_BYTES, MAX_BODY_BYTES_DEFAULT, { min: 256 * 1024, max: 30 * 1024 * 1024 }),
    logLevel: (process.env.LOG_LEVEL ?? "info").trim().toLowerCase()
  };
}
