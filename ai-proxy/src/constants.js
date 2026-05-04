export const FIELD_NAMES = Object.freeze([
  "patient_id",
  "doctor",
  "product",
  "case_type",
  "tooth",
  "shade"
]);

export const OUTPUT_FIELD_NAMES = Object.freeze([
  ...FIELD_NAMES,
  "patient_name",
  "patient_last4"
]);

export const REQUIRED_DEFAULT_FIELDS = Object.freeze([
  "patient_id",
  "doctor",
  "product",
  "shade"
]);

export const MAX_FIELD_LENGTH = 160;
export const MAX_OCR_LENGTH = 60_000;
export const MAX_IMAGE_BYTES_DEFAULT = 8 * 1024 * 1024;
export const MAX_BODY_BYTES_DEFAULT = 16 * 1024 * 1024;
