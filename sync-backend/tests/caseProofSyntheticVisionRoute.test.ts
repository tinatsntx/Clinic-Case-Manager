import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import type { FetchFn } from "../src/routes/aiExtract";
import {
  CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION,
  CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION,
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID,
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION
} from "../src/routes/caseProofSyntheticVision";

const adminHeaders = { "x-dev-user": "synthetic-admin@example.invalid", "x-dev-role": "admin" };
const viewerHeaders = { "x-dev-user": "synthetic-viewer@example.invalid", "x-dev-role": "viewer" };
const createdDirectories: string[] = [];

function assetDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "caseproof-synthetic-vision-"));
  createdDirectories.push(directory);
  for (const name of [
    "rx-card-v1.png",
    "prep-impression-v1.png",
    "opposing-impression-v1.png",
    "bite-registration-v1.png"
  ]) {
    writeFileSync(join(directory, name), Buffer.from("synthetic-image"));
  }
  return directory;
}

afterEach(() => {
  for (const directory of createdDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function reviewBody() {
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureId: CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID
  };
}

function upstreamResult(overrides: Record<string, unknown> = {}) {
  const evidence = (value: string) => [value];
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    providerLabel: "openai",
    modelLabel: "gpt-5.6-sol",
    modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
    promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
    fieldSuggestions: {
      tooth: { value: "30", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" },
      product: { value: "single_crown", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" },
      shade: { value: "A2", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" }
    },
    observations: [
      {
        observationKey: "obs-rx",
        requirementKey: "rx_document",
        presence: "appears_present",
        confidenceBand: "high",
        reasonCode: "category_appears_present",
        evidenceIds: evidence("evidence:image-01")
      },
      {
        observationKey: "obs-return",
        requirementKey: "requested_return_date",
        presence: "appears_missing",
        confidenceBand: "high",
        reasonCode: "category_appears_missing",
        evidenceIds: evidence("evidence:image-01")
      },
      {
        observationKey: "obs-prep",
        requirementKey: "scan_or_impression",
        presence: "appears_present",
        confidenceBand: "high",
        reasonCode: "category_appears_present",
        evidenceIds: evidence("evidence:image-02")
      },
      {
        observationKey: "obs-opposing",
        requirementKey: "opposing",
        presence: "appears_present",
        confidenceBand: "high",
        reasonCode: "category_appears_present",
        evidenceIds: evidence("evidence:image-03")
      },
      {
        observationKey: "obs-bite",
        requirementKey: "bite",
        presence: "appears_present",
        confidenceBand: "high",
        reasonCode: "category_appears_present",
        evidenceIds: evidence("evidence:image-04")
      }
    ],
    ...overrides
  };
}

function fakeFetch(payload: unknown, status = 200): FetchFn {
  return async () => ({ status, json: async () => payload });
}

function enabledConfig() {
  return testConfig({
    caseProofSyntheticVisionDemoEnabled: true,
    aiProxyUrl: "https://ai.example.invalid",
    caseProofSyntheticVisionProxyBearerToken: "vision-token"
  });
}

describe("CaseProof synthetic vision configuration", () => {
  it("defaults closed and requires an authenticated proxy when enabled", () => {
    expect(loadConfig({}).caseProofSyntheticVisionDemoEnabled).toBe(false);
    expect(() => loadConfig({
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
      AI_PROXY_URL: "https://ai.example.invalid",
      AI_PROXY_BEARER_TOKEN: "existing-extraction-token"
    })).toThrow(
      /AI_PROXY_URL and a non-empty CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN/i
    );
    expect(
      loadConfig({
        CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
        AI_PROXY_URL: "https://ai.example.invalid",
        CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: "vision-token"
      }).caseProofSyntheticVisionDemoEnabled
    ).toBe(true);
  });

  it("accepts only credential-free HTTPS origins or exact development loopback", () => {
    const base = {
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
      CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: "vision-token"
    };
    const productionBase = {
      ...base,
      NODE_ENV: "production",
      DATABASE_URL: "postgres://production-placeholder",
      DEV_AUTH_ENABLED: "false",
      AUTH_MODE: "token",
      SYNC_API_TOKEN: "production-token-at-least-24-characters",
      SYNC_API_ACTOR_ID: "synthetic-vision-admin",
      CORS_ORIGIN: "https://example.invalid"
    };
    expect(loadConfig({ ...productionBase, AI_PROXY_URL: "https://ai.example.invalid" }).aiProxyUrl)
      .toBe("https://ai.example.invalid");
    expect(loadConfig({ ...base, NODE_ENV: "development", AI_PROXY_URL: "http://localhost:8787" }).aiProxyUrl)
      .toBe("http://localhost:8787");
    expect(loadConfig({ ...base, NODE_ENV: "test", AI_PROXY_URL: "http://127.0.0.1:8787" }).aiProxyUrl)
      .toBe("http://127.0.0.1:8787");
    for (const value of [
      "http://ai.example.invalid",
      "http://10.0.0.5:8787",
      "https://user:pass@ai.example.invalid",
      "https://ai.example.invalid/path",
      "https://ai.example.invalid?token=value",
      "https://ai.example.invalid#fragment",
      "file:///tmp/proxy"
    ]) {
      expect(() => loadConfig({ ...productionBase, AI_PROXY_URL: value })).toThrow(
        /AI_PROXY_URL must be an HTTPS origin/i
      );
    }
  });
});

describe("CaseProof synthetic vision image packaging", () => {
  it("copies all committed fixture assets to the backend runtime path", () => {
    const dockerfile = readFileSync(resolve(process.cwd(), "Dockerfile"), "utf8");
    expect(dockerfile).toContain(
      "COPY --from=build /app/assets/caseproof-synthetic-vision ./assets/caseproof-synthetic-vision"
    );
    for (const fileName of [
      "rx-card-v1.png",
      "prep-impression-v1.png",
      "opposing-impression-v1.png",
      "bite-registration-v1.png"
    ]) {
      expect(
        existsSync(resolve(process.cwd(), "assets", "caseproof-synthetic-vision", fileName))
      ).toBe(true);
    }
  });
});

describe("CaseProof synthetic vision routes", () => {
  it("returns 404 before auth while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [{}, viewerHeaders, adminHeaders]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers,
        payload: reviewBody()
      });
      expect(response.statusCode).toBe(404);
    }
  });

  it("keeps fixture sources neutral and limits access to admins", async () => {
    const app = buildApp({
      config: enabledConfig(),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const denied = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/fixtures",
      headers: viewerHeaders
    });
    expect(denied.statusCode).toBe(403);

    const response = await app.inject({
      method: "GET",
      url: "/v1/internal/caseproof/synthetic-vision/fixtures",
      headers: adminHeaders
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.json().fixtures[0].evidenceAssets).toEqual([
      { sourceId: "image-01", sourceLabel: "Source image 1", evidenceId: "evidence:image-01", mediaType: "image/png" },
      { sourceId: "image-02", sourceLabel: "Source image 2", evidenceId: "evidence:image-02", mediaType: "image/png" },
      { sourceId: "image-03", sourceLabel: "Source image 3", evidenceId: "evidence:image-03", mediaType: "image/png" },
      { sourceId: "image-04", sourceLabel: "Source image 4", evidenceId: "evidence:image-04", mediaType: "image/png" }
    ]);
  });

  it("serves only allowlisted fixture assets with no-store", async () => {
    const app = buildApp({
      config: enabledConfig(),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const success = await app.inject({
      method: "GET",
      url: `/v1/internal/caseproof/synthetic-vision/fixtures/${CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID}/assets/image-02`,
      headers: adminHeaders
    });
    expect(success.statusCode).toBe(200);
    expect(success.headers["content-type"]).toContain("image/png");
    expect(success.headers["cache-control"]).toContain("no-store");
    const unknown = await app.inject({
      method: "GET",
      url: `/v1/internal/caseproof/synthetic-vision/fixtures/${CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID}/assets/not-an-asset`,
      headers: adminHeaders
    });
    expect(unknown.statusCode).toBe(404);
  });

  it("sends only neutral evidence identifiers upstream and returns validated provenance", async () => {
    let captured: Record<string, unknown> | undefined;
    let capturedHeaders: HeadersInit | undefined;
    const fetchFn: FetchFn = async (_url, init) => {
      captured = JSON.parse(String(init.body));
      capturedHeaders = init.headers;
      return { status: 200, json: async () => upstreamResult() };
    };
    const app = buildApp({
      config: enabledConfig(),
      fetchFn,
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(response.statusCode).toBe(200);
    expect(captured).toMatchObject({ reviewSetId: "synthetic-vision-set-01" });
    expect(JSON.stringify(captured)).not.toMatch(/prep|opposing|bite|rx-card|manifest|evidenceCategory/i);
    expect((captured?.images as Array<{ evidenceId: string }>).map((image) => image.evidenceId)).toEqual([
      "evidence:image-01",
      "evidence:image-02",
      "evidence:image-03",
      "evidence:image-04"
    ]);
    expect(capturedHeaders).toMatchObject({
      Authorization: "Bearer vision-token"
    });
    const body = response.json();
    expect(body.review.status).toBe("insufficient_evidence");
    expect(body.evaluationBaseline).toEqual({
      schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
      fixtureVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID,
      promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
      modelLabel: "gpt-5.6-sol",
      modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
      evaluatorVersion: CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION,
      configurationVersion: CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION
    });
    expect(body.review.observations.find((item: { requirementKey: string }) => item.requirementKey === "requested_return_date").evidenceIds).toEqual(["evidence:image-01"]);
    expect(body.review.observations.find((item: { requirementKey: string }) => item.requirementKey === "requested_return_date").presence).toBe("appears_missing");
  });

  it("rejects strict bodies, malformed upstream data, and incomplete observations without exposing provider detail", async () => {
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(upstreamResult({ providerLabel: "raw-upstream-secret" })),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const strict = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: { ...reviewBody(), arbitraryText: "not allowed" }
    });
    expect(strict.statusCode).toBe(400);
    const malformed = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(malformed.statusCode).toBe(502);
    expect(malformed.body).not.toContain("raw-upstream-secret");

    const incomplete = upstreamResult();
    incomplete.observations.pop();
    const denied = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(incomplete),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const response = await denied.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(response.statusCode).toBe(502);

    const unknownEvidence = upstreamResult();
    unknownEvidence.observations[0].evidenceIds = ["evidence:image-99"];
    const unknown = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(unknownEvidence),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const unknownResponse = await unknown.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(unknownResponse.statusCode).toBe(502);
  });

  it("returns structurally valid wrong classifications as human-review drafts", async () => {
    const upstream = upstreamResult();
    upstream.fieldSuggestions.tooth = {
      value: "29",
      evidenceIds: ["evidence:image-04"],
      confidenceBand: "medium"
    };
    upstream.observations[2].evidenceIds = ["evidence:image-03"];
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(upstream),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().fieldSuggestions.tooth).toMatchObject({ value: "29", evidenceIds: ["evidence:image-04"] });
  });

  it("normalizes low-confidence present evidence to unclear", async () => {
    const upstream = upstreamResult();
    upstream.observations[2].confidenceBand = "low";
    upstream.fieldSuggestions.tooth.confidenceBand = "low";
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(upstream),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().review.observations.find((item: { requirementKey: string }) => item.requirementKey === "scan_or_impression").presence).toBe("unclear");
    expect(response.json().fieldSuggestions.tooth.value).toBeNull();
  });

  it("permits only one review globally and releases the guard after failure", async () => {
    let releaseFirst: (() => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const blocked = new Promise<void>((resolve) => { releaseFirst = resolve; });
    let calls = 0;
    const fetchFn: FetchFn = async () => {
      calls += 1;
      if (calls === 1) {
        markStarted?.();
        await blocked;
        return { status: 502, json: async () => ({}) };
      }
      return { status: 200, json: async () => upstreamResult() };
    };
    const app = buildApp({
      config: enabledConfig(),
      fetchFn,
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const first = app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    await started;
    const concurrent = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: { "x-dev-user": "other-admin@example.invalid", "x-dev-role": "admin" },
      payload: reviewBody()
    });
    expect(concurrent.statusCode).toBe(409);
    releaseFirst?.();
    expect((await first).statusCode).toBe(502);
    const retry = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: { "x-dev-user": "other-admin@example.invalid", "x-dev-role": "admin" },
      payload: reviewBody()
    });
    expect(retry.statusCode).toBe(200);
  });

  it("rate limits repeated reviews and reports timeout-like failures without detail", async () => {
    const app = buildApp({
      config: enabledConfig(),
      fetchFn: fakeFetch(upstreamResult()),
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    for (let index = 0; index < 3; index += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/internal/caseproof/synthetic-vision/reviews",
        headers: adminHeaders,
        payload: reviewBody()
      });
      expect(response.statusCode).toBe(200);
    }
    const limited = await app.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: adminHeaders,
      payload: reviewBody()
    });
    expect(limited.statusCode).toBe(429);

    const timeoutApp = buildApp({
      config: enabledConfig(),
      fetchFn: async () => { throw new DOMException("upstream detail", "TimeoutError"); },
      caseProofSyntheticVision: { assetDirectory: assetDirectory() }
    });
    const timeout = await timeoutApp.inject({
      method: "POST",
      url: "/v1/internal/caseproof/synthetic-vision/reviews",
      headers: { "x-dev-user": "timeout-admin@example.invalid", "x-dev-role": "admin" },
      payload: reviewBody()
    });
    expect(timeout.statusCode).toBe(502);
    expect(timeout.body).not.toContain("upstream detail");
  });
});
