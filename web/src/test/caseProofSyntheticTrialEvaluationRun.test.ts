import { describe, expect, it } from "vitest";
import {
  advanceCaseProofSyntheticTrialEvaluationRun,
  CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS,
  createCaseProofSyntheticTrialEvaluationRun,
  resolveCaseProofSyntheticTrialEvaluationRun
} from "../domain/caseProofSyntheticTrialEvaluationRun";

const scope = {
  actorKey: "synthetic-evaluator",
  workspaceId: "11111111-1111-4111-8111-111111111111"
} as const;

describe("CaseProof synthetic trial evaluation run", () => {
  it("creates one immutable six-step session run and advances to the existing Trial Readout", () => {
    let state = createCaseProofSyntheticTrialEvaluationRun(scope);
    expect(state).not.toBeNull();
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state?.scope)).toBe(true);
    expect(Object.isFrozen(CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS)).toBe(true);

    for (const [index, step] of CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS.entries()) {
      expect(resolveCaseProofSyntheticTrialEvaluationRun(state, scope)).toEqual({
        status: "in_progress",
        activeStep: step,
        stepNumber: index + 1,
        totalSteps: 6
      });
      state = advanceCaseProofSyntheticTrialEvaluationRun(state, scope, step.id);
      expect(state).not.toBeNull();
    }

    expect(resolveCaseProofSyntheticTrialEvaluationRun(state, scope)).toEqual({
      status: "complete",
      activeStep: null,
      stepNumber: 6,
      totalSteps: 6,
      completionTargetId: "caseproof-trial-readout"
    });
  });

  it("fails closed for invalid or mismatched scope and malformed state", () => {
    const state = createCaseProofSyntheticTrialEvaluationRun(scope);
    expect(createCaseProofSyntheticTrialEvaluationRun({ ...scope, actorKey: " synthetic-evaluator" })).toBeNull();
    expect(resolveCaseProofSyntheticTrialEvaluationRun(state, { ...scope, actorKey: "other-evaluator" })).toBeNull();
    expect(
      resolveCaseProofSyntheticTrialEvaluationRun(
        { ...state, unexpected: true },
        scope
      )
    ).toBeNull();
    expect(
      resolveCaseProofSyntheticTrialEvaluationRun(
        { scope, status: "in_progress", activeStepId: "unknown" },
        scope
      )
    ).toBeNull();
  });

  it("rejects out-of-order and post-completion advancement", () => {
    let state = createCaseProofSyntheticTrialEvaluationRun(scope);
    expect(
      advanceCaseProofSyntheticTrialEvaluationRun(state, scope, "trial_evaluation")
    ).toBeNull();

    for (const step of CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS) {
      state = advanceCaseProofSyntheticTrialEvaluationRun(state, scope, step.id);
    }
    expect(state?.status).toBe("complete");
    expect(
      advanceCaseProofSyntheticTrialEvaluationRun(state, scope, "review_to_readout_handoff")
    ).toBeNull();
  });
});
