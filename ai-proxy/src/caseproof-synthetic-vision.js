import { createHash } from "node:crypto";

import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  getSyntheticVisionFixture
} from "./caseproof-synthetic-vision-fixtures.js";
import { HttpError } from "./validate.js";

export const CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION =
  "caseproof.syntheticDentalEvidenceReview.v2";
export const CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION =
  "caseproof.syntheticDentalEvidencePrompt.v7";
export const CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION =
  "caseproof.syntheticDentalEvidenceModelPolicy.v2";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 16 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CASE_TYPES = new Set(["single_crown", "partial_denture", "implant_crown", "complete_denture", "unknown"]);
const SOURCE_TYPES = new Set([
  "rx_document", "impression", "model", "bite_registration", "component_evidence", "unknown"
]);
const PHYSICAL_SOURCE_TYPES = new Set([
  "impression", "model", "bite_registration", "component_evidence"
]);
const ARCHES = new Set(["upper", "lower", "bite", "not_applicable", "unknown"]);
const SOURCE_ROLES = new Set(["prescription", "working", "opposing", "bite", "component", "unknown"]);
const CONFIDENCE_BANDS = new Set(["high", "medium", "low"]);
const PRESENCE = new Set(["appears_present", "appears_missing", "unclear", "not_applicable"]);
const REQUIREMENT_KEYS = new Set([
  "rx_document", "requested_return_date", "scan_or_impression", "working_model_or_impression",
  "opposing", "bite", "partial_design", "complete_design", "rx_consistency", "implant_parts_confirmed",
  "impression_quality"
]);
export const CASEPROOF_REQUIRED_REQUIREMENT_KEYS = Object.freeze({
  single_crown: Object.freeze([
    "rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite", "impression_quality"
  ]),
  partial_denture: Object.freeze([
    "rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite", "partial_design", "rx_consistency"
  ]),
  implant_crown: Object.freeze([
    "rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite", "implant_parts_confirmed", "impression_quality"
  ]),
  complete_denture: Object.freeze([
    "rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite", "complete_design", "rx_consistency"
  ])
});
const QUALITY_CODES = new Set([
  "void_or_pull", "distortion", "incomplete_anatomy", "model_damage",
  "design_marking_visibility", "bite_capture", "image_quality", "component_label_legibility"
]);
const QUALITY_STATES = new Set(["observed", "not_observed", "unclear"]);
const CROSS_CHECK_KEYS = new Set(["case_type_match", "arch_match", "component_match"]);
const CROSS_CHECK_STATES = new Set(["consistent", "conflict", "unclear", "not_applicable"]);
const REASON_CODES = new Set([
  "visible_text", "visible_anatomy", "visible_geometry", "visible_component", "visible_marking",
  "quality_defect_visible", "required_evidence_absent", "sources_consistent", "sources_conflict",
  "insufficient_evidence", "low_image_quality", "not_applicable"
]);
const FIELD_VALUES = Object.freeze({
  tooth_or_site: new Set([
    ...Array.from({ length: 32 }, (_value, index) => `tooth_${String(index + 1).padStart(2, "0")}`),
    ...Array.from({ length: 32 }, (_value, index) => `site_${String(index + 1).padStart(2, "0")}`)
  ]),
  shade: new Set([
    "shade_a1", "shade_a2", "shade_a3", "shade_a3_5", "shade_a4", "shade_b1", "shade_b2",
    "shade_b3", "shade_b4", "shade_c1", "shade_c2", "shade_c3", "shade_c4", "shade_d2",
    "shade_d3", "shade_d4", "shade_bl1", "shade_bl2", "shade_bl3", "shade_bl4"
  ]),
  prescribed_arch: new Set(["upper", "lower", "both_arches"]),
  retention_mode: new Set(["screw_retained", "cement_retained"]),
  return_date_status: new Set(["provided", "not_provided"]),
  material_or_design: new Set([
    "monolithic_zirconia", "cast_metal_framework", "pencil_design_visible", "complete_denture_setup", "other_visible"
  ])
});
const ALL_FIELD_VALUES = [...new Set(Object.values(FIELD_VALUES).flatMap((values) => [...values]))];
const REQUIRED_FIELD_KEYS = Object.freeze({
  single_crown: ["tooth_or_site", "shade", "return_date_status", "material_or_design"],
  partial_denture: ["prescribed_arch", "return_date_status", "material_or_design"],
  implant_crown: ["tooth_or_site", "shade", "retention_mode", "return_date_status", "material_or_design"],
  complete_denture: ["prescribed_arch", "return_date_status", "material_or_design"],
  unknown: []
});

export const CASEPROOF_SYNTHETIC_VISION_CONTRACT = Object.freeze({
  caseTypes: Object.freeze([...CASE_TYPES]),
  sourceTypes: Object.freeze([...SOURCE_TYPES]),
  arches: Object.freeze([...ARCHES]),
  requirementKeys: Object.freeze([...REQUIREMENT_KEYS]),
  qualityKeys: Object.freeze([...QUALITY_CODES]),
  consistencyKeys: Object.freeze([...CROSS_CHECK_KEYS]),
  presenceStates: Object.freeze([...PRESENCE]),
  qualityStates: Object.freeze([...QUALITY_STATES]),
  consistencyStates: Object.freeze([...CROSS_CHECK_STATES]),
  fieldValues: Object.freeze(Object.fromEntries(
    Object.entries(FIELD_VALUES).map(([key, values]) => [key, Object.freeze([...values])])
  )),
  requiredFieldKeys: Object.freeze(Object.fromEntries(
    Object.entries(REQUIRED_FIELD_KEYS).map(([key, values]) => [key, Object.freeze([...values])])
  ))
});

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

function requestNonce(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)) {
    throw new HttpError(400, "requestNonce is invalid.");
  }
  return value;
}

function decodeCanonicalBase64(value) {
  if (typeof value !== "string" || !value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) {
    throw new HttpError(400, "image.imageBase64 must be canonical Base64.");
  }
  const decoded = Buffer.from(value, "base64");
  if (!decoded.length || decoded.length > MAX_IMAGE_BYTES || decoded.toString("base64") !== value) {
    throw new HttpError(400, "image.imageBase64 has an invalid size or encoding.");
  }
  if (decoded.length < PNG_SIGNATURE.length || !decoded.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new HttpError(400, "image is not a valid approved PNG asset.");
  }
  return decoded;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function enumValue(value, allowed, label, statusCode = 502) {
  if (!allowed.has(value)) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  return value;
}

function validateRegion(value, label, statusCode = 502) {
  const region = exactKeys(value, ["x", "y", "width", "height"], label, statusCode);
  for (const key of ["x", "y", "width", "height"]) {
    if (!Number.isInteger(region[key])) {
      throw new HttpError(statusCode, `${label} is invalid.`);
    }
  }
  if (
    region.x < 0 || region.y < 0 || region.width <= 0 || region.height <= 0 ||
    region.x > 1000 || region.y > 1000 ||
    region.x + region.width > 1000 || region.y + region.height > 1000
  ) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  return { x: region.x, y: region.y, width: region.width, height: region.height };
}

function validateEvidenceRefs(value, label, allowedEvidenceIds, statusCode = 502, { max = 6 } = {}) {
  if (!Array.isArray(value) || value.length < 1 || value.length > max) {
    throw new HttpError(statusCode, `${label} is invalid.`);
  }
  const seen = new Set();
  return value.map((entry, index) => {
    const ref = exactKeys(entry, ["evidenceId", "region"], `${label}[${index}]`, statusCode);
    if (!allowedEvidenceIds.has(ref.evidenceId)) {
      throw new HttpError(statusCode, `${label} contains unknown evidence.`);
    }
    const region = validateRegion(ref.region, `${label}[${index}].region`, statusCode);
    const identity = `${ref.evidenceId}:${region.x}:${region.y}:${region.width}:${region.height}`;
    if (seen.has(identity)) {
      throw new HttpError(statusCode, `${label} contains duplicate evidence.`);
    }
    seen.add(identity);
    return { evidenceId: ref.evidenceId, region };
  });
}

function validateFindingArray(value, label, { min, max, keyOf, validateItem }) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new HttpError(502, `AI provider returned an invalid ${label}.`);
  }
  const seen = new Set();
  return value.map((item, index) => {
    const validated = validateItem(item, index);
    const key = keyOf(validated);
    if (seen.has(key)) {
      throw new HttpError(502, `AI provider returned duplicate ${label}.`);
    }
    seen.add(key);
    return validated;
  });
}

function requireGroundedArchMatch(caseType, crossChecks, sourceByEvidence) {
  if (caseType !== "partial_denture" && caseType !== "complete_denture") return;
  const archMatch = crossChecks.find((check) => check.checkKey === "arch_match");
  if (!archMatch) {
    throw new HttpError(502, "AI provider omitted the required arch cross-check.");
  }
  const citedSources = [...new Set(archMatch.evidence.map((ref) => ref.evidenceId))]
    .map((evidenceId) => sourceByEvidence.get(evidenceId))
    .filter(Boolean);
  const hasRx = citedSources.some((source) => source.sourceType === "rx_document");
  const physicalArches = new Set(
    citedSources
      .filter((source) => source.sourceType === "impression" || source.sourceType === "model")
      .map((source) => source.arch)
  );
  const physicalEvidenceIsComplete = caseType === "complete_denture"
    ? physicalArches.has("upper") && physicalArches.has("lower")
    : physicalArches.has("upper") || physicalArches.has("lower");
  if (!hasRx || !physicalEvidenceIsComplete) {
    throw new HttpError(
      502,
      caseType === "complete_denture"
        ? "Complete-denture arch cross-check requires prescription plus upper and lower physical arch evidence."
        : "Arch cross-check requires prescription and physical arch evidence."
    );
  }
}

export function validateSyntheticVisionReviewRequest(body) {
  const value = exactKeys(
    body,
    ["schemaVersion", "fixtureSetVersion", "fixtureId", "fixtureVersion", "requestNonce", "images"],
    "request"
  );
  if (
    value.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION ||
    value.fixtureSetVersion !== CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION
  ) {
    throw new HttpError(400, "Synthetic fixture version is not allowed.");
  }
  safeId(value.fixtureId, "fixtureId");
  requestNonce(value.requestNonce);
  const fixture = getSyntheticVisionFixture(value.fixtureId);
  if (!fixture) {
    throw new HttpError(400, "Synthetic fixture is not allowed.");
  }
  if (value.fixtureVersion !== fixture.fixtureVersion) {
    throw new HttpError(400, "Synthetic fixture version is not allowed.");
  }
  if (!Array.isArray(value.images) || value.images.length !== fixture.assets.length) {
    throw new HttpError(400, "images do not match the approved fixture.");
  }

  const expectedByHash = new Map(fixture.assets.map((asset) => [asset.sha256, asset]));
  const seen = new Set();
  let totalImageBytes = 0;
  const images = value.images.map((image, index) => {
    const item = exactKeys(
      image,
      ["sourceId", "evidenceId", "assetVersion", "mediaType", "sha256", "imageBase64"],
      "image"
    );
    const ordinal = String(index + 1).padStart(2, "0");
    const expected = expectedByHash.get(item.sha256);
    if (
      !expected || seen.has(expected.sha256) || item.sourceId !== `source-${ordinal}` ||
      item.evidenceId !== `evidence:source-${ordinal}` ||
      item.assetVersion !== expected.assetVersion ||
      item.mediaType !== expected.mediaType || item.sha256 !== expected.sha256
    ) {
      throw new HttpError(400, "image is not an approved fixture asset.");
    }
    const bytes = decodeCanonicalBase64(item.imageBase64);
    if (sha256(bytes) !== expected.sha256) {
      throw new HttpError(400, "image bytes do not match the approved fixture asset.");
    }
    seen.add(expected.sha256);
    totalImageBytes += bytes.length;
    return {
      sourceId: expected.sourceId,
      evidenceId: item.evidenceId,
      mediaType: expected.mediaType,
      imageBase64: item.imageBase64
    };
  });
  if (seen.size !== fixture.assets.length || totalImageBytes > MAX_TOTAL_IMAGE_BYTES) {
    throw new HttpError(400, "images do not match the approved fixture.");
  }
  return {
    schemaVersion: value.schemaVersion,
    fixtureSetVersion: value.fixtureSetVersion,
    fixtureId: value.fixtureId,
    fixtureVersion: value.fixtureVersion,
    requestNonce: value.requestNonce,
    images,
    totalImageBytes,
    assetReceipts: images.map(({ evidenceId }, index) => ({
      evidenceId,
      assetVersion: value.images[index].assetVersion,
      sha256: value.images[index].sha256
    }))
  };
}

export function validateSyntheticVisionReviewOutput(value, payload) {
  if (!payload?.images?.length) {
    throw new HttpError(502, "Synthetic vision response validation is missing request context.");
  }
  const allowedEvidenceIds = new Set(payload.images.map((image) => image.evidenceId));
  const output = exactKeys(
    value,
    ["schemaVersion", "caseClassification", "sourceClassifications", "fieldSuggestions", "requirements", "qualityFindings", "crossChecks"],
    "model output",
    502
  );
  if (output.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION) {
    throw new HttpError(502, "AI provider returned an invalid synthetic vision response.");
  }

  const classification = exactKeys(
    output.caseClassification,
    ["caseType", "confidenceBand", "reasonCode", "evidence"],
    "model output.caseClassification",
    502
  );
  const caseClassification = {
    caseType: enumValue(classification.caseType, CASE_TYPES, "model output.caseClassification.caseType"),
    confidenceBand: enumValue(classification.confidenceBand, CONFIDENCE_BANDS, "model output.caseClassification.confidenceBand"),
    reasonCode: enumValue(classification.reasonCode, REASON_CODES, "model output.caseClassification.reasonCode"),
    evidence: validateEvidenceRefs(classification.evidence, "model output.caseClassification.evidence", allowedEvidenceIds)
  };

  const sourceClassifications = validateFindingArray(output.sourceClassifications, "source classifications", {
    min: payload.images.length,
    max: payload.images.length,
    keyOf: (item) => item.evidenceId,
    validateItem: (entry, index) => {
      const item = exactKeys(
        entry,
        ["evidenceId", "sourceType", "arch", "role", "confidenceBand", "reasonCode", "regions"],
        `model output.sourceClassifications[${index}]`,
        502
      );
      if (!allowedEvidenceIds.has(item.evidenceId)) {
        throw new HttpError(502, "AI provider returned cross-fixture evidence.");
      }
      if (!Array.isArray(item.regions) || item.regions.length < 1 || item.regions.length > 4) {
        throw new HttpError(502, "AI provider returned invalid source regions.");
      }
      const regions = item.regions.map((region, regionIndex) =>
        validateRegion(region, `model output.sourceClassifications[${index}].regions[${regionIndex}]`, 502)
      );
      if (new Set(regions.map((region) => `${region.x}:${region.y}:${region.width}:${region.height}`)).size !== regions.length) {
        throw new HttpError(502, "AI provider returned duplicate source regions.");
      }
      return {
        evidenceId: item.evidenceId,
        sourceType: enumValue(item.sourceType, SOURCE_TYPES, "model output sourceType"),
        arch: enumValue(item.arch, ARCHES, "model output arch"),
        role: enumValue(item.role, SOURCE_ROLES, "model output role"),
        confidenceBand: enumValue(item.confidenceBand, CONFIDENCE_BANDS, "model output confidenceBand"),
        reasonCode: enumValue(item.reasonCode, REASON_CODES, "model output reasonCode"),
        regions
      };
    }
  });
  const sourceByEvidence = new Map(sourceClassifications.map((source) => [source.evidenceId, source]));
  if (
    caseClassification.caseType !== "unknown" &&
    !caseClassification.evidence.some((ref) => PHYSICAL_SOURCE_TYPES.has(sourceByEvidence.get(ref.evidenceId)?.sourceType))
  ) {
    throw new HttpError(502, "Case classification requires physical dental evidence.");
  }

  const fieldSuggestions = validateFindingArray(output.fieldSuggestions, "field suggestions", {
    min: 0,
    max: Object.keys(FIELD_VALUES).length,
    keyOf: (item) => item.fieldKey,
    validateItem: (entry, index) => {
      const item = exactKeys(
        entry,
        ["fieldKey", "valueCode", "confidenceBand", "reasonCode", "evidence"],
        `model output.fieldSuggestions[${index}]`,
        502
      );
      if (!Object.hasOwn(FIELD_VALUES, item.fieldKey) || !FIELD_VALUES[item.fieldKey].has(item.valueCode)) {
        throw new HttpError(502, "AI provider returned an invalid bounded field.");
      }
      return {
        fieldKey: item.fieldKey,
        valueCode: item.valueCode,
        confidenceBand: enumValue(item.confidenceBand, CONFIDENCE_BANDS, "model output field confidenceBand"),
        reasonCode: enumValue(item.reasonCode, REASON_CODES, "model output field reasonCode"),
        evidence: validateEvidenceRefs(item.evidence, "model output field evidence", allowedEvidenceIds)
      };
    }
  });
  const requirements = validateFindingArray(output.requirements, "requirements", {
    min: 1,
    max: REQUIREMENT_KEYS.size,
    keyOf: (item) => item.requirementKey,
    validateItem: (entry, index) => {
      const item = exactKeys(
        entry,
        ["requirementKey", "presence", "confidenceBand", "reasonCode", "evidence"],
        `model output.requirements[${index}]`,
        502
      );
      return {
        requirementKey: enumValue(item.requirementKey, REQUIREMENT_KEYS, "model output requirementKey"),
        presence: enumValue(item.presence, PRESENCE, "model output requirement presence"),
        confidenceBand: enumValue(item.confidenceBand, CONFIDENCE_BANDS, "model output requirement confidenceBand"),
        reasonCode: enumValue(item.reasonCode, REASON_CODES, "model output requirement reasonCode"),
        evidence: validateEvidenceRefs(item.evidence, "model output requirement evidence", allowedEvidenceIds)
      };
    }
  });
  if (caseClassification.caseType !== "unknown") {
    const expectedRequirementKeys = CASEPROOF_REQUIRED_REQUIREMENT_KEYS[caseClassification.caseType];
    const actualRequirementKeys = requirements.map((item) => item.requirementKey);
    if (
      actualRequirementKeys.length !== expectedRequirementKeys.length ||
      new Set(actualRequirementKeys).size !== actualRequirementKeys.length ||
      expectedRequirementKeys.some((key) => !actualRequirementKeys.includes(key))
    ) {
      throw new HttpError(502, "AI provider returned an incomplete case requirement set.");
    }
  }

  const qualityFindings = validateFindingArray(output.qualityFindings, "quality findings", {
    min: 0,
    max: 12,
    keyOf: (item) => `${item.qualityCode}:${item.evidence.map((ref) => ref.evidenceId).join(",")}`,
    validateItem: (entry, index) => {
      const item = exactKeys(
        entry,
        ["qualityCode", "state", "confidenceBand", "reasonCode", "evidence"],
        `model output.qualityFindings[${index}]`,
        502
      );
      return {
        qualityCode: enumValue(item.qualityCode, QUALITY_CODES, "model output qualityCode"),
        state: enumValue(item.state, QUALITY_STATES, "model output quality state"),
        confidenceBand: enumValue(item.confidenceBand, CONFIDENCE_BANDS, "model output quality confidenceBand"),
        reasonCode: enumValue(item.reasonCode, REASON_CODES, "model output quality reasonCode"),
        evidence: validateEvidenceRefs(item.evidence, "model output quality evidence", allowedEvidenceIds)
      };
    }
  });

  const crossChecks = validateFindingArray(output.crossChecks, "cross-checks", {
    min: 1,
    max: CROSS_CHECK_KEYS.size,
    keyOf: (item) => item.checkKey,
    validateItem: (entry, index) => {
      const item = exactKeys(
        entry,
        ["checkKey", "status", "confidenceBand", "reasonCode", "evidence"],
        `model output.crossChecks[${index}]`,
        502
      );
      const evidence = validateEvidenceRefs(item.evidence, "model output cross-check evidence", allowedEvidenceIds);
      if (["consistent", "conflict"].includes(item.status) && new Set(evidence.map((ref) => ref.evidenceId)).size < 2) {
        throw new HttpError(502, "Cross-source conclusions require at least two sources.");
      }
      return {
        checkKey: enumValue(item.checkKey, CROSS_CHECK_KEYS, "model output checkKey"),
        status: enumValue(item.status, CROSS_CHECK_STATES, "model output cross-check status"),
        confidenceBand: enumValue(item.confidenceBand, CONFIDENCE_BANDS, "model output cross-check confidenceBand"),
        reasonCode: enumValue(item.reasonCode, REASON_CODES, "model output cross-check reasonCode"),
        evidence
      };
    }
  });
  requireGroundedArchMatch(caseClassification.caseType, crossChecks, sourceByEvidence);

  return {
    schemaVersion: output.schemaVersion,
    caseClassification,
    sourceClassifications,
    fieldSuggestions,
    requirements,
    qualityFindings,
    crossChecks
  };
}

function regionSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: ["x", "y", "width", "height"],
    properties: {
      x: { type: "integer", minimum: 0, maximum: 999 },
      y: { type: "integer", minimum: 0, maximum: 999 },
      width: { type: "integer", minimum: 1, maximum: 1000 },
      height: { type: "integer", minimum: 1, maximum: 1000 }
    }
  };
}

function evidenceSchema(evidenceIds) {
  return {
    type: "array",
    minItems: 1,
    maxItems: 6,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["evidenceId", "region"],
      properties: {
        evidenceId: { type: "string", enum: evidenceIds },
        region: regionSchema()
      }
    }
  };
}

function groundedFindingProperties(evidenceIds) {
  return {
    confidenceBand: { type: "string", enum: [...CONFIDENCE_BANDS] },
    reasonCode: { type: "string", enum: [...REASON_CODES] },
    evidence: evidenceSchema(evidenceIds)
  };
}

export function syntheticVisionResponseSchema(payload) {
  const evidenceIds = payload.images.map((image) => image.evidenceId);
  const grounded = groundedFindingProperties(evidenceIds);
  return {
    type: "object",
    additionalProperties: false,
    required: ["schemaVersion", "caseClassification", "sourceClassifications", "fieldSuggestions", "requirements", "qualityFindings", "crossChecks"],
    properties: {
      schemaVersion: { type: "string", enum: [CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION] },
      caseClassification: {
        type: "object",
        additionalProperties: false,
        required: ["caseType", "confidenceBand", "reasonCode", "evidence"],
        properties: { caseType: { type: "string", enum: [...CASE_TYPES] }, ...grounded }
      },
      sourceClassifications: {
        type: "array",
        minItems: evidenceIds.length,
        maxItems: evidenceIds.length,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["evidenceId", "sourceType", "arch", "role", "confidenceBand", "reasonCode", "regions"],
          properties: {
            evidenceId: { type: "string", enum: evidenceIds },
            sourceType: { type: "string", enum: [...SOURCE_TYPES] },
            arch: { type: "string", enum: [...ARCHES] },
            role: { type: "string", enum: [...SOURCE_ROLES] },
            confidenceBand: grounded.confidenceBand,
            reasonCode: grounded.reasonCode,
            regions: { type: "array", minItems: 1, maxItems: 4, items: regionSchema() }
          }
        }
      },
      fieldSuggestions: {
        type: "array",
        minItems: 0,
        maxItems: Object.keys(FIELD_VALUES).length,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["fieldKey", "valueCode", "confidenceBand", "reasonCode", "evidence"],
          properties: {
            fieldKey: { type: "string", enum: Object.keys(FIELD_VALUES) },
            valueCode: { type: "string", enum: ALL_FIELD_VALUES },
            ...grounded
          }
        }
      },
      requirements: {
        type: "array",
        minItems: 1,
        maxItems: REQUIREMENT_KEYS.size,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["requirementKey", "presence", "confidenceBand", "reasonCode", "evidence"],
          properties: {
            requirementKey: { type: "string", enum: [...REQUIREMENT_KEYS] },
            presence: { type: "string", enum: [...PRESENCE] },
            ...grounded
          }
        }
      },
      qualityFindings: {
        type: "array",
        minItems: 0,
        maxItems: 12,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["qualityCode", "state", "confidenceBand", "reasonCode", "evidence"],
          properties: {
            qualityCode: { type: "string", enum: [...QUALITY_CODES] },
            state: { type: "string", enum: [...QUALITY_STATES] },
            ...grounded
          }
        }
      },
      crossChecks: {
        type: "array",
        minItems: 1,
        maxItems: CROSS_CHECK_KEYS.size,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["checkKey", "status", "confidenceBand", "reasonCode", "evidence"],
          properties: {
            checkKey: { type: "string", enum: [...CROSS_CHECK_KEYS] },
            status: { type: "string", enum: [...CROSS_CHECK_STATES] },
            ...grounded
          }
        }
      }
    }
  };
}
