import { FIELD_NAMES } from "./constants.js";

function cleanString(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePatientId(value, options = {}) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }
  const upper = input.toUpperCase();
  const fallbackPatientId = options.draftPatientId
    ? normalizePatientId(options.draftPatientId, { allowMaskedLast4: true })
    : null;

  const fallbackParts = fallbackPatientId
    ? fallbackPatientId.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4}|\?{4})\s*$/)
    : null;

  let match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2]}${match[3]}`;
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2]}${match[3]}`;
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2]}${match[3]}`;
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z][A-Z'\-]{1,})\s*([0-9]{4})\s*$/);
  if (match) {
    return `${match[1]}, ${match[2][0]}${match[3]}`;
  }

  if (options.allowMaskedLast4) {
    match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*(\?{4}|\*{4})\s*$/);
    if (match) {
      return `${match[1]}, ${match[2]}????`;
    }

    match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+(\?{4}|\*{4})\s*$/);
    if (match) {
      return `${match[1]}, ${match[2]}????`;
    }

    match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])(\?{4}|\*{4})\s*$/);
    if (match) {
      return `${match[1]}, ${match[2]}????`;
    }

    match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,\s*\?\s*([0-9]{4})\s*$/);
    if (match) {
      return `${match[1]}, ?${match[2]}`;
    }

    match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s+\?\s+([0-9]{4})\s*$/);
    if (match) {
      return `${match[1]}, ?${match[2]}`;
    }
  }

  match = upper.match(/^\s*([A-Z][A-Z'\-]{1,})\s*,?\s*(?:\*{2,}|\?+)\s*([0-9]{4})\s*$/);
  if (match && fallbackParts) {
    const fallbackLast = fallbackParts[1];
    const fallbackInitial = fallbackParts[2];
    const fallbackLast4 = fallbackParts[3];
    if (fallbackLast === match[1] && (fallbackLast4 === match[2] || fallbackLast4 === "????")) {
      return `${match[1]}, ${fallbackInitial}${match[2]}`;
    }
  }

  return null;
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

function normalizeField(field, value, options = {}) {
  switch (field) {
    case "patient_id":
      return normalizePatientId(value, {
        allowMaskedLast4: options.allowMaskedLast4 === true,
        draftPatientId: options.draftFields?.patient_id
      });
    case "doctor":
      return normalizeDoctor(value);
    case "shade":
      return normalizeShade(value);
    default:
      return cleanString(value);
  }
}

export function normalizeExtractionOutput(rawOutput, draftFields = {}) {
  const output = {};
  const confidenceByField = normalizeConfidenceMap(rawOutput?.confidence_by_field);
  const sourceByField = normalizeSourceMap(rawOutput?.source_by_field);

  for (const field of FIELD_NAMES) {
    const normalizedValue = normalizeField(field, rawOutput?.[field], {
      draftFields,
      allowMaskedLast4: field === "patient_id"
    });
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
  const cleaned = normalizeField(field, value, { allowMaskedLast4: true });
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}
