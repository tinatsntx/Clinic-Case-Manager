import { describe, expect, it } from "vitest";
import { caseProofSyntheticVisionAssetManifestSha256 } from "../src/platform/caseProofSyntheticDentalEvidenceRegistry";
import {
  buildCaseProofSyntheticTesterAssetAcceptanceEvidence,
  parseCaseProofSyntheticTesterAssetAcceptanceEvidence
} from "../src/platform/caseProofSyntheticTesterAssetAcceptanceEvidence";
import type { CaseProofSyntheticVisionAssetAcceptanceReceipt } from "../src/platform/caseProofSyntheticVisionObservationStore";

const signingKey = "synthetic-test-asset-acceptance-signing-key-v1";

function acceptedReceipt(): CaseProofSyntheticVisionAssetAcceptanceReceipt {
  return {
    receiptId: "33333333-3333-4333-8333-333333333333",
    schemaVersion: 1,
    recordedAt: "2026-08-22T11:00:00.000Z",
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: caseProofSyntheticVisionAssetManifestSha256(),
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
    ownerAttestedAssetAssessment: true,
    outcome: "accepted",
    acceptanceScope: "synthetic_assets_only",
    evidenceBasis: "owner_attested_aggregate_manifest_bound",
    unfamiliarUserValidation: "not_claimed",
    outsideLabValidation: "not_claimed",
    production: "closed",
    phi: "excluded"
  };
}

describe("CaseProof synthetic tester asset acceptance evidence", () => {
  it("builds and parses the exact minimized manifest-bound receipt", () => {
    const evidence = buildCaseProofSyntheticTesterAssetAcceptanceEvidence(acceptedReceipt(), signingKey);
    expect(evidence).not.toBeNull();
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify(evidence), signingKey)).toEqual(evidence);
    expect(JSON.stringify(evidence)).not.toMatch(/schemaVersion|fixtureCount|needsRevision|notAssessed|actor|email|patient/iu);
  });

  it("canonicalizes receipt property order while preserving the exact semantic hash", () => {
    const evidence = buildCaseProofSyntheticTesterAssetAcceptanceEvidence(acceptedReceipt(), signingKey);
    if (!evidence) throw new Error("Expected accepted evidence.");
    const reordered = {
      ...evidence,
      receipt: Object.fromEntries(Object.entries(evidence.receipt).reverse())
    };
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify(reordered), signingKey)).toEqual(evidence);
  });

  it("rejects arbitrary hashes, expanded objects, stale manifests, and nonaccepted counts", () => {
    const evidence = buildCaseProofSyntheticTesterAssetAcceptanceEvidence(acceptedReceipt(), signingKey);
    if (!evidence) throw new Error("Expected accepted evidence.");
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify({
      ...evidence,
      receiptSha256: "4".repeat(64)
    }), signingKey)).toBeNull();
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify({
      ...evidence,
      notes: "not allowed"
    }), signingKey)).toBeNull();
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify({
      ...evidence,
      assetManifestSha256: "a".repeat(64)
    }), signingKey)).toBeNull();
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify({
      ...evidence,
      signatureHmacSha256: "4".repeat(64)
    }), signingKey)).toBeNull();
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(JSON.stringify(evidence), "wrong-signing-key-with-at-least-32-characters")).toBeNull();
    expect(buildCaseProofSyntheticTesterAssetAcceptanceEvidence({
      ...acceptedReceipt(),
      assetAssessmentCounts: { acceptable: 19, needsRevision: 1, notAssessed: 0 }
    }, signingKey)).toBeNull();
  });
});
