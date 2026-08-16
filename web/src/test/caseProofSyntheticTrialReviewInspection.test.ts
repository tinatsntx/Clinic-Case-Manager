import { describe, expect, it } from "vitest";
import {
  bindCaseProofSyntheticTrialReviewInspection,
  canRecordCaseProofSyntheticTrialReviewCheckpoint,
  deriveCaseProofSyntheticTrialReviewInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_STATE,
  getCaseProofSyntheticTrialReviewInspectionStep,
  recordCaseProofSyntheticTrialReviewInspection,
  reviewInspectionCheckpointForOpenedTarget,
  reviewInspectionKey,
  scopedCaseProofSyntheticTrialReviewInspection
} from "../domain/caseProofSyntheticTrialReviewInspection";

const actorKey = "synthetic-operator-participant";
const workspaceId = "11111111-1111-4111-8111-111111111111";

describe("CaseProof synthetic trial review inspection", () => {
  it("maps each existing review checkpoint to one existing surface", () => {
    expect(getCaseProofSyntheticTrialReviewInspectionStep("intake")).toMatchObject({
      targetId: "caseproof-case-packets",
      phase: "demo",
      inspectActionLabel: "Open packet evidence"
    });
    expect(getCaseProofSyntheticTrialReviewInspectionStep("evidence").targetId).toBe(
      "caseproof-case-packets"
    );
    expect(getCaseProofSyntheticTrialReviewInspectionStep("missing").targetId).toBe(
      "caseproof-missing-info"
    );
    expect(getCaseProofSyntheticTrialReviewInspectionStep("route").targetId).toBe(
      "caseproof-exchange-drafts"
    );
    expect(getCaseProofSyntheticTrialReviewInspectionStep("review").targetId).toBe(
      "caseproof-trial-readout"
    );
    expect(
      reviewInspectionCheckpointForOpenedTarget({
        targetId: "caseproof-case-packets",
        displayOrder: 1,
        checkpointId: "intake"
      })
    ).toBe("intake");
    expect(
      reviewInspectionCheckpointForOpenedTarget({
        targetId: "caseproof-case-packets",
        displayOrder: 1,
        checkpointId: "missing"
      })
    ).toBeNull();
  });

  it("derives inspect then record only when the Internal Synthetic Test gate is enabled", () => {
    expect(
      deriveCaseProofSyntheticTrialReviewInspectionAction({
        enabled: false,
        displayOrder: 1,
        checkpointId: "intake",
        inspectedCheckpointKeys: []
      })
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewInspectionAction({
        enabled: true,
        displayOrder: 1,
        checkpointId: "intake",
        inspectedCheckpointKeys: []
      })
    ).toMatchObject({
      kind: "inspect_review_checkpoint",
      checkpointId: "intake",
      actionLabel: "Open packet evidence"
    });
    expect(
      deriveCaseProofSyntheticTrialReviewInspectionAction({
        enabled: true,
        displayOrder: 1,
        checkpointId: "intake",
        inspectedCheckpointKeys: [reviewInspectionKey(1, "intake")]
      })
    ).toMatchObject({
      kind: "record_review_checkpoint",
      checkpointId: "intake",
      actionLabel: "Record this review checkpoint"
    });
    expect(
      deriveCaseProofSyntheticTrialReviewInspectionAction({
        enabled: true,
        displayOrder: null,
        checkpointId: null,
        inspectedCheckpointKeys: []
      })
    ).toBeNull();
  });

  it("does not invent inspection across actor, workspace, or packet changes", () => {
    const recorded = recordCaseProofSyntheticTrialReviewInspection(
      EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_STATE,
      actorKey,
      workspaceId,
      1,
      "intake"
    );
    expect(scopedCaseProofSyntheticTrialReviewInspection(recorded, actorKey, workspaceId)).toEqual([
      "1:intake"
    ]);
    expect(scopedCaseProofSyntheticTrialReviewInspection(recorded, "other-actor", workspaceId)).toEqual([]);
    expect(scopedCaseProofSyntheticTrialReviewInspection(recorded, actorKey, "other-workspace")).toEqual([]);
    expect(
      bindCaseProofSyntheticTrialReviewInspection(recorded, "other-actor", workspaceId)
        .inspectedCheckpointKeys
    ).toEqual([]);
    expect(canRecordCaseProofSyntheticTrialReviewCheckpoint(1, "intake", [], recorded.inspectedCheckpointKeys)).toBe(
      true
    );
    expect(
      canRecordCaseProofSyntheticTrialReviewCheckpoint(2, "intake", [], recorded.inspectedCheckpointKeys)
    ).toBe(false);
    expect(
      canRecordCaseProofSyntheticTrialReviewCheckpoint(1, "evidence", [], recorded.inspectedCheckpointKeys)
    ).toBe(false);
    expect(canRecordCaseProofSyntheticTrialReviewCheckpoint(1, "evidence", ["evidence"], [])).toBe(true);
  });

  it("keeps inspect-then-record copy free of identity, tokens, codes, and provider facts", () => {
    const copy = ["intake", "evidence", "missing", "route", "review"]
      .map((checkpointId) =>
        getCaseProofSyntheticTrialReviewInspectionStep(
          checkpointId as "intake" | "evidence" | "missing" | "route" | "review"
        )
      )
      .flatMap((step) => [step.inspectTitle, step.inspectDetail, step.recordTitle, step.recordDetail])
      .join(" ");
    expect(copy).not.toMatch(/actor|email|token|claim code|OIDC|JWKS|identity verified|access verified/iu);
    expect(copy).toContain("not identity proof");
  });
});
