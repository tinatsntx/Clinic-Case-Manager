import { HttpError } from "./validate.js";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    patient_id: { type: ["string", "null"] },
    doctor: { type: ["string", "null"] },
    product: { type: ["string", "null"] },
    case_type: { type: ["string", "null"] },
    tooth: { type: ["string", "null"] },
    shade: { type: ["string", "null"] },
    confidence_by_field: {
      type: "object",
      additionalProperties: {
        type: "number",
        minimum: 0,
        maximum: 1
      }
    },
    source_by_field: {
      type: "object",
      additionalProperties: {
        type: "string",
        enum: ["ai", "parser", "unknown"]
      }
    }
  }
};

function openAIChatCompletionsURL(baseURL) {
  return `${baseURL.replace(/\/+$/, "")}/chat/completions`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(statusCode) {
  return [408, 429, 500, 502, 503, 504].includes(statusCode);
}

function isRetryableError(error) {
  if (!error) {
    return false;
  }
  if (error.name === "AbortError") {
    return true;
  }
  if (typeof error.providerStatusCode === "number") {
    return isRetryableStatus(error.providerStatusCode);
  }
  if (typeof error.statusCode === "number") {
    return isRetryableStatus(error.statusCode);
  }
  if (typeof error.message === "string" && error.message.toLowerCase().includes("fetch failed")) {
    return true;
  }
  return false;
}

function parseAssistantJson(content) {
  if (typeof content === "string") {
    return JSON.parse(content);
  }
  if (Array.isArray(content)) {
    const textParts = content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .join("")
      .trim();
    if (!textParts) {
      throw new Error("Assistant returned empty content.");
    }
    return JSON.parse(textParts);
  }
  throw new Error("Assistant response content is not parseable JSON.");
}

function sanitizeProviderMessage(message) {
  if (typeof message !== "string") {
    return "";
  }
  return message
    .replace(/\s+/g, " ")
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n]+/g, "[image_redacted]")
    .trim()
    .slice(0, 220);
}

function extractProviderMessage(bodyText) {
  if (typeof bodyText !== "string" || !bodyText.trim()) {
    return "";
  }

  try {
    const parsed = JSON.parse(bodyText);
    const msg = parsed?.error?.message;
    if (typeof msg === "string" && msg.trim()) {
      return sanitizeProviderMessage(msg);
    }
  } catch {
    // Fall through to raw body text sanitization.
  }

  return sanitizeProviderMessage(bodyText);
}

function mapProviderFailureMessage({ statusCode, providerMessage, model }) {
  const lowered = providerMessage.toLowerCase();

  if (statusCode === 401 || statusCode === 403) {
    return "AI provider authentication failed. Check OPENAI_API_KEY.";
  }
  if ((statusCode === 400 || statusCode === 404) && lowered.includes("model")) {
    return `AI model '${model}' is unavailable or invalid. Update OPENAI_MODEL.`;
  }
  if (statusCode === 429) {
    return "AI provider rate-limited the request. Retry shortly.";
  }
  if (statusCode === 400 && (lowered.includes("response_format") || lowered.includes("json_schema"))) {
    return `AI model '${model}' does not support the configured structured output.`;
  }
  if (providerMessage) {
    return `AI provider error (${statusCode}): ${providerMessage}`;
  }
  return `AI provider error (${statusCode}).`;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function buildPrompt({ ocrText, draftFields, requiredFields }) {
  return [
    "Extract CDL case fields from the OCR text and image.",
    "Output JSON only with fields defined by schema.",
    "Do not output prose.",
    "Unknown values must be null.",
    "Prefer canonical shade codes (A1, A2, A3, A3.5, B1-B4, C1-C4, D2-D4).",
    "Patient id format target: LAST, I1234 when inferable.",
    "",
    "required_fields:",
    JSON.stringify(requiredFields),
    "",
    "draft_fields:",
    JSON.stringify(draftFields),
    "",
    "ocr_text:",
    ocrText
  ].join("\n");
}

export async function extractFieldsViaOpenAI({ payload, config, logger, requestId }) {
  const url = openAIChatCompletionsURL(config.openAIBaseUrl);
  const prompt = buildPrompt(payload);
  const requestBody = {
    model: config.openAIModel,
    temperature: 0,
    store: false,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "cdl_extract_fields",
        strict: true,
        schema: RESPONSE_SCHEMA
      }
    },
    messages: [
      {
        role: "system",
        content:
          "You are a strict medical document extraction engine. Return only valid JSON matching the schema."
      },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: {
              url: `data:image/jpeg;base64,${payload.imageBase64}`,
              detail: "high"
            }
          }
        ]
      }
    ]
  };

  const maxAttempts = config.maxRetries + 1;
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.openAIApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(requestBody)
        },
        config.requestTimeoutMs
      );

      if (!response.ok) {
        const statusCode = response.status;
        const providerMessage = extractProviderMessage(await response.text());
        const error = new HttpError(502, mapProviderFailureMessage({
          statusCode,
          providerMessage,
          model: config.openAIModel
        }));
        error.providerStatusCode = statusCode;
        error.providerMessage = providerMessage;
        throw error;
      }

      const data = await response.json();
      const assistantContent = data?.choices?.[0]?.message?.content;
      if (assistantContent === undefined) {
        throw new Error("OpenAI response missing assistant content.");
      }
      return parseAssistantJson(assistantContent);
    } catch (error) {
      lastError = error;
      const retryable = isRetryableError(error);
      if (attempt < maxAttempts && retryable) {
        const backoffMs = 250 * attempt;
        logger.warn("openai.retry", {
          requestId,
          attempt,
          maxAttempts,
          backoffMs
        });
        await sleep(backoffMs);
        continue;
      }
      break;
    }
  }

  logger.error("openai.failure", {
    requestId,
    message: String(lastError?.message ?? "Unknown OpenAI error"),
    providerStatusCode: lastError?.providerStatusCode,
    providerMessage: lastError?.providerMessage
  });

  if (lastError instanceof HttpError) {
    throw lastError;
  }

  throw new HttpError(502, "AI provider request failed.");
}
