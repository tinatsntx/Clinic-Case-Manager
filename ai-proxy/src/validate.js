import {
  FIELD_NAMES,
  MAX_FIELD_LENGTH,
  MAX_OCR_LENGTH,
  REQUIRED_DEFAULT_FIELDS
} from "./constants.js";
import { normalizeDraftField } from "./normalize.js";

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
  }
}

function stripDataUrlPrefix(imageBase64) {
  if (typeof imageBase64 !== "string") {
    return "";
  }
  return imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim();
}

function validateRequiredFields(requiredFields) {
  if (requiredFields === undefined || requiredFields === null) {
    return [...REQUIRED_DEFAULT_FIELDS];
  }
  if (!Array.isArray(requiredFields)) {
    throw new HttpError(400, "`required_fields` must be an array of field names.");
  }
  const deduped = [...new Set(requiredFields.map((field) => String(field).trim()))];
  if (deduped.length === 0) {
    return [...REQUIRED_DEFAULT_FIELDS];
  }
  for (const field of deduped) {
    if (!FIELD_NAMES.includes(field)) {
      throw new HttpError(400, `Unsupported required field: ${field}`);
    }
  }
  return deduped;
}

function validateDraftFields(draftFields) {
  if (draftFields === undefined || draftFields === null) {
    return {};
  }
  if (typeof draftFields !== "object" || Array.isArray(draftFields)) {
    throw new HttpError(400, "`draft_fields` must be an object.");
  }
  const normalized = {};
  for (const field of FIELD_NAMES) {
    const cleaned = normalizeDraftField(field, draftFields[field], MAX_FIELD_LENGTH);
    if (cleaned) {
      normalized[field] = cleaned;
    }
  }
  return normalized;
}

function validateOcrText(ocrText) {
  if (typeof ocrText !== "string") {
    throw new HttpError(400, "`ocr_text` must be a string.");
  }
  const trimmed = ocrText.trim();
  if (!trimmed) {
    throw new HttpError(400, "`ocr_text` is required.");
  }
  if (trimmed.length > MAX_OCR_LENGTH) {
    throw new HttpError(400, `\`ocr_text\` exceeds max length (${MAX_OCR_LENGTH}).`);
  }
  return trimmed;
}

function validateImageBase64(imageBase64, maxImageBytes) {
  const stripped = stripDataUrlPrefix(imageBase64);
  if (!stripped) {
    throw new HttpError(400, "`image_base64` is required.");
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(stripped)) {
    throw new HttpError(400, "`image_base64` must be valid Base64.");
  }
  let decoded;
  try {
    decoded = Buffer.from(stripped, "base64");
  } catch {
    throw new HttpError(400, "`image_base64` could not be decoded.");
  }
  if (!decoded || decoded.length === 0) {
    throw new HttpError(400, "`image_base64` decoded to empty bytes.");
  }
  if (decoded.length > maxImageBytes) {
    throw new HttpError(400, `Image payload exceeds max bytes (${maxImageBytes}).`);
  }
  return { imageBase64: stripped, imageBytes: decoded.length };
}

export async function readJsonBody(req, maxBodyBytes) {
  let body = "";
  let received = 0;
  for await (const chunk of req) {
    const str = chunk.toString("utf8");
    received += Buffer.byteLength(str, "utf8");
    if (received > maxBodyBytes) {
      throw new HttpError(413, `Request body too large (limit ${maxBodyBytes} bytes).`);
    }
    body += str;
  }
  if (!body.trim()) {
    throw new HttpError(400, "Empty JSON body.");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Request body is not valid JSON.");
  }
}

export function validateExtractionRequest(body, options = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "JSON body must be an object.");
  }

  const ocrText = validateOcrText(body.ocr_text);
  const requiredFields = validateRequiredFields(body.required_fields);
  const draftFields = validateDraftFields(body.draft_fields);
  const { imageBase64, imageBytes } = validateImageBase64(body.image_base64, options.maxImageBytes);

  return {
    ocrText,
    imageBase64,
    imageBytes,
    draftFields,
    requiredFields
  };
}
