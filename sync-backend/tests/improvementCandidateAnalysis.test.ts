import { describe, expect, it } from "vitest";
import {
  analyzeImprovementOpportunity,
  calculateImprovementMetrics,
  evaluateImprovementComparison,
  improvementAggregateInputSchema,
  improvementAggregateSchemaVersion,
  improvementCandidateAnalysisSchemaVersion,
  improvementComparisonSchemaVersion,
  materialImprovementBasisPoints,
  minimumCompletedWorkflows
} from "../src/platform/improvementCandidateAnalysis";

function aggregate(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: improvementAggregateSchemaVersion,
    configurationVersion: "builtin.v1",
    startedWorkflows: 200,
    completedWorkflows: 160,
    abandonedWorkflows: 10,
    correctedWorkflows: 16,
    reworkedWorkflows: 8,
    totalOperations: 1_000,
    successfulOperations: 990,
    failedOperations: 10,
    ...overrides
  };
}

function comparison(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: improvementComparisonSchemaVersion,
    targetMetric: "completion_rate",
    baseline: aggregate({ completedWorkflows: 160 }),
    candidate: aggregate({ completedWorkflows: 184, abandonedWorkflows: 6 }),
    hardGateStatus: "passed",
    dataQualityStatus: "clear",
    correctionRegressionStatus: "clear",
    reworkRegressionStatus: "clear",
    errorRegressionStatus: "clear",
    abandonmentRegressionStatus: "clear",
    ...overrides
  };
}

describe("improvement candidate analysis", () => {
  it("computes safe basis-point metrics from aggregate counts", () => {
    expect(calculateImprovementMetrics(aggregate())).toEqual({
      completionRateBasisPoints: 8_000,
      correctionRateBasisPoints: 1_000,
      reworkRateBasisPoints: 500,
      abandonmentRateBasisPoints: 500,
      reliabilityBasisPoints: 9_900
    });
  });

  it("selects exactly one highest-priority bounded problem and runtime proposal", () => {
    const decision = analyzeImprovementOpportunity(
      aggregate({
        completedWorkflows: 160,
        successfulOperations: 900,
        failedOperations: 100,
        correctedWorkflows: 40,
        reworkedWorkflows: 24,
        abandonedWorkflows: 24
      })
    );
    expect(decision).toMatchObject({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "opportunity",
      selectedProblem: "reliability_failure",
      hypothesisCode: "simplify_layout",
      targetMetric: "reliability",
      proposedConfigVersion: "runtime.reliability-guided.v1"
    });
    expect(decision.proposedConfig).toEqual({
      layoutDensity: "comfortable",
      defaultTab: "overview",
      defaultSort: "updated_desc",
      optionalShortcuts: ["sync_status"],
      workflowPresentation: "guided"
    });
  });

  it("holds low volume without selecting a problem", () => {
    const decision = analyzeImprovementOpportunity(aggregate({ completedWorkflows: minimumCompletedWorkflows - 1 }));
    expect(decision.status).toBe("low_volume_hold");
    expect(decision.reasonCode).toBe("low_volume");
    expect(decision.selectedProblem).toBeNull();
    expect(decision.proposedConfig).toBeNull();
  });

  it("returns a deterministic no-opportunity decision for healthy aggregates", () => {
    const input = aggregate({ completedWorkflows: 190, abandonedWorkflows: 5, correctedWorkflows: 10, reworkedWorkflows: 5 });
    expect(analyzeImprovementOpportunity(input)).toEqual(analyzeImprovementOpportunity(input));
    expect(analyzeImprovementOpportunity(input).status).toBe("no_opportunity");
  });

  it("fails closed for negative, fractional, contradictory, and extra aggregate data", () => {
    const invalidInputs = [
      aggregate({ completedWorkflows: -1 }),
      aggregate({ correctedWorkflows: 1.5 }),
      aggregate({ completedWorkflows: 201 }),
      aggregate({ completedWorkflows: 160, abandonedWorkflows: 50 }),
      aggregate({ correctedWorkflows: 161 }),
      aggregate({ successfulOperations: 999, failedOperations: 10 }),
      { ...aggregate(), accountId: "not-allowed" },
      { ...aggregate(), notes: "free text is not accepted" }
    ];
    for (const input of invalidInputs) {
      expect(analyzeImprovementOpportunity(input).status).toBe("invalid_input");
    }
    expect(improvementAggregateInputSchema.safeParse(aggregate({ correctedWorkflows: 1.5 })).success).toBe(false);
  });

  it("keeps the opportunity decision deeply immutable and account agnostic", () => {
    const decision = analyzeImprovementOpportunity(aggregate({ completedWorkflows: 120 }));
    expect(Object.isFrozen(decision)).toBe(true);
    expect(Object.isFrozen(decision.metrics)).toBe(true);
    expect(Object.keys(decision)).not.toContain("accountId");
    if (decision.proposedConfig) {
      expect(Object.isFrozen(decision.proposedConfig)).toBe(true);
      expect(Object.isFrozen(decision.proposedConfig.optionalShortcuts)).toBe(true);
    }
    expect(JSON.stringify(decision)).not.toMatch(/account|identity|payload|notes|prompt|model|raw/iu);
  });
});

describe("improvement comparison evaluator", () => {
  it("passes only a material completion improvement", () => {
    const decision = evaluateImprovementComparison(comparison());
    expect(decision).toMatchObject({
      status: "passed",
      reasonCode: "material_target_improvement",
      baselineMetricBasisPoints: 8_000,
      candidateMetricBasisPoints: 9_200,
      improvementBasisPoints: 1_200
    });
    expect(decision.improvementBasisPoints).toBeGreaterThanOrEqual(materialImprovementBasisPoints);
  });

  it("gives hard-gate failure precedence over ambiguity, regressions, and low volume", () => {
    const decision = evaluateImprovementComparison(
      comparison({
        hardGateStatus: "failed",
        dataQualityStatus: "ambiguous",
        correctionRegressionStatus: "regression",
        baseline: aggregate({ completedWorkflows: 10, correctedWorkflows: 1, reworkedWorkflows: 1 }),
        candidate: aggregate({ completedWorkflows: 20, correctedWorkflows: 1, reworkedWorkflows: 1 })
      })
    );
    expect(decision).toMatchObject({ status: "blocked", reasonCode: "hard_gate_failed" });
  });

  it("blocks data ambiguity before regression evaluation", () => {
    const decision = evaluateImprovementComparison(
      comparison({ dataQualityStatus: "ambiguous", reworkRegressionStatus: "regression" })
    );
    expect(decision).toMatchObject({ status: "blocked", reasonCode: "data_ambiguous" });
  });

  it("blocks any regression even when the target metric improves", () => {
    const decision = evaluateImprovementComparison(
      comparison({ errorRegressionStatus: "regression" })
    );
    expect(decision).toMatchObject({ status: "blocked", reasonCode: "regression_detected" });
  });

  it("holds low volume after all hard gates are clear", () => {
    const decision = evaluateImprovementComparison(
      comparison({
        baseline: aggregate({ completedWorkflows: 99 }),
        candidate: aggregate({ completedWorkflows: 100 })
      })
    );
    expect(decision).toMatchObject({ status: "low_volume_hold", reasonCode: "low_volume" });
  });

  it("handles lower-is-better metrics and rejects immaterial changes", () => {
    const lowerIsBetter = evaluateImprovementComparison(
      comparison({
        targetMetric: "correction_rate",
        baseline: aggregate({ correctedWorkflows: 40 }),
        candidate: aggregate({ correctedWorkflows: 20 })
      })
    );
    expect(lowerIsBetter).toMatchObject({ status: "passed", improvementBasisPoints: 1_250 });

    const immaterial = evaluateImprovementComparison(
      comparison({ candidate: aggregate({ completedWorkflows: 161 }) })
    );
    expect(immaterial).toMatchObject({ status: "blocked", reasonCode: "no_material_improvement" });
  });

  it("fails closed for malformed comparison fields and never returns arbitrary text", () => {
    const malformed = evaluateImprovementComparison({ ...comparison(), rationale: "free text" });
    expect(malformed).toMatchObject({ status: "invalid_input", reasonCode: "invalid_comparison" });
    expect(JSON.stringify(malformed)).not.toMatch(/rationale|account|identity|payload|free text/iu);
    expect(Object.isFrozen(malformed)).toBe(true);
  });
});
