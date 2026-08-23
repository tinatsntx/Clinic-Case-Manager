import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
  caseProofHoldoutAcceptanceReceiptSha256,
  loadCaseProofHoldoutCandidateCorpus
} from "./admission.mjs";
import { runCaseProofHoldoutProviderEvaluation } from "./evaluator.mjs";
import { validateCaseProofHoldoutWorkflowContext } from "./workflow-gate.mjs";

const candidate = loadCaseProofHoldoutCandidateCorpus();
const config = {
  openAIApiKey: "synthetic-test-key",
  openAIBaseUrl: "https://api.openai.com/v1",
  openAIModel: "synthetic-test-model",
  openAIModelFallbacks: [],
  openAIReasoningEffort: undefined,
  maxRetries: 0,
  caseProofSyntheticVisionRequestDeadlineMs: 90_000
};
const admissionNow = new Date("2026-08-24T12:00:00.000Z");

function acceptanceReceipt() {
  return {
    receiptVersion: CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
    fixtureSetVersion: candidate.corpus.registry.fixtureSetVersion,
    registrySha256: candidate.registrySha256,
    truthSha256: candidate.truthSha256,
    assetManifestSha256: candidate.assetManifestSha256,
    fixtureIds: candidate.corpus.registry.fixtures.map((fixture) => fixture.fixtureId),
    assetSha256: [...candidate.assetSha256],
    decision: "accepted",
    reviewerGitHubLogin: "tinatsntx",
    reviewedAt: "2026-08-23T12:00:00.000Z",
    expiresAt: "2026-09-20T12:00:00.000Z",
    syntheticOnly: true,
    boundaries: {
      providerEvaluation: "separate_explicit_gate_required",
      production: "closed",
      phi: "excluded",
      clinicalValidation: "not_claimed",
      outsideLabValidation: "not_claimed"
    }
  };
}

function refs(evidenceIds) {
  return evidenceIds.map((evidenceId, index) => ({
    evidenceId,
    region: { x: index * 10, y: index * 10, width: 100, height: 100 }
  }));
}

function truthForPayload(payload) {
  const fixtureIndex = candidate.corpus.registry.fixtures.findIndex(
    (fixture) => fixture.fixtureId === payload.fixtureId
  );
  const fixture = candidate.corpus.registry.fixtures[fixtureIndex];
  const truth = candidate.corpus.truth.fixtures[fixtureIndex];
  return {
    ...truth,
    sources: payload.images.map((image, index) => {
      const originalIndex = fixture.assets.findIndex((asset) => asset.sha256 === image.sha256);
      return {
        ...truth.sources[originalIndex],
        evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`
      };
    })
  };
}

function resultFor(payload) {
  const truth = truthForPayload(payload);
  const allEvidenceIds = truth.sources.map((source) => source.evidenceId);
  const physicalEvidenceId = truth.sources.find((source) =>
    ["impression", "model", "bite_registration", "component_evidence"].includes(source.sourceType)
  )?.evidenceId ?? allEvidenceIds[0];
  const qualityFindings = truth.criticalFindings
    .filter((finding) => finding.kind === "quality")
    .map((finding) => ({
      qualityCode: finding.key,
      state: finding.acceptedStates[0],
      confidenceBand: "high",
      reasonCode: "quality_defect_visible",
      evidence: refs([physicalEvidenceId])
    }));
  const crossChecks = new Map();
  const addCrossCheck = (checkKey, status, evidenceIds = allEvidenceIds.slice(0, 2)) => {
    crossChecks.set(checkKey, {
      checkKey,
      status,
      confidenceBand: "high",
      reasonCode: status === "conflict" ? "sources_conflict" :
        status === "unclear" ? "insufficient_evidence" : "sources_consistent",
      evidence: refs(evidenceIds)
    });
  };
  addCrossCheck(
    truth.caseType === "unknown" ? "case_type_match" :
      ["partial_denture", "complete_denture"].includes(truth.caseType) ? "arch_match" :
        "case_type_match",
    truth.caseType === "unknown" ? "unclear" : "consistent",
    ["partial_denture", "complete_denture"].includes(truth.caseType) ? allEvidenceIds : undefined
  );
  for (const finding of truth.criticalFindings.filter((item) => item.kind === "consistency")) {
    addCrossCheck(finding.key, finding.acceptedStates[0], allEvidenceIds);
  }
  return {
    schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
    caseClassification: {
      caseType: truth.caseType,
      confidenceBand: "high",
      reasonCode: truth.caseType === "unknown" ? "insufficient_evidence" : "visible_geometry",
      evidence: refs([physicalEvidenceId])
    },
    sourceClassifications: truth.sources.map((source) => ({
      evidenceId: source.evidenceId,
      sourceType: source.sourceType,
      arch: source.arch,
      role: source.sourceType === "rx_document" ? "prescription" :
        source.sourceType === "bite_registration" ? "bite" :
          source.sourceType === "component_evidence" ? "component" :
            source.sourceType === "unknown" ? "unknown" : "working",
      confidenceBand: "high",
      reasonCode: source.sourceType === "unknown" ? "insufficient_evidence" : "visible_geometry",
      regions: [{ x: 0, y: 0, width: 100, height: 100 }]
    })),
    fieldSuggestions: Object.entries(truth.fields).map(([fieldKey, valueCode]) => ({
      fieldKey,
      valueCode,
      confidenceBand: "high",
      reasonCode: "visible_text",
      evidence: refs([allEvidenceIds[0]])
    })),
    requirements: truth.requiredRequirements.map((requirementKey) => {
      const critical = truth.criticalFindings.find(
        (finding) => finding.kind === "requirement" && finding.key === requirementKey
      );
      return {
        requirementKey,
        presence: critical?.acceptedStates[0] ??
          (truth.caseType === "unknown" ? "appears_missing" : "appears_present"),
        confidenceBand: "high",
        reasonCode: critical || truth.caseType === "unknown"
          ? "required_evidence_absent"
          : "visible_geometry",
        evidence: refs([allEvidenceIds[0]])
      };
    }),
    qualityFindings,
    crossChecks: [...crossChecks.values()]
  };
}

test("fails before any provider call when Tina acceptance is absent or mismatched", async () => {
  let calls = 0;
  const reviewFn = async () => {
    calls += 1;
    throw new Error("must not run");
  };
  const receipt = acceptanceReceipt();
  await assert.rejects(() => runCaseProofHoldoutProviderEvaluation({
    receipt,
    expectedReceiptSha256: "a".repeat(64),
    acknowledgement: "synthetic_holdout_only",
    config,
    reviewFn,
    admissionNow
  }), /protected value/u);
  assert.equal(calls, 0);
});

test("runs the fixed 16 by 3 plan and emits only bounded aggregate receipts", async () => {
  const receipt = acceptanceReceipt();
  const expectedReceiptSha256 = caseProofHoldoutAcceptanceReceiptSha256(receipt);
  let calls = 0;
  const observedFirstHashes = [];
  const report = await runCaseProofHoldoutProviderEvaluation({
    receipt,
    expectedReceiptSha256,
    acknowledgement: "synthetic_holdout_only",
    config,
    admissionNow,
    orderFn: (items) => [...items.slice(1), items[0]],
    now: (() => {
      let value = 0;
      return () => {
        value += 1_000;
        return value;
      };
    })(),
    reviewFn: async ({ payload, config: runConfig }) => {
      calls += 1;
      assert.equal(runConfig.maxRetries, 0);
      assert.deepEqual(runConfig.openAIModelFallbacks, []);
      assert.equal(runConfig.openAIReasoningEffort, undefined);
      observedFirstHashes.push(payload.images[0].sha256);
      return { model: config.openAIModel, result: resultFor(payload) };
    }
  });
  assert.equal(calls, 48);
  assert.equal(report.runCount, 48);
  assert.equal(report.fixtures.length, 16);
  assert.equal(report.runs.length, 48);
  assert.equal(report.passed, true);
  assert.equal(report.sourceAccuracy, 1);
  assert.equal(report.fieldAccuracy, 1);
  assert.equal(report.rawProviderOutputRetained, false);
  assert.equal(report.imageBytesRetained, false);
  assert.equal(observedFirstHashes[0], candidate.corpus.registry.fixtures[0].assets[1].sha256);
  const serialized = JSON.stringify(report);
  assert.doesNotMatch(serialized, /"imageBase64"|data:image|visible_text|quality_defect_visible/u);
});

test("holds the release closed on one malformed provider run", async () => {
  const receipt = acceptanceReceipt();
  const expectedReceiptSha256 = caseProofHoldoutAcceptanceReceiptSha256(receipt);
  let calls = 0;
  const report = await runCaseProofHoldoutProviderEvaluation({
    receipt,
    expectedReceiptSha256,
    acknowledgement: "synthetic_holdout_only",
    config,
    admissionNow,
    orderFn: (items) => [...items.slice(1), items[0]],
    reviewFn: async ({ payload }) => {
      calls += 1;
      if (calls === 1) return { model: config.openAIModel, result: {} };
      return { model: config.openAIModel, result: resultFor(payload) };
    }
  });
  assert.equal(report.passed, false);
  assert.equal(report.fixtures[0].passed, false);
  assert.equal(report.runs[0].structured, false);
});

test("keeps provider evaluation manual, main-only, protected, and artifact-free", () => {
  const workflow = readFileSync(
    new URL("../../.github/workflows/caseproof-holdout-provider-evaluation.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /workflow_dispatch:/u);
  assert.doesNotMatch(workflow, /\n\s+(?:push|pull_request|schedule):/u);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/u);
  assert.match(workflow, /github\.actor == 'tinatsntx'/u);
  assert.match(workflow, /github\.run_attempt == 1/u);
  assert.match(workflow, /environment: caseproof-holdout-provider-evaluation/u);
  assert.match(workflow, /CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256/u);
  assert.match(workflow, /CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64/u);
  assert.match(workflow, /workflow-receipt\.mjs/u);
  assert.match(workflow, /workflow-receipt\.mjs --cleanup/u);
  assert.match(workflow, /if: always\(\)/u);
  assert.match(workflow, /git rev-parse HEAD/u);
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/u);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/u);
  assert.match(workflow, /refs\/tags\/caseproof-holdout-evaluation/u);
  assert.match(workflow, /gh api --method POST/u);
  assert.doesNotMatch(workflow, /upload-artifact|pull_request_target/u);
  const evaluatorEntry = readFileSync(
    new URL("./evaluate-provider.mjs", import.meta.url),
    "utf8"
  );
  assert.match(evaluatorEntry, /validateCaseProofHoldoutWorkflowContext\(\)/u);
  assert.match(evaluatorEntry, /caseProofHoldoutWorkflowReceiptPath\(\)/u);
});

test("authorizes only Tina's first-attempt manual main workflow context", () => {
  const env = {
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_ACTOR: "tinatsntx",
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "12345",
    GITHUB_RUN_ATTEMPT: "1",
    CASEPROOF_HOLDOUT_EVALUATION_ACK: "synthetic_holdout_only"
  };
  assert.equal(validateCaseProofHoldoutWorkflowContext(env).actor, "tinatsntx");
  assert.throws(() => validateCaseProofHoldoutWorkflowContext({
    ...env, GITHUB_ACTOR: "another-user"
  }), /not authorized/u);
  assert.throws(() => validateCaseProofHoldoutWorkflowContext({
    ...env, GITHUB_RUN_ATTEMPT: "2"
  }), /not authorized/u);
});
