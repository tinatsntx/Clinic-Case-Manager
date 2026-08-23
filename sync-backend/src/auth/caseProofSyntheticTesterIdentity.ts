import { createHash, timingSafeEqual } from "node:crypto";

const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u;
const MAX_SUBJECT_LENGTH = 160;
const MAX_EMAIL_LENGTH = 320;

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function normalizeCaseProofSyntheticTesterSubject(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > MAX_SUBJECT_LENGTH ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) return null;
  return value;
}

export function normalizeCaseProofSyntheticTesterEmail(value: unknown): string | null {
  if (typeof value !== "string" || CONTROL_CHARACTER_PATTERN.test(value)) return null;
  const normalized = value.trim().toLowerCase();
  if (
    !normalized ||
    normalized.length > MAX_EMAIL_LENGTH ||
    !normalized.includes("@")
  ) return null;
  return normalized;
}

export function caseProofSyntheticTesterSubjectSha256(value: unknown): string | null {
  const normalized = normalizeCaseProofSyntheticTesterSubject(value);
  return normalized ? sha256(normalized) : null;
}

export function caseProofSyntheticTesterEmailSha256(value: unknown): string | null {
  const normalized = normalizeCaseProofSyntheticTesterEmail(value);
  return normalized ? sha256(normalized) : null;
}

export function isSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_PATTERN.test(value);
}

export function matchesSha256(actual: string | null, expected: string | undefined): boolean {
  if (!actual || !isSha256(expected)) return false;
  return timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}
