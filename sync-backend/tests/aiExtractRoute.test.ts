import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { AI_EXTRACT_AUDIT_RECORD_ID, UPSTREAM_TIMEOUT_MS, type FetchFn } from "../src/routes/aiExtract";

// ─── Synthetic actors ─────────────────────────────────────────────────────────

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer@example.invalid",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator@example.invalid",
  "x-dev-role": "operator"
};

// ─── Synthetic payloads ───────────────────────────────────────────────────────

// A tiny valid base64 JPEG (1-byte decoded value padded to valid base64)
const SMALL_IMAGE_BASE64 = "AA==";

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    image_base64: SMALL_IMAGE_BASE64,
    ocr_text: "Patient: DOE, J1234",
    draft_fields: { patient_id: "DOE, J1234" },
    required_fields: ["patient_id"],
    ...overrides
  };
}

function fakeFetch(
  status: number,
  responseBody: unknown = {}
): FetchFn {
  return async (_url, _init) => ({
    status,
    json: async () => responseBody
  });
}

// ─── Config flag ──────────────────────────────────────────────────────────────

describe("AI extract config flag", () => {
  it("loads aiExtractEnabled as false by default", () => {
    expect(loadConfig({}).aiExtractEnabled).toBe(false);
    expect(loadConfig({ AI_EXTRACT_ENABLED: "true" }).aiExtractEnabled).toBe(true);
    expect(loadConfig({ AI_EXTRACT_ENABLED: "false" }).aiExtractEnabled).toBe(false);
  });

  it("loads aiProxyUrl from AI_PROXY_URL", () => {
    expect(loadConfig({}).aiProxyUrl).toBeUndefined();
    expect(loadConfig({ AI_PROXY_URL: "https://ai.example.invalid" }).aiProxyUrl).toBe(
      "https://ai.example.invalid"
    );
  });

  it("loads aiProxyBearerToken from AI_PROXY_BEARER_TOKEN and treats empty string as undefined", () => {
    expect(loadConfig({}).aiProxyBearerToken).toBeUndefined();
    expect(loadConfig({ AI_PROXY_BEARER_TOKEN: "" }).aiProxyBearerToken).toBeUndefined();
    expect(loadConfig({ AI_PROXY_BEARER_TOKEN: "secret" }).aiProxyBearerToken).toBe("secret");
  });
});

// ─── Route disabled by default ───────────────────────────────────────────────

describe("POST /v1/ai/extract-case (disabled by default)", () => {
  it("returns 404 for all roles while flag is false", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/ai/extract-case",
        headers,
        payload: validBody()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 when flag is true but aiProxyUrl is unset", async () => {
    const app = buildApp({ config: testConfig({ aiExtractEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "not_found" });
  });
});

// ─── Route: auth checks ───────────────────────────────────────────────────────

describe("POST /v1/ai/extract-case (enabled, auth checks)", () => {
  function enabledApp(fetchFn: FetchFn = fakeFetch(200, {})) {
    return buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn
    });
  }

  it("returns 403 for viewer role", async () => {
    const app = enabledApp();
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: viewerHeaders,
      payload: validBody()
    });
    expect(response.statusCode).toBe(403);
  });

  it("returns 401 when no auth headers are provided (token auth mode)", async () => {
    // Use token auth mode so that a request with no Authorization header returns 401
    const app = buildApp({
      config: testConfig({
        aiExtractEnabled: true,
        aiProxyUrl: "https://ai.example.invalid",
        devAuthEnabled: false,
        authMode: "token",
        syncApiToken: "test-token-of-sufficient-length-12345"
      }),
      fetchFn: fakeFetch(200, {})
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      payload: validBody()
    });
    expect(response.statusCode).toBe(401);
  });
});

// ─── Route: body validation ───────────────────────────────────────────────────

describe("POST /v1/ai/extract-case (enabled, body validation)", () => {
  function enabledApp(fetchFn: FetchFn = fakeFetch(200, {})) {
    return buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn
    });
  }

  it("returns 400 when image_base64 is missing", async () => {
    const app = enabledApp();
    const { image_base64: _omit, ...noImage } = validBody();
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: noImage
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("returns 4xx when image_base64 exceeds max length (~3MB base64)", async () => {
    // The body limit in testConfig is 1MB; a 4MB+ payload is rejected at the Fastify
    // body-limit layer (413) before Zod validation fires (400). Either status is
    // acceptable — the important thing is the request is rejected.
    const app = enabledApp();
    const oversizedImage = "A".repeat(4_194_305);
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody({ image_base64: oversizedImage })
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThan(500);
  });

  it("returns 400 when image_base64 value is too long but body is within the body limit", async () => {
    // Use a config with a high body limit so Zod validation fires for image_base64 length
    const app = buildApp({
      config: testConfig({
        aiExtractEnabled: true,
        aiProxyUrl: "https://ai.example.invalid",
        requestBodyLimitBytes: 10_000_000
      }),
      fetchFn: fakeFetch(200, {})
    });
    // 4_194_305 chars of base64 exceeds MAX_IMAGE_BASE64_LENGTH (4_194_304)
    const oversizedImage = "A".repeat(4_194_305);
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody({ image_base64: oversizedImage })
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("returns 400 when ocr_text exceeds 20000 chars", async () => {
    const app = enabledApp();
    const longOcr = "x".repeat(20_001);
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody({ ocr_text: longOcr })
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("returns 400 for extra unknown fields in body (strict schema)", async () => {
    const app = enabledApp();
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: { ...validBody(), unknown_field: "bad" }
    });
    expect(response.statusCode).toBe(400);
  });
});

// ─── Route: upstream relay ────────────────────────────────────────────────────

describe("POST /v1/ai/extract-case (enabled, upstream relay)", () => {
  it("keeps the backend relay timeout above long-running vision extraction", () => {
    expect(UPSTREAM_TIMEOUT_MS).toBeGreaterThanOrEqual(90_000);
  });

  it("relays a valid body to the upstream AI proxy URL with correct path and headers", async () => {
    const capturedCalls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch: FetchFn = async (url, init) => {
      capturedCalls.push({ url, init });
      return { status: 200, json: async () => ({ patient_id: "DOE, J1234" }) };
    };

    const app = buildApp({
      config: testConfig({
        aiExtractEnabled: true,
        aiProxyUrl: "https://ai.example.invalid",
        aiProxyBearerToken: "test-bearer-token"
      }),
      fetchFn: mockFetch
    });

    await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(capturedCalls).toHaveLength(1);
    const { url, init } = capturedCalls[0];
    expect(url).toBe("https://ai.example.invalid/v1/cdl/extract-fields");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Authorization"]).toBe("Bearer test-bearer-token");

    const sentBody = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(sentBody).toHaveProperty("image_base64", SMALL_IMAGE_BASE64);
    expect(sentBody).toHaveProperty("ocr_text", "Patient: DOE, J1234");
    expect(sentBody).toHaveProperty("draft_fields");
    expect(sentBody).toHaveProperty("required_fields");
  });

  it("substitutes an instructive placeholder when ocr_text is missing or empty", async () => {
    const capturedCalls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch: FetchFn = async (url, init) => {
      capturedCalls.push({ url, init });
      return { status: 200, json: async () => ({}) };
    };
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: mockFetch
    });

    const missing = validBody();
    delete (missing as Record<string, unknown>).ocr_text;
    await app.inject({ method: "POST", url: "/v1/ai/extract-case", headers: operatorHeaders, payload: missing });
    await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody({ ocr_text: "   " })
    });

    expect(capturedCalls).toHaveLength(2);
    for (const call of capturedCalls) {
      const sentBody = JSON.parse(call.init.body as string) as Record<string, unknown>;
      expect(sentBody.ocr_text).toBe(
        "(no device OCR text available; read every field directly from the attached image)"
      );
    }
  });

  it("does not include Authorization header when aiProxyBearerToken is not configured", async () => {
    const capturedCalls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch: FetchFn = async (url, init) => {
      capturedCalls.push({ url, init });
      return { status: 200, json: async () => ({}) };
    };

    const app = buildApp({
      config: testConfig({
        aiExtractEnabled: true,
        aiProxyUrl: "https://ai.example.invalid"
        // aiProxyBearerToken intentionally omitted
      }),
      fetchFn: mockFetch
    });

    await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(capturedCalls).toHaveLength(1);
    const headers = capturedCalls[0].init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBeUndefined();
  });

  it("passes through a 200 upstream JSON response as-is", async () => {
    const upstreamResponse = {
      patient_id: "DOE, J1234",
      shade: "A2",
      confidence_by_field: { patient_id: 0.94 },
      source_by_field: { patient_id: "ai" }
    };

    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: fakeFetch(200, upstreamResponse)
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(upstreamResponse);
  });

  it("maps upstream 500 to 502 without echoing upstream body", async () => {
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: fakeFetch(500, { error: "openai_timeout", detail: "Do not echo this" })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({ error: "extraction_failed" });
    expect(response.body).not.toContain("openai_timeout");
    expect(response.body).not.toContain("Do not echo this");
  });

  it("maps upstream 503 to 502 without echoing upstream body", async () => {
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: fakeFetch(503, { error: "service_unavailable" })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({ error: "extraction_failed" });
  });

  it("maps unsupported-image upstream failures to a non-retryable 422", async () => {
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: fakeFetch(502, {
        error:
          "AI provider error (400): You uploaded an unsupported image. Please make sure your image has one of the supported formats."
      })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({ error: "invalid_image" });
    expect(response.body).not.toContain("uploaded an unsupported image");
  });

  it("maps upstream image-size failures to 413 without echoing upstream body", async () => {
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: fakeFetch(413, { error: "body too large" })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: "image_too_large" });
    expect(response.body).not.toContain("body too large");
  });

  it("returns 502 when the upstream fetch throws a network error", async () => {
    const errorFetch: FetchFn = async () => {
      throw new Error("ECONNREFUSED");
    };

    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      fetchFn: errorFetch
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: validBody()
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({ error: "extraction_failed" });
  });
});

// ─── Route: audit event ───────────────────────────────────────────────────────

describe("POST /v1/ai/extract-case (enabled, audit)", () => {
  it("records an audit event with metadata-only changedFields (imageBytes and fields count)", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({
      config: testConfig({ aiExtractEnabled: true, aiProxyUrl: "https://ai.example.invalid" }),
      store,
      fetchFn: fakeFetch(200, { patient_id: "DOE, J1234" })
    });

    const body = validBody({ draft_fields: { patient_id: "DOE, J1234", doctor: "Dr Smith" } });
    const response = await app.inject({
      method: "POST",
      url: "/v1/ai/extract-case",
      headers: operatorHeaders,
      payload: body
    });

    expect(response.statusCode).toBe(200);

    const auditEvents = await store.listAuditEvents(AI_EXTRACT_AUDIT_RECORD_ID);
    expect(auditEvents).toHaveLength(1);
    const event = auditEvents[0];
    expect(event.action).toBe("ai_case_extraction");
    expect(event.role).toBe("operator");
    expect(event.recordId).toBe(AI_EXTRACT_AUDIT_RECORD_ID);
    expect(event.sourceClient).toBe("web");

    // changedFields must contain ONLY count metadata — no PHI
    expect(event.changedFields.some((f) => f.startsWith("imageBytes:"))).toBe(true);
    expect(event.changedFields.some((f) => f.startsWith("fields:"))).toBe(true);
    // No patient identifiers in audit fields
    expect(JSON.stringify(event.changedFields)).not.toContain("DOE");
    expect(JSON.stringify(event.changedFields)).not.toContain("Dr Smith");
  });
});
