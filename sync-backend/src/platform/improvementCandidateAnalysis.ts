import { z } from "zod";

export const improvementAggregateSchemaVersion = "ccm.improvementAggregate.v1" as const;
export const improvementComparisonSchemaVersion = "ccm.improvementComparison.v1" as const;
export const improvementCandidateAnalysisSchemaVersion = "ccm.improvementCandidateAnalysis.v1" as const;
export const minimumCompletedWorkflows = 100 as const;
export const materialImprovementBasisPoints = 100 as const;

const maxAggregateCount = 100_000_000;
const versionTokenSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9.:-]*$/u)
  .refine((value) => /\d/u.test(value) || value === "web.local");

const aggregateCountSchema = z.number().int().min(0).max(maxAggregateCount);

export const improvementAggregateInputSchema = z
  .object({
    schemaVersion: z.literal(improvementAggregateSchemaVersion),
    configurationVersion: versionTokenSchema,
    startedWorkflows: aggregateCountSchema,
    completedWorkflows: aggregateCountSchema,
    abandonedWorkflows: aggregateCountSchema,
    correctedWorkflows: aggregateCountSchema,
    reworkedWorkflows: aggregateCountSchema,
    totalOperations: aggregateCountSchema,
    successfulOperations: aggregateCountSchema,
    failedOperations: aggregateCountSchema
  })
  .strict()
  .superRefine((aggregate, context) => {
    if (aggregate.completedWorkflows > aggregate.startedWorkflows) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["completedWorkflows"] });
    }
    if (aggregate.abandonedWorkflows > aggregate.startedWorkflows) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["abandonedWorkflows"] });
    }
    if (aggregate.completedWorkflows + aggregate.abandonedWorkflows > aggregate.startedWorkflows) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["startedWorkflows"] });
    }
    if (aggregate.correctedWorkflows > aggregate.completedWorkflows) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["correctedWorkflows"] });
    }
    if (aggregate.reworkedWorkflows > aggregate.completedWorkflows) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["reworkedWorkflows"] });
    }
    if (aggregate.successfulOperations + aggregate.failedOperations !== aggregate.totalOperations) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["totalOperations"] });
    }
    if (aggregate.completedWorkflows >= minimumCompletedWorkflows && aggregate.totalOperations === 0) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["totalOperations"] });
    }
  });

export type ImprovementAggregateInput = z.infer<typeof improvementAggregateInputSchema>;
export type ImprovementMetric =
  | "completion_rate"
  | "correction_rate"
  | "rework_rate"
  | "abandonment_rate"
  | "reliability";

export const improvementMetricSchema = z.enum([
  "completion_rate",
  "correction_rate",
  "rework_rate",
  "abandonment_rate",
  "reliability"
]);

export type ImprovementObservedProblem =
  | "reliability_failure"
  | "low_completion"
  | "high_correction"
  | "high_rework"
  | "high_abandonment";

export type ImprovementHypothesis =
  | "simplify_layout"
  | "guided_presentation"
  | "add_shortcut";

export interface ImprovementMetrics {
  readonly completionRateBasisPoints: number;
  readonly correctionRateBasisPoints: number;
  readonly reworkRateBasisPoints: number;
  readonly abandonmentRateBasisPoints: number;
  readonly reliabilityBasisPoints: number;
}

export interface NonclinicalRuntimeConfig {
  readonly layoutDensity: "compact" | "comfortable";
  readonly defaultTab: "overview" | "cases" | "tasks" | "caseproof";
  readonly defaultSort: "updated_desc" | "due_date_asc" | "priority_desc";
  readonly optionalShortcuts: readonly ("new_case" | "scan_packet" | "review_queue" | "sync_status")[];
  readonly workflowPresentation: "guided" | "standard";
}

export type ImprovementOpportunityDecision =
  | Readonly<{
      schemaVersion: typeof improvementCandidateAnalysisSchemaVersion;
      status: "opportunity";
      reasonCode: "bounded_runtime_opportunity";
      metrics: Readonly<ImprovementMetrics>;
      selectedProblem: ImprovementObservedProblem;
      hypothesisCode: ImprovementHypothesis;
      targetMetric: ImprovementMetric;
      proposedConfigVersion: string;
      proposedConfig: Readonly<NonclinicalRuntimeConfig>;
    }>
  | Readonly<{
      schemaVersion: typeof improvementCandidateAnalysisSchemaVersion;
      status: "no_opportunity" | "low_volume_hold" | "invalid_input";
      reasonCode: "no_bounded_problem" | "low_volume" | "invalid_aggregate";
      metrics: Readonly<ImprovementMetrics> | null;
      selectedProblem: null;
      hypothesisCode: null;
      targetMetric: null;
      proposedConfigVersion: null;
      proposedConfig: null;
    }>;

const problemPriority: readonly ImprovementObservedProblem[] = [
  "reliability_failure",
  "low_completion",
  "high_correction",
  "high_rework",
  "high_abandonment"
];

const runtimeConfigByProblem: Readonly<
  Record<
    ImprovementObservedProblem,
    Readonly<{
      hypothesisCode: ImprovementHypothesis;
      targetMetric: ImprovementMetric;
      configVersion: string;
      config: NonclinicalRuntimeConfig;
    }>
  >
> = {
  reliability_failure: {
    hypothesisCode: "simplify_layout",
    targetMetric: "reliability",
    configVersion: "runtime.reliability-guided.v1",
    config: {
      layoutDensity: "comfortable",
      defaultTab: "overview",
      defaultSort: "updated_desc",
      optionalShortcuts: ["sync_status"],
      workflowPresentation: "guided"
    }
  },
  low_completion: {
    hypothesisCode: "guided_presentation",
    targetMetric: "completion_rate",
    configVersion: "runtime.completion-guided.v1",
    config: {
      layoutDensity: "comfortable",
      defaultTab: "overview",
      defaultSort: "updated_desc",
      optionalShortcuts: ["review_queue"],
      workflowPresentation: "guided"
    }
  },
  high_correction: {
    hypothesisCode: "simplify_layout",
    targetMetric: "correction_rate",
    configVersion: "runtime.correction-compact.v1",
    config: {
      layoutDensity: "compact",
      defaultTab: "overview",
      defaultSort: "updated_desc",
      optionalShortcuts: [],
      workflowPresentation: "standard"
    }
  },
  high_rework: {
    hypothesisCode: "guided_presentation",
    targetMetric: "rework_rate",
    configVersion: "runtime.rework-guided.v1",
    config: {
      layoutDensity: "comfortable",
      defaultTab: "cases",
      defaultSort: "updated_desc",
      optionalShortcuts: ["review_queue"],
      workflowPresentation: "guided"
    }
  },
  high_abandonment: {
    hypothesisCode: "add_shortcut",
    targetMetric: "abandonment_rate",
    configVersion: "runtime.abandonment-shortcut.v1",
    config: {
      layoutDensity: "comfortable",
      defaultTab: "overview",
      defaultSort: "updated_desc",
      optionalShortcuts: ["new_case"],
      workflowPresentation: "standard"
    }
  }
};

/** Configuration versions the analysis can propose; every other version counts toward the baseline. */
export const improvementRuntimeProposalVersions: readonly string[] = Object.freeze(
  Object.values(runtimeConfigByProblem).map((proposal) => proposal.configVersion)
);

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function basisPoints(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 10_000);
}

export function calculateImprovementMetrics(aggregate: ImprovementAggregateInput): Readonly<ImprovementMetrics> {
  return deepFreeze({
    completionRateBasisPoints: basisPoints(aggregate.completedWorkflows, aggregate.startedWorkflows),
    correctionRateBasisPoints: basisPoints(aggregate.correctedWorkflows, aggregate.completedWorkflows),
    reworkRateBasisPoints: basisPoints(aggregate.reworkedWorkflows, aggregate.completedWorkflows),
    abandonmentRateBasisPoints: basisPoints(aggregate.abandonedWorkflows, aggregate.startedWorkflows),
    reliabilityBasisPoints: basisPoints(aggregate.successfulOperations, aggregate.totalOperations)
  });
}

function selectObservedProblem(metrics: ImprovementMetrics): ImprovementObservedProblem | null {
  const triggered = new Set<ImprovementObservedProblem>();
  if (metrics.reliabilityBasisPoints < 9_800) triggered.add("reliability_failure");
  if (metrics.completionRateBasisPoints < 8_500) triggered.add("low_completion");
  if (metrics.correctionRateBasisPoints > 1_500) triggered.add("high_correction");
  if (metrics.reworkRateBasisPoints > 1_000) triggered.add("high_rework");
  if (metrics.abandonmentRateBasisPoints > 1_000) triggered.add("high_abandonment");
  return problemPriority.find((problem) => triggered.has(problem)) ?? null;
}

function invalidOpportunityDecision(): ImprovementOpportunityDecision {
  return deepFreeze({
    schemaVersion: improvementCandidateAnalysisSchemaVersion,
    status: "invalid_input",
    reasonCode: "invalid_aggregate",
    metrics: null,
    selectedProblem: null,
    hypothesisCode: null,
    targetMetric: null,
    proposedConfigVersion: null,
    proposedConfig: null
  });
}

export function analyzeImprovementOpportunity(input: unknown): ImprovementOpportunityDecision {
  const parsed = improvementAggregateInputSchema.safeParse(input);
  if (!parsed.success) return invalidOpportunityDecision();

  const aggregate = parsed.data;
  const metrics = calculateImprovementMetrics(aggregate);
  if (aggregate.completedWorkflows < minimumCompletedWorkflows) {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "low_volume_hold",
      reasonCode: "low_volume",
      metrics,
      selectedProblem: null,
      hypothesisCode: null,
      targetMetric: null,
      proposedConfigVersion: null,
      proposedConfig: null
    });
  }

  const selectedProblem = selectObservedProblem(metrics);
  if (selectedProblem === null) {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "no_opportunity",
      reasonCode: "no_bounded_problem",
      metrics,
      selectedProblem: null,
      hypothesisCode: null,
      targetMetric: null,
      proposedConfigVersion: null,
      proposedConfig: null
    });
  }

  const proposal = runtimeConfigByProblem[selectedProblem];
  return deepFreeze({
    schemaVersion: improvementCandidateAnalysisSchemaVersion,
    status: "opportunity",
    reasonCode: "bounded_runtime_opportunity",
    metrics,
    selectedProblem,
    hypothesisCode: proposal.hypothesisCode,
    targetMetric: proposal.targetMetric,
    proposedConfigVersion: proposal.configVersion,
    proposedConfig: proposal.config
  });
}

export const improvementComparisonInputSchema = z
  .object({
    schemaVersion: z.literal(improvementComparisonSchemaVersion),
    targetMetric: improvementMetricSchema,
    baseline: improvementAggregateInputSchema,
    candidate: improvementAggregateInputSchema,
    hardGateStatus: z.enum(["passed", "failed", "not_evaluated"]),
    dataQualityStatus: z.enum(["clear", "ambiguous", "not_evaluated"]),
    correctionRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    reworkRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    errorRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    abandonmentRegressionStatus: z.enum(["clear", "regression", "not_evaluated"])
  })
  .strict();

export type ImprovementComparisonInput = z.infer<typeof improvementComparisonInputSchema>;
export type ImprovementComparisonDecision = Readonly<{
  schemaVersion: typeof improvementCandidateAnalysisSchemaVersion;
  status: "passed" | "blocked" | "low_volume_hold" | "invalid_input";
  reasonCode:
    | "material_target_improvement"
    | "hard_gate_failed"
    | "hard_gate_not_evaluated"
    | "data_ambiguous"
    | "data_not_evaluated"
    | "regression_detected"
    | "regression_not_evaluated"
    | "low_volume"
    | "no_material_improvement"
    | "invalid_comparison";
  targetMetric: ImprovementMetric | null;
  baselineMetricBasisPoints: number | null;
  candidateMetricBasisPoints: number | null;
  improvementBasisPoints: number | null;
}>;

function metricValue(metrics: ImprovementMetrics, metric: ImprovementMetric): number {
  switch (metric) {
    case "completion_rate":
      return metrics.completionRateBasisPoints;
    case "correction_rate":
      return metrics.correctionRateBasisPoints;
    case "rework_rate":
      return metrics.reworkRateBasisPoints;
    case "abandonment_rate":
      return metrics.abandonmentRateBasisPoints;
    case "reliability":
      return metrics.reliabilityBasisPoints;
  }
}

function invalidComparisonDecision(): ImprovementComparisonDecision {
  return deepFreeze({
    schemaVersion: improvementCandidateAnalysisSchemaVersion,
    status: "invalid_input",
    reasonCode: "invalid_comparison",
    targetMetric: null,
    baselineMetricBasisPoints: null,
    candidateMetricBasisPoints: null,
    improvementBasisPoints: null
  });
}

export function evaluateImprovementComparison(input: unknown): ImprovementComparisonDecision {
  const parsed = improvementComparisonInputSchema.safeParse(input);
  if (!parsed.success) return invalidComparisonDecision();

  const comparison = parsed.data;
  const baselineMetrics = calculateImprovementMetrics(comparison.baseline);
  const candidateMetrics = calculateImprovementMetrics(comparison.candidate);
  const baselineValue = metricValue(baselineMetrics, comparison.targetMetric);
  const candidateValue = metricValue(candidateMetrics, comparison.targetMetric);
  const lowerIsBetter = ["correction_rate", "rework_rate", "abandonment_rate"].includes(comparison.targetMetric);
  const improvement = lowerIsBetter ? baselineValue - candidateValue : candidateValue - baselineValue;

  if (comparison.hardGateStatus === "failed" || comparison.hardGateStatus === "not_evaluated") {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "blocked",
      reasonCode: comparison.hardGateStatus === "failed" ? "hard_gate_failed" : "hard_gate_not_evaluated",
      targetMetric: comparison.targetMetric,
      baselineMetricBasisPoints: baselineValue,
      candidateMetricBasisPoints: candidateValue,
      improvementBasisPoints: Math.max(0, improvement)
    });
  }
  if (comparison.dataQualityStatus !== "clear") {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "blocked",
      reasonCode: comparison.dataQualityStatus === "ambiguous" ? "data_ambiguous" : "data_not_evaluated",
      targetMetric: comparison.targetMetric,
      baselineMetricBasisPoints: baselineValue,
      candidateMetricBasisPoints: candidateValue,
      improvementBasisPoints: Math.max(0, improvement)
    });
  }
  const regressionStatuses = [
    comparison.correctionRegressionStatus,
    comparison.reworkRegressionStatus,
    comparison.errorRegressionStatus,
    comparison.abandonmentRegressionStatus
  ];
  if (regressionStatuses.includes("regression") || regressionStatuses.includes("not_evaluated")) {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "blocked",
      reasonCode: regressionStatuses.includes("regression") ? "regression_detected" : "regression_not_evaluated",
      targetMetric: comparison.targetMetric,
      baselineMetricBasisPoints: baselineValue,
      candidateMetricBasisPoints: candidateValue,
      improvementBasisPoints: Math.max(0, improvement)
    });
  }
  if (
    comparison.baseline.completedWorkflows < minimumCompletedWorkflows ||
    comparison.candidate.completedWorkflows < minimumCompletedWorkflows
  ) {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "low_volume_hold",
      reasonCode: "low_volume",
      targetMetric: comparison.targetMetric,
      baselineMetricBasisPoints: baselineValue,
      candidateMetricBasisPoints: candidateValue,
      improvementBasisPoints: Math.max(0, improvement)
    });
  }
  if (improvement < materialImprovementBasisPoints) {
    return deepFreeze({
      schemaVersion: improvementCandidateAnalysisSchemaVersion,
      status: "blocked",
      reasonCode: "no_material_improvement",
      targetMetric: comparison.targetMetric,
      baselineMetricBasisPoints: baselineValue,
      candidateMetricBasisPoints: candidateValue,
      improvementBasisPoints: Math.max(0, improvement)
    });
  }
  return deepFreeze({
    schemaVersion: improvementCandidateAnalysisSchemaVersion,
    status: "passed",
    reasonCode: "material_target_improvement",
    targetMetric: comparison.targetMetric,
    baselineMetricBasisPoints: baselineValue,
    candidateMetricBasisPoints: candidateValue,
    improvementBasisPoints: improvement
  });
}
