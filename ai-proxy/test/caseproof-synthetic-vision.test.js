import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_REQUIRED_REQUIREMENT_KEYS,
  CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
  CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
  syntheticVisionResponseSchema,
  validateSyntheticVisionReviewOutput,
  validateSyntheticVisionReviewRequest
} from "../src/caseproof-synthetic-vision.js";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURES,
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  getSyntheticVisionFixture
} from "../src/caseproof-synthetic-vision-fixtures.js";
import {
  reviewSyntheticVisionViaOpenAI,
  syntheticVisionFailureCode
} from "../src/openai-client.js";
import { createServer } from "../src/server.js";

const silentLogger = { error() {}, warn() {}, info() {}, debug() {} };
const fixtureDirectory = fileURLToPath(
  new URL("../../sync-backend/assets/caseproof-synthetic-vision/", import.meta.url)
);
const fixtureFiles = {
  "synthetic-evidence-case-01-v2": [
    "fixture-01-source-01-v2.png",
    "fixture-01-source-02-v2.png",
    "fixture-01-source-03-v2.png",
    "fixture-01-source-04-v2.png",
    "fixture-01-source-05-v2.png"
  ],
  "synthetic-evidence-case-02-v2": [
    "fixture-02-source-01-v2.png",
    "fixture-02-source-02-v2.png",
    "fixture-02-source-03-v2.png",
    "fixture-02-source-04-v2.png",
    "fixture-02-source-05-v2.png"
  ],
  "synthetic-evidence-case-03-v2": [
    "fixture-03-source-01-v2.png",
    "fixture-03-source-02-v2.png",
    "fixture-03-source-03-v2.png",
    "fixture-03-source-04-v2.png",
    "fixture-03-source-05-v2.png"
  ],
  "synthetic-evidence-case-04-v2": [
    "fixture-04-source-01-v2.png",
    "fixture-04-source-02-v2.png",
    "fixture-04-source-03-v2.png",
    "fixture-04-source-04-v2.png",
    "fixture-04-source-05-v2.png"
  ]
};

async function input(
  fixtureId = "synthetic-evidence-case-01-v2",
  requestNonce = "00000000-0000-4000-8000-000000000001"
) {
  const fixture = getSyntheticVisionFixture(fixtureId);
  const files = fixtureFiles[fixtureId];
  assert.ok(fixture && files);
  const images = await Promise.all(fixture.assets.map(async (asset, index) => ({
    sourceId: asset.sourceId,
    evidenceId: asset.evidenceId,
    assetVersion: asset.assetVersion,
    mediaType: asset.mediaType,
    sha256: asset.sha256,
    imageBase64: (await readFile(`${fixtureDirectory}${files[index]}`)).toString("base64")
  })));
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
    fixtureId,
    fixtureVersion: fixture.fixtureVersion,
    requestNonce,
    images
  };
}

const region = (x = 100) => ({ x, y: 100, width: 200, height: 200 });
const cite = (evidenceId, x = 100) => ({ evidenceId, region: region(x) });

function output(payload, caseType = "single_crown") {
  const ids = payload.images.map((image) => image.evidenceId);
  const sourceTypes = ["rx_document", "impression", "impression", "bite_registration", "component_evidence"];
  const roles = ["prescription", "working", "opposing", "bite", "component"];
  const arches = ["not_applicable", "lower", "upper", "bite", "not_applicable"];
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    caseClassification: {
      caseType,
      confidenceBand: "high",
      reasonCode: "visible_anatomy",
      evidence: [cite(ids[1])]
    },
    sourceClassifications: ids.map((evidenceId, index) => ({
      evidenceId,
      sourceType: sourceTypes[index],
      arch: arches[index],
      role: roles[index],
      confidenceBand: "high",
      reasonCode: index === 0 ? "visible_text" : "visible_anatomy",
      regions: [region()]
    })),
    fieldSuggestions: [
      ["tooth_or_site", "tooth_30"],
      ["shade", "shade_a2"],
      ["return_date_status", "not_provided"],
      ["material_or_design", "monolithic_zirconia"]
    ].map(([fieldKey, valueCode]) => ({
      fieldKey,
      valueCode,
      confidenceBand: "high",
      reasonCode: "visible_text",
      evidence: [cite(ids[0])]
    })),
    requirements: (CASEPROOF_REQUIRED_REQUIREMENT_KEYS[caseType] ?? ["rx_document"]).map((requirementKey) => ({
      requirementKey,
      presence: requirementKey === "requested_return_date" ? "appears_missing" : "appears_present",
      confidenceBand: "high",
      reasonCode: requirementKey === "requested_return_date" ? "required_evidence_absent" : "visible_text",
      evidence: [cite(ids[0])]
    })),
    qualityFindings: [{
      qualityCode: "void_or_pull",
      state: "observed",
      confidenceBand: "medium",
      reasonCode: "quality_defect_visible",
      evidence: [cite(ids[1])]
    }],
    crossChecks: [{
      checkKey: caseType === "partial_denture" || caseType === "complete_denture"
        ? "arch_match"
        : "case_type_match",
      status: "consistent",
      confidenceBand: "high",
      reasonCode: "sources_consistent",
      evidence: caseType === "complete_denture"
        ? [cite(ids[0]), cite(ids[1], 350), cite(ids[2], 600)]
        : [cite(ids[0]), cite(ids[1], 350)]
    }]
  };
}

function proxyConfig(overrides = {}) {
  return {
    port: 0,
    aiFallbackEnabled: true,
    aiProxyBearerToken: "extract-token",
    caseProofSyntheticVisionDemoEnabled: true,
    caseProofSyntheticVisionProxyBearerToken: "vision-token",
    caseProofProviderEvaluationEnabled: false,
    renderGitCommit: "a".repeat(40),
    caseProofSyntheticVisionRequestDeadlineMs: 30_000,
    openAIApiKey: "test-key",
    openAIBaseUrl: "https://api.openai.com/v1",
    openAIModel: "gpt-5.6-sol",
    openAIModelFallbacks: [],
    openAIReasoningEffort: undefined,
    requestTimeoutMs: 20_000,
    maxRetries: 0,
    maxImageBytes: 8 * 1024 * 1024,
    maxBodyBytes: 30 * 1024 * 1024,
    logLevel: "error",
    ...overrides
  };
}

async function startServer(config = proxyConfig(), options = {}) {
  const server = createServer({ config, logger: silentLogger, ...options });
  await new Promise((resolve, reject) =>
    server.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve())
  );
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    server,
    endpoint: `${origin}/v1/caseproof/synthetic-vision-review`,
    readinessEndpoint: `${origin}/v1/caseproof/synthetic-vision-readiness`,
    evaluationEndpoint: `${origin}/v1/caseproof/provider-evaluation`
  };
}

async function closeServer(server) {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

function post(endpoint, body, token = "vision-token") {
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
}

function get(endpoint, token = "github-oidc") {
  return fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
}

function stalledPost(endpoint, token = "github-oidc") {
  const request = httpRequest(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Length": "2",
      "Content-Type": "application/json"
    }
  });
  const response = new Promise((resolve, reject) => {
    request.once("response", resolve);
    request.once("error", reject);
  });
  request.flushHeaders();
  return { request, response };
}

async function pollEvaluation(endpoint, token = "github-oidc") {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await get(endpoint, token);
    if (response.status !== 202) return response;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("Provider evaluation test job did not settle.");
}

test("accepts all four exact opaque fixture bindings", async () => {
  for (const fixtureId of Object.keys(fixtureFiles)) {
    const parsed = validateSyntheticVisionReviewRequest(await input(fixtureId));
    assert.equal(parsed.fixtureId, fixtureId);
    assert.equal(parsed.assetReceipts.length, fixtureFiles[fixtureId].length);
    assert.ok(parsed.totalImageBytes > 0);
  }
});

test("accepts a complete randomized fixture order with request-local neutral evidence IDs", async () => {
  const body = await input();
  body.images.reverse();
  body.images.forEach((image, index) => {
    const ordinal = String(index + 1).padStart(2, "0");
    image.sourceId = `source-${ordinal}`;
    image.evidenceId = `evidence:source-${ordinal}`;
  });
  const parsed = validateSyntheticVisionReviewRequest(body);
  assert.deepEqual(parsed.images.map((image) => image.evidenceId), [
    "evidence:source-01",
    "evidence:source-02",
    "evidence:source-03",
    "evidence:source-04",
    "evidence:source-05"
  ]);
  assert.equal(parsed.assetReceipts[0].sha256, body.images[0].sha256);
});

test("rejects unknown, cross-fixture, wrong-hash, and non-PNG fixture data", async () => {
  const unknown = await input();
  unknown.fixtureId = "synthetic-evidence-case-99-v2";
  assert.throws(() => validateSyntheticVisionReviewRequest(unknown), /not allowed/i);

  const wrongHash = await input();
  wrongHash.images[0].sha256 = "0".repeat(64);
  assert.throws(() => validateSyntheticVisionReviewRequest(wrongHash), /approved fixture asset/i);

  const crossFixture = await input();
  const otherFixture = await input("synthetic-evidence-case-02-v2");
  crossFixture.images[0].imageBase64 = otherFixture.images[0].imageBase64;
  assert.throws(() => validateSyntheticVisionReviewRequest(crossFixture), /bytes do not match/i);

  const wrongSignature = await input();
  const bytes = Buffer.from(wrongSignature.images[0].imageBase64, "base64");
  bytes[0] = 0;
  wrongSignature.images[0].imageBase64 = bytes.toString("base64");
  assert.throws(() => validateSyntheticVisionReviewRequest(wrongSignature), /valid approved PNG/i);

  const invalidNonce = await input();
  invalidNonce.requestNonce = "stale-client-nonce";
  assert.throws(() => validateSyntheticVisionReviewRequest(invalidNonce), /requestNonce is invalid/i);
});

test("validates bounded grounded v2 output and rejects unsafe evidence", async () => {
  const payload = validateSyntheticVisionReviewRequest(await input());
  const valid = validateSyntheticVisionReviewOutput(output(payload), payload);
  assert.equal(valid.caseClassification.caseType, "single_crown");
  assert.equal(valid.sourceClassifications.length, 5);

  const missingRequiredField = output(payload);
  missingRequiredField.fieldSuggestions = missingRequiredField.fieldSuggestions.filter(
    (field) => field.fieldKey !== "shade"
  );
  const partial = validateSyntheticVisionReviewOutput(missingRequiredField, payload);
  assert.equal(partial.fieldSuggestions.some((field) => field.fieldKey === "shade"), false);

  const invalidRegion = output(payload);
  invalidRegion.qualityFindings[0].evidence[0].region = { x: 900, y: 0, width: 101, height: 100 };
  assert.throws(() => validateSyntheticVisionReviewOutput(invalidRegion, payload), /invalid/i);

  const crossFixture = output(payload);
  crossFixture.requirements[0].evidence[0].evidenceId = "evidence:source-99";
  assert.throws(() => validateSyntheticVisionReviewOutput(crossFixture, payload), /unknown evidence/i);

  const incompleteRequirements = output(payload);
  incompleteRequirements.requirements.pop();
  assert.throws(
    () => validateSyntheticVisionReviewOutput(incompleteRequirements, payload),
    /incomplete case requirement set/i
  );

  const rxOnlyClassification = output(payload);
  rxOnlyClassification.caseClassification.evidence = [cite(payload.images[0].evidenceId)];
  assert.throws(
    () => validateSyntheticVisionReviewOutput(rxOnlyClassification, payload),
    /physical dental evidence/i
  );

  const singleSourceConflict = output(payload);
  singleSourceConflict.crossChecks[0].evidence = [cite(payload.images[0].evidenceId)];
  assert.throws(
    () => validateSyntheticVisionReviewOutput(singleSourceConflict, payload),
    /at least two sources/i
  );
});

test("enforces the exact requirement contract for every known case family", async () => {
  const payload = validateSyntheticVisionReviewRequest(await input());
  for (const caseType of ["partial_denture", "implant_crown", "complete_denture"]) {
    const valid = output(payload, caseType);
    assert.equal(validateSyntheticVisionReviewOutput(valid, payload).caseClassification.caseType, caseType);

    const incomplete = output(payload, caseType);
    incomplete.requirements.pop();
    assert.throws(
      () => validateSyntheticVisionReviewOutput(incomplete, payload),
      /incomplete case requirement set/i
    );
  }
});

test("requires grounded Rx-to-arch consistency for partial and complete dentures", async () => {
  const payload = validateSyntheticVisionReviewRequest(await input());
  for (const caseType of ["partial_denture", "complete_denture"]) {
    const missing = output(payload, caseType);
    missing.crossChecks[0].checkKey = "case_type_match";
    assert.throws(
      () => validateSyntheticVisionReviewOutput(missing, payload),
      /arch (?:match|cross-check)/i
    );
  }

  const oneArchOnly = output(payload, "complete_denture");
  oneArchOnly.crossChecks[0].evidence = [
    cite(payload.images[0].evidenceId),
    cite(payload.images[1].evidenceId, 350)
  ];
  assert.throws(
    () => validateSyntheticVisionReviewOutput(oneArchOnly, payload),
    /upper and lower/i
  );
});

test("strict response schema is request-scoped and uses bounded arrays", async () => {
  const payload = validateSyntheticVisionReviewRequest(await input());
  const schema = syntheticVisionResponseSchema(payload);
  const serialized = JSON.stringify(schema);
  assert.match(serialized, /evidence:source-04/);
  assert.match(serialized, /evidence:source-05/);
  assert.doesNotMatch(serialized, /evidence:source-06/);
  assert.doesNotMatch(serialized, /uniqueItems/);
  assert.match(serialized, /qualityFindings/);
  assert.match(serialized, /crossChecks/);
});

test("OpenAI request is blinded, grounded, strict, and store false", async (t) => {
  const originalFetch = globalThis.fetch;
  const payload = validateSyntheticVisionReviewRequest(await input());
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(String(options.body));
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output(payload)) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const reviewed = await reviewSyntheticVisionViaOpenAI({
    payload,
    config: proxyConfig(),
    logger: silentLogger,
    requestId: "request-01",
    deadline: Date.now() + 30_000
  });
  assert.equal(reviewed.result.caseClassification.caseType, "single_crown");
  assert.equal(requestBody.store, false);
  assert.equal(requestBody.response_format.json_schema.strict, true);
  const prompt = requestBody.messages[1].content[0].text;
  assert.match(prompt, /infer the case family/i);
  assert.match(prompt, /non-Rx physical source/i);
  assert.match(prompt, /material color/i);
  assert.match(prompt, /exactly one sourceClassification/u);
  assert.match(prompt, /Required field keys are:/u);
  assert.match(prompt, /Complete requirement-key sets are:/u);
  assert.match(prompt, /single_crown rx_document, requested_return_date, scan_or_impression, opposing, bite, impression_quality/u);
  assert.match(prompt, /round preparation impression/u);
  assert.match(prompt, /Extract every visible bounded field/u);
  assert.doesNotMatch(prompt, /fixed synthetic dental crown/i);
  const serialized = JSON.stringify(requestBody);
  assert.doesNotMatch(serialized, /synthetic-evidence-case-01/i);
  assert.doesNotMatch(serialized, /case-01-rx|impression-defect|\.png/i);
  assert.doesNotMatch(serialized, /50cf8909|0d3bb051/i);
  assert.equal(requestBody.messages[1].content.filter((item) => item.type === "image_url").length, 5);
});

test("synthetic vision failures map to bounded operational codes", () => {
  const rateLimited = new Error("private provider text");
  rateLimited.providerStatusCode = 429;
  assert.equal(syntheticVisionFailureCode(rateLimited), "provider_rate_limited");
  const unavailable = new Error("private provider text");
  unavailable.providerStatusCode = 503;
  assert.equal(syntheticVisionFailureCode(unavailable), "provider_unavailable");
  assert.equal(syntheticVisionFailureCode(new DOMException("private timeout", "AbortError")), "provider_timeout");
  assert.equal(syntheticVisionFailureCode(new Error("Assistant response does not contain JSON.")), "response_invalid");
  assert.equal(syntheticVisionFailureCode(new Error("fetch failed with private host detail")), "transport_failed");
  assert.equal(syntheticVisionFailureCode(new Error("private uncategorized detail")), "unknown");
});

test("endpoint is hidden while disabled and fails closed without its bearer", async (t) => {
  const disabled = await startServer(proxyConfig({
    caseProofSyntheticVisionDemoEnabled: false,
    caseProofSyntheticVisionProxyBearerToken: ""
  }));
  t.after(async () => closeServer(disabled.server));
  const disabledResponse = await post(disabled.endpoint, {});
  assert.equal(disabledResponse.status, 404);

  const missingBearer = await startServer(proxyConfig({
    caseProofSyntheticVisionProxyBearerToken: ""
  }));
  t.after(async () => closeServer(missingBearer.server));
  const missingBearerResponse = await post(missingBearer.endpoint, {});
  assert.equal(missingBearerResponse.status, 503);

  const protectedServer = await startServer();
  t.after(async () => closeServer(protectedServer.server));
  const wrongBearerResponse = await post(protectedServer.endpoint, {}, "wrong-token");
  assert.equal(wrongBearerResponse.status, 401);
});

test("synthetic vision readiness is authenticated, minimized, and makes no provider call", async (t) => {
  const disabled = await startServer(proxyConfig({ caseProofSyntheticVisionDemoEnabled: false }));
  t.after(async () => closeServer(disabled.server));
  assert.equal((await get(disabled.readinessEndpoint, "vision-token")).status, 404);

  const missingToken = await startServer(proxyConfig({ caseProofSyntheticVisionProxyBearerToken: "" }));
  t.after(async () => closeServer(missingToken.server));
  assert.equal((await get(missingToken.readinessEndpoint, "vision-token")).status, 503);

  const missingKey = await startServer(proxyConfig({ openAIApiKey: "" }));
  t.after(async () => closeServer(missingKey.server));
  assert.equal((await get(missingKey.readinessEndpoint, "wrong-token")).status, 401);
  assert.equal((await get(missingKey.readinessEndpoint, "vision-token")).status, 503);

  const ready = await startServer();
  t.after(async () => closeServer(ready.server));
  assert.equal((await get(ready.readinessEndpoint, "wrong-token")).status, 401);
  const response = await get(ready.readinessEndpoint, "vision-token");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.deepEqual(body, {
    schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
    status: "ready",
    syntheticOnly: true,
    providerCallMade: false
  });
  assert.doesNotMatch(JSON.stringify(body), /key|token|model|url|providerLabel/iu);
});

test("provider evaluation route is independently gated and requires exact GitHub OIDC", async (t) => {
  const disabled = await startServer(proxyConfig(), {
    providerEvaluationVerifier: async () => ({ runId: "1", runAttempt: "1", expiresAtSeconds: 2_000_000_000 })
  });
  t.after(async () => closeServer(disabled.server));
  assert.equal((await post(disabled.evaluationEndpoint, {})).status, 404);

  const unavailable = await startServer(proxyConfig({
    caseProofProviderEvaluationEnabled: true,
    renderGitCommit: ""
  }), { providerEvaluationVerifier: async () => ({ runId: "1", runAttempt: "1", expiresAtSeconds: 2_000_000_000 }) });
  t.after(async () => closeServer(unavailable.server));
  assert.equal((await post(unavailable.evaluationEndpoint, {})).status, 503);

  const denied = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async () => null
  });
  t.after(async () => closeServer(denied.server));
  assert.equal((await post(denied.evaluationEndpoint, {})).status, 401);
});

test("provider evaluation route owns the fixed twelve-run aggregate and shares the review lock", async (t) => {
  let releaseEvaluation;
  let evaluationStarted;
  const evaluationStartedPromise = new Promise((resolve) => { evaluationStarted = resolve; });
  const evaluationReleasePromise = new Promise((resolve) => { releaseEvaluation = resolve; });
  let runnerOptions;
  const providerFixtures = [
    ["synthetic-evidence-case-01-v2", "single_crown", 5, 2],
    ["synthetic-evidence-case-02-v2", "partial_denture", 4, 2],
    ["synthetic-evidence-case-03-v2", "implant_crown", 6, 2],
    ["synthetic-evidence-case-04-v2", "complete_denture", 4, 1]
  ];
  const providerRuns = providerFixtures.flatMap(([fixtureId, observedCaseType, fieldsTotal, criticalTotal]) =>
    Array.from({ length: 3 }, (_value, index) => ({
      fixtureId,
      runNumber: index + 1,
      outcomeCode: "provider_review_completed",
      failureCode: "none",
      observedCaseType,
      modelLabel: "gpt-5.6-sol",
      durationBucket: "10_to_30s",
      structured: true,
      requirementsComplete: true,
      caseTypeCorrect: true,
      groundingValid: true,
      unsupportedReadyViolation: false,
      sourceCorrect: 5,
      sourceTotal: 5,
      fieldsCorrect: fieldsTotal,
      unexpectedFieldCount: 0,
      fieldsTotal,
      criticalDetected: criticalTotal,
      criticalTotal,
      criticalFindingDetections: Array.from({ length: criticalTotal }, () => true)
    }))
  );
  const aggregate = {
    reportVersion: "caseproof.syntheticDentalEvidenceProviderEvaluation.v5",
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
    truthVersion: "caseproof.syntheticDentalEvidenceTruth.v2",
    promptVersion: CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION,
    modelPolicyVersion: CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION,
    requestedModel: "gpt-5.6-sol",
    observedModels: ["gpt-5.6-sol"],
    syntheticOnly: true,
    rawProviderOutputRetained: false,
    imageBytesRetained: false,
    runCount: 12,
    passed: true,
    requirementCoverage: 1,
    sourceAccuracy: 1,
    fieldAccuracy: 1,
    fixtures: providerFixtures.map(([fixtureId]) => ({
      fixtureId,
      passed: true,
      structuredRuns: 3,
      requirementsCompleteRuns: 3,
      caseTypeCorrectRuns: 3,
      groundingValidRuns: 3,
      unsupportedReadyViolations: 0,
      sourceAccuracy: 1,
      fieldAccuracy: 1,
      criticalPass: true
    })),
    runs: providerRuns
  };
  const { server, endpoint, evaluationEndpoint } = await startServer(proxyConfig({
    caseProofProviderEvaluationEnabled: true,
    maxRetries: 5,
    openAIModelFallbacks: ["fallback-model"],
    openAIReasoningEffort: "high"
  }), {
    providerEvaluationVerifier: async (token, { expectedSha }) => {
      if (expectedSha !== "a".repeat(40)) return null;
      if (token === "github-oidc") {
        return { runId: "32561160527", runAttempt: "1", expiresAtSeconds: 2_000_000_000 };
      }
      if (token === "other-oidc") {
        return { runId: "32561160528", runAttempt: "1", expiresAtSeconds: 2_000_000_000 };
      }
      return null;
    },
    providerEvaluationRunner: async (options) => {
      runnerOptions = options;
      evaluationStarted();
      await evaluationReleasePromise;
      return aggregate;
    }
  });
  t.after(async () => closeServer(server));

  const evaluation = post(
    evaluationEndpoint,
    {},
    "github-oidc"
  );
  const startResponse = await evaluation;
  assert.equal(startResponse.status, 202);
  assert.deepEqual(await startResponse.json(), { status: "running", pollAfterMs: 10_000 });
  await evaluationStartedPromise;
  assert.equal((await get(evaluationEndpoint, "other-oidc")).status, 404);
  assert.equal((await post(evaluationEndpoint, {}, "other-oidc")).status, 409);
  const competing = await post(endpoint, await input());
  assert.equal(competing.status, 409);
  releaseEvaluation();
  const response = await pollEvaluation(evaluationEndpoint);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), aggregate);
  assert.equal(runnerOptions.fixtureIds, undefined);
  assert.equal(runnerOptions.acknowledgement, "synthetic_fixture_only");
  assert.equal(runnerOptions.config.maxRetries, 0);
  assert.deepEqual(runnerOptions.config.openAIModelFallbacks, []);
  assert.equal(runnerOptions.config.openAIReasoningEffort, undefined);
  assert.equal(runnerOptions.signal instanceof AbortSignal, true);

  const replay = await post(
    evaluationEndpoint,
    {},
    "github-oidc"
  );
  assert.equal(replay.status, 409);

  const malformed = await post(evaluationEndpoint, { fixtureId: "unknown" }, "github-oidc");
  assert.equal(malformed.status, 400);
});

test("provider evaluation publishes final failure status without restarting", async (t) => {
  const failed = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async () => ({ runId: "failed", runAttempt: "1", expiresAtSeconds: 2_000_000_000 }),
    providerEvaluationRunner: async () => { throw new Error("private provider detail"); }
  });
  t.after(async () => closeServer(failed.server));
  assert.equal((await get(failed.evaluationEndpoint)).status, 404);
  const startResponse = await post(failed.evaluationEndpoint, {}, "github-oidc");
  assert.equal(startResponse.status, 202);
  const failedResponse = await pollEvaluation(failed.evaluationEndpoint);
  assert.equal(failedResponse.status, 502);
  assert.deepEqual(Object.keys(await failedResponse.json()).sort(), ["error", "request_id"]);
});

test("provider evaluation reserves concurrent starts and aborts an abandoned poll lease", async (t) => {
  let releaseEvaluation;
  let evaluationStarted;
  const started = new Promise((resolve) => { evaluationStarted = resolve; });
  const release = new Promise((resolve) => { releaseEvaluation = resolve; });
  let runnerCalls = 0;
  const concurrent = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async (token) => ({
      runId: token === "run-a" ? "a" : "b",
      runAttempt: "1",
      expiresAtSeconds: 2_000_000_000
    }),
    providerEvaluationRunner: async () => {
      runnerCalls += 1;
      evaluationStarted();
      await release;
      return { fixtures: [], passed: false };
    }
  });
  t.after(async () => closeServer(concurrent.server));
  const starts = await Promise.all([
    post(concurrent.evaluationEndpoint, {}, "run-a"),
    post(concurrent.evaluationEndpoint, {}, "run-b")
  ]);
  assert.deepEqual(starts.map((response) => response.status).sort(), [202, 409]);
  await started;
  assert.equal(runnerCalls, 1);
  releaseEvaluation();
  await new Promise((resolve) => setImmediate(resolve));

  let evaluationAborted;
  const aborted = new Promise((resolve) => { evaluationAborted = resolve; });
  const abandoned = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async () => ({ runId: "abandoned", runAttempt: "1", expiresAtSeconds: 2_000_000_000 }),
    providerEvaluationPollLeaseMs: 20,
    providerEvaluationRunner: async ({ signal }) => {
      await new Promise((_resolve, reject) => signal.addEventListener("abort", () => {
        evaluationAborted();
        reject(signal.reason);
      }, { once: true }));
    }
  });
  t.after(async () => closeServer(abandoned.server));
  assert.equal((await post(abandoned.evaluationEndpoint, {}, "github-oidc")).status, 202);
  await aborted;
  assert.equal((await pollEvaluation(abandoned.evaluationEndpoint)).status, 502);

  let markAbortObserved;
  const abortObserved = new Promise((resolve) => { markAbortObserved = resolve; });
  const raced = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async () => ({ runId: "abort-race", runAttempt: "1", expiresAtSeconds: 2_000_000_000 }),
    providerEvaluationPollLeaseMs: 20,
    providerEvaluationRunner: async ({ signal }) => new Promise((resolve) => {
      signal.addEventListener("abort", () => {
        markAbortObserved();
        resolve({ fixtures: [], passed: true });
      }, { once: true });
    })
  });
  t.after(async () => closeServer(raced.server));
  assert.equal((await post(raced.evaluationEndpoint, {}, "github-oidc")).status, 202);
  await abortObserved;
  assert.equal((await pollEvaluation(raced.evaluationEndpoint)).status, 502);
});

test("provider evaluation releases the global lock when a request body stalls", async (t) => {
  const timed = await startServer(proxyConfig({ caseProofProviderEvaluationEnabled: true }), {
    providerEvaluationVerifier: async (token) => ({
      runId: token === "slow" ? "slow" : "next",
      runAttempt: "1",
      expiresAtSeconds: 2_000_000_000
    }),
    providerEvaluationBodyTimeoutMs: 20,
    providerEvaluationRunner: async () => ({ fixtures: [], passed: false })
  });
  t.after(async () => closeServer(timed.server));
  const slow = stalledPost(timed.evaluationEndpoint, "slow");
  await assert.rejects(slow.response);

  const next = await post(timed.evaluationEndpoint, {}, "next");
  assert.equal(next.status, 202);
  assert.notEqual((await pollEvaluation(timed.evaluationEndpoint, "next")).status, 409);
});

test("handler rejects substituted fixture assets before contacting OpenAI", async (t) => {
  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    providerCalls += 1;
    throw new Error("provider must not be called for invalid fixture bytes");
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const { server, endpoint } = await startServer();
  t.after(async () => closeServer(server));

  const wrongHash = await input();
  wrongHash.images[0].sha256 = "0".repeat(64);
  assert.equal((await post(endpoint, wrongHash)).status, 400);

  const wrongSignature = await input();
  const bytes = Buffer.from(wrongSignature.images[0].imageBase64, "base64");
  bytes[0] = 0;
  wrongSignature.images[0].imageBase64 = bytes.toString("base64");
  assert.equal((await post(endpoint, wrongSignature)).status, 400);

  const crossFixture = await input();
  const otherFixture = await input("synthetic-evidence-case-02-v2");
  crossFixture.images[0].imageBase64 = otherFixture.images[0].imageBase64;
  assert.equal((await post(endpoint, crossFixture)).status, 400);
  assert.equal(providerCalls, 0);
});

test("endpoint permits one review globally and releases the lock", async (t) => {
  const originalFetch = globalThis.fetch;
  const payload = validateSyntheticVisionReviewRequest(await input());
  let releaseProvider;
  let providerStarted;
  const providerStartedPromise = new Promise((resolve) => { providerStarted = resolve; });
  const providerResponsePromise = new Promise((resolve) => { releaseProvider = resolve; });
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    providerStarted();
    await providerResponsePromise;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output(payload)) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const { server, endpoint } = await startServer();
  t.after(async () => closeServer(server));
  const first = post(endpoint, await input(undefined, "00000000-0000-4000-8000-000000000011"));
  await providerStartedPromise;
  const second = await post(endpoint, await input(undefined, "00000000-0000-4000-8000-000000000012"));
  assert.equal(second.status, 409);
  assert.equal(second.headers.get("retry-after"), "1");
  releaseProvider();
  assert.equal((await first).status, 200);

  const third = await post(endpoint, await input(undefined, "00000000-0000-4000-8000-000000000013"));
  assert.equal(third.status, 200);
});

test("response wrapper binds the exact nonce, fixture versions, receipts, and v2 model fields", async (t) => {
  const originalFetch = globalThis.fetch;
  let currentPayload;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output(currentPayload)) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const { server, endpoint } = await startServer();
  t.after(async () => closeServer(server));

  for (const requestNonce of [
    "00000000-0000-4000-8000-000000000021",
    "00000000-0000-4000-8000-000000000022"
  ]) {
    const body = await input(undefined, requestNonce);
    currentPayload = validateSyntheticVisionReviewRequest(body);
    const response = await post(endpoint, body);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.requestNonce, requestNonce);
    assert.equal(result.fixtureSetVersion, CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION);
    assert.equal(result.fixtureVersion, currentPayload.fixtureVersion);
    assert.deepEqual(result.assetReceipts, currentPayload.assetReceipts);
    assert.equal(result.providerLabel, "openai");
    assert.equal(result.modelPolicyVersion, CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION);
    assert.equal(result.promptVersion, CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION);
    assert.equal(result.caseClassification.caseType, "single_crown");
    assert.ok(Array.isArray(result.sourceClassifications));
    assert.ok(Array.isArray(result.fieldSuggestions));
    assert.ok(Array.isArray(result.requirements));
    assert.ok(Array.isArray(result.qualityFindings));
    assert.ok(Array.isArray(result.crossChecks));
    assert.equal("observations" in result, false);
  }
});

test("strict request deadline fails closed and releases the global review slot", async (t) => {
  const originalFetch = globalThis.fetch;
  const payload = validateSyntheticVisionReviewRequest(await input());
  let hangProvider = true;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    if (hangProvider) {
      return new Promise(() => {});
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output(payload)) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const { server, endpoint } = await startServer(proxyConfig({
    caseProofSyntheticVisionRequestDeadlineMs: 300,
    requestTimeoutMs: 20_000
  }));
  t.after(async () => closeServer(server));

  const timedOut = await post(endpoint, await input());
  assert.equal(timedOut.status, 502);
  hangProvider = false;
  const retried = await post(
    endpoint,
    await input(undefined, "00000000-0000-4000-8000-000000000031")
  );
  assert.equal(retried.status, 200);
});

test("synthetic vision uses its dedicated deadline instead of the extraction timeout", async (t) => {
  const originalFetch = globalThis.fetch;
  const payload = validateSyntheticVisionReviewRequest(await input());
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output(payload)) } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const { server, endpoint } = await startServer(proxyConfig({
    caseProofSyntheticVisionRequestDeadlineMs: 300,
    requestTimeoutMs: 10
  }));
  t.after(async () => closeServer(server));

  const response = await post(endpoint, await input());
  assert.equal(response.status, 200);
});

test("provider failure returns no deterministic fixture answer", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return originalFetch(url, options);
    }
    return new Response(JSON.stringify({ error: { message: "temporary failure" } }), {
      status: 503,
      headers: { "Content-Type": "application/json" }
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const { server, endpoint } = await startServer();
  t.after(async () => closeServer(server));
  const response = await post(endpoint, await input());
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.equal(body.error, "Synthetic vision review failed.");
  assert.equal("caseClassification" in body, false);
});
