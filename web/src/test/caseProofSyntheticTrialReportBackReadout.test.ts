import { describe, expect, it } from "vitest";
import type { CaseProofSyntheticTrialReportBack } from "../types";
import { deriveCaseProofSyntheticTrialReportBackReadout } from "../domain/caseProofSyntheticTrialReportBackReadout";

const workspaceId = "11111111-1111-4111-8111-111111111111";

function reportBack(
  values: Partial<Omit<CaseProofSyntheticTrialReportBack, "workspaceId" | "revision">> = {},
  revision = 0
): CaseProofSyntheticTrialReportBack {
  return {
    workspaceId,
    workflowClarity: "unanswered",
    packetEvidenceClarity: "unanswered",
    missingInformationClarity: "unanswered",
    routeOwnerClarity: "unanswered",
    trialReadoutClarity: "unanswered",
    revision,
    ...values
  };
}

describe("CaseProof synthetic trial report-back readout", () => {
  it("projects the unsaved server default without claiming persisted feedback", () => {
    expect(deriveCaseProofSyntheticTrialReportBackReadout(reportBack(), workspaceId)).toMatchObject({
      persisted: false,
      revision: 0,
      answeredCount: 0,
      clearCount: 0,
      needsFollowUpCount: 0,
      unansweredCount: 5,
      statusLabel: "Not saved",
      nextSafeQuestion: "How clear is the synthetic workflow entry?"
    });
  });

  it("summarizes saved fixed choices and prioritizes the first bounded follow-up", () => {
    const readout = deriveCaseProofSyntheticTrialReportBackReadout(
      reportBack(
        {
          workflowClarity: "clear",
          packetEvidenceClarity: "needs_follow_up",
          missingInformationClarity: "clear",
          routeOwnerClarity: "needs_follow_up"
        },
        3
      ),
      workspaceId
    );

    expect(readout).toMatchObject({
      persisted: true,
      revision: 3,
      answeredCount: 4,
      clearCount: 2,
      needsFollowUpCount: 2,
      unansweredCount: 1,
      statusLabel: "2 need follow-up",
      nextSafeQuestion: "What needs follow-up about packet evidence?"
    });
    expect(readout?.categories.map(({ label, choiceLabel }) => [label, choiceLabel])).toEqual([
      ["Synthetic workflow entry", "Clear"],
      ["Packet evidence", "Needs follow-up"],
      ["Missing-information cue", "Clear"],
      ["Route and owner posture", "Needs follow-up"],
      ["Trial readout", "Unanswered"]
    ]);
  });

  it("derives the controlled-staging question only after all five saved choices are clear", () => {
    expect(
      deriveCaseProofSyntheticTrialReportBackReadout(
        reportBack(
          {
            workflowClarity: "clear",
            packetEvidenceClarity: "clear",
            missingInformationClarity: "clear",
            routeOwnerClarity: "clear",
            trialReadoutClarity: "clear"
          },
          1
        ),
        workspaceId
      )
    ).toMatchObject({
      statusLabel: "All 5 clear",
      statusTone: "good",
      nextSafeQuestion: "Is a controlled staging demo worth scoping with Tina?"
    });
  });

  it("fails closed for cross-workspace, malformed, or impossible unsaved state", () => {
    expect(deriveCaseProofSyntheticTrialReportBackReadout(reportBack(), "other-workspace")).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReportBackReadout({ ...reportBack(), revision: -1 }, workspaceId)
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReportBackReadout(
        { ...reportBack(), workflowClarity: "invalid" as never },
        workspaceId
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReportBackReadout(
        reportBack({ workflowClarity: "clear" }, 0),
        workspaceId
      )
    ).toBeNull();
  });

  it("deeply freezes the bounded projection without mutating the input", () => {
    const input = reportBack({ workflowClarity: "clear" }, 1);
    const before = JSON.stringify(input);
    const readout = deriveCaseProofSyntheticTrialReportBackReadout(input, workspaceId);

    expect(Object.isFrozen(readout)).toBe(true);
    expect(Object.isFrozen(readout?.categories)).toBe(true);
    expect(readout?.categories.every((category) => Object.isFrozen(category))).toBe(true);
    expect(() => {
      (readout!.categories[0] as { choiceLabel: string }).choiceLabel = "Changed";
    }).toThrow();
    expect(JSON.stringify(input)).toBe(before);
    expect(JSON.stringify(readout)).not.toMatch(/patient|provider|email|token|approval|decision|note/iu);
  });
});
