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

    if (body.model === "gpt-5.6-sol") {
      return new Response(JSON.stringify({
        error: {
          message: "The model 'gpt-5.6-sol' does not exist or you do not have access to it."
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
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: ["gpt-5.6-terra"],
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.deepEqual(triedModels, ["gpt-5.6-sol", "gpt-5.6-terra"]);
  assert.equal(result.patient_name, "DOE, JOHN");
});

test("prompt directs lab-card extraction to header crop panels", async (t) => {
  const originalFetch = globalThis.fetch;
  let capturedPrompt = "";
  let capturedRequestBody;

  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options.body));
    capturedRequestBody = body;
    capturedPrompt = body.messages[1].content.find((item) => item.type === "text").text;

    return new Response(JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              patient_last4: "0464",
              confidence_by_field: { patient_last4: 0.95 },
              source_by_field: { patient_last4: "ai" }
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

  await extractFieldsViaOpenAI({
    payload: makePayload(),
    config: {
      openAIApiKey: "test-key",
      openAIBaseUrl: "https://api.openai.com/v1",
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: [],
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.match(capturedPrompt, /PATIENT \+ SSN HEADER CROP/);
  assert.match(capturedPrompt, /CONTRAST-ENHANCED HEADER CROP/);
  assert.match(capturedPrompt, /CARD FOCUS CROP/);
  assert.match(capturedPrompt, /CARD FOCUS OCR FROM FULL\/CARD\/HEADER PANELS/);
  assert.match(capturedPrompt, /far-left edge/);
  assert.match(capturedPrompt, /UNKNOWN and question-mark values/);
  assert.match(capturedPrompt, /return patient_name and patient_last4 independently/);
  const imageInput = capturedRequestBody.messages[1].content.find((item) => item.type === "image_url");
  assert.equal(imageInput.image_url.detail, "original");
  assert.equal("temperature" in capturedRequestBody, false);
});

test("sends the configured reasoning effort on extraction requests", async (t) => {
  const originalFetch = globalThis.fetch;
  const sentBodies = [];

  globalThis.fetch = async (_url, options) => {
    sentBodies.push(JSON.parse(String(options.body)));
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ patient_name: "DOE, JOHN" }) } }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await extractFieldsViaOpenAI({
    payload: makePayload(),
    config: {
      openAIApiKey: "test-key",
      openAIBaseUrl: "https://api.openai.com/v1",
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: [],
      openAIReasoningEffort: "low",
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.equal(sentBodies.length, 1);
  assert.equal(sentBodies[0].reasoning_effort, "low");
});

test("retries without reasoning effort when the provider rejects the parameter", async (t) => {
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

    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ patient_name: "DOE, JOHN" }) } }]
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
      openAIModel: "gpt-5.6-sol",
      openAIModelFallbacks: [],
      openAIReasoningEffort: "low",
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.equal(result.patient_name, "DOE, JOHN");
  assert.equal(sentBodies.length, 2);
  assert.equal(sentBodies[0].reasoning_effort, "low");
  assert.equal(sentBodies[1].reasoning_effort, undefined);
});

test("sends a closed strict schema accepted by structured outputs", async (t) => {
  const originalFetch = globalThis.fetch;
  let schema;

  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options.body));
    schema = body.response_format.json_schema.schema;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ patient_name: "DOE, JOHN" }) } }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await extractFieldsViaOpenAI({
    payload: makePayload(),
    config: {
      openAIApiKey: "test-key",
      openAIBaseUrl: "https://api.openai.com/v1",
      openAIModel: "gpt-5.6-luna",
      openAIModelFallbacks: [],
      openAIReasoningEffort: "none",
      requestTimeoutMs: 20_000,
      maxRetries: 0
    },
    logger: silentLogger,
    requestId: "test-request"
  });

  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, Object.keys(schema.properties));

  for (const metadataField of ["confidence_by_field", "source_by_field"]) {
    const metadataSchema = schema.properties[metadataField];
    assert.equal(metadataSchema.type, "object");
    assert.equal(metadataSchema.additionalProperties, false);
    assert.deepEqual(metadataSchema.required, Object.keys(metadataSchema.properties));
  }

  assert.deepEqual(
    schema.properties.confidence_by_field.properties.patient_id.type,
    ["number", "null"]
  );
  assert.deepEqual(
    schema.properties.source_by_field.properties.patient_id.enum,
    ["ai", "parser", "unknown", null]
  );
});
