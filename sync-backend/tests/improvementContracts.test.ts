import { describe, expect, it } from "vitest";
import {
  improvementEventBatchSchema,
  improvementEventBatchSchemaVersion,
  improvementEventInputSchema,
  improvementEventSchemaVersion
} from "../src/platform/improvementContracts";
import { deriveImprovementContributorHash } from "../src/platform/improvementStore";

function validEvent() {
  return {
    schemaVersion: improvementEventSchemaVersion,
    eventId: "10000000-0000-4000-8000-000000000001",
    workflowRunId: "20000000-0000-4000-8000-000000000002",
    occurredAt: new Date().toISOString(),
    appSurface: "iphone",
    workflow: "case_import",
    stage: "ai_review",
    eventType: "ai_succeeded",
    appVersion: "2.4.0",
    buildVersion: "20400",
    configurationVersion: "bounded.v1",
    fieldKey: "requested_return_date",
    disposition: "unclear",
    confidenceBand: "low",
    outcomeCode: "human_override",
    errorCode: "none",
    count: 1,
    durationBucket: "5s_to_15s",
    promptVersion: "caseproof.prompt.v1",
    parserVersion: "parser.v2",
    modelLabel: "gpt-vision-safe.v1",
    evaluatorVersion: "caseproof.eval.v1"
  } as const;
}

describe("bounded improvement public contracts", () => {
  it("locks the public event envelope to the coordinated iOS field names", () => {
    expect(Object.keys(improvementEventInputSchema.shape).sort()).toEqual([
      "appSurface",
      "appVersion",
      "buildVersion",
      "confidenceBand",
      "configurationVersion",
      "count",
      "disposition",
      "durationBucket",
      "errorCode",
      "evaluatorVersion",
      "eventId",
      "eventType",
      "fieldKey",
      "modelLabel",
      "occurredAt",
      "outcomeCode",
      "parserVersion",
      "promptVersion",
      "schemaVersion",
      "stage",
      "workflow",
      "workflowRunId"
    ]);
    expect(Object.keys(improvementEventBatchSchema.shape).sort()).toEqual(["events", "schemaVersion"]);
  });

  it("accepts the exact PHI-free iOS-aligned event and batch schemas", () => {
    const parsed = improvementEventBatchSchema.parse({
      schemaVersion: improvementEventBatchSchemaVersion,
      events: [validEvent()]
    });

    expect(parsed.events[0]).toMatchObject({
      schemaVersion: "ccm.improvementEvent.v1",
      buildVersion: "20400",
      configurationVersion: "bounded.v1",
      modelLabel: "gpt-vision-safe.v1"
    });
    expect(Object.keys(parsed.events[0])).not.toContain("roleClass");
    expect(Object.keys(parsed.events[0])).not.toContain("accountId");
    expect(Object.keys(parsed.events[0])).not.toContain("contributorHash");
  });

  it.each([
    ["generic event schema", { ...validEvent(), schemaVersion: "1.0.0" }],
    ["client account", { ...validEvent(), accountId: "30000000-0000-4000-8000-000000000003" }],
    ["client role", { ...validEvent(), roleClass: "admin" }],
    ["client contributor", { ...validEvent(), contributorHash: "a".repeat(64) }],
    ["free text", { ...validEvent(), notes: "patient is Jane Doe" }],
    ["raw output", { ...validEvent(), rawOutput: { answer: "anything" } }],
    ["PHI-shaped field", { ...validEvent(), patientName: "Jane Doe" }],
    ["malformed version", { ...validEvent(), modelLabel: "model label with spaces" }],
    ["unrecognized enum", { ...validEvent(), eventType: "arbitrary_event" }]
  ])("rejects %s", (_label, event) => {
    expect(
      improvementEventBatchSchema.safeParse({
        schemaVersion: improvementEventBatchSchemaVersion,
        events: [event]
      }).success
    ).toBe(false);
  });

  it("rejects a generic or mismatched batch schema", () => {
    expect(
      improvementEventBatchSchema.safeParse({ schemaVersion: "1.0.0", events: [validEvent()] }).success
    ).toBe(false);
    expect(
      improvementEventBatchSchema.safeParse({
        schemaVersion: improvementEventSchemaVersion,
        events: [validEvent()]
      }).success
    ).toBe(false);
  });

  it("rejects free-text-shaped values disguised as version metadata", () => {
    expect(
      improvementEventInputSchema.safeParse({
        ...validEvent(),
        configurationVersion: "Jane_Doe"
      }).success
    ).toBe(false);
    expect(
      improvementEventInputSchema.safeParse({
        ...validEvent(),
        modelLabel: "patient-name"
      }).success
    ).toBe(false);
  });

  it.each([
    "configuration_safety_failed",
    "data_ambiguity_detected",
    "correction_regression_detected",
    "rework_regression_detected",
    "error_regression_detected",
    "abandonment_regression_detected"
  ])("rejects internal safety signal %s from the public event envelope", (eventType) => {
    expect(
      improvementEventBatchSchema.safeParse({
        schemaVersion: improvementEventBatchSchemaVersion,
        events: [{ ...validEvent(), eventType }]
      }).success
    ).toBe(false);
  });

  it("derives a stable pseudonymous contributor hash without exposing the actor", () => {
    const secret = "synthetic-improvement-hash-secret-for-tests";
    const hash = deriveImprovementContributorHash(secret, "account-one", "user@example.test");
    expect(hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(hash).not.toContain("account-one");
    expect(hash).not.toContain("user@example.test");
    expect(deriveImprovementContributorHash(secret, "account-one", "user@example.test")).toBe(hash);
    expect(deriveImprovementContributorHash(secret, "account-two", "user@example.test")).not.toBe(hash);
    expect(() => deriveImprovementContributorHash("too-short", "account-one", "actor")).toThrow();
  });

  it("enforces candidate change-kind and risk-class boundaries", async () => {
    const { improvementCandidateInputSchema, improvementSchemaVersion } = await import(
      "../src/platform/improvementContracts"
    );
    const base = {
      schemaVersion: improvementSchemaVersion,
      candidateId: "50000000-0000-4000-8000-000000000005",
      evaluationReceiptId: "51000000-0000-4000-8000-000000000005",
      observedProblemCode: "low_completion",
      hypothesisCode: "simplify_layout",
      changeKind: "runtime_configuration",
      targetMetric: "completion_rate",
      riskClass: "nonclinical_runtime",
      baselineConfigVersion: "builtin.v1",
      candidateConfigVersion: "candidate.v1",
      rollbackConfigVersion: "builtin.v1",
      proposedConfig: {
        layoutDensity: "compact",
        defaultTab: "cases",
        defaultSort: "updated_desc",
        optionalShortcuts: ["new_case"],
        workflowPresentation: "guided"
      },
      baselineMetricBasisPoints: 8000,
      candidateMetricBasisPoints: 8500,
      sampleCount: 100,
      hardGateStatus: "passed",
      dataQualityStatus: "clear",
      correctionRegressionStatus: "clear",
      reworkRegressionStatus: "clear",
      errorRegressionStatus: "clear",
      abandonmentRegressionStatus: "clear",
      expiresAt: "2026-09-20T00:00:00.000Z"
    } as const;
    expect(improvementCandidateInputSchema.safeParse(base).success).toBe(true);
    expect(improvementCandidateInputSchema.safeParse({ ...base, riskClass: "human_promotion_required" }).success).toBe(false);
    expect(improvementCandidateInputSchema.safeParse({ ...base, changeKind: "prompt" }).success).toBe(false);
    expect(
      improvementCandidateInputSchema.safeParse({
        ...base,
        changeKind: "prompt",
        riskClass: "human_promotion_required",
        hypothesisCode: "prompt_revision"
      }).success
    ).toBe(true);
  });
});
