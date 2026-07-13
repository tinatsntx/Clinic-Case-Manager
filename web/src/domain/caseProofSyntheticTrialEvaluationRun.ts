export const CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS = Object.freeze([
  Object.freeze({
    id: "readiness_questions",
    label: "Trial Readiness Questions",
    targetId: "caseproof-trial-readiness-questions"
  }),
  Object.freeze({
    id: "trial_evaluation",
    label: "Trial Evaluation",
    targetId: "caseproof-trial-evaluation"
  }),
  Object.freeze({
    id: "evaluation_scorecard",
    label: "Trial Evaluation Scorecard",
    targetId: "caseproof-trial-scorecard"
  }),
  Object.freeze({
    id: "review_worksheet",
    label: "Trial Review Worksheet",
    targetId: "caseproof-trial-worksheet"
  }),
  Object.freeze({
    id: "self_guided_review",
    label: "Self-Guided Review",
    targetId: "caseproof-self-review"
  }),
  Object.freeze({
    id: "review_to_readout_handoff",
    label: "Review-To-Readout Handoff",
    targetId: "caseproof-review-handoff"
  })
] as const);

export type CaseProofSyntheticTrialEvaluationRunStep =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS)[number];
export type CaseProofSyntheticTrialEvaluationRunStepId = CaseProofSyntheticTrialEvaluationRunStep["id"];

export interface CaseProofSyntheticTrialEvaluationRunScope {
  readonly actorKey: string;
  readonly workspaceId: string;
}

export interface CaseProofSyntheticTrialEvaluationRunState {
  readonly scope: CaseProofSyntheticTrialEvaluationRunScope;
  readonly status: "in_progress" | "complete";
  readonly activeStepId: CaseProofSyntheticTrialEvaluationRunStepId | null;
}

export type CaseProofSyntheticTrialEvaluationRunResolution =
  | {
      readonly status: "in_progress";
      readonly activeStep: CaseProofSyntheticTrialEvaluationRunStep;
      readonly stepNumber: number;
      readonly totalSteps: number;
    }
  | {
      readonly status: "complete";
      readonly activeStep: null;
      readonly stepNumber: number;
      readonly totalSteps: number;
      readonly completionTargetId: "caseproof-trial-readout";
    };

export function createCaseProofSyntheticTrialEvaluationRun(
  scope: CaseProofSyntheticTrialEvaluationRunScope
): CaseProofSyntheticTrialEvaluationRunState | null {
  if (!isScope(scope)) {
    return null;
  }

  return freezeState(scope, "in_progress", CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS[0].id);
}

export function resolveCaseProofSyntheticTrialEvaluationRun(
  state: unknown,
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope
): CaseProofSyntheticTrialEvaluationRunResolution | null {
  if (!isScope(expectedScope) || !isState(state) || !scopeMatches(state.scope, expectedScope)) {
    return null;
  }

  const totalSteps = CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS.length;
  if (state.status === "complete") {
    return Object.freeze({
      status: "complete",
      activeStep: null,
      stepNumber: totalSteps,
      totalSteps,
      completionTargetId: "caseproof-trial-readout"
    });
  }

  const stepIndex = CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS.findIndex(
    (step) => step.id === state.activeStepId
  );
  const activeStep = CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS[stepIndex];
  if (!activeStep || stepIndex < 0) {
    return null;
  }

  return Object.freeze({
    status: "in_progress",
    activeStep,
    stepNumber: stepIndex + 1,
    totalSteps
  });
}

export function advanceCaseProofSyntheticTrialEvaluationRun(
  state: unknown,
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope,
  expectedStepId: CaseProofSyntheticTrialEvaluationRunStepId
): CaseProofSyntheticTrialEvaluationRunState | null {
  if (!isStepId(expectedStepId)) {
    return null;
  }

  const resolution = resolveCaseProofSyntheticTrialEvaluationRun(state, expectedScope);
  if (
    !resolution ||
    resolution.status !== "in_progress" ||
    resolution.activeStep.id !== expectedStepId
  ) {
    return null;
  }

  const stepIndex = resolution.stepNumber - 1;
  const nextStep = CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS[stepIndex + 1];
  return nextStep
    ? freezeState(expectedScope, "in_progress", nextStep.id)
    : freezeState(expectedScope, "complete", null);
}

function isState(value: unknown): value is CaseProofSyntheticTrialEvaluationRunState {
  if (!isRecord(value) || !hasExactKeys(value, ["scope", "status", "activeStepId"]) || !isScope(value.scope)) {
    return false;
  }

  return (
    (value.status === "in_progress" && isStepId(value.activeStepId)) ||
    (value.status === "complete" && value.activeStepId === null)
  );
}

function isScope(value: unknown): value is CaseProofSyntheticTrialEvaluationRunScope {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["actorKey", "workspaceId"]) &&
    isBoundedText(value.actorKey, 256) &&
    isBoundedText(value.workspaceId, 128)
  );
}

function scopeMatches(
  left: CaseProofSyntheticTrialEvaluationRunScope,
  right: CaseProofSyntheticTrialEvaluationRunScope
): boolean {
  return left.actorKey === right.actorKey && left.workspaceId === right.workspaceId;
}

function isStepId(value: unknown): value is CaseProofSyntheticTrialEvaluationRunStepId {
  return (
    typeof value === "string" &&
    CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS.some((step) => step.id === value)
  );
}

function freezeState(
  scope: CaseProofSyntheticTrialEvaluationRunScope,
  status: CaseProofSyntheticTrialEvaluationRunState["status"],
  activeStepId: CaseProofSyntheticTrialEvaluationRunStepId | null
): CaseProofSyntheticTrialEvaluationRunState {
  return Object.freeze({
    scope: Object.freeze({ ...scope }),
    status,
    activeStepId
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function isBoundedText(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.trim() === value
  );
}
