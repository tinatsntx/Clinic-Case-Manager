import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS,
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  caseProofSyntheticVisionAssetManifestSha256,
  listCaseProofSyntheticVisionFixtures
} from "../src/platform/caseProofSyntheticDentalEvidenceRegistry";
import {
  buildCaseProofSyntheticTesterAssetAcceptanceEvidence,
  parseCaseProofSyntheticTesterAssetAcceptanceEvidence
} from "../src/platform/caseProofSyntheticTesterAssetAcceptanceEvidence";
import type {
  CaseProofSyntheticVisionObservationInput,
  CaseProofSyntheticVisionObservationReceipt,
  CaseProofSyntheticVisionAssetAcceptanceInput,
  CaseProofSyntheticVisionAssetAcceptanceReceipt,
  CaseProofSyntheticVisionObservationStore
} from "../src/platform/caseProofSyntheticVisionObservationStore";
import type { FetchFn } from "../src/routes/aiExtract";
import {
  CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION,
  CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION,
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
  pruneSyntheticVisionReviewStarts
} from "../src/routes/caseProofSyntheticVision";

const adminHeaders = { "x-dev-user": "synthetic-admin@example.invalid", "x-dev-role": "admin" };
const testerHeaders = { "x-dev-user": "synthetic-tester@example.invalid", "x-dev-role": "caseproof_tester" };
const viewerHeaders = { "x-dev-user": "synthetic-viewer@example.invalid", "x-dev-role": "viewer" };
const operatorHeaders = { "x-dev-user": "synthetic-operator@example.invalid", "x-dev-role": "operator" };
const assetDirectory = resolve(process.cwd(), "assets", "caseproof-synthetic-vision");
const temporaryDirectories: string[] = [];
const region = { x: 100, y: 100, width: 300, height: 300 };

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe("synthetic vision review limiter retention", () => {
  it("prunes expired actor and fixture keys without removing active windows", () => {
    const now = 2 * CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS;
    const starts = new Map<string, number[]>([
      ["expired", [1, CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS - 1]],
      ["mixed", [1, now - 10]],
      ["active", [now - 20]]
    ]);
    pruneSyntheticVisionReviewStarts(starts, now);
    expect(starts.has("expired")).toBe(false);
    expect(starts.get("mixed")).toEqual([now - 10]);
    expect(starts.get("active")).toEqual([now - 20]);
  });
});

function observationInput(): CaseProofSyntheticVisionObservationInput {
  return {
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    sessionContext: "unfamiliar_dental_tester_observed",
    assetAssessmentCounts: { acceptable: 18, needsRevision: 1, notAssessed: 1 },
    comprehensionAssessmentCounts: { demonstrated: 5, needsReview: 1, notAssessed: 0 },
    sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true }
  };
}

function observationReceipt(
  status: "recorded" | "closed_synthetic_only" = "recorded"
): CaseProofSyntheticVisionObservationReceipt {
  return {
    receiptId: "22222222-2222-4222-8222-222222222222",
    ...observationInput(),
    fixtureCount: 4,
    assetCount: 20,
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
  };
}

function assetAcceptanceInput(): Omit<CaseProofSyntheticVisionAssetAcceptanceInput, "assetManifestSha256"> {
  return {
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
    ownerAttestedAssetAssessment: true
  };
}

function assetAcceptanceReceipt(
  input: CaseProofSyntheticVisionAssetAcceptanceInput = {
    ...assetAcceptanceInput(),
    assetManifestSha256: "a".repeat(64)
  }
): CaseProofSyntheticVisionAssetAcceptanceReceipt {
  return {
    receiptId: "33333333-3333-4333-8333-333333333333",
    ...input,
    fixtureCount: 4,
    assetCount: 20,
    outcome: "accepted",
    recordedAt: "2026-08-22T11:00:00.000Z",
    acceptanceScope: "synthetic_assets_only",
    evidenceBasis: "owner_attested_aggregate_manifest_bound",
    unfamiliarUserValidation: "not_claimed",
    outsideLabValidation: "not_claimed",
    production: "closed",
    phi: "excluded"
  };
}

function observationStore(): CaseProofSyntheticVisionObservationStore {
  return {
    prepareForActor: async () => ({ kind: "created" }),
    getLatestForActor: async () => ({ kind: "ready", receipt: observationReceipt() }),
    recordForActor: async (_actorId, input) => ({ kind: "saved", receipt: { ...observationReceipt(), ...input } }),
    closeForActor: async () => ({ kind: "closed", receipt: observationReceipt("closed_synthetic_only") }),
    getAssetAcceptanceForActor: async () => ({ kind: "ready", receipt: assetAcceptanceReceipt() }),
    recordAssetAcceptanceForActor: async (_actorId, input) => ({ kind: "saved", receipt: assetAcceptanceReceipt(input) })
  };
}

function observationConfig() {
  return testConfig({
    caseProofSyntheticVisionDemoEnabled: true,
    caseProofSyntheticTesterHostEnabled: false,
    caseProofSyntheticTesterEnabled: false,
    caseProofSyntheticTesterAssetAcceptanceSigningKey: "synthetic-test-asset-acceptance-signing-key-v1",
    aiProxyUrl: "https://ai.example.invalid",
    caseProofSyntheticVisionProxyBearerToken: "vision-token"
  });
}

describe("facilitated synthetic vision observation receipt", () => {
  it("records a strict admin-only manifest-bound synthetic asset assessment", async () => {
    const store = observationStore();
    const record = vi.spyOn(store, "recordAssetAcceptanceForActor");
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: store } });
    const response = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: adminHeaders,
      payload: assetAcceptanceInput()
    });
    const viewer = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: viewerHeaders,
      payload: assetAcceptanceInput()
    });
    expect(response.statusCode).toBe(201);
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(response.json().receipt).toMatchObject({
      outcome: "accepted",
      acceptanceScope: "synthetic_assets_only",
      unfamiliarUserValidation: "not_claimed",
      production: "closed",
      phi: "excluded"
    });
    expect(record).toHaveBeenCalledWith(
      "synthetic-admin@example.invalid",
      expect.objectContaining({
        ...assetAcceptanceInput(),
        assetManifestSha256: expect.stringMatching(/^[a-f0-9]{64}$/u)
      })
    );
    expect(viewer.statusCode).toBe(403);
    await app.close();
  });

  it("returns only exact accepted admission evidence to an admin owner", async () => {
    const manifest = caseProofSyntheticVisionAssetManifestSha256();
    const accepted = assetAcceptanceReceipt({
      ...assetAcceptanceInput(),
      assetManifestSha256: manifest
    });
    const store = {
      ...observationStore(),
      getAssetAcceptanceForActor: async () => ({ kind: "ready" as const, receipt: accepted })
    };
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: store } });
    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence",
      headers: adminHeaders
    });
    const viewer = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(response.json()).toEqual({
      assetAcceptance: buildCaseProofSyntheticTesterAssetAcceptanceEvidence(
        accepted,
        "synthetic-test-asset-acceptance-signing-key-v1"
      )
    });
    expect(parseCaseProofSyntheticTesterAssetAcceptanceEvidence(
      JSON.stringify(response.json().assetAcceptance),
      "synthetic-test-asset-acceptance-signing-key-v1"
    )).not.toBeNull();
    expect(response.body).not.toMatch(/email|actor|patient|caseId|notes/iu);
    expect(viewer.statusCode).toBe(403);
    await app.close();
  });

  it("holds admission evidence closed when the current asset receipt is not accepted", async () => {
    const store = {
      ...observationStore(),
      getAssetAcceptanceForActor: async () => ({
        kind: "ready" as const,
        receipt: assetAcceptanceReceipt({
          ...assetAcceptanceInput(),
          assetManifestSha256: caseProofSyntheticVisionAssetManifestSha256(),
          assetAssessmentCounts: { acceptable: 19, needsRevision: 1, notAssessed: 0 }
        })
      })
    };
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: store } });
    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence",
      headers: adminHeaders
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "asset_acceptance_not_accepted" });
    await app.close();
  });

  it("rejects malformed or client-expanded synthetic asset assessment bodies", async () => {
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: observationStore() } });
    const unknown = await app.inject({
      method: "PUT", url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: adminHeaders, payload: { ...assetAcceptanceInput(), notes: "not allowed" }
    });
    const incomplete = await app.inject({
      method: "PUT", url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: adminHeaders,
      payload: { ...assetAcceptanceInput(), assetAssessmentCounts: { acceptable: 19, needsRevision: 0, notAssessed: 0 } }
    });
    const suppliedManifest = await app.inject({
      method: "PUT", url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: adminHeaders, payload: { ...assetAcceptanceInput(), assetManifestSha256: "a".repeat(64) }
    });
    expect(unknown.statusCode).toBe(400);
    expect(incomplete.statusCode).toBe(400);
    expect(suppliedManifest.statusCode).toBe(400);
    await app.close();
  });

  it("prepares only a minimized synthetic owner scope", async () => {
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: observationStore() } });
    const created = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
      headers: adminHeaders
    });
    const viewer = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
      headers: viewerHeaders
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      scopeStatus: "ready",
      created: true,
      syntheticOnly: true,
      production: "closed",
      phi: "excluded"
    });
    expect(viewer.statusCode).toBe(403);
    await app.close();
  });

  it("fails scope preparation closed on ambiguity", async () => {
    const store = { ...observationStore(), prepareForActor: async () => ({ kind: "ambiguous" as const }) };
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: store } });
    const response = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
      headers: adminHeaders
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "ambiguous_scope" });
    await app.close();
  });

  it("records only the strict fixed aggregate body and returns a minimized receipt", async () => {
    const store = observationStore();
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: store } });
    const response = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      headers: adminHeaders,
      payload: observationInput()
    });
    expect(response.statusCode).toBe(201);
    expect(response.headers.etag).toBe('"22222222-2222-4222-8222-222222222222:1"');
    expect(response.json()).toEqual({ receipt: observationReceipt() });
    await app.close();
  });

  it("rejects unknown fields, incomplete counts, and non-admin roles", async () => {
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: observationStore() } });
    const unknownField = await app.inject({
      method: "PUT", url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      headers: adminHeaders, payload: { ...observationInput(), notes: "must not be accepted" }
    });
    const incomplete = await app.inject({
      method: "PUT", url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      headers: adminHeaders,
      payload: { ...observationInput(), assetAssessmentCounts: { acceptable: 1, needsRevision: 0, notAssessed: 0 } }
    });
    const viewer = await app.inject({
      method: "GET", url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation", headers: viewerHeaders
    });
    expect(unknownField.statusCode).toBe(400);
    expect(incomplete.statusCode).toBe(400);
    expect(viewer.statusCode).toBe(403);
    await app.close();
  });

  it("requires an exact receipt ETag for one-way closeout", async () => {
    const app = buildApp({ config: observationConfig(), caseProofSyntheticVision: { observationStore: observationStore() } });
    const missing = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/22222222-2222-4222-8222-222222222222/closeout",
      headers: adminHeaders,
      payload: { schemaVersion: 1, closeoutChoice: "closed_synthetic_only" }
    });
    const closed = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/22222222-2222-4222-8222-222222222222/closeout",
      headers: { ...adminHeaders, "if-match": '"22222222-2222-4222-8222-222222222222:1"' },
      payload: { schemaVersion: 1, closeoutChoice: "closed_synthetic_only" }
    });
    expect(missing.statusCode).toBe(428);
    expect(closed.statusCode).toBe(200);
    expect(closed.json().receipt.status).toBe("closed_synthetic_only");
    await app.close();
  });

  it("does not expose observation routes on the isolated tester host", async () => {
    const app = buildApp({ config: enabledConfig(), caseProofSyntheticVision: { observationStore: observationStore() } });
    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      headers: testerHeaders
    });
    expect(response.statusCode).toBe(404);
    const scope = await app.inject({
      method: "PUT",
      url: "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
      headers: testerHeaders
    });
    expect(scope.statusCode).toBe(404);
    const assetAcceptance = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
      headers: testerHeaders
    });
    expect(assetAcceptance.statusCode).toBe(404);
    const admissionEvidence = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence",
      headers: testerHeaders
    });
    expect(admissionEvidence.statusCode).toBe(404);
    await app.close();
  });
});

function reviewBody(fixtureId = CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[0]) {
  return { schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION, fixtureId };
}

function enabledConfig() {
  const acceptedReceipt = assetAcceptanceReceipt({
    ...assetAcceptanceInput(),
    assetManifestSha256: caseProofSyntheticVisionAssetManifestSha256()
  });
  const signingKey = "synthetic-test-asset-acceptance-signing-key-v1";
  const evidence = buildCaseProofSyntheticTesterAssetAcceptanceEvidence(acceptedReceipt, signingKey);
  if (!evidence) throw new Error("Expected valid synthetic tester asset evidence.");
  return testConfig({
    caseProofSyntheticVisionDemoEnabled: true,
    caseProofSyntheticTesterHostEnabled: true,
    caseProofSyntheticTesterEnabled: true,
    caseProofSyntheticTesterAssetAcceptanceSigningKey: signingKey,
    caseProofSyntheticTesterAssetAcceptanceManifestSha256:
      caseProofSyntheticVisionAssetManifestSha256(),
    caseProofSyntheticTesterAssetAcceptanceReceiptSha256: evidence.receiptSha256,
    caseProofSyntheticTesterAssetAcceptanceEvidenceJson: JSON.stringify(evidence),
    aiProxyUrl: "https://ai.example.invalid",
    caseProofSyntheticVisionProxyBearerToken: "vision-token"
  });
}

type ProxyRequest = {
  schemaVersion: string;
  fixtureSetVersion: string;
  fixtureId: (typeof CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS)[number];
  fixtureVersion: string;
  requestNonce: string;
  images: Array<{
    sourceId: string;
    evidenceId: string;
    assetVersion: string;
    mediaType: string;
    sha256: string;
    imageBase64: string;
  }>;
};

function caseTypeFor(fixtureId: ProxyRequest["fixtureId"]) {
  if (fixtureId === CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[0]) return "single_crown" as const;
  if (fixtureId === CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[1]) return "partial_denture" as const;
  if (fixtureId === CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[2]) return "implant_crown" as const;
  return "complete_denture" as const;
}

function requirementKeys(caseType: ReturnType<typeof caseTypeFor>) {
  if (caseType === "single_crown") {
    return ["rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite", "impression_quality"];
  }
  if (caseType === "partial_denture") {
    return ["rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite", "partial_design", "rx_consistency"];
  }
  if (caseType === "complete_denture") {
    return ["rx_document", "requested_return_date", "working_model_or_impression", "opposing", "bite", "complete_design", "rx_consistency"];
  }
  return ["rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite", "implant_parts_confirmed", "impression_quality"];
}

function boundedFields(caseType: ReturnType<typeof caseTypeFor>, evidence: () => Array<{ evidenceId: string; region: typeof region }>) {
  const values = caseType === "single_crown"
    ? [["tooth_or_site", "tooth_30"], ["shade", "shade_a2"], ["return_date_status", "not_provided"], ["material_or_design", "monolithic_zirconia"]]
    : caseType === "partial_denture"
      ? [["prescribed_arch", "upper"], ["return_date_status", "provided"], ["material_or_design", "pencil_design_visible"]]
      : caseType === "implant_crown"
        ? [["tooth_or_site", "site_19"], ["shade", "shade_a3"], ["prescribed_arch", "lower"], ["retention_mode", "screw_retained"], ["return_date_status", "provided"], ["material_or_design", "monolithic_zirconia"]]
        : [["prescribed_arch", "both_arches"], ["return_date_status", "provided"], ["material_or_design", "complete_denture_setup"]];
  return values.map(([fieldKey, valueCode]) => ({
    fieldKey,
    valueCode,
    confidenceBand: "high",
    reasonCode: "visible_text",
    evidence: evidence()
  }));
}

function proxyResponse(request: ProxyRequest) {
  const caseType = caseTypeFor(request.fixtureId);
  const originalIndex = (image: ProxyRequest["images"][number]) =>
    Number(image.assetVersion.match(/^asset-(\d{2})\.v[34]$/u)![1]) - 1;
  const imageAt = (index: number) => request.images.find((image) => originalIndex(image) === index)!;
  const evidence = (evidenceId = imageAt(0).evidenceId) => [{ evidenceId, region }];
  const sourceType = (image: ProxyRequest["images"][number]) => {
    const index = originalIndex(image);
    if (index === 0) return "rx_document";
    if (index === 3 && caseType !== "complete_denture") return "bite_registration";
    if (index === 4 && caseType === "implant_crown") return "component_evidence";
    if (caseType === "complete_denture" && index >= 3) return "model";
    return caseType === "partial_denture" ? "model" : "impression";
  };
  const sourceRole = (image: ProxyRequest["images"][number]) => {
    const index = originalIndex(image);
    if (index === 0) return "prescription";
    if (index === 3 && caseType !== "complete_denture") return "bite";
    if (index === 4 && caseType === "implant_crown") return "component";
    return index === 2 ? "opposing" : "working";
  };
  const sourceArch = (image: ProxyRequest["images"][number]) => {
    const index = originalIndex(image);
    if (index === 0 || (index === 4 && caseType === "implant_crown")) return "not_applicable";
    if (index === 3 && caseType !== "complete_denture") return "bite";
    if (caseType === "complete_denture") return index % 2 === 0 ? "lower" : "upper";
    if (caseType === "partial_denture") return index === 2 ? "lower" : "upper";
    return index === 2 ? "upper" : "lower";
  };
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
    fixtureId: request.fixtureId,
    fixtureVersion: request.fixtureVersion,
    requestNonce: request.requestNonce,
    assetReceipts: request.images.map(({ evidenceId, assetVersion, sha256 }) => ({
      evidenceId,
      assetVersion,
      sha256
    })),
    providerLabel: "openai",
    modelLabel: "gpt-5.6-sol",
    modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
    promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
    caseClassification: {
      caseType,
      confidenceBand: "high",
      reasonCode: "visible_anatomy",
      evidence: evidence(imageAt(1).evidenceId)
    },
    sourceClassifications: request.images.map((image) => ({
      evidenceId: image.evidenceId,
      sourceType: sourceType(image),
      arch: sourceArch(image),
      role: sourceRole(image),
      confidenceBand: "high",
      reasonCode: originalIndex(image) === 0 ? "visible_text" : "visible_anatomy",
      regions: [region]
    })),
    fieldSuggestions: boundedFields(caseType, evidence),
    requirements: requirementKeys(caseType).map((requirementKey) => ({
      requirementKey,
      presence: requirementKey === "requested_return_date" && caseType === "single_crown"
        ? "appears_missing"
        : requirementKey === "bite" && caseType === "complete_denture"
          ? "appears_missing"
        : requirementKey === "rx_consistency" || requirementKey === "implant_parts_confirmed"
          ? "unclear"
          : "appears_present",
      confidenceBand: "high",
      reasonCode: requirementKey === "requested_return_date" && caseType === "single_crown"
        ? "required_evidence_absent"
        : "visible_geometry",
      evidence: evidence()
    })),
    qualityFindings: [
      {
        qualityCode: caseType === "implant_crown" ? "component_label_legibility" : "image_quality",
        state: "unclear",
        confidenceBand: "medium",
        reasonCode: "insufficient_evidence",
        evidence: evidence(request.images.at(-1)!.evidenceId)
      }
    ],
    crossChecks: [
      {
        checkKey: caseType === "partial_denture" || caseType === "complete_denture"
          ? "arch_match"
          : "case_type_match",
        status: "consistent",
        confidenceBand: "high",
        reasonCode: "sources_consistent",
        evidence: caseType === "complete_denture"
          ? [
              { evidenceId: imageAt(0).evidenceId, region },
              { evidenceId: imageAt(1).evidenceId, region },
              { evidenceId: imageAt(2).evidenceId, region }
            ]
          : [
              { evidenceId: imageAt(0).evidenceId, region },
              { evidenceId: imageAt(1).evidenceId, region }
            ]
      }
    ]
  };
}

function successfulFetch(capture?: (request: ProxyRequest, init: RequestInit) => void): FetchFn {
  return async (_url, init) => {
    const request = JSON.parse(String(init.body)) as ProxyRequest;
    capture?.(request, init);
    return { status: 200, json: async () => proxyResponse(request) };
  };
}

function successfulReadinessFetch(capture?: (url: string, init: RequestInit) => void): FetchFn {
  return async (url, init) => {
    capture?.(url, init);
    return {
      status: 200,
      json: async () => ({
        schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
        status: "ready",
        syntheticOnly: true,
        providerCallMade: false
      })
    };
  };
}

describe("CaseProof synthetic dental evidence configuration", () => {
  it("defaults closed and requires its dedicated authenticated proxy token", () => {
    expect(loadConfig({}).caseProofSyntheticVisionDemoEnabled).toBe(false);
    expect(() => loadConfig({
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
      AI_PROXY_URL: "https://ai.example.invalid",
      AI_PROXY_BEARER_TOKEN: "other-token"
    })).toThrow(/CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN/iu);
  });
});

describe("CaseProof synthetic dental evidence registry", () => {
  it("checks the authenticated proxy readiness path without loading or sending fixture images", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: successfulReadinessFetch((url, init) => {
        capturedUrl = url;
        capturedInit = init;
      })
    });
    for (const headers of [{}, viewerHeaders, operatorHeaders]) {
      const denied = await app.inject({
        method: "GET",
        url: "/v1/internal/caseproof/synthetic-vision/readiness",
        headers
      });
      expect(denied.statusCode).toBe(403);
    }
    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/readiness",
      headers: testerHeaders
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.json()).toEqual({
      schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
      status: "ready",
      syntheticOnly: true,
      providerCallMade: false
    });
    expect(capturedUrl).toBe("https://ai.example.invalid/v1/caseproof/synthetic-vision-readiness");
    expect(capturedInit).toMatchObject({ method: "GET", redirect: "error" });
    expect(new Headers(capturedInit?.headers).get("authorization")).toBe("Bearer vision-token");
    expect(capturedInit?.body).toBeUndefined();
    await app.close();
  });

  it("fails closed on unavailable or malformed proxy readiness", async () => {
    for (const fetchFn of [
      (async () => ({ status: 503, json: async () => ({ secret: "must-not-forward" }) })) as FetchFn,
      (async () => ({ status: 200, json: async () => ({ schemaVersion: "wrong", status: "ready" }) })) as FetchFn,
      (async () => { throw new Error("private upstream failure"); }) as FetchFn
    ]) {
      const app = buildApp({ config: enabledConfig(), fetchFn });
      const response = await app.inject({
        method: "GET",
        url: "/v1/internal/caseproof/synthetic-vision/readiness",
        headers: adminHeaders
      });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "vision_runtime_unavailable" });
      expect(response.body).not.toMatch(/secret|private|upstream/iu);
      await app.close();
    }
  });

  it("binds all 20 committed PNG assets to exact SHA-256 allowlists", () => {
    const fixtures = listCaseProofSyntheticVisionFixtures();
    expect(fixtures.map((fixture) => fixture.assets.length)).toEqual([5, 5, 5, 5]);
    for (const fixture of fixtures) {
      for (const asset of fixture.assets) {
        const path = resolve(assetDirectory, asset.fileName);
        expect(existsSync(path), asset.fileName).toBe(true);
        expect(createHash("sha256").update(readFileSync(path)).digest("hex")).toBe(asset.sha256);
        expect(asset.assetId).toMatch(/^source-\d{2}$/u);
        expect(asset.evidenceId).toMatch(/^evidence:source-\d{2}$/u);
        expect(asset.assetVersion).toMatch(/^asset-\d{2}\.v[34]$/u);
      }
    }
    expect(fixtures.flatMap((fixture) => fixture.assets).filter((asset) => asset.assetVersion.endsWith(".v4")))
      .toMatchObject([
        { fileName: "fixture-02-source-04-v3.png", assetVersion: "asset-04.v4" },
        { fileName: "fixture-03-source-01-v2.png", assetVersion: "asset-01.v4" },
        { fileName: "fixture-03-source-04-v3.png", assetVersion: "asset-04.v4" }
      ]);
  });
});

describe("CaseProof synthetic dental evidence routes", () => {
  it("returns 404 before authentication while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [{}, testerHeaders, viewerHeaders, adminHeaders]) {
      const readiness = await app.inject({
        method: "GET",
        url: "/v1/internal/caseproof/synthetic-vision/readiness",
        headers
      });
      expect(readiness.statusCode).toBe(404);
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers,
        payload: reviewBody()
      });
      expect(response.statusCode).toBe(404);
    }
    await app.close();
  });

  it("keeps the tester vision surface hidden without exact asset-acceptance evidence", async () => {
    for (const override of [
      {
        caseProofSyntheticTesterAssetAcceptanceManifestSha256: undefined,
        caseProofSyntheticTesterAssetAcceptanceReceiptSha256: undefined,
        caseProofSyntheticTesterAssetAcceptanceEvidenceJson: undefined
      },
      { caseProofSyntheticTesterAssetAcceptanceManifestSha256: "a".repeat(64) },
      { caseProofSyntheticTesterAssetAcceptanceReceiptSha256: "invalid" },
      { caseProofSyntheticTesterAssetAcceptanceEvidenceJson: undefined },
      { caseProofSyntheticTesterAssetAcceptanceEvidenceJson: "{}" },
      { caseProofSyntheticTesterAssetAcceptanceReceiptSha256: "4".repeat(64) }
    ]) {
      const app = buildApp({ config: testConfig({
        ...enabledConfig(),
        ...override
      }) });
      const response = await app.inject({
        method: "GET",
        url: "/v1/internal/caseproof/synthetic-vision/fixtures",
        headers: testerHeaders
      });
      expect(response.statusCode).toBe(404);
      await app.close();
    }
  });

  it("lists four neutral equal-size fixtures without filenames or expected answers", async () => {
    const app = buildApp({ config: enabledConfig() });
    for (const headers of [viewerHeaders, operatorHeaders]) {
      const denied = await app.inject({
        method: "GET",
        url: "/v1/internal/caseproof/synthetic-vision/fixtures",
        headers
      });
      expect(denied.statusCode).toBe(403);
    }
    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/fixtures",
      headers: testerHeaders
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.json().fixtures.map((fixture: { packetLabel: string; evidenceAssets: unknown[] }) => [
      fixture.packetLabel,
      fixture.evidenceAssets.length
    ])).toEqual([["Packet 1", 5], ["Packet 2", 5], ["Packet 3", 5], ["Packet 4", 5]]);
    expect(response.json().fixtures.map((fixture: { assetVersion: string }) => fixture.assetVersion)).toEqual([
      "synthetic-evidence-case-01.v2.3",
      "synthetic-evidence-case-02.v2.4",
      "synthetic-evidence-case-03.v2.5",
      "synthetic-evidence-case-04.v2.3"
    ]);
    expect(response.body).not.toMatch(/\.png|single_crown|partial_denture|implant_crown|expected|truth/iu);
  });

  it("allows the restricted tester to review fixtures without granting normal CCM reads", async () => {
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: successfulFetch()
    });
    const review = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: testerHeaders,
      payload: reviewBody()
    });
    expect(review.statusCode, review.body).toBe(200);

    const cases = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: testerHeaders });
    const runtime = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/runtime-posture",
      headers: testerHeaders
    });
    expect(cases.statusCode).toBe(404);
    expect(runtime.statusCode).toBe(404);
    await app.close();
  });

  it("serves only hash-verified assets from the requested fixture", async () => {
    const app = buildApp({ config: enabledConfig() });
    const success = await app.inject({
      method: "GET",
      url: `/v1/internal/caseproof/synthetic-vision/fixtures/${CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[2]}/assets/source-05`,
      headers: adminHeaders
    });
    expect(success.statusCode).toBe(200);
    expect(success.headers["content-type"]).toContain("image/png");
    const wrongFixture = await app.inject({
      method: "GET",
      url: `/v1/internal/caseproof/synthetic-vision/fixtures/${CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[0]}/assets/source-06`,
      headers: adminHeaders
    });
    expect(wrongFixture.statusCode).toBe(404);

    const corruptDirectory = mkdtempSync(join(tmpdir(), "caseproof-corrupt-"));
    temporaryDirectories.push(corruptDirectory);
    writeFileSync(join(corruptDirectory, "fixture-01-source-01-v2.png"), Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("wrong")
    ]));
    const corruptApp = buildApp({
      config: enabledConfig(),
      caseProofSyntheticVision: { assetDirectory: corruptDirectory }
    });
    const corrupt = await corruptApp.inject({
      method: "GET",
      url: `/v1/internal/caseproof/synthetic-vision/fixtures/${CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[0]}/assets/source-01`,
      headers: adminHeaders
    });
    expect(corrupt.statusCode).toBe(503);
  });

  it.each(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS)("packages and validates %s with no expected-type leak", async (fixtureId) => {
    let captured: ProxyRequest | undefined;
    let capturedHeaders: HeadersInit | undefined;
    const app = buildApp({
      config: enabledConfig(),
      caseProofSyntheticVision: {
        assetOrderFn: (assets) => [...assets].reverse()
      },
      fetchFn: successfulFetch((request, init) => {
        captured = request;
        capturedHeaders = init.headers;
      })
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody(fixtureId)
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(captured?.fixtureSetVersion).toBe(CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION);
    const expectedFixtureVersion = fixtureId === "synthetic-evidence-case-02-v2"
      ? "synthetic-evidence-case-02.v2.4"
      : fixtureId === "synthetic-evidence-case-03-v2"
        ? "synthetic-evidence-case-03.v2.5"
        : fixtureId.replace(/-v2$/u, ".v2.3");
    expect(captured?.fixtureVersion).toBe(expectedFixtureVersion);
    expect(captured?.images.length).toBe(5);
    expect(captured?.images.map((image) => image.sourceId)).toEqual([
      "source-01", "source-02", "source-03", "source-04", "source-05"
    ]);
    expect(captured?.images.map((image) => image.evidenceId)).toEqual([
      "evidence:source-01", "evidence:source-02", "evidence:source-03", "evidence:source-04", "evidence:source-05"
    ]);
    expect(captured?.images.map((image) => image.assetVersion)).toEqual([
      "asset-05.v3",
      fixtureId === "synthetic-evidence-case-02-v2" || fixtureId === "synthetic-evidence-case-03-v2"
        ? "asset-04.v4"
        : "asset-04.v3",
      "asset-03.v3", "asset-02.v3",
      fixtureId === "synthetic-evidence-case-03-v2" ? "asset-01.v4" : "asset-01.v3"
    ]);
    expect(capturedHeaders).toMatchObject({ Authorization: "Bearer vision-token" });
    const safeEnvelope = JSON.stringify(captured, (key, value) => key === "imageBase64" ? "[bytes]" : value);
    expect(safeEnvelope).not.toMatch(/\.png|crown|partial|implant|impression|model|bite|rx_document/iu);
    const body = response.json();
    expect(body.classification.caseType).toBe(caseTypeFor(fixtureId));
    expect(body.assetVersion).toBe(expectedFixtureVersion);
    expect(body.evidence.every((item: { sourceId: string; evidenceId: string }) =>
      item.evidenceId === `evidence:${item.sourceId}`
    )).toBe(true);
    expect(body.sourceClassifications.every((item: { sourceId: string; evidenceIds: string[] }) =>
      item.evidenceIds.length === 1 && item.evidenceIds[0] === `evidence:${item.sourceId}`
    )).toBe(true);
    expect(body.classification.evidenceRegions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        evidenceId: expect.stringMatching(/^evidence:source-/u),
        region: expect.objectContaining({ x: expect.any(Number), y: expect.any(Number), width: expect.any(Number), height: expect.any(Number) })
      })
    ]));
    const groundedItems = [
      body.classification,
      ...body.sourceClassifications,
      ...body.fieldSuggestions,
      ...body.qualityFindings,
      ...body.crossChecks,
      ...body.review.requirements
    ];
    for (const item of groundedItems) {
      expect(item.evidenceRegions.length).toBeGreaterThan(0);
      expect(new Set(item.evidenceRegions.map((reference: { evidenceId: string }) => reference.evidenceId)))
        .toEqual(new Set(item.evidenceIds));
      for (const reference of item.evidenceRegions) {
        expect(reference).toEqual({
          evidenceId: expect.stringMatching(/^evidence:source-/u),
          region: {
            x: expect.any(Number),
            y: expect.any(Number),
            width: expect.any(Number),
            height: expect.any(Number)
          }
        });
        expect(reference.region.x + reference.region.width).toBeLessThanOrEqual(1000);
        expect(reference.region.y + reference.region.height).toBeLessThanOrEqual(1000);
      }
    }
    expect(Object.keys(body).sort()).toEqual([
      "assetVersion",
      "autonomousApprovalAllowed",
      "classification",
      "crossChecks",
      "evaluationBaseline",
      "evidence",
      "fieldSuggestions",
      "fixtureId",
      "humanReviewRequired",
      "qualityFindings",
      "review",
      "schemaVersion",
      "sourceClassifications",
      "telemetry"
    ]);
    expect(body.review.requirements[0]).toEqual(expect.objectContaining({
      itemKey: expect.stringMatching(/^requirement:/u),
      label: expect.any(String),
      evidenceIds: expect.any(Array),
      evidenceRegions: expect.any(Array),
      regions: expect.any(Array),
      required: true
    }));
    expect(Object.keys(body.review).sort()).toEqual(["issues", "requirements", "status"]);
    expect(Object.keys(body.sourceClassifications[0]).sort()).toEqual([
      "arch", "confidenceBand", "evidenceIds", "evidenceRegions", "regions", "role", "sourceId", "sourceType"
    ]);
    expect(Object.keys(body.qualityFindings[0]).sort()).toEqual([
      "confidenceBand", "evidenceIds", "evidenceRegions", "itemKey", "label", "reasonCode", "regions", "required", "requirementKey", "state"
    ]);
    expect(Object.keys(body.crossChecks[0]).sort()).toEqual([
      "confidenceBand", "evidenceIds", "evidenceRegions", "itemKey", "label", "reasonCode", "regions", "required", "requirementKey", "state"
    ]);
    expect(body.humanReviewRequired).toBe(true);
    expect(body.autonomousApprovalAllowed).toBe(false);
    expect(body.evaluationBaseline).toMatchObject({
      schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
      promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
      modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
      evaluatorVersion: CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION,
      configurationVersion: CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION
    });
    if (fixtureId === CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[3]) {
      expect(body.fieldSuggestions).toEqual(expect.arrayContaining([
        expect.objectContaining({ fieldKey: "prescribed_arch", value: "Upper and lower", required: true }),
        expect.objectContaining({ fieldKey: "material_or_design", value: "Complete denture setup", required: true })
      ]));
    }
  });

  it("rejects strict browser bodies and malformed, stale, cross-fixture, or incomplete proxy output", async () => {
    const strictApp = buildApp({ config: enabledConfig(), fetchFn: successfulFetch() });
    const strict = await strictApp.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: { ...reviewBody(), text: "not allowed" }
    });
    expect(strict.statusCode).toBe(400);

    const mutations: Array<(value: ReturnType<typeof proxyResponse>) => void> = [
      (value) => { value.requestNonce = randomUUID(); },
      (value) => { value.assetReceipts[0].sha256 = "0".repeat(64); },
      (value) => { value.caseClassification.evidence[0].evidenceId = "evidence:source-99"; },
      (value) => { value.caseClassification.evidence[0].region = { x: 900, y: 0, width: 200, height: 10 }; },
      (value) => { value.sourceClassifications[1].evidenceId = value.sourceClassifications[0].evidenceId; },
      (value) => { value.fieldSuggestions.pop(); },
      (value) => { value.requirements.pop(); }
    ];
    for (const mutate of mutations) {
      const app = buildApp({
        config: enabledConfig(),
        fetchFn: async (_url, init) => {
          const request = JSON.parse(String(init.body)) as ProxyRequest;
          const value = proxyResponse(request);
          mutate(value);
          return { status: 200, json: async () => value };
        }
      });
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers: { "x-dev-user": `${randomUUID()}@example.invalid`, "x-dev-role": "admin" },
        payload: reviewBody()
      });
      expect(response.statusCode).toBe(502);
      expect(response.body).not.toContain("source-99");
    }
  });

  it("normalizes low-confidence present requirements and fields without approving the packet", async () => {
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: async (_url, init) => {
        const request = JSON.parse(String(init.body)) as ProxyRequest;
        const value = proxyResponse(request);
        value.requirements[0].confidenceBand = "low";
        value.fieldSuggestions[0].confidenceBand = "low";
        return { status: 200, json: async () => value };
      }
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().review.requirements[0].state).toBe("unclear");
    expect(response.json().fieldSuggestions[0].value).toBeNull();
    expect(response.json().autonomousApprovalAllowed).toBe(false);
  });

  it("fails closed when denture arch consistency is absent or lacks both complete-denture arches", async () => {
    const mutations = [
      (value: ReturnType<typeof proxyResponse>) => { value.crossChecks[0].checkKey = "case_type_match"; },
      (value: ReturnType<typeof proxyResponse>) => { value.crossChecks[0].evidence.pop(); }
    ];
    for (const mutate of mutations) {
      const app = buildApp({
        config: enabledConfig(),
        fetchFn: async (_url, init) => {
          const request = JSON.parse(String(init.body)) as ProxyRequest;
          const value = proxyResponse(request);
          mutate(value);
          return { status: 200, json: async () => value };
        }
      });
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers: adminHeaders,
        payload: reviewBody(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[3])
      });
      expect(response.statusCode).toBe(502);
      expect(response.json()).toEqual({ error: "vision_review_unavailable" });
    }
  });

  it("permits one review globally and rate-limits independently per actor and fixture", async () => {
    let release: (() => void) | undefined;
    let started: (() => void) | undefined;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    const didStart = new Promise<void>((resolve) => { started = resolve; });
    let calls = 0;
    const fetchFn: FetchFn = async (_url, init) => {
      calls += 1;
      const request = JSON.parse(String(init.body)) as ProxyRequest;
      if (calls === 1) {
        started?.();
        await waiting;
      }
      return { status: 200, json: async () => proxyResponse(request) };
    };
    const app = buildApp({ config: enabledConfig(), fetchFn });
    const first = app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    await didStart;
    const concurrent = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: { "x-dev-user": "other@example.invalid", "x-dev-role": "admin" },
      payload: reviewBody(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[1])
    });
    expect(concurrent.statusCode).toBe(409);
    release?.();
    expect((await first).statusCode).toBe(200);

    for (let index = 0; index < 2; index += 1) {
      expect((await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers: adminHeaders,
        payload: reviewBody()
      })).statusCode).toBe(200);
    }
    expect((await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    })).statusCode).toBe(429);
    expect((await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[1])
    })).statusCode).toBe(200);
  });

  it("returns a bounded retryable error for upstream timeout or non-JSON output", async () => {
    for (const fetchFn of [
      async () => { throw new DOMException("provider detail", "TimeoutError"); },
      async () => ({ status: 200, json: async () => { throw new Error("raw response"); } })
    ] satisfies FetchFn[]) {
      const app = buildApp({ config: enabledConfig(), fetchFn });
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers: { "x-dev-user": `${randomUUID()}@example.invalid`, "x-dev-role": "admin" },
        payload: reviewBody()
      });
      expect(response.statusCode).toBe(502);
      expect(response.json()).toEqual({ error: "vision_review_unavailable" });
      expect(response.body).not.toMatch(/provider detail|raw response/iu);
    }
  });
});
