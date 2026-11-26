import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_BODY_BYTES_DEFAULT,
  MAX_IMAGE_BYTES_DEFAULT
} from "../src/constants.js";
import { createServer } from "../src/server.js";

const silentLogger = {
  error() {},
  warn() {},
  info() {},
  debug() {}
};

function makeConfig(overrides = {}) {
  return {
    port: 0,
    aiFallbackEnabled: true,
    aiProxyBearerToken: "",
    openAIApiKey: "test-key",
    openAIModel: "gpt-5.6-sol",
    openAIModelFallbacks: ["gpt-5.6-terra", "gpt-5.5"],
    openAIBaseUrl: "https://api.openai.com/v1",
    requestTimeoutMs: 20_000,
    maxRetries: 0,
    maxImageBytes: MAX_IMAGE_BYTES_DEFAULT,
    maxBodyBytes: MAX_BODY_BYTES_DEFAULT,
    logLevel: "error",
    ...overrides
  };
}

async function startTestServer(configOverrides = {}, logger = silentLogger) {
  const server = createServer({
    config: makeConfig(configOverrides),
    logger
  });

  await new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not bind to an IPv4 address.");
  }

  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`
  };
}

async function closeServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

test("rejects unauthenticated extraction requests when bearer token is configured", async (t) => {
  const { server, baseUrl } = await startTestServer({
    aiProxyBearerToken: "test-shared-token"
  });
  t.after(async () => closeServer(server));

  const response = await fetch(`${baseUrl}/v1/cdl/extract-fields`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: "{}"
  });
  const payload = await response.json();

  assert.equal(response.status, 401);
  assert.equal(payload.error, "Unauthorized.");
  assert.match(String(response.headers.get("www-authenticate")), /^Bearer\b/i);
});

test("allows authenticated extraction requests to proceed to payload validation", async (t) => {
  const { server, baseUrl } = await startTestServer({
    aiProxyBearerToken: "test-shared-token"
  });
  t.after(async () => closeServer(server));

  const response = await fetch(`${baseUrl}/v1/cdl/extract-fields`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-shared-token",
      "Content-Type": "application/json"
    },
    body: "{}"
  });
  const payload = await response.json();

  assert.equal(response.status, 400);
  assert.equal(payload.error, "Invalid extraction request.");
  assert.equal(payload.error_code, "invalid_request");
});

test("fails closed for extraction whenever no bearer token is configured", async (t) => {
  const { server, baseUrl } = await startTestServer({
    aiProxyBearerToken: ""
  });
  t.after(async () => closeServer(server));

  const response = await fetch(`${baseUrl}/v1/cdl/extract-fields`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "Unauthorized.");
});

test("health response does not disclose secret-bearing deployment state", async (t) => {
  const { server, baseUrl } = await startTestServer({
    aiFallbackEnabled: false,
    aiProxyBearerToken: "test-shared-token",
    openAIApiKey: ""
  });
  t.after(async () => closeServer(server));

  const response = await fetch(`${baseUrl}/health`);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.service, "cdl-ai-proxy");
  assert.equal("ai_fallback_enabled" in payload, false);
  assert.equal("has_openai_key" in payload, false);
});

test("provider errors never expose request content in responses or any log event", async (t) => {
  const cases = [
    [401, "authentication"], [403, "authorization"], [404, "model unavailable"],
    [429, "rate limit"], [400, "response_format json_schema unsupported"],
    [400, "reasoning_effort unsupported"], [418, "unmapped status"],
    [500, "provider failure"], [418, "plain body", true], [null, "transport failure"]
  ];
  for (const [providerStatus, detail, plainBody] of cases) {
    await t.test(`${providerStatus ?? "transport"}: ${detail}`, async (t) => {
      const originalFetch = globalThis.fetch;
      const marker = "SYNTHETIC-PRIVATE-REQUEST-MARKER-99151";
      const events = [];
      const logger = Object.fromEntries(["error", "warn", "info", "debug"].map(level =>
        [level, (event, fields) => events.push({level, event, fields})]));
      globalThis.fetch = async (url, options) => {
        assert.ok(String(url).startsWith("https://synthetic-provider.invalid/"));
        if (providerStatus === null) throw new Error(`${marker} ${detail}`);
        return new Response(plainBody ? `${marker} ${detail}` :
          JSON.stringify({error: {message: `${marker} ${detail}`}}), {status: providerStatus});
      };
      const server = createServer({config: makeConfig({aiProxyBearerToken: "synthetic-test-token",
        openAIBaseUrl: "https://synthetic-provider.invalid/v1", openAIModelFallbacks: [],
        openAIReasoningEffort: "low"}), logger});
      t.after(async () => { globalThis.fetch = originalFetch; await closeServer(server); });
      await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
      const response = await originalFetch(`http://127.0.0.1:${server.address().port}/v1/cdl/extract-fields`, {
        method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer synthetic-test-token"},
        body: JSON.stringify({ocr_text: "SYNTHETIC ONLY", image_base64: Buffer.from("synthetic-image").toString("base64"), draft_fields: {}, required_fields: ["patient_id"]})
      });
      const body = await response.text();
      assert.equal(response.status, 502);
      assert.equal(JSON.parse(body).error, "Extraction failed. Please retry later.");
      assert.ok(!body.includes(marker), "response must not contain provider text");
      assert.ok(!JSON.stringify(events).includes(marker), "all log levels must exclude provider text");
      assert.ok(events.some(row => row.event === "openai.failure"));
      for (const row of events.filter(row => row.event === "openai.failure")) {
        assert.equal(row.fields.message, "AI provider request failed.");
        assert.equal(row.fields.providerStatusCode, providerStatus ?? undefined);
        assert.equal("providerMessage" in row.fields, false);
      }
      const failure = events.find(row => row.event === "extract.failure");
      assert.ok(failure);
      assert.equal(failure.fields.message, "Extraction failed.");
      assert.equal(failure.fields.statusCode, 502);
      assert.equal(typeof failure.fields.durationMs, "number");
      assert.equal(typeof failure.fields.requestId, "string");
      if (detail.includes("response_format")) assert.ok(events.some(row => row.event === "openai.structured_output_fallback"));
      if (detail.includes("reasoning_effort")) assert.ok(events.some(row => row.event === "openai.reasoning_effort_fallback"));
    });
  }
});

test("extraction failures never expose a synthetic sentinel to clients or logs", async (t) => {
  const sentinel = "SYNTHETIC_PRIVATE_ERROR_SENTINEL_9011";
  const validBody = { ocr_text: "Synthetic test input", image_base64: Buffer.from("synthetic-image").toString("base64") };
  for (const scenario of ["validation", "provider-json", "provider-text", "structured-fallback", "reasoning-fallback", "network"]) {
    await t.test(scenario, async (t) => {
      const logs = [];
      const logger = Object.fromEntries(["error", "warn", "info", "debug"].map((level) => [level, (...args) => logs.push([level, ...args])]));
      const { server, baseUrl } = await startTestServer({
        aiProxyBearerToken: "synthetic-token",
        openAIBaseUrl: "https://synthetic.invalid/v1",
        openAIModelFallbacks: [],
        openAIReasoningEffort: "low"
      }, logger);
      t.after(() => closeServer(server));
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        if (String(url).startsWith(baseUrl)) return originalFetch(url, options);
        if (scenario === "network") throw new Error(sentinel);
        const keyword = scenario === "structured-fallback" ? "response_format " : scenario === "reasoning-fallback" ? "reasoning_effort " : "";
        return new Response(scenario === "provider-text" ? sentinel : JSON.stringify({ error: { message: keyword + sentinel } }), {
          status: keyword ? 400 : 500
        });
      };
      t.after(() => { globalThis.fetch = originalFetch; });
      const response = await fetch(`${baseUrl}/v1/cdl/extract-fields`, {
        method: "POST",
        headers: { Authorization: "Bearer synthetic-token", "Content-Type": "application/json" },
        body: JSON.stringify({ ...validBody, required_fields: scenario === "validation" ? [sentinel] : ["patient_id"] })
      });
      const payload = await response.json();
      assert.equal(response.status, scenario === "validation" ? 400 : 502);
      assert.equal(JSON.stringify(payload).includes(sentinel), false);
      assert.equal(JSON.stringify(logs).includes(sentinel), false);
      const expectedCode = scenario === "validation" ? "invalid_request" : "provider_error";
      assert.equal(payload.error_code, expectedCode);
      const failure = logs.find((entry) => entry[1] === "extract.failure");
      assert.equal(failure[2].errorCode, expectedCode);
      assert.equal(failure[2].requestId, payload.request_id);
    });
  }
});
