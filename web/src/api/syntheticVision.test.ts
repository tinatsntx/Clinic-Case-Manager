import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";
import type { SyntheticVisionObservationReceipt } from "../pages/caseproof/CaseProofSyntheticVisionTypes";

const schemaVersion = "caseproof.syntheticDentalEvidenceReview.v2";
const fixtureId = "synthetic-evidence-case-01-v2";
const assets = Array.from({ length: 5 }, (_, index) => ({
  sourceId: `source-${String(index + 1).padStart(2, "0")}`,
  sourceLabel: `Source image ${index + 1}`,
  evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`,
  mediaType: "image/png"
}));
const region = { x: 10, y: 20, width: 200, height: 300 };
const evidenceRegions = (...evidenceIds: string[]) => evidenceIds.map((evidenceId) => ({ evidenceId, region }));

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) };
}

function fixtureResponse() {
  return { schemaVersion, fixtures: ["01", "02", "03", "04"].map((suffix) => ({
    fixtureId: `synthetic-evidence-case-${suffix}-v2`, packetLabel: `Packet ${Number(suffix)}`,
    assetVersion: `synthetic-evidence-assets-${suffix}-v2`, evidenceAssets: assets
  })) };
}

function reviewResponse(caseType = "single_crown") {
  return {
    schemaVersion, fixtureId, assetVersion: "synthetic-evidence-assets-01-v2", evidence: assets,
    classification: { caseType, confidenceBand: "high", evidenceIds: ["evidence:source-02"], evidenceRegions: evidenceRegions("evidence:source-02"), reasonCode: "evidence_classified" },
    sourceClassifications: assets.map((asset, index) => ({ sourceId: asset.sourceId, sourceType: index === 0 ? "rx_document" : "impression", arch: index === 0 ? "not_applicable" : index === 3 ? "bite" : "lower", role: index === 0 ? "prescription" : index === 3 ? "bite" : "working", confidenceBand: "high", evidenceIds: [asset.evidenceId], evidenceRegions: evidenceRegions(asset.evidenceId), regions: [region] })),
    fieldSuggestions: [], qualityFindings: [],
    crossChecks: [{ itemKey: "cross_check:arch", requirementKey: "arch_match", label: "Arch match", state: "consistent", confidenceBand: "high", reasonCode: "consistent", evidenceIds: ["evidence:source-01", "evidence:source-02"], evidenceRegions: evidenceRegions("evidence:source-01", "evidence:source-02"), required: true, regions: [] }],
    review: { status: "requires_human_review", requirements: [{ itemKey: "requirement:rx", requirementKey: "rx_document", label: "Laboratory Rx", state: "present", confidenceBand: "high", reasonCode: "present", evidenceIds: ["evidence:source-01"], evidenceRegions: evidenceRegions("evidence:source-01"), required: true, regions: [] }], issues: [] },
    telemetry: { providerLabel: "openai", modelLabel: "vision-model-v2", durationMs: 1250 },
    evaluationBaseline: { schemaVersion, fixtureVersion: "synthetic-evidence-assets-01-v2", promptVersion: "caseproof.syntheticDentalEvidencePrompt.v7", modelLabel: "vision-model-v2", modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v2", evaluatorVersion: "caseproof.packetCompletenessEvaluator.v2", configurationVersion: "caseproof.syntheticVisionDemo.v2" },
    humanReviewRequired: true, autonomousApprovalAllowed: false
  };
}

function observationResponse(status: "recorded" | "closed_synthetic_only" = "recorded"): { receipt: SyntheticVisionObservationReceipt } {
  return { receipt: {
    receiptId: "22222222-2222-4222-8222-222222222222",
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: { acceptable: 18, needsRevision: 1, notAssessed: 1 },
    comprehensionAssessmentCounts: { demonstrated: 5, needsReview: 1, notAssessed: 0 },
    sessionContext: "unfamiliar_dental_tester_observed",
    sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true },
    status,
    revision: status === "recorded" ? 1 : 2,
    recordedAt: "2026-08-22T12:00:00.000Z",
    closedAt: status === "recorded" ? null : "2026-08-22T12:05:00.000Z",
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    evidenceBasis: "owner_attested_aggregate_only",
    workflowCompletionProof: "not_server_verified"
  } };
}

function assetAcceptanceResponse() {
  return { receipt: {
    receiptId: "33333333-3333-4333-8333-333333333333",
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: "a".repeat(64),
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
    outcome: "accepted",
    ownerAttestedAssetAssessment: true,
    recordedAt: "2026-08-22T11:00:00.000Z",
    acceptanceScope: "synthetic_assets_only",
    evidenceBasis: "owner_attested_aggregate_manifest_bound",
    unfamiliarUserValidation: "not_claimed",
    outsideLabValidation: "not_claimed",
    production: "closed",
    phi: "excluded"
  } };
}

function testerAdmissionEvidenceResponse() {
  const receipt = {
    receiptId: "33333333-3333-4333-8333-333333333333",
    recordedAt: "2026-08-22T11:00:00.000Z",
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: "a".repeat(64),
    assetCount: 20,
    acceptableCount: 20,
    outcome: "accepted",
    ownerAttested: true,
    scope: "synthetic_assets_only"
  };
  return {
    assetAcceptance: {
      status: "accepted",
      fixtureSetVersion: receipt.fixtureSetVersion,
      assetManifestSha256: receipt.assetManifestSha256,
      receipt,
      receiptSha256: "b".repeat(64),
      signatureHmacSha256: "c".repeat(64)
    }
  };
}

function client() {
  return createApiClient({ baseUrl: "http://test.local", getSession: () => ({ userId: "synthetic-admin", role: "admin", authMode: "dev" }), devAuthEnabled: true, authMode: "token" });
}

describe("ApiClient CaseProof synthetic dental evidence", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("accepts only the exact minimized synthetic vision readiness response", async () => {
    const ready = {
      schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
      status: "ready",
      syntheticOnly: true,
      providerCallMade: false
    };
    fetchMock.mockResolvedValue(jsonResponse(200, ready));
    await expect(client().getCaseProofSyntheticVisionReadiness?.()).resolves.toEqual(ready);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://test.local/v1/internal/caseproof/synthetic-vision/readiness");

    fetchMock.mockResolvedValue(jsonResponse(200, { ...ready, model: "must-not-be-accepted" }));
    await expect(client().getCaseProofSyntheticVisionReadiness?.()).rejects.toThrow(
      "Malformed CaseProof synthetic vision readiness response"
    );
  });

  it("accepts only a neutral four-fixture v2 registry with equal blinded asset counts", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, fixtureResponse()));
    const result = await client().listCaseProofSyntheticVisionFixtures?.();
    expect(result?.fixtures).toHaveLength(4);
    expect(result?.fixtures[0]).toMatchObject({ fixtureId, packetLabel: "Packet 1" });
    expect(result?.fixtures[0].assets[0]).toEqual({ assetId: "source-01", sourceLabel: "Source image 1", evidenceId: "evidence:source-01", mediaType: "image/png" });
    expect(JSON.stringify(result)).not.toMatch(/crown|partial|implant/i);
  });

  it("submits only schema and neutral fixture ID while accepting empty field and quality arrays", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, reviewResponse()));
    const review = await client().reviewCaseProofSyntheticVisionFixture?.(fixtureId);
    expect(review?.classification.caseType).toBe("single_crown");
    expect(review?.fieldSuggestions).toEqual([]);
    expect(review?.qualityFindings).toEqual([]);
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ schemaVersion, fixtureId });
  });

  it("accepts the bounded complete-denture case classification", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, reviewResponse("complete_denture")));
    const review = await client().reviewCaseProofSyntheticVisionFixture?.(fixtureId);
    expect(review?.classification.caseType).toBe("complete_denture");
  });

  it("rejects an invalid region and unknown evidence reference", async () => {
    const invalid = reviewResponse();
    invalid.sourceClassifications[0].regions = [{ x: 900, y: 0, width: 200, height: 100 }];
    fetchMock.mockResolvedValue(jsonResponse(200, invalid));
    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow("Malformed CaseProof synthetic vision review response");

    const unknownEvidence = reviewResponse();
    unknownEvidence.classification.evidenceIds = ["evidence:unknown"];
    fetchMock.mockResolvedValue(jsonResponse(200, unknownEvidence));
    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow("Malformed CaseProof synthetic vision review response");

    const mismatchedSourceEvidence = reviewResponse();
    mismatchedSourceEvidence.sourceClassifications[0].evidenceIds = ["evidence:source-02"];
    fetchMock.mockResolvedValue(jsonResponse(200, mismatchedSourceEvidence));
    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow("Malformed CaseProof synthetic vision review response");

    const mismatchedEvidenceRegion = reviewResponse();
    mismatchedEvidenceRegion.classification.evidenceRegions[0].evidenceId = "evidence:source-03";
    fetchMock.mockResolvedValue(jsonResponse(200, mismatchedEvidenceRegion));
    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow("Malformed CaseProof synthetic vision review response");

    const invalidEvidenceRegion = reviewResponse();
    invalidEvidenceRegion.crossChecks[0].evidenceRegions[1].region = { x: 900, y: 0, width: 200, height: 100 };
    fetchMock.mockResolvedValue(jsonResponse(200, invalidEvidenceRegion));
    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow("Malformed CaseProof synthetic vision review response");
  });

  it("loads a neutral source through authenticated no-cookie requests", async () => {
    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic-source");
    fetchMock.mockResolvedValue({ ok: true, status: 200, headers: new Headers({ "Content-Type": "image/png" }), blob: () => Promise.resolve(new Blob(["synthetic-image"], { type: "image/png" })) });
    await expect(client().loadCaseProofSyntheticVisionAsset?.(fixtureId, "source-03")).resolves.toBe("blob:synthetic-source");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://test.local/v1/internal/caseproof/synthetic-vision/fixtures/synthetic-evidence-case-01-v2/assets/source-03");
    expect(createObjectUrl).toHaveBeenCalledOnce();
  });

  it("distinguishes an absent synthetic scope and prepares it without client-supplied identity", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "observation_not_found" }));
    await expect(client().getCaseProofSyntheticVisionFacilitatedObservation?.())
      .resolves.toEqual({ scopeStatus: "missing", receipt: null });

    fetchMock.mockResolvedValueOnce(jsonResponse(201, {
      scopeStatus: "ready",
      created: true,
      syntheticOnly: true,
      production: "closed",
      phi: "excluded"
    }));
    await expect(client().prepareCaseProofSyntheticVisionFacilitatedObservationScope?.())
      .resolves.toEqual({
        scopeStatus: "ready",
        created: true,
        syntheticOnly: true,
        production: "closed",
        phi: "excluded"
      });
    const request = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(request.method).toBe("PUT");
    expect(request.body).toBeUndefined();
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "http://test.local/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope"
    );
  });

  it("rejects malformed synthetic scope preparation boundaries", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, {
      scopeStatus: "ready",
      created: true,
      syntheticOnly: true,
      production: "enabled",
      phi: "excluded"
    }));
    await expect(client().prepareCaseProofSyntheticVisionFacilitatedObservationScope?.())
      .rejects.toThrow("Malformed CaseProof facilitated observation scope response");
  });

  it("records only the fixed facilitated aggregate contract and validates the receipt", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, observationResponse()));
    const input = {
      schemaVersion: 1 as const,
      fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const,
      assetAssessmentCounts: { acceptable: 18, needsRevision: 1, notAssessed: 1 },
      comprehensionAssessmentCounts: { demonstrated: 5, needsReview: 1, notAssessed: 0 },
      sessionContext: "unfamiliar_dental_tester_observed" as const,
      sessionConditions: { participantControlledBrowser: true as const, visibleGuidanceOnly: true as const, syntheticDataOnly: true as const, ownerAttestedObservedSession: true as const }
    };
    await expect(client().recordCaseProofSyntheticVisionFacilitatedObservation?.(input))
      .resolves.toMatchObject({ receiptId: "22222222-2222-4222-8222-222222222222", production: "closed" });
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual(input);
    expect(String(request.body)).not.toMatch(/testerId|patient|caseId|notes|freeText|raw|image|ocr/iu);
  });

  it("records only aggregate asset choices while validating a server-bound manifest receipt", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, assetAcceptanceResponse()));
    const input = {
      schemaVersion: 1 as const,
      fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const,
      assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
      ownerAttestedAssetAssessment: true as const
    };
    await expect(client().recordCaseProofSyntheticVisionAssetAcceptance?.(input))
      .resolves.toMatchObject({ outcome: "accepted", unfamiliarUserValidation: "not_claimed" });
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual(input);
    expect(String(request.body)).not.toMatch(/manifest|account|actor|tester|patient|caseId|notes|image|ocr|prompt|model/iu);

    fetchMock.mockResolvedValue(jsonResponse(200, {
      receipt: { ...assetAcceptanceResponse().receipt, outsideLabValidation: "validated" }
    }));
    await expect(client().getCaseProofSyntheticVisionAssetAcceptance?.())
      .rejects.toThrow("Malformed CaseProof synthetic asset acceptance receipt");
  });

  it("loads only the exact minimized tester admission evidence contract", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, testerAdmissionEvidenceResponse()));
    await expect(client().getCaseProofSyntheticVisionTesterAdmissionAssetEvidence?.())
      .resolves.toEqual(testerAdmissionEvidenceResponse().assetAcceptance);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://test.local/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence"
    );

    fetchMock.mockResolvedValue(jsonResponse(200, {
      assetAcceptance: {
        ...testerAdmissionEvidenceResponse().assetAcceptance,
        receipt: {
          ...testerAdmissionEvidenceResponse().assetAcceptance.receipt,
          acceptableCount: 19
        }
      }
    }));
    await expect(client().getCaseProofSyntheticVisionTesterAdmissionAssetEvidence?.())
      .rejects.toThrow("Malformed CaseProof synthetic tester admission asset evidence");
  });

  it("sends the exact receipt revision for one-way closeout and rejects malformed boundaries", async () => {
    const recorded = observationResponse().receipt;
    fetchMock.mockResolvedValue(jsonResponse(200, observationResponse("closed_synthetic_only")));
    await client().closeCaseProofSyntheticVisionFacilitatedObservation?.(recorded);
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(request.headers).get("If-Match")).toBe('"22222222-2222-4222-8222-222222222222:1"');
    expect(JSON.parse(String(request.body))).toEqual({ schemaVersion: 1, closeoutChoice: "closed_synthetic_only" });

    fetchMock.mockResolvedValue(jsonResponse(200, {
      receipt: { ...observationResponse().receipt, outsideLabValidation: "validated" }
    }));
    await expect(client().getCaseProofSyntheticVisionFacilitatedObservation?.())
      .rejects.toThrow("Malformed CaseProof facilitated observation receipt");
  });
});
