import test from "node:test";
import assert from "node:assert/strict";

import { extractFieldsViaOpenAI } from "../src/openai-client.js";

const silentLogger = {
  error() {},
  warn() {},
  info() {},
  debug() {}
};

function makePayload() {
  return {
    ocrText: "Patient: Doe, John",
    imageBase64: Buffer.from("test-image").toString("base64"),
    draftFields: {},
    requiredFields: ["patient_id"]
  };
}

test("falls back when configured OpenAI model is unavailable", async (t) => {
  const originalFetch = globalThis.fetch;
  const triedModels = [];

  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options.body));
    triedModels.push(body.model);

    if (body.model === "gpt-5.5") {
      return new Response(JSON.stringify({
        error: {
          message: "The model 'gpt-5.5' does not exist or you do not have access to it."
        }
      }), {
        status: 404,
        headers: { "Content-Type": "application/json" }
      });
    }

    return new Response(JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              patient_name: "DOE, JOHN",
              confidence_by_field: { patient_name: 0.9 },
              source_by_field: { patient_name: "ai" }
            })
          }
        }
      ]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await extractFieldsViaOpenAI({
    payload: makePayload(),
    config: {
      openAIApiKey: "test-key",
      openAIBaseUrl: "https://api.openai.com/v1",
      openAIModel: "gpt-5.5",
      openAIModelFallbacks: ["gpt-5.2"],
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.deepEqual(triedModels, ["gpt-5.5", "gpt-5.2"]);
  assert.equal(result.patient_name, "DOE, JOHN");
});
