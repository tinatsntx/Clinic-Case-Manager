import { HttpError } from "./validate.js";
import {
  CASEPROOF_REQUIRED_REQUIREMENT_KEYS,
  syntheticVisionResponseSchema,
  validateSyntheticVisionReviewOutput
} from "./caseproof-synthetic-vision.js";

const EXTRACTION_FIELD_NAMES = [
  "patient_id",
  "patient_name",
  "patient_last4",
  "doctor",
  "product",
  "case_type",
  "tooth",
  "shade"
];

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    patient_id: { type: ["string", "null"] },
    patient_name: { type: ["string", "null"] },
    patient_last4: { type: ["string", "null"] },
    doctor: { type: ["string", "null"] },
    product: { type: ["string", "null"] },
    case_type: { type: ["string", "null"] },
    tooth: { type: ["string", "null"] },
    shade: { type: ["string", "null"] },
    confidence_by_field: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        EXTRACTION_FIELD_NAMES.map((field) => [field, {
          type: ["number", "null"],
          minimum: 0,
          maximum: 1
        }])
      ),
      required: EXTRACTION_FIELD_NAMES
    },
    source_by_field: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        EXTRACTION_FIELD_NAMES.map((field) => [field, {
          type: ["string", "null"],
          enum: ["ai", "parser", "unknown", null]
        }])
      ),
      required: EXTRACTION_FIELD_NAMES
    }
  },
  required: [
    ...EXTRACTION_FIELD_NAMES,
    "confidence_by_field",
    "source_by_field"
  ]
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

const SYNTHETIC_VISION_FAILURE_CODES = new Set([
  "model_unavailable",
  "provider_rate_limited",
  "provider_rejected",
  "provider_timeout",
  "provider_unavailable",
  "response_invalid",
  "transport_failed",
  "unknown"
]);

export function syntheticVisionFailureCode(error) {
  if (SYNTHETIC_VISION_FAILURE_CODES.has(error?.syntheticVisionFailureCode)) {
    return error.syntheticVisionFailureCode;
  }
  const statusCode = error?.providerStatusCode;
  const message = String(error?.message ?? "").toLowerCase();
  if (statusCode === 429) return "provider_rate_limited";
  if (statusCode === 408) return "provider_timeout";
  if ([500, 502, 503, 504].includes(statusCode)) return "provider_unavailable";
  if ([400, 404].includes(statusCode) && message.includes("model")) return "model_unavailable";
  if (Number.isInteger(statusCode)) return "provider_rejected";
  if (error?.name === "AbortError" || error?.name === "TimeoutError" || message.includes("timed out")) {
    return "provider_timeout";
  }
  if (message.startsWith("assistant ") || message.includes("ai provider returned") ||
      message.includes("case classification requires") || message.includes("response validation")) {
    return "response_invalid";
  }
  if (message.includes("fetch failed") || message.includes("socket") || message.includes("network")) {
    return "transport_failed";
  }
  return "unknown";
}

function unwrapCodeFence(value) {
  const trimmed = String(value ?? "").trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function extractFirstJsonObject(value) {
  const input = unwrapCodeFence(value);
  const start = input.indexOf("{");
  if (start === -1) {
    throw new Error("Assistant response does not contain a JSON object.");
  }

  let depth = 0;
  let inString = false;
  let escaping = false;
  for (let index = start; index < input.length; index += 1) {
    const char = input[index];
    if (inString) {
      if (escaping) {
        escaping = false;
        continue;
      }
      if (char === "\\") {
        escaping = true;
        continue;
      }
      if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return input.slice(start, index + 1);
      }
    }
  }

  throw new Error("Assistant response JSON object was incomplete.");
}

function parseAssistantJsonLoose(content) {
  const unwrapped = unwrapCodeFence(content);
  try {
    return JSON.parse(unwrapped);
  } catch {
    const jsonObject = extractFirstJsonObject(unwrapped);
    return JSON.parse(jsonObject);
  }
}

function parseAssistantJson(content) {
  if (typeof content === "string") {
    return parseAssistantJsonLoose(content);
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
    return parseAssistantJsonLoose(textParts);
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
    return "AI model is unavailable or invalid. Update OPENAI_MODEL.";
  }
  if (statusCode === 429) {
    return "AI provider rate-limited the request. Retry shortly.";
  }
  if (statusCode === 400 && (lowered.includes("response_format") || lowered.includes("json_schema"))) {
    return "AI model does not support the configured structured output.";
  }
  return "AI provider request failed.";
}

function isStructuredOutputUnsupportedError(error) {
  if (!(error instanceof HttpError)) {
    return false;
  }
  if (error.providerStatusCode !== 400) {
    return false;
  }
  const message = String(error.providerMessage ?? error.message ?? "").toLowerCase();
  return message.includes("structured output")
    || message.includes("response_format")
    || message.includes("json_schema");
}

function isReasoningEffortUnsupportedError(error) {
  if (!(error instanceof HttpError)) {
    return false;
  }
  if (error.providerStatusCode !== 400) {
    return false;
  }
  const message = String(error.providerMessage ?? error.message ?? "").toLowerCase();
  return message.includes("reasoning_effort") || message.includes("reasoning effort");
}

function isModelUnavailableError(error) {
  if (!(error instanceof HttpError)) {
    return false;
  }
  if (![400, 404].includes(error.providerStatusCode)) {
    return false;
  }
  const message = String(error.providerMessage ?? error.message ?? "").toLowerCase();
  return message.includes("model");
}

function extractionModels(config) {
  return [
    config.openAIModel,
    ...(Array.isArray(config.openAIModelFallbacks) ? config.openAIModelFallbacks : [])
  ].map((model) => String(model ?? "").trim())
    .filter(Boolean)
    .filter((model, index, models) => models.indexOf(model) === index);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  try {
    return await fetch(url, {
      ...options,
      signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function buildPrompt({ ocrText, draftFields, requiredFields, structuredOutput }) {
  const jsonInstruction = structuredOutput
    ? "Output JSON only with fields defined by schema."
    : "Return a single JSON object only (no prose, no markdown).";
  return [
    "Extract CDL case fields from the OCR text and image.",
    "Use both the OCR text and the image. If the OCR text is noisy, inspect the handwriting in the image directly.",
    "The image may be a handwritten lab case card or a standard RX workticket with labels such as Patient's Name, Doctor, Provider, Product, Tooth, Shade, and Requested Return.",
    "In-house lab case cards may be folded in the pan so only the left two-thirds of the card is visible.",
    "For in-house lab case cards, the image may be a composite with labeled panels: FULL PHOTO / CARD, CARD FOCUS CROP, PATIENT + SSN HEADER CROP, and CONTRAST-ENHANCED HEADER CROP. Use all panels to cross-check the same card, not as separate documents.",
    "Use the PATIENT + SSN HEADER CROP and CONTRAST-ENHANCED HEADER CROP first for the Patient Name and SSN/DoD/Last 4 rows.",
    "When OCR text includes CARD FOCUS OCR FROM FULL/CARD/HEADER PANELS, use it as extra evidence for the composite image panels.",
    "The patient surname is usually the leftmost handwritten value in the Patient Name row. Inspect the far-left edge of the CARD FOCUS and header panels before declaring the name unreadable.",
    "For handwritten case cards, prioritize identifying the patient and doctor/provider lines even when the OCR text is imperfect.",
    "On in-house lab case cards, the patient name is the handwritten value in the row labeled Patient Name; the patient identifier is the SSN/DoD/Last 4 row or a clearly visible long handwritten patient identifier.",
    "Printed form words and product/procedure text are never patient identity: Dental Laboratory Card, Fixed - Prosthodontics, Complete Dentures, Partial Dentures, Appliance Description, Lab Procedures, Category, Color Code, Mold, Shade, Implant, Crown, Denture, Pontics, Metal Framework, Soldering.",
    "The doctor field may contain shorthand or initials such as 'BV'. Return the readable shorthand exactly when it is visible if the full name is not visible in the image.",
    "Never invent patient names, initials, or ID digits. If the patient name or patient ID digits are not directly visible, return null for patient_id.",
    "UNKNOWN and question-mark values in draft_fields are placeholders, not evidence. Re-read the patient name and identifier from the image instead of copying them.",
    "Do not fill patient_id for a new/unknown patient unless the last name, first initial, and last 4 digits are all visible on the card.",
    "Return patient_name as LAST, FIRST when the visible patient name is readable, even if the last 4 digits are missing.",
    "When required_fields includes patient_id, still return patient_name and patient_last4 independently whenever each is visible, even if patient_id must remain null.",
    "For RX worktickets, do not include printed label words such as Patient's Name, Last, or First in patient_name or patient_id; extract only the value beside or after those labels.",
    "Never return label-only placeholders such as LAST, FIRST, LAST, K????, or PATIENT'S NAME LAST, K???? as a patient field.",
    "Return patient_last4 only when four patient ID digits are directly visible in a patient identifier field.",
    "If a full DoD, SSN, or patient identifier is visible as a long digit string with optional spaces or dashes, return only its last four digits as patient_last4.",
    "If the patient name is visible but the last 4 digits are missing, set patient_id to null and still return patient_name.",
    "When patient_id is non-null, also return the patient_name and patient_last4 values that support that exact patient_id.",
    "For patient_id, use only visible patient-name and patient-identifier fields; do not use dates, case numbers, tooth numbers, shade codes, or procedure list numbers as ID digits.",
    "If a field appears handwritten, copy the visible value conservatively. Use null when uncertain instead of a plausible-looking value.",
    "Set confidence_by_field.patient_id below 0.5 when any part of the patient_id is uncertain or inferred.",
    "Populate confidence_by_field and source_by_field for every non-null field you return.",
    jsonInstruction,
    "Do not output prose.",
    "Unknown values must be null.",
    "case_type must be a broad dental case category, not a lab/source/status/workflow label.",
    "Never return CDL, New Case, Digital, Incoming, Outgoing, At-CDL, Completed, or Open as case_type; use null if uncertain.",
    "Put the exact product, appliance, or Rx name in product instead of case_type.",
    "Prefer canonical shade codes (A1, A2, A3, A3.5, B1-B4, C1-C4, D2-D4).",
    "Patient id format target: LAST, I1234 only when all parts are directly visible.",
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

function buildRequestBody({ payload, model, structuredOutput, reasoningEffort }) {
  const prompt = buildPrompt({
    ...payload,
    structuredOutput
  });
  const body = {
    model,
    store: false,
    messages: [
      {
        role: "system",
        content:
          "You are a strict medical document extraction engine. Return only valid JSON matching the extraction fields."
      },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: {
              url: `data:image/jpeg;base64,${payload.imageBase64}`,
              detail: "original"
            }
          }
        ]
      }
    ]
  };

  if (structuredOutput) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: "cdl_extract_fields",
        strict: true,
        schema: RESPONSE_SCHEMA
      }
    };
  }

  // Reading fields off a card is transcription, not deliberation. On reasoning
  // models the effort level dominates response time, so this is the biggest
  // latency lever available without changing models. Dropped automatically if
  // the provider rejects the parameter.
  if (reasoningEffort) {
    body.reasoning_effort = reasoningEffort;
  }

  return body;
}

async function runExtractionWithMode({
  payload,
  config,
  logger,
  requestId,
  structuredOutput,
  reasoningEffort
}) {
  const url = openAIChatCompletionsURL(config.openAIBaseUrl);
  const models = extractionModels(config);
  const maxAttempts = config.maxRetries + 1;
  let lastError;

  for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
    const model = models[modelIndex];
    const requestBody = buildRequestBody({ payload, model, structuredOutput, reasoningEffort });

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
            model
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
            model,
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

    if (modelIndex < models.length - 1 && isModelUnavailableError(lastError)) {
      logger.warn("openai.model_fallback", {
        requestId,
        fromModel: model,
        toModel: models[modelIndex + 1],
        providerStatusCode: lastError.providerStatusCode,
        structuredOutput
      });
      continue;
    }
  }

  logger.error("openai.failure", {
    requestId,
    message: "AI provider request failed.",
    errorCode: "provider_error",
    providerStatusCode: lastError?.providerStatusCode,
    structuredOutput
  });

  if (lastError instanceof HttpError) {
    throw lastError;
  }

  throw new HttpError(502, "AI provider request failed.");
}

export async function extractFieldsViaOpenAI({ payload, config, logger, requestId }) {
  const reasoningEffort = config.openAIReasoningEffort;

  const runWithFallbacks = async (effort) => {
    try {
      return await runExtractionWithMode({
        payload,
        config,
        logger,
        requestId,
        structuredOutput: true,
        reasoningEffort: effort
      });
    } catch (error) {
      if (isStructuredOutputUnsupportedError(error)) {
        logger.warn("openai.structured_output_fallback", {
          requestId,
          model: config.openAIModel,
          providerStatusCode: error.providerStatusCode,
          failureCode: "structured_output_unsupported",
          errorCode: "structured_output_unsupported"
        });
        return runExtractionWithMode({
          payload,
          config,
          logger,
          requestId,
          structuredOutput: false,
          reasoningEffort: effort
        });
      }
      throw error;
    }
  };

  try {
    return await runWithFallbacks(reasoningEffort);
  } catch (error) {
    if (reasoningEffort && isReasoningEffortUnsupportedError(error)) {
      logger.warn("openai.reasoning_effort_fallback", {
        requestId,
        model: config.openAIModel,
        reasoningEffort,
        providerStatusCode: error.providerStatusCode,
        failureCode: "reasoning_effort_unsupported",
        errorCode: "reasoning_effort_unsupported"
      });
      return runWithFallbacks(undefined);
    }
    throw error;
  }
}

function buildSyntheticVisionPrompt() {
  const requirementContract = Object.entries(CASEPROOF_REQUIRED_REQUIREMENT_KEYS)
    .map(([caseType, requirementKeys]) => `${caseType} ${requirementKeys.join(", ")}`)
    .join("; ");
  return [
    "Review only the supplied synthetic dental-laboratory evidence.",
    "Infer the case family from visible evidence: single_crown, partial_denture, implant_crown, complete_denture, or unknown.",
    "Do not assume a case family from this instruction, image count, image order, neutral source ID, or material color.",
    "Classify every source by visible contents, dental anatomy, tooth orientation, palatal-versus-lingual form, geometry, markings, and components.",
    "Return exactly one sourceClassification for every neutral evidence ID. Do not repeat an evidence ID, and do not duplicate any region, field key, requirement key, quality finding, or cross-check key that you choose to report.",
    "For any non-unknown case classification, cite at least one non-Rx physical source in the caseClassification evidence.",
    "Classify implant_crown only when implant-specific component evidence, implant wording, or an implant retention mode is visible. A round preparation impression, void, pull, or tray feature alone is not implant evidence.",
    "A conventional single-tooth preparation impression plus a tooth-specific fixed-restorative Rx and crown material supports single_crown, even when the prepared-tooth cavity is round.",
    "Distinguish a positive stone/resin model with raised teeth from a negative elastomer impression with recessed tooth anatomy. A bite registration records the relationship between arches rather than a working or opposing arch by itself.",
    "Use arch bite for a bite_registration source, not upper, lower, or not_applicable. Use not_applicable for an Rx document or component evidence. Use visible dental anatomy to classify an impression or model as upper or lower.",
    "Extract only schema-bounded fields. After inferring a known case family, return exactly its complete requirement-key set and assess each key as appears_present, appears_missing, unclear, or not_applicable. Report only quality findings and cross-checks relevant to visible evidence; do not invent those findings merely to fill an array.",
    `Complete requirement-key sets are: ${requirementContract}.`,
    "Extract every visible bounded field, including optional fields such as shade or prescribed_arch, not only the minimum required keys for the chosen case family.",
    "Use only matching field/value pairs: tooth_or_site with tooth_## or site_##; shade with shade_*; prescribed_arch with upper, lower, or both_arches; retention_mode with screw_retained or cement_retained; return_date_status with provided or not_provided; material_or_design with an allowed material/design code.",
    "Required field keys are: single_crown tooth_or_site, shade, return_date_status, material_or_design; partial_denture prescribed_arch, return_date_status, material_or_design; implant_crown tooth_or_site, shade, retention_mode, return_date_status, material_or_design; complete_denture prescribed_arch, return_date_status, material_or_design.",
    "For partial_denture and complete_denture, always return an arch_match cross-check. Cite the Rx plus physical model or impression evidence; for complete_denture cite both upper and lower physical arches. Use unclear when that comparison cannot be grounded.",
    "Ground every classification and finding in one or more normalized evidence regions. Coordinates are integers from 0 through 1000, with positive width and height fully inside the image.",
    "Use low confidence and unclear when evidence is insufficient. Never infer diagnosis, treatment, clinical correctness, patient identity, readiness, approval, or an unbounded next action.",
    "All images are synthetic demonstrations. Return only JSON matching the schema, with no prose, dates, raw text, patient information, or additional fields."
  ].join("\n");
}

function buildSyntheticVisionRequestBody({ payload, model, reasoningEffort }) {
  const body = {
    model,
    store: false,
    messages: [
      {
        role: "system",
        content:
          "You are a strict synthetic CaseProof evidence classifier. Return only JSON that matches the supplied schema."
      },
      {
        role: "user",
        content: [
          { type: "text", text: buildSyntheticVisionPrompt() },
          ...payload.images.flatMap((image) => [
            { type: "text", text: `Neutral evidence ID: ${image.evidenceId}` },
            {
              type: "image_url",
              image_url: {
                url: `data:${image.mediaType};base64,${image.imageBase64}`,
                detail: "auto"
              }
            }
          ])
        ]
      }
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "caseproof_synthetic_dental_evidence_review",
        strict: true,
        schema: syntheticVisionResponseSchema(payload)
      }
    }
  };
  if (reasoningEffort) {
    body.reasoning_effort = reasoningEffort;
  }
  return body;
}

async function runSyntheticVisionReview({
  payload,
  config,
  logger,
  requestId,
  reasoningEffort,
  deadline,
  signal
}) {
  const url = openAIChatCompletionsURL(config.openAIBaseUrl);
  const models = extractionModels(config);
  const maxAttempts = Math.min(config.maxRetries + 1, 2);
  let lastError;

  for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
    signal?.throwIfAborted();
    const model = models[modelIndex];
    const requestBody = buildSyntheticVisionRequestBody({
      payload,
      model,
      reasoningEffort
    });
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      signal?.throwIfAborted();
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        lastError = new HttpError(502, "AI provider request timed out.");
        break;
      }
      try {
        const response = await fetchWithTimeout(
          url,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${config.openAIApiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify(requestBody),
            signal
          },
          remainingMs
        );
        if (!response.ok) {
          const statusCode = response.status;
          const providerMessage = extractProviderMessage(await response.text());
          const error = new HttpError(502, mapProviderFailureMessage({
            statusCode,
            providerMessage,
            model
          }));
          error.providerStatusCode = statusCode;
          error.providerMessage = providerMessage;
          throw error;
        }
        const data = await response.json();
        const assistantContent = data?.choices?.[0]?.message?.content;
        const parsed = parseAssistantJson(assistantContent);
        return { model, result: validateSyntheticVisionReviewOutput(parsed, payload) };
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts && isRetryableError(error)) {
          const backoffMs = 250 * attempt;
          logger.warn("openai.synthetic_vision_retry", { requestId, model, attempt, maxAttempts, backoffMs });
          await sleep(backoffMs);
          continue;
        }
        break;
      }
    }
    if (modelIndex < models.length - 1 && isModelUnavailableError(lastError)) {
      logger.warn("openai.synthetic_vision_model_fallback", {
        requestId,
        fromModel: model,
        toModel: models[modelIndex + 1]
      });
    } else {
      break;
    }
  }

  if (lastError instanceof HttpError) {
    throw lastError;
  }
  const wrapped = new HttpError(502, "AI provider request failed.");
  wrapped.syntheticVisionFailureCode = syntheticVisionFailureCode(lastError);
  throw wrapped;
}

export async function reviewSyntheticVisionViaOpenAI({ payload, config, logger, requestId, deadline, signal }) {
  const requestDeadline = Number.isFinite(deadline)
    ? deadline
    : Date.now() + config.caseProofSyntheticVisionRequestDeadlineMs;
  const reasoningEffort = config.openAIReasoningEffort;

  try {
    return await runSyntheticVisionReview({
      payload,
      config,
      logger,
      requestId,
      reasoningEffort,
      deadline: requestDeadline,
      signal
    });
  } catch (error) {
    if (reasoningEffort && isReasoningEffortUnsupportedError(error)) {
      logger.warn("openai.synthetic_vision_reasoning_effort_fallback", {
        requestId,
        model: config.openAIModel,
        reasoningEffort,
        providerStatusCode: error.providerStatusCode
      });
      try {
        return await runSyntheticVisionReview({
          payload,
          config,
          logger,
          requestId,
          reasoningEffort: undefined,
          deadline: requestDeadline,
          signal
        });
      } catch (fallbackError) {
        logger.error("openai.synthetic_vision_failure", {
          requestId,
          providerStatusCode: fallbackError?.providerStatusCode,
          failureCode: syntheticVisionFailureCode(fallbackError)
        });
        throw fallbackError;
      }
    }
    logger.error("openai.synthetic_vision_failure", {
      requestId,
      providerStatusCode: error?.providerStatusCode,
      failureCode: syntheticVisionFailureCode(error)
    });
    throw error;
  }
}
