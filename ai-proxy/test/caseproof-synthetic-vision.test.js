import test from "node:test";
import assert from "node:assert/strict";

import {
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
  syntheticVisionResponseSchema,
  validateSyntheticVisionReviewOutput,
  validateSyntheticVisionReviewRequest
} from "../src/caseproof-synthetic-vision.js";
import { reviewSyntheticVisionViaOpenAI } from "../src/openai-client.js";
import { createServer } from "../src/server.js";

const silentLogger = { error() {}, warn() {}, info() {}, debug() {} };
const image = Buffer.from("synthetic-png").toString("base64");

function input() {
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    reviewSetId: "synthetic-vision-set-01",
    images: ["01", "02", "03", "04"].map((suffix) => ({
      evidenceId: `evidence:image-${suffix}`,
      mediaType: "image/png",
      imageBase64: image
    }))
  };
}

function output() {
  const evidence = (id) => [id];
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fieldSuggestions: {
      tooth: { value: "30", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" },
      product: { value: "single_crown", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" },
      shade: { value: "A2", evidenceIds: evidence("evidence:image-01"), confidenceBand: "high" }
    },
    observations: [
      { observationKey: "o1", requirementKey: "rx_document", presence: "appears_present", confidenceBand: "high", reasonCode: "category_appears_present", evidenceIds: evidence("evidence:image-01") },
      { observationKey: "o2", requirementKey: "requested_return_date", presence: "appears_missing", confidenceBand: "high", reasonCode: "category_appears_missing", evidenceIds: evidence("evidence:image-01") },
      { observationKey: "o3", requirementKey: "scan_or_impression", presence: "appears_present", confidenceBand: "high", reasonCode: "category_appears_present", evidenceIds: evidence("evidence:image-02") },
      { observationKey: "o4", requirementKey: "opposing", presence: "appears_present", confidenceBand: "high", reasonCode: "category_appears_present", evidenceIds: evidence("evidence:image-03") },
      { observationKey: "o5", requirementKey: "bite", presence: "appears_present", confidenceBand: "high", reasonCode: "category_appears_present", evidenceIds: evidence("evidence:image-04") }
    ]
  };
}

function proxyConfig(overrides = {}) {
  return {
    openAIApiKey: "test-key",
    openAIBaseUrl: "https://api.openai.com/v1",
    openAIModel: "gpt-5.6-sol",
    openAIModelFallbacks: [],
    requestTimeoutMs: 20_000,
    maxRetries: 0,
    ...overrides
  };
}

test("accepts only neutral fixture evidence identifiers", () => {
  assert.equal(CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION, "caseproof.syntheticVisionPrompt.v1");
  assert.equal(CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION, "caseproof.syntheticVisionModelPolicy.v1");
  const parsed = validateSyntheticVisionReviewRequest(input());
  assert.equal(parsed.images.length, 4);
  assert.throws(() => validateSyntheticVisionReviewRequest({ ...input(), manifest: {} }), /unsupported fields/i);
  const roleBearing = input();
  roleBearing.images[1].evidenceId = "evidence:prep-impression-v1";
  assert.throws(() => validateSyntheticVisionReviewRequest(roleBearing), /not an approved fixture asset/i);
});

test("requires neutral provenance for every controlled output", () => {
  assert.equal(validateSyntheticVisionReviewOutput(output()).observations.length, 5);
  const missing = output();
  delete missing.observations[0].evidenceIds;
  assert.throws(() => validateSyntheticVisionReviewOutput(missing), /unsupported fields/i);
  const roleField = output();
  roleField.observations[0].evidenceCategory = "rx_document";
  assert.throws(() => validateSyntheticVisionReviewOutput(roleField), /unsupported fields/i);
  const incomplete = output();
  incomplete.observations.pop();
  assert.throws(() => validateSyntheticVisionReviewOutput(incomplete), /invalid synthetic vision response/i);
  const duplicate = output();
  duplicate.observations[4].requirementKey = "opposing";
  assert.throws(() => validateSyntheticVisionReviewOutput(duplicate), /invalid synthetic vision response/i);
  const unknownEvidence = output();
  unknownEvidence.observations[0].evidenceIds = ["evidence:image-99"];
  assert.throws(() => validateSyntheticVisionReviewOutput(unknownEvidence), /invalid/i);
  const duplicateEvidence = output();
  duplicateEvidence.observations[0].evidenceIds = ["evidence:image-01", "evidence:image-01"];
  assert.throws(() => validateSyntheticVisionReviewOutput(duplicateEvidence), /invalid/i);
});

test("uses only OpenAI-supported strict-schema array constraints", () => {
  const serialized = JSON.stringify(syntheticVisionResponseSchema());
  assert.doesNotMatch(serialized, /uniqueItems/);
  assert.match(serialized, /minItems/);
  assert.match(serialized, /maxItems/);
});

test("keeps valid wrong classifications visible for human correction", () => {
  const wrong = output();
  wrong.fieldSuggestions.tooth = { value: "29", evidenceIds: ["evidence:image-04"], confidenceBand: "medium" };
  assert.equal(validateSyntheticVisionReviewOutput(wrong).fieldSuggestions.tooth.value, "29");
});

test("uses store false, neutral image IDs, and anatomy-only instructions", async (t) => {
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(String(options.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output()) } }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await reviewSyntheticVisionViaOpenAI({
    payload: validateSyntheticVisionReviewRequest(input()),
    config: proxyConfig(),
    logger: silentLogger,
    requestId: "synthetic-test"
  });
  assert.equal(result.result.observations.length, 5);
  assert.equal(requestBody.store, false);
  const prompt = requestBody.messages[1].content[0].text;
  assert.match(prompt, /visible dental anatomy/i);
  assert.match(prompt, /palatal-versus-lingual/i);
  assert.match(prompt, /Do not use image order, filenames, material color/i);
  assert.doesNotMatch(prompt, /purple|green/i);
  const imageUrls = requestBody.messages[1].content.filter((item) => item.type === "image_url");
  assert.equal(imageUrls.length, 4);
  const evidenceMarkers = requestBody.messages[1].content
    .filter((item) => item.type === "text" && item.text.startsWith("Neutral evidence ID:"))
    .map((item) => item.text);
  assert.deepEqual(evidenceMarkers, [
    "Neutral evidence ID: evidence:image-01",
    "Neutral evidence ID: evidence:image-02",
    "Neutral evidence ID: evidence:image-03",
    "Neutral evidence ID: evidence:image-04"
  ]);
  for (const marker of evidenceMarkers) {
    const index = requestBody.messages[1].content.findIndex((item) => item.text === marker);
    assert.equal(requestBody.messages[1].content[index + 1].type, "image_url");
  }
  assert.equal("evidenceCategory" in requestBody, false);
});

test("falls back quickly when the configured vision model is unavailable", async (t) => {
  const originalFetch = globalThis.fetch;
  const triedModels = [];
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(String(options.body));
    triedModels.push(request.model);
    if (request.model === "unavailable-vision-model") {
      return new Response(JSON.stringify({ error: { message: "The requested model is unavailable." } }), {
        status: 404,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output()) } }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await reviewSyntheticVisionViaOpenAI({
    payload: validateSyntheticVisionReviewRequest(input()),
    config: proxyConfig({
      openAIModel: "unavailable-vision-model",
      openAIModelFallbacks: ["gpt-5.6-sol"],
      maxRetries: 5
    }),
    logger: silentLogger,
    requestId: "synthetic-fallback-test"
  });

  assert.equal(result.model, "gpt-5.6-sol");
  assert.deepEqual(triedModels, ["unavailable-vision-model", "gpt-5.6-sol"]);
});

test("retries synthetic vision without reasoning effort when rejected", async (t) => {
  const originalFetch = globalThis.fetch;
  const sentBodies = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options.body));
    sentBodies.push(body);
    if (body.reasoning_effort !== undefined) {
      return new Response(JSON.stringify({
        error: { message: "Unrecognized request argument supplied: reasoning_effort" }
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output()) } }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await reviewSyntheticVisionViaOpenAI({
    payload: validateSyntheticVisionReviewRequest(input()),
    config: proxyConfig({ openAIReasoningEffort: "low" }),
    logger: silentLogger,
    requestId: "synthetic-reasoning-fallback-test"
  });

  assert.equal(result.result.observations.length, 5);
  assert.equal(sentBodies.length, 2);
  assert.equal(sentBodies[0].reasoning_effort, "low");
  assert.equal(sentBodies[1].reasoning_effort, undefined);
});

test("synthetic vision endpoint requires configured bearer authentication", async () => {
  const server = createServer({
    config: {
      port: 0,
      aiFallbackEnabled: true,
      aiProxyBearerToken: "existing-extraction-token",
      caseProofSyntheticVisionProxyBearerToken: "",
      openAIApiKey: "test-key",
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: [],
      requestTimeoutMs: 20_000,
      maxRetries: 0,
      maxImageBytes: 8 * 1024 * 1024,
      maxBodyBytes: 16 * 1024 * 1024,
      logLevel: "error"
    },
    logger: silentLogger
  });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve()));
  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/v1/caseproof/synthetic-vision-review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input())
  });
  assert.equal(response.status, 503);
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("synthetic vision accepts only its dedicated bearer token", async () => {
  const server = createServer({
    config: {
      port: 0,
      aiFallbackEnabled: true,
      aiProxyBearerToken: "existing-extraction-token",
      caseProofSyntheticVisionProxyBearerToken: "vision-token",
      openAIApiKey: "",
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: [],
      requestTimeoutMs: 20_000,
      maxRetries: 0,
      maxImageBytes: 8 * 1024 * 1024,
      maxBodyBytes: 16 * 1024 * 1024,
      logLevel: "error"
    },
    logger: silentLogger
  });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve()));
  const address = server.address();
  const endpoint = `http://127.0.0.1:${address.port}/v1/caseproof/synthetic-vision-review`;
  const legacyToken = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer existing-extraction-token" },
    body: JSON.stringify(input())
  });
  assert.equal(legacyToken.status, 401);
  const dedicatedToken = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer vision-token" },
    body: JSON.stringify(input())
  });
  assert.equal(dedicatedToken.status, 503);
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});
