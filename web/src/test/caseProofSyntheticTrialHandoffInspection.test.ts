import { describe, expect, it } from "vitest";
import {
  bindCaseProofSyntheticTrialHandoffInspection,
  canRecordCaseProofSyntheticTrialHandoffRehearsal,
  deriveCaseProofSyntheticTrialHandoffInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_STATE,
  getCaseProofSyntheticTrialHandoffInspectionStep,
  handoffInspectionKey,
  handoffInspectionTransitionForOpenedTarget,
  recordCaseProofSyntheticTrialHandoffInspection,
  scopedCaseProofSyntheticTrialHandoffInspection
} from "../domain/caseProofSyntheticTrialHandoffInspection";

const actorKey = "synthetic-operator-participant";
const workspaceId = "11111111-1111-4111-8111-111111111111";

describe("CaseProof synthetic trial handoff inspection", () => {
  it("maps each existing rehearsal transition to External Exchange Drafts", () => {
    expect(getCaseProofSyntheticTrialHandoffInspectionStep("rehearsal_prepared")).toMatchObject({
      targetId: "caseproof-exchange-drafts",
      phase: "demo",
      inspectActionLabel: "Open route draft",
      recordActionLabel: "Prepare this rehearsal"
    });
    expect(getCaseProofSyntheticTrialHandoffInspectionStep("rehearsal_recorded")).toMatchObject({
      targetId: "caseproof-exchange-drafts",
      inspectActionLabel: "Open route draft",
      recordActionLabel: "Record this rehearsal"
    });
    expect(
      handoffInspectionTransitionForOpenedTarget({
        targetId: "caseproof-exchange-drafts",
        displayOrder: 1,
        nextState: "rehearsal_prepared"
      })
    ).toBe("rehearsal_prepared");
    expect(
      handoffInspectionTransitionForOpenedTarget({
        targetId: "caseproof-case-packets",
        displayOrder: 1,
        nextState: "rehearsal_prepared"
      })
    ).toBeNull();
  });

  it("derives inspect then record only when the Internal Synthetic Test gate is enabled", () => {
    expect(
      deriveCaseProofSyntheticTrialHandoffInspectionAction({
        enabled: false,
        displayOrder: 1,
        nextState: "rehearsal_prepared",
        inspectedTransitionKeys: []
      })
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialHandoffInspectionAction({
        enabled: true,
        displayOrder: 1,
        nextState: "rehearsal_prepared",
        inspectedTransitionKeys: []
      })
    ).toMatchObject({
      kind: "inspect_handoff_rehearsal",
      nextState: "rehearsal_prepared",
      actionLabel: "Open route draft"
    });
    expect(
      deriveCaseProofSyntheticTrialHandoffInspectionAction({
        enabled: true,
        displayOrder: 1,
        nextState: "rehearsal_prepared",
        inspectedTransitionKeys: [handoffInspectionKey(1, "rehearsal_prepared")]
      })
    ).toMatchObject({
      kind: "record_handoff_rehearsal",
      nextState: "rehearsal_prepared",
      actionLabel: "Prepare this rehearsal"
    });
    expect(
      deriveCaseProofSyntheticTrialHandoffInspectionAction({
        enabled: true,
        displayOrder: 2,
        nextState: "rehearsal_recorded",
        inspectedTransitionKeys: [handoffInspectionKey(2, "rehearsal_recorded")]
      })
    ).toMatchObject({
      kind: "record_handoff_rehearsal",
      nextState: "rehearsal_recorded",
      actionLabel: "Record this rehearsal"
    });
    expect(
      deriveCaseProofSyntheticTrialHandoffInspectionAction({
        enabled: true,
        displayOrder: null,
        nextState: null,
        inspectedTransitionKeys: []
      })
    ).toBeNull();
  });

  it("does not invent inspection across actor, workspace, packet, or transition changes", () => {
    const recorded = recordCaseProofSyntheticTrialHandoffInspection(
      EMPTY_CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_STATE,
      actorKey,
      workspaceId,
      1,
      "rehearsal_prepared"
    );
    expect(scopedCaseProofSyntheticTrialHandoffInspection(recorded, actorKey, workspaceId)).toEqual([
      "1:rehearsal_prepared"
    ]);
    expect(scopedCaseProofSyntheticTrialHandoffInspection(recorded, "other-actor", workspaceId)).toEqual([]);
    expect(scopedCaseProofSyntheticTrialHandoffInspection(recorded, actorKey, "other-workspace")).toEqual([]);
    expect(
      bindCaseProofSyntheticTrialHandoffInspection(recorded, "other-actor", workspaceId).inspectedTransitionKeys
    ).toEqual([]);
    expect(canRecordCaseProofSyntheticTrialHandoffRehearsal(1, "rehearsal_prepared", recorded.inspectedTransitionKeys)).toBe(
      true
    );
    expect(
      canRecordCaseProofSyntheticTrialHandoffRehearsal(2, "rehearsal_prepared", recorded.inspectedTransitionKeys)
    ).toBe(false);
    expect(
      canRecordCaseProofSyntheticTrialHandoffRehearsal(1, "rehearsal_recorded", recorded.inspectedTransitionKeys)
    ).toBe(false);
  });

  it("keeps inspect-then-record copy free of identity, tokens, codes, and provider facts", () => {
    const copy = (["rehearsal_prepared", "rehearsal_recorded"] as const)
      .map((nextState) => getCaseProofSyntheticTrialHandoffInspectionStep(nextState))
      .flatMap((step) => [step.inspectTitle, step.inspectDetail, step.recordTitle, step.recordDetail])
      .join(" ");
    expect(copy).not.toMatch(/actor|email|token|claim code|OIDC|JWKS|identity verified|access verified/iu);
    expect(copy).toContain("not identity proof");
  });
});
