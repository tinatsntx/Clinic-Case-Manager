import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractFieldsViaOpenAI } from "../src/openai-client.js";

test("proposed Terra primary uses the existing image/structured Chat Completions request", async (t) => {
  const blueprint = readFileSync(new URL("../../render.yaml", import.meta.url), "utf8");
  const model = blueprint.match(/- key: OPENAI_MODEL\s+value:\s+(\S+)/)?.[1];
  const effort = blueprint.match(/- key: OPENAI_REASONING_EFFORT\s+value:\s+(\S+)/)?.[1];
  assert.equal(model, "gpt-6.1-terra");
  assert.equal(effort, "none");
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://synthetic-provider.invalid/v1/chat/completions");
    request = JSON.parse(options.body);
    return new Response(JSON.stringify({choices: [{message: {content: JSON.stringify({
      patient_name: "SYNTHETIC, S", confidence_by_field: {patient_name: 0.9},
      source_by_field: {patient_name: "ai"}
    })}}]}), {status: 200});
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const result = await extractFieldsViaOpenAI({
    payload: {ocrText: "SYNTHETIC ONLY", imageBase64: Buffer.from("synthetic-image").toString("base64"),
      draftFields: {}, requiredFields: ["patient_id"]},
    config: {openAIApiKey: "synthetic-unused", openAIBaseUrl: "https://synthetic-provider.invalid/v1",
      openAIModel: model, openAIModelFallbacks: ["gpt-5.6-terra"], openAIReasoningEffort: effort,
      requestTimeoutMs: 15000, maxRetries: 0},
    logger: {error() {}, warn() {}, info() {}, debug() {}}, requestId: "synthetic-terra-compatibility"
  });
  assert.equal(request.model, model);
  assert.equal(request.reasoning_effort, "none");
  assert.equal(request.store, false);
  assert.equal(request.response_format.type, "json_schema");
  assert.equal(request.response_format.json_schema.strict, true);
  assert.ok(request.messages[1].content.some(part => part.type === "image_url"));
  assert.equal("tools" in request, false);
  assert.equal(result.patient_name, "SYNTHETIC, S");
});
