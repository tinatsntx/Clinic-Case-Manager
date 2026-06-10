import type { CDLCaseSyncEnvelope } from "../types";

/**
 * Feature detection: returns true if the browser supports the BarcodeDetector API.
 * This is unavailable in jsdom and iOS Safari as of mid-2026.
 */
export function hasBarcodeDetector(): boolean {
  return typeof window !== "undefined" && "BarcodeDetector" in window;
}

/**
 * Normalise a raw scanned (or typed) case-number string to the same form
 * used by the case-list search. Mirrors normalizeSearchToken in CaseListPage:
 * trim, uppercase, strip all non-alphanumeric characters.
 *
 * Examples:
 *   "CN-101 "   -> "CN101"
 *   "cn 101"    -> "CN101"
 *   "SYN.CASE.101" -> "SYNCASE101"
 */
export function normalizeScannedCaseNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

/**
 * Find the first case whose doctorCaseId matches the scanned value after
 * normalisation. Returns null when no match is found.
 */
export function findCaseByScannedNumber(
  cases: CDLCaseSyncEnvelope[],
  scanned: string
): CDLCaseSyncEnvelope | null {
  const normalizedScanned = normalizeScannedCaseNumber(scanned);
  if (!normalizedScanned) return null;
  for (const item of cases) {
    const caseId = item.record.doctorCaseId;
    if (!caseId) continue;
    if (normalizeScannedCaseNumber(caseId) === normalizedScanned) {
      return item;
    }
  }
  return null;
}
