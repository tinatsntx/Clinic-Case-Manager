import { HttpError } from "./validate.js";

export const CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION = "caseproof.syntheticVisionReview.v1";
export const CASEPROOF_SYNTHETIC_VISION_REVIEW_SET_ID = "synthetic-vision-set-01";
export const CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION = "caseproof.syntheticVisionPrompt.v1";
export const CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION = "caseproof.syntheticVisionModelPolicy.v1";

const NEUTRAL_EVIDENCE_IDS = Object.freeze([
  "evidence:image-01",
  "evidence:image-02",
  "evidence:image-03",
  "evidence:image-04"
]);
const REQUIREMENT_KEYS = Object.freeze([
  "rx_document",
  "requested_return_date",
  "scan_or_impression",
  "opposing",
  "bite"
]);
const PRESENCE = new Set(["appears_present", "appears_missing", "unclear", "not_applicable", "not_reviewed"]);
const CONFIDENCE_BANDS = new Set(["high", "medium", "low", "not_applicable"]);
const FIELD_CONFIDENCE_BANDS = new Set(["high", "medium", "low"]);
const TOOTH_VALUES = new Set(Array.from({ length: 32 }, (_value, index) => String(index + 1)));
const PRODUCT_VALUES = new Set(["single_crown", "bridge", "implant_crown", "partial_denture", "full_denture"]);
const SHADE_VALUES = new Set([
  "A1", "A2", "A3", "A3.5", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D2", "D3", "D4",
  "BL1", "BL2", "BL3", "BL4"
]);
const REASON_CODES = new Set([
  "metadata_match",
  "category_appears_present",
  "category_appears_missing",
  "category_unclear",
  "human_confirmation_needed",
  "not_applicable_to_template",
  "not_reviewed"
]);

function object(value, label, statusCode = 400) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(statusCode, `${label} must be an object.`);
  }
  return value;
}

function exactKeys(value, keys, label, statusCode = 400) {
  const candidate = object(value, label, statusCode);
  const actual = Object.keys(candidate).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new HttpError(statusCode, `${label} contains unsupported fields.`);
  }
  return candidate;
}

function safeId(value, label, statusCode = 400) {
  if (typeof value !== "string" || !/^[A-Za-z0-9._:-]{1,160}$/u.test(value)) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  return value;
}

function base64(value) {
  if (typeof value !== "string" || !value || !/^[A-Za-z0-9+/=\r\n]+$/u.test(value)) {
    throw new HttpError(400, "image.imageBase64 must be Base64.");
  }
  const decoded = Buffer.from(value, "base64");
  if (!decoded.length || decoded.length > 8 * 1024 * 1024) {
    throw new HttpError(400, "image.imageBase64 has an invalid size.");
  }
  return value;
}

function evidenceIds(value, label, statusCode = 400) {
  if (!Array.isArray(value) || value.length < 1 || value.length > NEUTRAL_EVIDENCE_IDS.length) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  if (value.some((id) => !NEUTRAL_EVIDENCE_IDS.includes(id)) || new Set(value).size !== value.length) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  return value;
}

function validateFieldSuggestion(value, allowedValues, fieldName, statusCode = 400) {
  const item = exactKeys(value, ["value", "evidenceIds", "confidenceBand"], fieldName, statusCode);
  if (item.value !== null && (typeof item.value !== "string" || !allowedValues.has(item.value))) {
    throw new HttpError(statusCode, `${fieldName} has an invalid value.`);
  }
  if (!FIELD_CONFIDENCE_BANDS.has(item.confidenceBand)) {
    throw new HttpError(statusCode, `${fieldName}.confidenceBand is invalid.`);
  }
  return {
    value: item.value,
    evidenceIds: evidenceIds(item.evidenceIds, `${fieldName}.evidenceIds`, statusCode),
    confidenceBand: item.confidenceBand
  };
}

export function validateSyntheticVisionReviewRequest(body) {
  const value = exactKeys(body, ["schemaVersion", "reviewSetId", "images"], "request");
  if (value.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION || value.reviewSetId !== CASEPROOF_SYNTHETIC_VISION_REVIEW_SET_ID) {
    throw new HttpError(400, "Synthetic review set is not allowed.");
  }
  if (!Array.isArray(value.images) || value.images.length !== NEUTRAL_EVIDENCE_IDS.length) {
    throw new HttpError(400, "images must contain the four approved fixture images.");
  }
  const images = value.images.map((image) => {
    const item = exactKeys(image, ["evidenceId", "mediaType", "imageBase64"], "image");
    if (!NEUTRAL_EVIDENCE_IDS.includes(item.evidenceId) || item.mediaType !== "image/png") {
      throw new HttpError(400, "image is not an approved fixture asset.");
    }
    return { evidenceId: item.evidenceId, mediaType: "image/png", imageBase64: base64(item.imageBase64) };
  });
  if (new Set(images.map((image) => image.evidenceId)).size !== NEUTRAL_EVIDENCE_IDS.length) {
    throw new HttpError(400, "images must not repeat fixture assets.");
  }
  return { images };
}

export function validateSyntheticVisionReviewOutput(value) {
  const output = exactKeys(value, ["schemaVersion", "fieldSuggestions", "observations"], "model output", 502);
  if (output.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION) {
    throw new HttpError(502, "AI provider returned an invalid synthetic vision response.");
  }
  const fields = exactKeys(output.fieldSuggestions, ["tooth", "product", "shade"], "model output.fieldSuggestions", 502);
  const fieldSuggestions = {
    tooth: validateFieldSuggestion(fields.tooth, TOOTH_VALUES, "model output.fieldSuggestions.tooth", 502),
    product: validateFieldSuggestion(fields.product, PRODUCT_VALUES, "model output.fieldSuggestions.product", 502),
    shade: validateFieldSuggestion(fields.shade, SHADE_VALUES, "model output.fieldSuggestions.shade", 502)
  };
  if (!Array.isArray(output.observations) || output.observations.length !== REQUIREMENT_KEYS.length) {
    throw new HttpError(502, "AI provider returned an invalid synthetic vision response.");
  }
  const seen = new Set();
  const observations = output.observations.map((observation) => {
    const item = exactKeys(observation, ["observationKey", "requirementKey", "presence", "confidenceBand", "reasonCode", "evidenceIds"], "model output observation", 502);
    safeId(item.observationKey, "model output observation key", 502);
    if (!REQUIREMENT_KEYS.includes(item.requirementKey) || !PRESENCE.has(item.presence) || !CONFIDENCE_BANDS.has(item.confidenceBand) || !REASON_CODES.has(item.reasonCode) || seen.has(item.requirementKey)) {
      throw new HttpError(502, "AI provider returned an invalid synthetic vision response.");
    }
    seen.add(item.requirementKey);
    return {
      observationKey: item.observationKey,
      requirementKey: item.requirementKey,
      presence: item.presence,
      confidenceBand: item.confidenceBand,
      reasonCode: item.reasonCode,
      evidenceIds: evidenceIds(item.evidenceIds, "model output observation evidenceIds", 502)
    };
  });
  if (seen.size !== REQUIREMENT_KEYS.length) {
    throw new HttpError(502, "AI provider returned an invalid synthetic vision response.");
  }
  return { schemaVersion: output.schemaVersion, fieldSuggestions, observations };
}

export function syntheticVisionResponseSchema() {
  const evidenceArray = {
    type: "array",
    minItems: 1,
    maxItems: 4,
    items: { type: "string", enum: NEUTRAL_EVIDENCE_IDS }
  };
  const field = (values) => ({
    type: "object",
    additionalProperties: false,
    required: ["value", "evidenceIds", "confidenceBand"],
    properties: {
      value: { type: ["string", "null"], enum: [...values, null] },
      evidenceIds: evidenceArray,
      confidenceBand: { type: "string", enum: [...FIELD_CONFIDENCE_BANDS] }
    }
  });
  return {
    type: "object",
    additionalProperties: false,
    required: ["schemaVersion", "fieldSuggestions", "observations"],
    properties: {
      schemaVersion: { type: "string", enum: [CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION] },
      fieldSuggestions: {
        type: "object",
        additionalProperties: false,
        required: ["tooth", "product", "shade"],
        properties: {
          tooth: field(TOOTH_VALUES),
          product: field(PRODUCT_VALUES),
          shade: field(SHADE_VALUES)
        }
      },
      observations: {
        type: "array",
        minItems: 5,
        maxItems: 5,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["observationKey", "requirementKey", "presence", "confidenceBand", "reasonCode", "evidenceIds"],
          properties: {
            observationKey: { type: "string", pattern: "^[A-Za-z0-9._:-]{1,160}$" },
            requirementKey: { type: "string", enum: REQUIREMENT_KEYS },
            presence: { type: "string", enum: [...PRESENCE] },
            confidenceBand: { type: "string", enum: [...CONFIDENCE_BANDS] },
            reasonCode: { type: "string", enum: [...REASON_CODES] },
            evidenceIds: evidenceArray
          }
        }
      }
    }
  };
}
