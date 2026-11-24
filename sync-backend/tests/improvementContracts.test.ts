import { describe, expect, it } from "vitest";
import {
  improvementEventBatchSchema,
  improvementEventBatchSchemaVersion,
  improvementEventInputSchema,
  improvementEventSchemaVersion,
  improvementReleaseInputSchema,
  improvementSafetySignalSchema,
  maxClientTimestampLength
} from "../src/platform/improvementContracts";
import { deriveImprovementContributorHash } from "../src/platform/improvementStore";
import { offsetDatetimeStringSchema } from "../src/validation/offsetDatetime";
import { zod3AcceptedOffsetDatetimes, zod3RejectedOffsetDatetimes } from "./helpers/zod3OffsetDatetimeCases";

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

  it("applies one PostgreSQL-representability and length bound to every client timestamp field", () => {
    const signal = {
      schemaVersion: "ccm.improvementSafetySignal.v1",
      signalId: "60000000-0000-4000-8000-000000000006",
      occurredAt: "2026-01-01T00:00:00Z",
      configurationVersion: "bounded.v1",
      signalType: "data_ambiguity_detected",
      evaluatorVersion: "evaluator.v1"
    };
    const release = {
      schemaVersion: "1.0.0",
      releaseId: "90000000-0000-4000-8000-000000000009",
      candidateId: "50000000-0000-4000-8000-000000000005",
      stage: "synthetic",
      expectedCandidateRevision: 1,
      expiresAt: "2026-09-20T00:00:00Z"
    };
    const atLimit = `2000-01-01T00:00:00.${"0".repeat(maxClientTimestampLength - 21)}Z`;
    expect(atLimit).toHaveLength(maxClientTimestampLength);
    const cases: Array<[string, (value: string) => boolean]> = [
      ["event occurredAt", (value) => improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: value }).success],
      ["safety signal occurredAt", (value) => improvementSafetySignalSchema.safeParse({ ...signal, occurredAt: value }).success],
      ["release expiresAt", (value) => improvementReleaseInputSchema.safeParse({ ...release, expiresAt: value }).success]
    ];
    for (const [label, accepts] of cases) {
      expect(accepts("2026-01-01T00:00:00Z"), label).toBe(true);
      expect(accepts(atLimit), label).toBe(true);
      expect(accepts(`${atLimit.slice(0, -1)}0Z`), label).toBe(false);
      expect(accepts(`2000-01-01T00:00:00.${"0".repeat(200)}Z`), label).toBe(false);
      expect(accepts("0000-01-01T00:00:00Z"), label).toBe(false);
      expect(accepts("2026-01-01T00:00:00+16:00"), label).toBe(false);
    }
  });

  // Valid on both Zod 3.25.x (release branch from bd83734 pins 3.25.76) and Zod 4 (main): the
  // oversized literal stops at the length schema, so the only issue is too_big on either major.
  it("stops at the length bound: an oversized timestamp reports only too_big (no datetime or refinement check runs)", () => {
    const oversizedInvalid = "x".repeat(maxClientTimestampLength + 1);
    const oversizedWellFormed = `2000-01-01T00:00:00.${"0".repeat(200)}Z`;
    const issueCodes = (result: { success: boolean; error?: { issues: Array<{ code: string; path: PropertyKey[] }> } }, field: string) =>
      result.error?.issues.filter((issue) => issue.path.at(-1) === field).map((issue) => issue.code);
    for (const value of [oversizedInvalid, oversizedWellFormed]) {
      expect(issueCodes(improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: value }), "occurredAt")).toEqual([
        "too_big"
      ]);
      expect(
        issueCodes(
          improvementReleaseInputSchema.safeParse({
            schemaVersion: "1.0.0",
            releaseId: "90000000-0000-4000-8000-000000000009",
            candidateId: "50000000-0000-4000-8000-000000000005",
            stage: "synthetic",
            expectedCandidateRevision: 1,
            expiresAt: value
          }),
          "expiresAt"
        )
      ).toEqual(["too_big"]);
    }
    // A short invalid literal still reaches the datetime check: exactly one issue, the datetime
    // format failure (invalid_format from the shared Zod 3.25.76-equivalent regex), never too_big.
    const shortInvalid = issueCodes(improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: "2026-01-01Tbad" }), "occurredAt");
    expect(shortInvalid).toEqual(["invalid_format"]);
    // A short, well-formed but unstorable literal reaches the refinement ("custom" on both majors).
    expect(issueCodes(improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: "0000-01-01T00:00:00Z" }), "occurredAt")).toEqual([
      "custom"
    ]);
  });

  // The zod 3.25.76 -> 4 upgrade must not change which timestamps are accepted: Zod 4's own
  // datetime({ offset: true }) rejects the no-seconds and colonless-offset forms Zod 3 accepted.
  it.each(zod3AcceptedOffsetDatetimes)("accepts the Zod 3.25.76 datetime form: %s", (_label, value) => {
    expect(offsetDatetimeStringSchema.safeParse(value).success).toBe(true);
    expect(improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: value }).success).toBe(true);
  });

  it.each(zod3RejectedOffsetDatetimes)("rejects, with exactly one invalid_format issue, the form Zod 3.25.76 rejected: %s", (_label, value) => {
    expect(offsetDatetimeStringSchema.safeParse(value).success).toBe(false);
    const result = improvementEventInputSchema.safeParse({ ...validEvent(), occurredAt: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues.filter((issue) => issue.path.at(-1) === "occurredAt").map((issue) => issue.code)).toEqual([
      "invalid_format"
    ]);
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
