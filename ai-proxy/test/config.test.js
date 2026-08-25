import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { getConfig } from "../src/config.js";

test("uses the bounded fast-model policy for operational extraction", () => {
  const keys = [
    "OPENAI_MODEL",
    "OPENAI_MODEL_FALLBACKS",
    "OPENAI_REASONING_EFFORT",
    "REQUEST_TIMEOUT_MS",
    "MAX_RETRIES"
  ];
  const prior = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  try {
    for (const key of keys) delete process.env[key];
    const config = getConfig();
    assert.equal(config.openAIModel, "gpt-5.6-luna");
    assert.deepEqual(config.openAIModelFallbacks, ["gpt-5.6-terra"]);
    assert.equal(config.openAIReasoningEffort, "none");
    assert.equal(config.requestTimeoutMs, 15_000);
    assert.equal(config.maxRetries, 0);
  } finally {
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});

test("loads the provider key from a runtime secret file without overriding a direct key", () => {
  const directory = mkdtempSync(join(tmpdir(), "caseproof-ai-config-"));
  const secretPath = join(directory, "provider-key");
  const priorDirect = process.env.OPENAI_API_KEY;
  const priorFile = process.env.OPENAI_API_KEY_FILE;

  try {
    writeFileSync(secretPath, "file-provider-key\n", { encoding: "utf8", mode: 0o600 });
    delete process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY_FILE = secretPath;
    assert.equal(getConfig().openAIApiKey, "file-provider-key");

    process.env.OPENAI_API_KEY = "direct-provider-key";
    assert.equal(getConfig().openAIApiKey, "direct-provider-key");
  } finally {
    if (priorDirect === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = priorDirect;
    if (priorFile === undefined) delete process.env.OPENAI_API_KEY_FILE;
    else process.env.OPENAI_API_KEY_FILE = priorFile;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("fails closed when the configured runtime secret file cannot be read", () => {
  const priorDirect = process.env.OPENAI_API_KEY;
  const priorFile = process.env.OPENAI_API_KEY_FILE;

  try {
    delete process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY_FILE = join(tmpdir(), "missing-caseproof-provider-key");
    assert.equal(getConfig().openAIApiKey, "");
  } finally {
    if (priorDirect === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = priorDirect;
    if (priorFile === undefined) delete process.env.OPENAI_API_KEY_FILE;
    else process.env.OPENAI_API_KEY_FILE = priorFile;
  }
});

test("treats the CI-only provider sentinel as an unavailable key", () => {
  const directory = mkdtempSync(join(tmpdir(), "caseproof-ai-config-"));
  const secretPath = join(directory, "provider-key");
  const priorDirect = process.env.OPENAI_API_KEY;
  const priorFile = process.env.OPENAI_API_KEY_FILE;

  try {
    process.env.OPENAI_API_KEY = "synthetic-provider-disabled";
    delete process.env.OPENAI_API_KEY_FILE;
    assert.equal(getConfig().openAIApiKey, "");

    writeFileSync(secretPath, "synthetic-provider-disabled\n", { encoding: "utf8", mode: 0o600 });
    delete process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY_FILE = secretPath;
    assert.equal(getConfig().openAIApiKey, "");
  } finally {
    if (priorDirect === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = priorDirect;
    if (priorFile === undefined) delete process.env.OPENAI_API_KEY_FILE;
    else process.env.OPENAI_API_KEY_FILE = priorFile;
    rmSync(directory, { recursive: true, force: true });
  }
});
