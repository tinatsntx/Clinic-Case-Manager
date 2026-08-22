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

async function startTestServer(configOverrides = {}) {
  const server = createServer({
    config: makeConfig(configOverrides),
    logger: silentLogger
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
  assert.equal(payload.error, "`ocr_text` must be a string.");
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
