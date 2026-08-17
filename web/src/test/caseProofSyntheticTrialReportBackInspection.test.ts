import { describe, expect, it } from "vitest";
import {
  bindCaseProofSyntheticTrialReportBackInspection,
  canChangeCaseProofSyntheticTrialReportBackChoice,
  canSaveCaseProofSyntheticTrialReportBackChoices,
  deriveCaseProofSyntheticTrialReportBackInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_STATE,
  getCaseProofSyntheticTrialReportBackInspectionStep,
  nextReportBackInspectionChoiceKey,
  recordCaseProofSyntheticTrialReportBackInspection,
  reportBackChoiceFocusTarget,
  reportBackInspectionChoiceForOpenedTarget,
  scopedCaseProofSyntheticTrialReportBackInspection
} from "../domain/caseProofSyntheticTrialReportBackInspection";
import type { CaseProofSyntheticTrialReportBackChoices } from "../types";

const actorKey = "synthetic-operator-participant";
const workspaceId = "11111111-1111-4111-8111-111111111111";

const unanswered: CaseProofSyntheticTrialReportBackChoices = {
  workflowClarity: "unanswered",
  packetEvidenceClarity: "unanswered",
  missingInformationClarity: "unanswered",
  routeOwnerClarity: "unanswered",
  trialReadoutClarity: "unanswered"
};

describe("CaseProof synthetic trial report-back inspection", () => {
  it("maps each unanswered choice to the existing follow-up surface", () => {
    expect(getCaseProofSyntheticTrialReportBackInspectionStep("workflowClarity")).toMatchObject({
      targetId: "caseproof-synthetic-workbench",
      phase: "demo",
      inspectActionLabel: "Open workflow entry",
      recordActionLabel: "Answer this report-back choice"
    });
    expect(getCaseProofSyntheticTrialReportBackInspectionStep("packetEvidenceClarity")).toMatchObject({
      targetId: "caseproof-case-packets",
      inspectActionLabel: "Open packet evidence"
    });
    expect(getCaseProofSyntheticTrialReportBackInspectionStep("missingInformationClarity")).toMatchObject({
      targetId: "caseproof-missing-info",
      inspectActionLabel: "Open missing information"
    });
    expect(getCaseProofSyntheticTrialReportBackInspectionStep("routeOwnerClarity")).toMatchObject({
      targetId: "caseproof-exchange-drafts",
      inspectActionLabel: "Open route draft"
    });
    expect(getCaseProofSyntheticTrialReportBackInspectionStep("trialReadoutClarity")).toMatchObject({
      targetId: "caseproof-trial-readout",
      phase: "review",
      inspectActionLabel: "Open trial readout"
    });
    expect(reportBackInspectionChoiceForOpenedTarget("caseproof-missing-info")).toBe(
      "missingInformationClarity"
    );
    expect(reportBackInspectionChoiceForOpenedTarget("caseproof-trial-report-back")).toBeNull();
    expect(reportBackChoiceFocusTarget("routeOwnerClarity")).toBe(
      "caseproof-report-back-choice-routeOwnerClarity"
    );
  });

  it("derives inspect then answer only when the Internal Synthetic Test gate is enabled", () => {
    expect(
      deriveCaseProofSyntheticTrialReportBackInspectionAction({
        enabled: false,
        choiceKey: "workflowClarity",
        inspectedChoiceKeys: []
      })
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReportBackInspectionAction({
        enabled: true,
        choiceKey: "workflowClarity",
        inspectedChoiceKeys: []
      })
    ).toMatchObject({
      kind: "inspect_report_back_choice",
      choiceKey: "workflowClarity",
      actionLabel: "Open workflow entry"
    });
    expect(
      deriveCaseProofSyntheticTrialReportBackInspectionAction({
        enabled: true,
        choiceKey: "workflowClarity",
        inspectedChoiceKeys: ["workflowClarity"]
      })
    ).toMatchObject({
      kind: "record_report_back_choice",
      choiceKey: "workflowClarity",
      actionLabel: "Answer this report-back choice"
    });
    expect(
      deriveCaseProofSyntheticTrialReportBackInspectionAction({
        enabled: true,
        choiceKey: null,
        inspectedChoiceKeys: []
      })
    ).toBeNull();
  });

  it("does not invent inspection across actor, workspace, or category changes", () => {
    const recorded = recordCaseProofSyntheticTrialReportBackInspection(
      EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_STATE,
      actorKey,
      workspaceId,
      "workflowClarity"
    );
    expect(scopedCaseProofSyntheticTrialReportBackInspection(recorded, actorKey, workspaceId)).toEqual([
      "workflowClarity"
    ]);
    expect(scopedCaseProofSyntheticTrialReportBackInspection(recorded, "other-actor", workspaceId)).toEqual(
      []
    );
    expect(scopedCaseProofSyntheticTrialReportBackInspection(recorded, actorKey, "other-workspace")).toEqual(
      []
    );
    expect(
      bindCaseProofSyntheticTrialReportBackInspection(recorded, "other-actor", workspaceId)
        .inspectedChoiceKeys
    ).toEqual([]);
    expect(canChangeCaseProofSyntheticTrialReportBackChoice("workflowClarity", recorded.inspectedChoiceKeys)).toBe(
      true
    );
    expect(
      canChangeCaseProofSyntheticTrialReportBackChoice("packetEvidenceClarity", recorded.inspectedChoiceKeys)
    ).toBe(false);
  });

  it("keeps save fail-closed unless each changed choice was inspected", () => {
    const inspected = ["workflowClarity"] as const;
    const draft = { ...unanswered, workflowClarity: "clear" as const };
    expect(canSaveCaseProofSyntheticTrialReportBackChoices(unanswered, draft, inspected)).toBe(true);
    expect(
      canSaveCaseProofSyntheticTrialReportBackChoices(
        unanswered,
        { ...draft, packetEvidenceClarity: "needs_follow_up" },
        inspected
      )
    ).toBe(false);
    expect(canSaveCaseProofSyntheticTrialReportBackChoices(unanswered, unanswered, [])).toBe(true);
    expect(nextReportBackInspectionChoiceKey(unanswered)).toBe("workflowClarity");
    expect(nextReportBackInspectionChoiceKey(draft)).toBe("packetEvidenceClarity");
    expect(
      nextReportBackInspectionChoiceKey({
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      })
    ).toBeNull();
  });

  it("keeps inspect-then-answer copy free of identity, tokens, codes, and provider facts", () => {
    const copy = (
      [
        "workflowClarity",
        "packetEvidenceClarity",
        "missingInformationClarity",
        "routeOwnerClarity",
        "trialReadoutClarity"
      ] as const
    )
      .map((choiceKey) => getCaseProofSyntheticTrialReportBackInspectionStep(choiceKey))
      .flatMap((step) => [step.inspectTitle, step.inspectDetail, step.recordTitle, step.recordDetail])
      .join(" ");
    expect(copy).not.toMatch(/actor|email|token|claim code|OIDC|JWKS|identity verified|access verified/iu);
    expect(copy).toContain("not identity proof");
  });
});
