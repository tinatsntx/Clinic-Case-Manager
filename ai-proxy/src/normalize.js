import { OUTPUT_FIELD_NAMES } from "./constants.js";

const BLOCKED_PATIENT_ID_START_TOKENS = new Set([
  "UNKNOWN",
  "LAST",
  "FIRST",
  "NAME",
  "PATIENT",
  "PATIENTS",
  "DENTAL",
  "LABORATORY",
  "CARD",
  "LAB",
  "CASE",
  "PRODUCT",
  "TOOTH",
  "DATE",
  "DOCTOR",
  "DENTIST",
  "PROVIDER",
  "CATEGORY",
  "COLOR",
  "CODE",
  "MOLD",
  "SHADE",
  "TIME",
  "TECH",
  "COMPLETE",
  "PARTIAL",
  "PARTIA",
  "DENTURE",
  "DENTURES",
  "FIXED",
  "PROSTHODONTIC",
  "PROSTHODONTICS",
  "APPLIANCE",
  "DESCRIPTION",
  "PROCEDURE",
  "PROCEDURES",
  "DIAGNOSTIC",
  "CUSTOM",
  "TRAY",
  "TRAYS",
  "TEMPORARY",
  "SPLINT",
  "WORKING",
  "CAST",
  "CASTS",
  "ARTICULATION",
  "POST",
  "CORE",
  "PORCELAIN",
  "VENEER",
  "CROWN",
  "GOLD",
  "FULL",
  "PONTIC",
  "PONTICS",
  "METAL",
  "FRAMEWORK",
  "SOLDERING",
  "BISQUE",
  "IMPLANT"
]);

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
  if (startsWithBlockedPatientIdLabel(upper, options)) {
    return null;
  }
  const fallbackPatientId = options.draftPatientId
    ? normalizePatientId(options.draftPatientId, {
        allowMaskedLast4: true,
        allowUnknownLastName: true
      })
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

function startsWithBlockedPatientIdLabel(value, options = {}) {
  const match = String(value ?? "").match(/^\s*([A-Z][A-Z'\-]*)/i);
  if (!match) {
    return false;
  }
  const token = match[1].toUpperCase().replace(/[^A-Z]/g, "");
  if (token === "UNKNOWN") {
    return options.allowUnknownLastName !== true;
  }
  return BLOCKED_PATIENT_ID_START_TOKENS.has(token);
}

function cleanNamePart(value) {
  const cleaned = cleanString(value)
    ?.replace(/[^A-Za-z'\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

function containsBlockedNameLabel(value) {
  const words = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) {
    return true;
  }
  const wordSet = new Set(words);
  return [...wordSet].some((word) => BLOCKED_PATIENT_ID_START_TOKENS.has(word));
}

function normalizePatientName(value) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }

  let lastValue;
  let firstValue;
  const commaParts = input.split(",", 2);
  if (commaParts.length === 2) {
    [lastValue, firstValue] = commaParts;
  } else {
    const tokens = input.split(/\s+/).filter(Boolean);
    if (tokens.length < 2) {
      return null;
    }
    const compoundPrefixes = new Set([
      "MC", "MAC", "DE", "DEL", "VAN", "VON", "DA", "DI", "LA", "LE", "ST"
    ]);
    const compoundLastName = tokens.length >= 3
      && compoundPrefixes.has(tokens[0].toUpperCase());
    const lastTokenCount = compoundLastName ? 2 : 1;
    lastValue = tokens.slice(0, lastTokenCount).join("");
    firstValue = tokens.slice(lastTokenCount).join(" ");
  }

  const last = cleanNamePart(lastValue);
  const first = cleanNamePart(firstValue?.replace(/\b(?:FIRST|LAST)\b.*$/i, ""));
  if (!last || !first) {
    return null;
  }
  if (containsBlockedNameLabel(last) || containsBlockedNameLabel(first)) {
    return null;
  }
  return `${last.toUpperCase()}, ${first.toUpperCase()}`;
}

function normalizePatientLast4(value) {
  const input = cleanString(value);
  if (!input) {
    return null;
  }
  const digits = input.replace(/\D/g, "");
  if (digits.length < 4) {
    return null;
  }
  return digits.slice(-4);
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
    if (!OUTPUT_FIELD_NAMES.includes(field)) {
      continue;
    }
    if (value === null || value === undefined) {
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
    if (!OUTPUT_FIELD_NAMES.includes(field)) {
      continue;
    }
    if (value === null || value === undefined) {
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
        draftPatientId: options.draftFields?.patient_id,
        allowUnknownLastName: options.allowUnknownLastName === true
      });
    case "patient_name":
      return normalizePatientName(value);
    case "patient_last4":
      return normalizePatientLast4(value);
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

  for (const field of OUTPUT_FIELD_NAMES) {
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
  const cleaned = normalizeField(field, value, {
    allowMaskedLast4: true,
    allowUnknownLastName: true
  });
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}
