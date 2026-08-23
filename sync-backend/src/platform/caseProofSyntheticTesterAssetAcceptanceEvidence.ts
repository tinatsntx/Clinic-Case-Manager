import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  caseProofSyntheticVisionAssetManifestSha256
} from "./caseProofSyntheticDentalEvidenceRegistry";
import type { CaseProofSyntheticVisionAssetAcceptanceReceipt } from "./caseProofSyntheticVisionObservationStore";

export interface CaseProofSyntheticTesterAssetAcceptanceReceiptEvidence {
  receiptId: string;
  recordedAt: string;
  fixtureSetVersion: string;
  assetManifestSha256: string;
  assetCount: 20;
  acceptableCount: 20;
  outcome: "accepted";
  ownerAttested: true;
  scope: "synthetic_assets_only";
}

export interface CaseProofSyntheticTesterAssetAcceptanceEvidence {
  status: "accepted";
  fixtureSetVersion: string;
  assetManifestSha256: string;
  receipt: CaseProofSyntheticTesterAssetAcceptanceReceiptEvidence;
  receiptSha256: string;
  signatureHmacSha256: string;
}

type UnsignedAcceptanceEvidence = Omit<
  CaseProofSyntheticTesterAssetAcceptanceEvidence,
  "signatureHmacSha256"
>;

function signEvidence(source: UnsignedAcceptanceEvidence, signingKey: string): string {
  return createHmac("sha256", signingKey)
    .update(JSON.stringify(source), "utf8")
    .digest("hex");
}

function signatureMatches(actual: unknown, expected: string): boolean {
  if (typeof actual !== "string" || !/^[0-9a-f]{64}$/u.test(actual)) return false;
  return timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
  );
}

export function parseCaseProofSyntheticTesterAssetAcceptanceEvidence(
  value: string | undefined,
  signingKey: string | undefined
): CaseProofSyntheticTesterAssetAcceptanceEvidence | null {
  if (!value || value.length > 4096 || !signingKey || signingKey.length < 32) return null;
  let source: unknown;
  try {
    source = JSON.parse(value);
  } catch {
    return null;
  }
  if (!exactKeys(source, [
    "status", "fixtureSetVersion", "assetManifestSha256", "receipt", "receiptSha256",
    "signatureHmacSha256"
  ])) return null;
  const receipt = source.receipt;
  if (!exactKeys(receipt, [
    "receiptId", "recordedAt", "fixtureSetVersion", "assetManifestSha256",
    "assetCount", "acceptableCount", "outcome", "ownerAttested", "scope"
  ])) return null;
  const expectedManifest = caseProofSyntheticVisionAssetManifestSha256();
  const canonicalReceipt: CaseProofSyntheticTesterAssetAcceptanceReceiptEvidence = {
    receiptId: String(receipt.receiptId),
    recordedAt: String(receipt.recordedAt),
    fixtureSetVersion: String(receipt.fixtureSetVersion),
    assetManifestSha256: String(receipt.assetManifestSha256),
    assetCount: receipt.assetCount as 20,
    acceptableCount: receipt.acceptableCount as 20,
    outcome: receipt.outcome as "accepted",
    ownerAttested: receipt.ownerAttested as true,
    scope: receipt.scope as "synthetic_assets_only"
  };
  const receiptSha256 = createHash("sha256")
    .update(JSON.stringify(canonicalReceipt), "utf8")
    .digest("hex");
  const unsignedEvidence: UnsignedAcceptanceEvidence = {
    status: "accepted",
    fixtureSetVersion: canonicalReceipt.fixtureSetVersion,
    assetManifestSha256: expectedManifest,
    receipt: canonicalReceipt,
    receiptSha256
  };
  if (
    source.status !== "accepted" ||
    source.fixtureSetVersion !== CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION ||
    canonicalReceipt.fixtureSetVersion !== CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION ||
    source.assetManifestSha256 !== expectedManifest ||
    canonicalReceipt.assetManifestSha256 !== expectedManifest ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(canonicalReceipt.receiptId) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(canonicalReceipt.recordedAt) ||
    Number.isNaN(Date.parse(canonicalReceipt.recordedAt)) ||
    canonicalReceipt.assetCount !== 20 ||
    canonicalReceipt.acceptableCount !== 20 ||
    canonicalReceipt.outcome !== "accepted" ||
    canonicalReceipt.ownerAttested !== true ||
    canonicalReceipt.scope !== "synthetic_assets_only" ||
    source.receiptSha256 !== receiptSha256 ||
    !signatureMatches(source.signatureHmacSha256, signEvidence(unsignedEvidence, signingKey))
  ) return null;
  return {
    status: "accepted",
    fixtureSetVersion: canonicalReceipt.fixtureSetVersion,
    assetManifestSha256: expectedManifest,
    receipt: canonicalReceipt,
    receiptSha256,
    signatureHmacSha256: String(source.signatureHmacSha256)
  };
}

export function buildCaseProofSyntheticTesterAssetAcceptanceEvidence(
  source: CaseProofSyntheticVisionAssetAcceptanceReceipt,
  signingKey: string | undefined
): CaseProofSyntheticTesterAssetAcceptanceEvidence | null {
  const expectedManifest = caseProofSyntheticVisionAssetManifestSha256();
  if (
    source.outcome !== "accepted" ||
    source.fixtureCount !== 4 ||
    source.assetCount !== 20 ||
    source.assetAssessmentCounts.acceptable !== 20 ||
    source.assetAssessmentCounts.needsRevision !== 0 ||
    source.assetAssessmentCounts.notAssessed !== 0 ||
    source.ownerAttestedAssetAssessment !== true ||
    source.acceptanceScope !== "synthetic_assets_only" ||
    source.assetManifestSha256 !== expectedManifest ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(source.receiptId) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(source.recordedAt) ||
    Number.isNaN(Date.parse(source.recordedAt)) ||
    !signingKey ||
    signingKey.length < 32
  ) return null;

  const receipt: CaseProofSyntheticTesterAssetAcceptanceReceiptEvidence = {
    receiptId: source.receiptId,
    recordedAt: source.recordedAt,
    fixtureSetVersion: source.fixtureSetVersion,
    assetManifestSha256: source.assetManifestSha256,
    assetCount: 20,
    acceptableCount: 20,
    outcome: "accepted",
    ownerAttested: true,
    scope: "synthetic_assets_only"
  };
  const unsignedEvidence: UnsignedAcceptanceEvidence = {
    status: "accepted",
    fixtureSetVersion: source.fixtureSetVersion,
    assetManifestSha256: source.assetManifestSha256,
    receipt,
    receiptSha256: createHash("sha256").update(JSON.stringify(receipt), "utf8").digest("hex")
  };
  return {
    ...unsignedEvidence,
    signatureHmacSha256: signEvidence(unsignedEvidence, signingKey)
  };
}
