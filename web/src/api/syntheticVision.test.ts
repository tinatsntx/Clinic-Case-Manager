import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";

const fixtureId = "synthetic-crown-missing-return-date-v1";
const schemaVersion = "caseproof.syntheticVisionReview.v1";
const sourcePairs = [
  ["image-01", "evidence:image-01"],
  ["image-02", "evidence:image-02"],
  ["image-03", "evidence:image-03"],
  ["image-04", "evidence:image-04"]
] as const;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body))
  };
}

function fixtureResponse() {
  return {
    schemaVersion,
    fixtures: [{
      fixtureId,
      template: { templateKey: "single_crown", label: "Single Crown", requirements: [] },
      evidenceAssets: sourcePairs.map(([sourceId, evidenceId], index) => ({
        sourceId,
        sourceLabel: `Source image ${index + 1}`,
        evidenceId,
        mediaType: "image/png"
      }))
    }]
  };
}

function reviewResponse() {
  const observations = [
    ["obs-rx", "rx_document", "appears_present", "evidence:image-01"],
    ["obs-return", "requested_return_date", "appears_missing", "evidence:image-01"],
    ["obs-prep", "scan_or_impression", "appears_present", "evidence:image-02"],
    ["obs-opposing", "opposing", "appears_present", "evidence:image-03"],
    ["obs-bite", "bite", "appears_present", "evidence:image-04"]
  ].map(([observationKey, requirementKey, presence, evidenceId]) => ({
    observationKey,
    requirementKey,
    presence,
    confidenceBand: "high",
    reasonCode: presence === "appears_missing"
      ? "category_appears_missing"
      : "category_appears_present",
    evidenceIds: [evidenceId]
  }));
  return {
    schemaVersion,
    fixtureId,
    evidence: sourcePairs.map(([sourceId, evidenceId], index) => ({
      sourceId,
      sourceLabel: `Source image ${index + 1}`,
      evidenceId,
      mediaType: "image/png"
    })),
    fieldSuggestions: {
      tooth: { value: "29", evidenceIds: ["evidence:image-04"], confidenceBand: "medium" },
      product: { value: "single_crown", evidenceIds: ["evidence:image-01"], confidenceBand: "high" },
      shade: { value: "A2", evidenceIds: ["evidence:image-01"], confidenceBand: "high" }
    },
    review: { status: "insufficient_evidence", observations, issues: [] },
    telemetry: { providerLabel: "openai", modelLabel: "gpt-5.6-sol", durationMs: 1250 },
    evaluationBaseline: {
      schemaVersion,
      fixtureVersion: fixtureId,
      promptVersion: "caseproof.syntheticVisionPrompt.v1",
      modelLabel: "gpt-5.6-sol",
      modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v1",
      evaluatorVersion: "caseproof.packetCompletenessEvaluator.v1",
      configurationVersion: "caseproof.syntheticVisionDemo.v1"
    },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  };
}

function client() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "synthetic-admin", role: "admin", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

describe("ApiClient CaseProof synthetic vision", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads only the neutral allowlisted fixture contract", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, fixtureResponse()));

    await expect(client().listCaseProofSyntheticVisionFixtures?.()).resolves.toEqual({
      fixtures: [{
        fixtureId,
        packetLabel: "Synthetic crown packet",
        caseTypeLabel: "Single Crown",
        assetVersion: fixtureId,
        assets: sourcePairs.map(([assetId, evidenceId]) => ({ assetId, evidenceId, mediaType: "image/png" }))
      }]
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://test.local/v1/internal/caseproof/synthetic-vision/fixtures"
    );
  });

  it("submits only schema and fixture ID while preserving wrong drafts for human correction", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, reviewResponse()));

    const review = await client().reviewCaseProofSyntheticVisionFixture?.(fixtureId);
    expect(review?.fieldSuggestions[0]).toMatchObject({
      fieldKey: "tooth",
      value: "#29",
      evidenceIds: ["evidence:image-04"],
      confidenceBand: "medium"
    });
    expect(review?.evaluationBaseline.configurationVersion).toBe("caseproof.syntheticVisionDemo.v1");
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ schemaVersion, fixtureId });
    expect((request.headers as Headers).get("X-Dev-Role")).toBe("admin");
  });

  it("rejects an incomplete observation set", async () => {
    const incomplete = reviewResponse();
    incomplete.review.observations.pop();
    fetchMock.mockResolvedValue(jsonResponse(200, incomplete));

    await expect(client().reviewCaseProofSyntheticVisionFixture?.(fixtureId)).rejects.toThrow(
      "Malformed CaseProof synthetic vision review response"
    );
  });

  it("loads fixture images through authenticated no-cookie requests", async () => {
    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic-source");
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "Content-Type": "image/png" }),
      blob: () => Promise.resolve(new Blob(["synthetic-image"], { type: "image/png" }))
    });

    await expect(client().loadCaseProofSyntheticVisionAsset?.(fixtureId, "image-02"))
      .resolves.toBe("blob:synthetic-source");
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `http://test.local/v1/internal/caseproof/synthetic-vision/fixtures/${fixtureId}/assets/image-02`
    );
    expect(request.credentials).toBe("omit");
    expect((request.headers as Headers).get("X-Dev-User")).toBe("synthetic-admin");
    expect(createObjectUrl).toHaveBeenCalledOnce();
  });
});
