import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";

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
    evaluationBaseline: { schemaVersion, fixtureVersion: "synthetic-evidence-assets-01-v2", promptVersion: "caseproof.syntheticDentalEvidencePrompt.v5", modelLabel: "vision-model-v2", modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v2", evaluatorVersion: "caseproof.packetCompletenessEvaluator.v2", configurationVersion: "caseproof.syntheticVisionDemo.v2" },
    humanReviewRequired: true, autonomousApprovalAllowed: false
  };
}

function client() {
  return createApiClient({ baseUrl: "http://test.local", getSession: () => ({ userId: "synthetic-admin", role: "admin", authMode: "dev" }), devAuthEnabled: true, authMode: "token" });
}

describe("ApiClient CaseProof synthetic dental evidence", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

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
});
