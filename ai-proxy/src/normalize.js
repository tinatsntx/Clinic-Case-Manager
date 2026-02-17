import { FIELD_NAMES } from "./constants.js";

function cleanString(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePatientId(value) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }
  const upper = input.toUpperCase();

  let match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2]}${match[3]}`;
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2]}${match[3]}`;
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z][A-Z'\-]{1,})\s*([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2][0]}${match[3]}`;
  }

  return input;
}

function normalizeShade(value) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }
  const match = input.match(/\b(A[1-4](?:\.5)?|B[1-4]|C[1-4]|D[2-4])\b/i);
  if (match) {
    return match[1].toUpperCase();
  }
  return input.toUpperCase();
}

function normalizeDoctor(value) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }
  if (/^(DR|DOCTOR|UNKNOWN)$/i.test(input)) {
    return null;
  }
  return input;
}

function normalizeConfidenceMap(input) {
  const output = {};
  if (!input || typeof input !== "object") {
    return output;
  }
  for (const [field, value] of Object.entries(input)) {
    if (!FIELD_NAMES.includes(field)) {
      continue;
    }
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      continue;
    }
    output[field] = Math.max(0, Math.min(1, numeric));
  }
  return output;
}

function normalizeSourceMap(input) {
  const output = {};
  if (!input || typeof input !== "object") {
    return output;
  }
  for (const [field, value] of Object.entries(input)) {
    if (!FIELD_NAMES.includes(field)) {
      continue;
    }
    const normalized = cleanString(String(value ?? ""))?.toLowerCase();
    if (normalized === "parser" || normalized === "ai") {
      output[field] = normalized;
    } else {
      output[field] = "unknown";
    }
  }
  return output;
}

function normalizeField(field, value) {
  switch (field) {
    case "patient_id":
      return normalizePatientId(value);
    case "doctor":
      return normalizeDoctor(value);
    case "shade":
      return normalizeShade(value);
    default:
      return cleanString(value);
  }
}

export function normalizeExtractionOutput(rawOutput) {
  const output = {};
  const confidenceByField = normalizeConfidenceMap(rawOutput?.confidence_by_field);
  const sourceByField = normalizeSourceMap(rawOutput?.source_by_field);

  for (const field of FIELD_NAMES) {
    const normalizedValue = normalizeField(field, rawOutput?.[field]);
    if (!normalizedValue) {
      continue;
    }
    output[field] = normalizedValue;
    if (confidenceByField[field] === undefined) {
      confidenceByField[field] = 0.5;
    }
    if (sourceByField[field] === undefined) {
      sourceByField[field] = "ai";
    }
  }

  return {
    ...output,
    confidence_by_field: confidenceByField,
    source_by_field: sourceByField
  };
}

export function normalizeDraftField(field, value, maxLen) {
  const cleaned = normalizeField(field, value);
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}
