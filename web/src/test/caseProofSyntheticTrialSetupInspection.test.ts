import { describe, expect, it } from "vitest";
import {
  bindCaseProofSyntheticTrialSetupInspection,
  canRecordCaseProofSyntheticTrialSetupStep,
  deriveCaseProofSyntheticTrialSetupInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_STATE,
  getCaseProofSyntheticTrialSetupInspectionStep,
  getCaseProofSyntheticTrialSetupInspectionStepForTarget,
  nextCaseProofSyntheticTrialSetupInspectionStep,
  recordCaseProofSyntheticTrialSetupInspection,
  scopedCaseProofSyntheticTrialSetupInspection
} from "../domain/caseProofSyntheticTrialSetupInspection";

const actorKey = "synthetic-operator-participant";
const workspaceId = "11111111-1111-4111-8111-111111111111";

describe("CaseProof synthetic trial setup inspection", () => {
  it("maps each existing onboarding step to one existing surface", () => {
    expect(getCaseProofSyntheticTrialSetupInspectionStep("review-demo-workflow")).toMatchObject({
      targetId: "caseproof-demo-workflow",
      phase: "demo",
      inspectActionLabel: "Open demo workflow"
    });
    expect(getCaseProofSyntheticTrialSetupInspectionStep("inspect-packet-readiness").targetId).toBe(
      "caseproof-synthetic-workbench"
    );
    expect(getCaseProofSyntheticTrialSetupInspectionStep("review-closed-actions").targetId).toBe(
      "caseproof-workflow-boundaries"
    );
    expect(getCaseProofSyntheticTrialSetupInspectionStep("identify-next-safe-action").targetId).toBe(
      "caseproof-next-safe-action"
    );
    expect(getCaseProofSyntheticTrialSetupInspectionStepForTarget("caseproof-demo-workflow")?.stepId).toBe(
      "review-demo-workflow"
    );
    expect(getCaseProofSyntheticTrialSetupInspectionStepForTarget("caseproof-getting-started")).toBeNull();
  });

  it("returns the first unrecorded setup step and nothing after 4/4", () => {
    expect(nextCaseProofSyntheticTrialSetupInspectionStep([])?.stepId).toBe("review-demo-workflow");
    expect(
      nextCaseProofSyntheticTrialSetupInspectionStep(["review-demo-workflow"])?.stepId
    ).toBe("inspect-packet-readiness");
    expect(
      nextCaseProofSyntheticTrialSetupInspectionStep([
        "review-demo-workflow",
        "inspect-packet-readiness",
        "review-closed-actions",
        "identify-next-safe-action"
      ])
    ).toBeNull();
  });

  it("derives inspect then record only when the Internal Synthetic Test gate is enabled", () => {
    expect(
      deriveCaseProofSyntheticTrialSetupInspectionAction({
        enabled: false,
        completedStepIds: [],
        inspectedStepIds: []
      })
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialSetupInspectionAction({
        enabled: true,
        completedStepIds: [],
        inspectedStepIds: []
      })
    ).toMatchObject({
      kind: "inspect_setup_step",
      stepId: "review-demo-workflow",
      actionLabel: "Open demo workflow"
    });
    expect(
      deriveCaseProofSyntheticTrialSetupInspectionAction({
        enabled: true,
        completedStepIds: [],
        inspectedStepIds: ["review-demo-workflow"]
      })
    ).toMatchObject({
      kind: "record_setup_step",
      stepId: "review-demo-workflow",
      actionLabel: "Record this setup step"
    });
    expect(
      deriveCaseProofSyntheticTrialSetupInspectionAction({
        enabled: true,
        completedStepIds: [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ],
        inspectedStepIds: []
      })
    ).toBeNull();
  });

  it("does not invent inspection across actor or workspace changes", () => {
    const recorded = recordCaseProofSyntheticTrialSetupInspection(
      EMPTY_CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_STATE,
      actorKey,
      workspaceId,
      "review-demo-workflow"
    );
    expect(scopedCaseProofSyntheticTrialSetupInspection(recorded, actorKey, workspaceId)).toEqual([
      "review-demo-workflow"
    ]);
    expect(scopedCaseProofSyntheticTrialSetupInspection(recorded, "other-actor", workspaceId)).toEqual([]);
    expect(scopedCaseProofSyntheticTrialSetupInspection(recorded, actorKey, "other-workspace")).toEqual([]);
    expect(
      bindCaseProofSyntheticTrialSetupInspection(recorded, "other-actor", workspaceId).inspectedStepIds
    ).toEqual([]);
    expect(
      canRecordCaseProofSyntheticTrialSetupStep("review-demo-workflow", [], recorded.inspectedStepIds)
    ).toBe(true);
    expect(canRecordCaseProofSyntheticTrialSetupStep("inspect-packet-readiness", [], recorded.inspectedStepIds)).toBe(
      false
    );
    expect(
      canRecordCaseProofSyntheticTrialSetupStep("inspect-packet-readiness", ["inspect-packet-readiness"], [])
    ).toBe(true);
  });

  it("keeps inspect-then-record copy free of identity, tokens, codes, and provider facts", () => {
    const copy = [
      getCaseProofSyntheticTrialSetupInspectionStep("review-demo-workflow"),
      getCaseProofSyntheticTrialSetupInspectionStep("inspect-packet-readiness"),
      getCaseProofSyntheticTrialSetupInspectionStep("review-closed-actions"),
      getCaseProofSyntheticTrialSetupInspectionStep("identify-next-safe-action")
    ]
      .flatMap((step) => [step.inspectTitle, step.inspectDetail, step.recordTitle, step.recordDetail])
      .join(" ");
    expect(copy).not.toMatch(/actor|email|token|claim code|OIDC|JWKS|identity verified|access verified/iu);
    expect(copy).toContain("not identity proof");
  });
});
