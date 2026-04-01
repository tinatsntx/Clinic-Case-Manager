import http from "node:http";
import { randomUUID } from "node:crypto";

import { getConfig } from "./config.js";
import { createLogger } from "./logging.js";
import { normalizeExtractionOutput } from "./normalize.js";
import { extractFieldsViaOpenAI } from "./openai-client.js";
import { HttpError, readJsonBody, validateExtractionRequest } from "./validate.js";

const config = getConfig();
const logger = createLogger(config.logLevel);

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

function isJsonRequest(req) {
  const header = String(req.headers["content-type"] ?? "").toLowerCase();
  return header.includes("application/json");
}

async function handleExtract(req, res, requestId) {
  const startedAt = Date.now();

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

    const rawExtraction = await extractFieldsViaOpenAI({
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
      message: String(error?.message ?? "Unknown error")
    });
    errorResponse(res, statusCode, error?.message ?? "Internal server error.", requestId);
  }
}

const server = http.createServer(async (req, res) => {
  const requestId = randomUUID();
  res.setHeader("X-Request-Id", requestId);

  if (!req.url || !req.method) {
    errorResponse(res, 400, "Invalid request.", requestId);
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    writeJson(res, 200, {
      ok: true,
      service: "cdl-ai-proxy",
      ai_fallback_enabled: config.aiFallbackEnabled,
      has_openai_key: Boolean(config.openAIApiKey),
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/cdl/extract-fields") {
    await handleExtract(req, res, requestId);
    return;
  }

  errorResponse(res, 404, "Not found.", requestId);
});

server.listen(config.port, () => {
  logger.info("server.started", {
    port: config.port,
    aiFallbackEnabled: config.aiFallbackEnabled
  });
});
