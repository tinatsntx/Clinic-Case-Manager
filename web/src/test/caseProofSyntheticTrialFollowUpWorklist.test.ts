import { describe, expect, it } from "vitest";
import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReviewProgress
} from "../types";
import { deriveCaseProofSyntheticTrialFollowUpWorklist } from "../domain/caseProofSyntheticTrialFollowUpWorklist";

const workspaceId = "synthetic-workspace";
const summaries: readonly CaseProofSyntheticTrialCaseSummary[] = [
  { summaryId: "summary-one", displayOrder: 1, summaryLabel: "Crown", caseType: "Crown", workflowStatus: "needs_review", priority: "urgent", readinessStatus: "missing_information" },
  { summaryId: "summary-two", displayOrder: 2, summaryLabel: "Bridge", caseType: "Bridge", workflowStatus: "ready", priority: "routine", readinessStatus: "ready_for_review" },
  { summaryId: "summary-three", displayOrder: 3, summaryLabel: "Reference", caseType: "Night guard", workflowStatus: "completed", priority: "routine", readinessStatus: "reference_complete" }
];
const checkpoints = ["intake", "evidence", "missing", "route", "review"] as const;
const completeProgress: readonly CaseProofSyntheticTrialReviewProgress[] = summaries.map((summary) => ({
  workspaceId,
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  completedCheckpointIds: checkpoints,
  revision: 5
}));

function reportBack(values: Partial<Omit<CaseProofSyntheticTrialReportBack, "workspaceId" | "revision">> = {}, revision = 1): CaseProofSyntheticTrialReportBack {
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

describe("CaseProof synthetic trial follow-up worklist", () => {
  it("maps needs-follow-up before unanswered in canonical category order", () => {
    const worklist = deriveCaseProofSyntheticTrialFollowUpWorklist(
      reportBack({ workflowClarity: "needs_follow_up", packetEvidenceClarity: "clear", routeOwnerClarity: "needs_follow_up" }),
      workspaceId,
      summaries,
      completeProgress
    );

    expect(worklist).toMatchObject({ workspaceId, openItemCount: 4, statusLabel: "4 open items" });
    expect(worklist?.items.map((item) => [item.key, item.packetDisplayOrder, item.packetLabel, item.targetId, item.phase, item.actionLabel])).toEqual([
      ["workflowClarity", 1, "SYN-TRIAL-001", "caseproof-synthetic-workbench", "demo", "Review workflow entry"],
      ["routeOwnerClarity", 2, "SYN-TRIAL-002", "caseproof-exchange-drafts", "demo", "Review route and owner posture"],
      ["missingInformationClarity", 1, "SYN-TRIAL-001", "caseproof-missing-info", "demo", "Review missing information"],
      ["trialReadoutClarity", 3, "SYN-TRIAL-003", "caseproof-trial-readout", "review", "Review trial readout"]
    ]);
  });

  it("returns a valid empty worklist for all-clear saved feedback", () => {
    const worklist = deriveCaseProofSyntheticTrialFollowUpWorklist(
      reportBack({ workflowClarity: "clear", packetEvidenceClarity: "clear", missingInformationClarity: "clear", routeOwnerClarity: "clear", trialReadoutClarity: "clear" }),
      workspaceId,
      summaries,
      completeProgress
    );
    expect(worklist).toMatchObject({ openItemCount: 0, statusLabel: "All clear", items: [] });
  });

  it.each([
    ["unsaved", { ...reportBack(), revision: 0 }],
    ["workspace mismatch", { ...reportBack(), workspaceId: "other-workspace" }],
    ["partial summaries", reportBack(), summaries.slice(0, 2), completeProgress],
    ["partial progress", reportBack(), summaries, completeProgress.slice(0, 2)],
    [
      "cross-workspace progress",
      reportBack(),
      summaries,
      completeProgress.map((entry) => ({ ...entry, workspaceId: "other-workspace" }))
    ],
    [
      "incomplete progress",
      reportBack(),
      summaries,
      completeProgress.map((entry, index) =>
        index === 0 ? { ...entry, completedCheckpointIds: checkpoints.slice(0, 4) } : entry
      )
    ],
    ["malformed summary", reportBack(), summaries.map((summary, index) => index === 0 ? ({ ...summary, unexpected: true } as never) : summary), completeProgress],
    ["malformed progress", reportBack(), summaries, completeProgress.map((entry, index) => index === 0 ? ({ ...entry, completedCheckpointIds: ["intake", "intake"] } as never) : entry)],
    ["malformed choice", { ...reportBack(), workflowClarity: "maybe" }]
  ] as const)("fails closed for %s", (_label, input, inputSummaries = summaries, inputProgress = completeProgress) => {
    expect(deriveCaseProofSyntheticTrialFollowUpWorklist(input, workspaceId, inputSummaries, inputProgress)).toBeNull();
  });

  it("does not mutate inputs and deeply freezes the PHI-free output", () => {
    const inputReport = reportBack({ workflowClarity: "needs_follow_up" });
    const inputSummaries = summaries.map((summary) => ({ ...summary }));
    const inputProgress = completeProgress.map((entry) => ({ ...entry, completedCheckpointIds: [...entry.completedCheckpointIds] }));
    const before = JSON.stringify({ inputReport, inputSummaries, inputProgress });
    const worklist = deriveCaseProofSyntheticTrialFollowUpWorklist(inputReport, workspaceId, inputSummaries, inputProgress);

    expect(worklist).not.toBeNull();
    expect(Object.isFrozen(worklist)).toBe(true);
    expect(Object.isFrozen(worklist?.items)).toBe(true);
    expect(worklist?.items.every((item) => Object.isFrozen(item))).toBe(true);
    expect(() => { (worklist!.items[0] as { detail: string }).detail = "changed"; }).toThrow();
    expect(JSON.stringify({ inputReport, inputSummaries, inputProgress })).toBe(before);
    expect(JSON.stringify(worklist)).not.toMatch(/summary|patient|provider|ocr|token|email|phi|decision/i);
  });
});
