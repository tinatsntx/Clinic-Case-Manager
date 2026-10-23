import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createServer } from "../src/server.js";
import { getConfig } from "../src/config.js";

const logger = { error() {}, warn() {}, info() {}, debug() {} };
const payload = { ocr_text: "SYNTHETIC card", image_base64: "c3ludGhldGlj", draft_fields: {}, required_fields: ["doctor"] };

test("routes malformed Host without rejecting its listener", async () => {
  const server = createServer({ config: { ...getConfig(), openAIApiKey: "" }, logger });
  let status;
  let response;
  await server.listeners("request")[0]({ method: "GET", url: "/health", headers: { host: "[" } }, {
    setHeader() {}, writeHead(value) { status = value; }, end(body) { response = JSON.parse(body); }
  });
  assert.equal(status, 200);
  assert.equal(response.ok, true);
});

function request(port, { path = "/v1/cdl/extract-fields", body = JSON.stringify(payload), host = "localhost", token = "synthetic-token" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path, method: "POST", headers: {
      Host: host, Authorization: `Bearer ${token}`, "Content-Type": "application/json"
    } }, (res) => {
      let text = "";
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(text) }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function start(t, overrides, clinicalExtractor) {
  // Fail closed if a regression accidentally reaches the real provider helper.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("provider calls forbidden in synthetic test"); };
  t.after(() => { globalThis.fetch = originalFetch; });
  const server = createServer({ config: { ...getConfig(), aiProxyBearerToken: "synthetic-token", openAIApiKey: "synthetic", aiFallbackEnabled: true, ...overrides }, logger, clinicalExtractor });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return server.address().port;
}

test("clinical concurrency admission rejects excess work and releases after success", { timeout: 5_000 }, async (t) => {
  let release;
  let started;
  const didStart = new Promise((resolve) => { started = resolve; });
  let calls = 0;
  const port = await start(t, { clinicalExtractMaxConcurrent: 1 }, async () => {
    calls += 1;
    if (calls === 1) { started(); await new Promise((resolve) => { release = resolve; }); }
    return { doctor: "Synthetic Doctor" };
  });
  const first = request(port);
  await didStart;
  const excess = await request(port, { body: "{" });
  assert.equal(excess.status, 429);
  assert.equal(excess.headers["retry-after"], "4");
  assert.equal(calls, 1);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await request(port)).status, 200);
  assert.equal(calls, 2);
});

test("clinical rate admission is shared and recovers after its rolling minute", async (t) => {
  const originalNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  t.after(() => { Date.now = originalNow; });
  const port = await start(t, { clinicalExtractRequestsPerMinute: 2 }, async () => ({ doctor: "Synthetic" }));
  assert.equal((await request(port, { body: "{}" })).status, 400);
  assert.equal((await request(port)).status, 200);
  assert.equal((await request(port)).status, 429);
  now += 60_000;
  assert.equal((await request(port)).status, 200);
});

test("bounds malformed authorized starts before JSON parsing", async (t) => {
  const port = await start(t, { clinicalExtractRequestsPerMinute: 2 }, async () => {
    assert.fail("invalid bodies must never reach extraction");
  });
  assert.equal((await request(port, { body: "{" })).status, 400);
  assert.equal((await request(port, { body: "{" })).status, 400);
  assert.equal((await request(port, { body: "{" })).status, 429);
});

test("provider and validation failures release concurrency; unauthorized traffic does not consume it", async (t) => {
  let calls = 0;
  const port = await start(t, { clinicalExtractMaxConcurrent: 1, clinicalExtractRequestsPerMinute: 3 }, async () => {
    if (++calls === 1) throw new Error("synthetic failure");
    return { doctor: "Synthetic" };
  });
  assert.equal((await request(port, { token: "wrong" })).status, 401);
  assert.equal((await request(port, { body: "{}" })).status, 400);
  assert.equal((await request(port)).status, 500);
  assert.equal((await request(port)).status, 200);
});

test("malformed Host and targets cannot reject the server listener", async (t) => {
  const port = await start(t, {}, async () => ({ doctor: "Synthetic" }));
  for (const host of ["[", "localhost:invalid", "[::bad"] ) {
    assert.equal((await request(port, { host })).status, 200);
  }
  assert.equal((await request(port, { path: "http://[" })).status, 400);
  assert.equal((await request(port)).status, 200);
});
