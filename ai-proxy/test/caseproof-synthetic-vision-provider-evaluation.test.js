import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  providerEvaluationPaths,
  providerEvaluationTiming,
  requestProviderEvaluationAggregate,
  runCaseProofProviderEvaluation,
  runCaseProofProviderEvaluationViaProxy,
  scoreDentalEvidenceRun,
  validateProviderEvaluationEnvironment
} from "../src/caseproof-synthetic-vision-provider-evaluation.js";
import { CASEPROOF_REQUIRED_REQUIREMENT_KEYS } from "../src/caseproof-synthetic-vision.js";
import { getSyntheticVisionFixture } from "../src/caseproof-synthetic-vision-fixtures.js";
import { getConfig } from "../src/config.js";

const truthDocument = JSON.parse(await readFile(providerEvaluationPaths.truthPath, "utf8"));
const truthByFixture = new Map(truthDocument.fixtures.map((fixture) => [fixture.fixtureId, fixture]));
const region = Object.freeze({ x: 100, y: 100, width: 250, height: 250 });

test("provider prompt requirement contract matches every blinded truth fixture", () => {
  for (const truth of truthDocument.fixtures) {
    assert.deepEqual(
      [...CASEPROOF_REQUIRED_REQUIREMENT_KEYS[truth.caseType]].sort(),
      [...truth.requiredRequirements].sort()
    );
  }
});

test("provider aggregate transport permits the bounded twelve-call response window", async () => {
  const expected = { passed: false, runCount: 12 };
  let observed;
  const requestFn = (url, options, onResponse) => {
    const request = new EventEmitter();
    request.setTimeout = (timeoutMs) => {
      observed = { ...observed, timeoutMs };
    };
    request.destroy = (error) => request.emit("error", error);
    request.end = (body) => {
      observed = { ...observed, body };
      queueMicrotask(() => {
        const response = new EventEmitter();
        const bytes = Buffer.from(JSON.stringify(expected));
        response.statusCode = 200;
        response.headers = { "content-length": String(bytes.length) };
        response.destroy = (error) => response.emit("error", error);
        response.resume = () => {};
        onResponse(response);
        response.emit("data", bytes);
        response.emit("end");
      });
    };
    observed = { url: String(url), options };
    return request;
  };

  const actual = await requestProviderEvaluationAggregate(
    "https://clinic-case-manager-ai-proxy.onrender.com/v1/caseproof/provider-evaluation",
    "synthetic-oidc-token",
    { requestFn }
  );

  assert.deepEqual(actual, { statusCode: 200, body: expected });
  assert.equal(observed.timeoutMs, 30 * 1000);
  assert.equal(observed.body, "{}");
  assert.equal(observed.options.method, "POST");
  assert.equal(observed.options.headers.Authorization, "Bearer synthetic-oidc-token");
});

test("provider aggregate transport pins its endpoint and rejects truncated responses", async () => {
  await assert.rejects(
    requestProviderEvaluationAggregate(
      "https://example.com/v1/caseproof/provider-evaluation",
      "synthetic-oidc-token",
      { requestFn: () => assert.fail("request must not start") }
    ),
    /endpoint is invalid/i
  );

  const requestFn = (_url, _options, onResponse) => {
    const request = new EventEmitter();
    request.setTimeout = () => {};
    request.destroy = (error) => request.emit("error", error);
    request.end = () => queueMicrotask(() => {
      const response = new EventEmitter();
      response.statusCode = 200;
      response.headers = {};
      response.destroy = (error) => response.emit("error", error);
      response.resume = () => {};
      onResponse(response);
      response.emit("data", Buffer.from("{"));
      response.emit("aborted");
      response.emit("close");
    });
    return request;
  };

  await assert.rejects(
    requestProviderEvaluationAggregate(
      "https://clinic-case-manager-ai-proxy.onrender.com/v1/caseproof/provider-evaluation",
      "synthetic-oidc-token",
      { requestFn }
    ),
    /response was aborted/i
  );
});

function config() {
  return {
    openAIApiKey: "synthetic-provider-test-key",
    openAIModel: "synthetic-provider-test-model",
    openAIBaseUrl: "https://api.openai.com/v1",
    caseProofSyntheticVisionRequestDeadlineMs: 30_000
  };
}

function remappedTruth(payload) {
  const canonical = truthByFixture.get(payload.fixtureId);
  const fixture = getSyntheticVisionFixture(payload.fixtureId);
  assert.ok(canonical && fixture);
  const receiptByEvidence = new Map(payload.assetReceipts.map((receipt) => [receipt.evidenceId, receipt]));
  return {
    ...canonical,
    sources: payload.images.map((image) => {
      const receipt = receiptByEvidence.get(image.evidenceId);
      const canonicalIndex = fixture.assets.findIndex((asset) => asset.sha256 === receipt?.sha256);
      assert.notEqual(canonicalIndex, -1);
      return { ...canonical.sources[canonicalIndex], evidenceId: image.evidenceId };
    })
  };
}

function providerResult(payload, mutate = (value) => value) {
  const truth = remappedTruth(payload);
  const evidence = (evidenceId = truth.sources[0].evidenceId, x = 100) => [{
    evidenceId,
    region: { ...region, x }
  }];
  const physicalEvidenceId = truth.sources.find((source) => source.sourceType !== "rx_document")?.evidenceId;
  const rxEvidenceId = truth.sources.find((source) => source.sourceType === "rx_document")?.evidenceId;
  assert.ok(physicalEvidenceId);
  assert.ok(rxEvidenceId);
  const crossCheckEvidence = (checkKey) => {
    if (checkKey !== "arch_match") {
      return [...evidence(rxEvidenceId), ...evidence(physicalEvidenceId, 400)];
    }
    const upper = truth.sources.find((source) =>
      (source.sourceType === "impression" || source.sourceType === "model") && source.arch === "upper"
    );
    const lower = truth.sources.find((source) =>
      (source.sourceType === "impression" || source.sourceType === "model") && source.arch === "lower"
    );
    const physical = truth.caseType === "complete_denture" ? [upper, lower] : [upper ?? lower];
    assert.ok(physical.every(Boolean));
    return [
      ...evidence(rxEvidenceId),
      ...physical.flatMap((source, index) => evidence(source.evidenceId, 350 + (index * 250)))
    ];
  };
  const result = {
    schemaVersion: truthDocument.schemaVersion,
    caseClassification: {
      caseType: truth.caseType,
      confidenceBand: "high",
      reasonCode: "visible_anatomy",
      evidence: evidence(physicalEvidenceId)
    },
    sourceClassifications: truth.sources.map((source) => ({
      ...source,
      role: "working",
      confidenceBand: "high",
      reasonCode: source.sourceType === "rx_document" ? "visible_text" : "visible_anatomy",
      regions: [region]
    })),
    fieldSuggestions: Object.entries(truth.fields).map(([fieldKey, valueCode]) => ({
      fieldKey,
      valueCode,
      confidenceBand: "high",
      reasonCode: "visible_text",
      evidence: evidence()
    })),
    requirements: truth.requiredRequirements.map((requirementKey) => {
      const critical = truth.criticalFindings.find(
        (finding) => finding.kind === "requirement" && finding.key === requirementKey
      );
      return {
        requirementKey,
        presence: critical?.acceptedStates[0] ?? "appears_present",
        confidenceBand: "high",
        reasonCode: critical ? "required_evidence_absent" : "visible_geometry",
        evidence: evidence()
      };
    }),
    qualityFindings: truth.criticalFindings
      .filter((finding) => finding.kind === "quality")
      .map((finding) => ({
        qualityCode: finding.key,
        state: finding.acceptedStates[0],
        confidenceBand: "high",
        reasonCode: "quality_defect_visible",
        evidence: evidence(physicalEvidenceId)
      })),
    crossChecks: [
      { key: "case_type_match", state: "consistent", critical: false },
      ...truth.criticalFindings
        .filter((finding) => finding.kind === "consistency" && finding.key !== "case_type_match")
        .map((finding) => ({ key: finding.key, state: finding.acceptedStates[0], critical: true }))
    ].map((finding) => ({
      checkKey: finding.key,
      status: finding.state,
      confidenceBand: "high",
      reasonCode: finding.critical ? "sources_conflict" : "sources_consistent",
      evidence: crossCheckEvidence(finding.key)
    }))
  };
  return mutate(result);
}

function passingReview({ payload }) {
  return Promise.resolve({ model: "synthetic-provider-test-model", result: providerResult(payload) });
}

test("evaluation structure rejects a field value from the wrong bounded field", async () => {
  let observedPayload;
  await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    fixtureIds: ["synthetic-evidence-case-01-v2"],
    reviewFn: async ({ payload }) => {
      observedPayload ??= payload;
      return { model: "synthetic-provider-test-model", result: providerResult(payload) };
    }
  });
  const result = providerResult(observedPayload);
  result.fieldSuggestions.find((field) => field.fieldKey === "shade").valueCode = "upper";
  const score = scoreDentalEvidenceRun(remappedTruth(observedPayload), {
    ...result,
    fixtureId: observedPayload.fixtureId,
    review: { status: "requires_human_review" },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  });
  assert.equal(score.structured, false);
});

test("evaluation requires the exact blinded requirement set for the inferred case family", async () => {
  let observedPayload;
  await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    fixtureIds: ["synthetic-evidence-case-01-v2"],
    reviewFn: async ({ payload }) => {
      observedPayload ??= payload;
      return { model: "synthetic-provider-test-model", result: providerResult(payload) };
    }
  });
  const truth = remappedTruth(observedPayload);
  const complete = providerResult(observedPayload);
  const omitted = { ...complete, requirements: complete.requirements.slice(1) };
  const extra = {
    ...complete,
    requirements: [...complete.requirements, {
      requirementKey: "unsupported_requirement",
      presence: "appears_present",
      confidenceBand: "high",
      reasonCode: "visible_geometry",
      evidence: [{ evidenceId: complete.sourceClassifications[0].evidenceId, region }]
    }]
  };
  const malformed = { ...complete, requirements: [...complete.requirements, null] };
  const candidate = (result) => ({
    ...result,
    fixtureId: observedPayload.fixtureId,
    review: { status: "requires_human_review" },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  });

  const completeScore = scoreDentalEvidenceRun(truth, candidate(complete));
  const omittedScore = scoreDentalEvidenceRun(truth, candidate(omitted));
  const extraScore = scoreDentalEvidenceRun(truth, candidate(extra));
  const malformedScore = scoreDentalEvidenceRun(truth, candidate(malformed));

  assert.equal(completeScore.requirementsComplete, true);
  assert.equal(completeScore.structured, true);
  assert.equal(omittedScore.requirementsComplete, false);
  assert.equal(omittedScore.structured, false);
  assert.equal(extraScore.requirementsComplete, false);
  assert.equal(extraScore.structured, false);
  assert.equal(malformedScore.requirementsComplete, false);
  assert.equal(malformedScore.structured, false);
});

test("field accuracy penalizes an unsupported but schema-bounded field", async () => {
  const report = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    fixtureIds: ["synthetic-evidence-case-01-v2"],
    reviewFn: async ({ payload }) => {
      const result = providerResult(payload);
      result.fieldSuggestions.push({
        fieldKey: "retention_mode",
        valueCode: "screw_retained",
        confidenceBand: "high",
        reasonCode: "visible_text",
        evidence: [{ evidenceId: result.sourceClassifications[0].evidenceId, region }]
      });
      return { model: "synthetic-provider-test-model", result };
    }
  });
  assert.equal(report.passed, false);
  assert.equal(report.fieldAccuracy, 5 / 6);
  assert.equal(report.fixtures[0].fieldAccuracy, 5 / 6);
  assert.equal(report.runs.every((run) => run.structured), true);
  assert.equal(report.runs.every((run) => run.fieldsCorrect === 5 && run.fieldsTotal === 6), true);
});

test("provider evaluation preflight requires acknowledgement and direct or fixed proxy credentials", () => {
  assert.deepEqual(validateProviderEvaluationEnvironment({}), {
    ok: false,
    outcomeCode: "synthetic_fixture_ack_required"
  });
  assert.deepEqual(validateProviderEvaluationEnvironment({
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only"
  }), { ok: false, outcomeCode: "provider_credentials_missing" });
  assert.deepEqual(validateProviderEvaluationEnvironment({
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
    OPENAI_API_KEY: "test-key"
  }), { ok: true, outcomeCode: "ready_direct" });
  for (const openAIBaseUrl of [
    "https://example.com/v1",
    "http://localhost:8787/v1",
    "https://api.openai.com/v1?mode=test",
    "https://user:pass@api.openai.com/v1"
  ]) {
    assert.deepEqual(validateProviderEvaluationEnvironment({
      CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: openAIBaseUrl
    }), { ok: false, outcomeCode: "provider_base_url_invalid" });
  }
  assert.deepEqual(validateProviderEvaluationEnvironment({
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
    CASEPROOF_PROVIDER_EVALUATION_PROXY_URL:
      "https://clinic-case-manager-ai-proxy.onrender.com/v1/caseproof/provider-evaluation"
  }), { ok: false, outcomeCode: "github_oidc_context_missing" });
  assert.deepEqual(validateProviderEvaluationEnvironment({
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
    CASEPROOF_PROVIDER_EVALUATION_PROXY_URL: "https://example.com/v1/caseproof/provider-evaluation"
  }), { ok: false, outcomeCode: "provider_proxy_url_invalid" });
  assert.deepEqual(validateProviderEvaluationEnvironment({
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
    CASEPROOF_PROVIDER_EVALUATION_PROXY_URL:
      "https://clinic-case-manager-ai-proxy.onrender.com/v1/caseproof/provider-evaluation",
    OPENAI_API_KEY: "must-not-select-direct-in-github",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_SHA: "a".repeat(40),
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://pipelines.actions.githubusercontent.com/oidc?x=1",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "short-lived-request-token"
  }), { ok: true, outcomeCode: "ready_proxy" });
});

test("pins the deployed provider-evaluation gate off in the Render manifest", async () => {
  const manifest = await readFile(new URL("../../render.yaml", import.meta.url), "utf8");
  assert.match(manifest, /- key: CASEPROOF_PROVIDER_EVALUATION_ENABLED\r?\n\s+value: "false"/u);
  assert.match(
    manifest,
    /- key: CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS\r?\n\s+value: "90000"/u
  );
  const exampleEnvironment = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(exampleEnvironment, /^CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS=90000$/mu);
});

test("defaults synthetic dental-evidence reviews to the bounded 90-second deadline", () => {
  const previous = process.env.CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS;
  delete process.env.CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS;
  try {
    assert.equal(getConfig().caseProofSyntheticVisionRequestDeadlineMs, 90_000);
  } finally {
    if (previous === undefined) {
      delete process.env.CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS;
    } else {
      process.env.CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS = previous;
    }
  }
});

test("manual provider workflow bounds the paid gate to twelve attempts", async () => {
  const workflow = await readFile(join(
    providerEvaluationPaths.assetDirectory,
    "..", "..", "..", ".github", "workflows", "caseproof-provider-evaluation.yml"
  ), "utf8");
  assert.match(workflow, /MAX_RETRIES:\s*"0"/u);
  assert.match(workflow, /OPENAI_MODEL_FALLBACKS:\s*""/u);
  assert.match(workflow, /OPENAI_REASONING_EFFORT:\s*""/u);
  assert.match(workflow, /runs-on: ubuntu-latest\r?\n\s+timeout-minutes: 45/u);
  assert.match(workflow, /Run the twelve-call synthetic provider evaluation\r?\n\s+timeout-minutes: 25/u);
  assert.equal(
    providerEvaluationTiming.maxReviewCount * providerEvaluationTiming.maxReviewDeadlineMs <=
      providerEvaluationTiming.serverDeadlineMs,
    true
  );
  assert.equal(
    providerEvaluationTiming.serverDeadlineMs < providerEvaluationTiming.clientTotalTimeoutMs,
    true
  );
  assert.equal(
    providerEvaluationTiming.clientTotalTimeoutMs < providerEvaluationTiming.receiptRetentionSeconds * 1000,
    true
  );
  assert.equal(
    providerEvaluationTiming.clientTotalTimeoutMs < providerEvaluationTiming.workflowStepTimeoutMinutes * 60 * 1000,
    true
  );
  assert.equal(
    5 + 5 + 5 + providerEvaluationTiming.workflowStepTimeoutMinutes <=
      providerEvaluationTiming.workflowJobTimeoutMinutes,
    true
  );
});

test("synthetic Rx fixtures do not print the case-family answer", async () => {
  const generator = await readFile(join(
    providerEvaluationPaths.assetDirectory,
    "..", "..", "..", "web", "scripts", "generate-caseproof-synthetic-rx-assets.mjs"
  ), "utf8");
  assert.doesNotMatch(generator, /\["CASE TYPE"/u);
  assert.doesNotMatch(generator, /Single crown|Removable partial denture|Implant crown|Complete dentures/u);
});

test("runs three blinded orders for all four fixtures and emits aggregate-only receipts", async () => {
  const report = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    reviewFn: passingReview,
    orderFn: (items) => [...items].reverse(),
    now: (() => {
      let value = 0;
      return () => (value += 12_000);
    })()
  });
  assert.equal(report.passed, true, JSON.stringify(report, null, 2));
  assert.equal(report.runCount, 12);
  assert.equal(report.reportVersion, "caseproof.syntheticDentalEvidenceProviderEvaluation.v5");
  assert.equal(report.fixtures.length, 4);
  assert.equal(report.sourceAccuracy, 1);
  assert.equal(report.fieldAccuracy, 1);
  assert.equal(report.requirementCoverage, 1);
  assert.equal(report.fixtures.every((fixture) => fixture.requirementsCompleteRuns === 3), true);
  assert.equal(report.runs.every((run) => run.requirementsComplete), true);
  assert.equal(report.rawProviderOutputRetained, false);
  assert.equal(report.imageBytesRetained, false);
  assert.equal(report.runs.every((run) => run.failureCode === "none"), true);
  assert.equal(report.runs.every((run) => run.observedCaseType !== "unavailable"), true);
  const serialized = JSON.stringify(report);
  assert.doesNotMatch(serialized, /imageBase64|provider response|synthetic-provider-test-key/i);
});

test("fails the aggregate gate when the observed provider model is mixed or differs from the request", async () => {
  let callCount = 0;
  const report = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    reviewFn: async ({ payload }) => {
      callCount += 1;
      return {
        model: callCount === 12 ? "synthetic-provider-other-model" : "synthetic-provider-test-model",
        result: providerResult(payload)
      };
    },
    orderFn: (items) => [...items].reverse()
  });
  assert.equal(report.fixtures.every((fixture) => fixture.passed), true);
  assert.deepEqual(report.observedModels, [
    "synthetic-provider-test-model",
    "synthetic-provider-other-model"
  ]);
  assert.equal(report.passed, false);
});

test("rejects direct evaluation through a noncanonical provider base URL", async () => {
  await assert.rejects(
    runCaseProofProviderEvaluation({
      acknowledgement: "synthetic_fixture_only",
      config: { ...config(), openAIBaseUrl: "https://example.com/v1" },
      reviewFn: () => assert.fail("provider request must not start")
    }),
    /canonical OpenAI API base URL/i
  );
});

test("retrieves one fixed aggregate-only provider report using a short-lived GitHub OIDC token", async () => {
  const providerReport = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    reviewFn: passingReview,
    orderFn: (items) => [...items].reverse()
  });
  const env = {
    CASEPROOF_PROVIDER_EVALUATION_ACK: "synthetic_fixture_only",
    CASEPROOF_PROVIDER_EVALUATION_PROXY_URL:
      "https://clinic-case-manager-ai-proxy.onrender.com/v1/caseproof/provider-evaluation",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_SHA: "a".repeat(40),
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://pipelines.actions.githubusercontent.com/oidc?x=1",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "github-request-token"
  };
  let calls = 0;
  let providerCalls = 0;
  const report = await runCaseProofProviderEvaluationViaProxy({
    env,
    fetchFn: async (url, options) => {
      calls += 1;
      if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
        assert.match(String(url), /audience=caseproof-provider-evaluation/u);
        assert.equal(options.headers.Authorization, "Bearer github-request-token");
        return new Response(JSON.stringify({ value: "signed-oidc-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
    providerRequestFn: async (url, token, { method }) => {
      calls += 1;
      providerCalls += 1;
      assert.equal(url, env.CASEPROOF_PROVIDER_EVALUATION_PROXY_URL);
      assert.equal(token, "signed-oidc-token");
      if (providerCalls === 1) {
        assert.equal(method, "POST");
        return { statusCode: 202, body: { status: "running", pollAfterMs: 10_000 } };
      }
      assert.equal(method, "GET");
      return { statusCode: 200, body: providerReport };
    },
    sleepFn: async (milliseconds) => assert.equal(milliseconds, 10_000)
  });
  assert.equal(calls, 4);
  assert.equal(report.passed, true, JSON.stringify(report, null, 2));
  assert.equal(report.runCount, 12);
  assert.doesNotMatch(JSON.stringify(report), /github-request-token|signed-oidc-token/u);

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
          ...providerReport,
          fixtures: providerReport.fixtures.map((fixture, index) =>
            index === 0 ? { ...fixture, sourceAccuracy: 0, passed: true } : fixture)
        } })
    }),
    /invalid aggregate report/i
  );

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
        ...providerReport,
        requestedModel: "synthetic-provider-other-model"
      } })
    }),
    /inconsistent aggregate report/i
  );

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
          ...providerReport,
          runs: providerReport.runs.map((run) =>
            run.fixtureId === "synthetic-evidence-case-03-v2" && run.runNumber === 1 ? {
              ...run,
              unexpectedFieldCount: 1,
              fieldsTotal: 7
            } : run
          )
        } })
    }),
    /invalid aggregate report/i
  );

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
        ...providerReport,
        runs: providerReport.runs.map((run, index) => index === 0 ? {
          ...run,
          outcomeCode: "provider_review_failed",
          failureCode: "provider_timeout",
          observedCaseType: "unavailable"
        } : run)
      } })
    }),
    /invalid aggregate report/i
  );

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
          ...providerReport,
          runs: providerReport.runs.map((run, index) => index === 0 ? {
            ...run,
            sourceCorrect: 1,
            sourceTotal: 1,
            fieldsCorrect: 1,
            fieldsTotal: 1
          } : run)
        } })
    }),
    /invalid aggregate report/i
  );

  await assert.rejects(
    runCaseProofProviderEvaluationViaProxy({
      env,
      fetchFn: async (url) => {
        if (String(url).startsWith("https://pipelines.actions.githubusercontent.com/")) {
          return new Response(JSON.stringify({ value: "signed-oidc-token" }), { status: 200 });
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
      providerRequestFn: async () => ({ statusCode: 200, body: {
          ...providerReport,
          runs: providerReport.runs.map((run, index) => index < 2 ? {
            ...run,
            criticalDetected: run.criticalDetected - 1,
            criticalFindingDetections: run.criticalFindingDetections.map((detected, findingIndex) =>
              findingIndex === 0 ? false : detected
            )
          } : run)
        } })
    }),
    /invalid aggregate report/i
  );
});

test("fails the release gate for wrong provider behavior", async () => {
  const report = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    orderFn: (items) => items,
    reviewFn: async ({ payload }) => ({
      model: "synthetic-provider-test-model",
      result: providerResult(payload, (result) => ({
        ...result,
        caseClassification: { ...result.caseClassification, caseType: "single_crown" }
      }))
    })
  });
  assert.equal(report.passed, false);
  assert.equal(report.fixtures.find((fixture) => fixture.fixtureId === "synthetic-evidence-case-02-v2")?.passed, false);
});

test("records provider failures without retaining error details", async () => {
  const report = await runCaseProofProviderEvaluation({
    acknowledgement: "synthetic_fixture_only",
    config: config(),
    orderFn: (items) => items,
    reviewFn: async () => {
      const error = new Error("secret provider body must never be retained");
      error.syntheticVisionFailureCode = "provider_timeout";
      throw error;
    }
  });
  assert.equal(report.passed, false);
  assert.equal(report.runs.every((run) => run.outcomeCode === "provider_review_failed"), true);
  assert.equal(report.runs.every((run) => run.failureCode === "provider_timeout"), true);
  assert.equal(report.runs.every((run) => run.observedCaseType === "unavailable"), true);
  assert.doesNotMatch(JSON.stringify(report), /secret provider body/i);
});

test("verifies fixture bytes before calling the provider", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "caseproof-provider-evaluation-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(providerEvaluationPaths.assetDirectory, directory, { recursive: true });
  const alteredPath = join(directory, "fixture-01-source-01-v2.png");
  const altered = await readFile(alteredPath);
  altered[altered.length - 1] ^= 0xff;
  await writeFile(alteredPath, altered);
  let providerCalls = 0;
  await assert.rejects(
    runCaseProofProviderEvaluation({
      acknowledgement: "synthetic_fixture_only",
      config: config(),
      assetDirectory: directory,
      reviewFn: async () => {
        providerCalls += 1;
        return { model: "unreachable", result: {} };
      }
    }),
    /hash verification failed/i
  );
  assert.equal(providerCalls, 0);
});
