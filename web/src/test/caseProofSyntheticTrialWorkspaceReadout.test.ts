import { describe, expect, it } from "vitest";
import {
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialCaseSummary,
  type CaseProofSyntheticTrialReviewProgress
} from "../types";
import { deriveCaseProofSyntheticTrialWorkspaceReadout } from "../domain/caseProofSyntheticTrialWorkspaceReadout";

const workspaceId = "synthetic-workspace";
const summaries: readonly CaseProofSyntheticTrialCaseSummary[] = [
  {
    summaryId: "summary-one",
    displayOrder: 1,
    summaryLabel: "Synthetic crown review",
    caseType: "Crown",
    workflowStatus: "needs_review",
    priority: "urgent",
    readinessStatus: "missing_information"
  },
  {
    summaryId: "summary-two",
    displayOrder: 2,
    summaryLabel: "Synthetic bridge review",
    caseType: "Bridge",
    workflowStatus: "ready",
    priority: "routine",
    readinessStatus: "ready_for_review"
  },
  {
    summaryId: "summary-three",
    displayOrder: 3,
    summaryLabel: "Synthetic reference",
    caseType: "Night guard",
    workflowStatus: "completed",
    priority: "routine",
    readinessStatus: "reference_complete"
  }
];

function progressRecords(
  completedByDisplayOrder: Readonly<
    Partial<Record<number, readonly (typeof CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS)[number][]>>
  > = {}
): readonly CaseProofSyntheticTrialReviewProgress[] {
  return summaries.map((summary) => ({
    workspaceId,
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    completedCheckpointIds: completedByDisplayOrder[summary.displayOrder] ?? [],
    revision: completedByDisplayOrder[summary.displayOrder]?.length ?? 0
  }));
}

describe("CaseProof synthetic trial workspace readout", () => {
  it("projects canonical packet rows, readiness distribution, and the first missing checkpoint", () => {
    const readout = deriveCaseProofSyntheticTrialWorkspaceReadout(
      [summaries[2]!, summaries[0]!, summaries[1]!],
      [
        progressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })[2]!,
        progressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })[0]!,
        progressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })[1]!
      ]
    );

    expect(readout).toMatchObject({
      recordedCheckpoints: 7,
      totalCheckpoints: 15,
      fullyRecordedPackets: 1,
      totalPackets: 3,
      allCheckpointsRecorded: false,
      distribution: {
        needsInformation: 1,
        readyForReview: 1,
        referenceComplete: 1
      },
      nextAction: {
        kind: "continue_packet_review",
        packetDisplayOrder: 2,
        packetLabel: "SYN-TRIAL-002",
        checkpointId: "missing",
        checkpointLabel: "Missing information"
      }
    });
    expect(readout?.packets.map((packet) => packet.packetLabel)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(readout?.packets.map((packet) => packet.recordedCheckpoints)).toEqual([5, 2, 0]);
    expect(readout?.packets[1]).toMatchObject({
      summaryLabel: "Synthetic bridge review",
      caseTypeLabel: "Bridge",
      readinessLabel: "Ready for review",
      firstMissingCheckpointLabel: "Missing information"
    });
  });

  it("derives report-back as the single next action only after all fifteen checkpoints are recorded", () => {
    const readout = deriveCaseProofSyntheticTrialWorkspaceReadout(
      summaries,
      progressRecords({
        1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
        2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
        3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
      })
    );

    expect(readout).toMatchObject({
      recordedCheckpoints: 15,
      fullyRecordedPackets: 3,
      allCheckpointsRecorded: true,
      nextAction: { kind: "open_report_back" }
    });
    expect(readout?.packets.every((packet) => packet.allCheckpointsRecorded)).toBe(true);
    expect(readout?.packets.every((packet) => packet.firstMissingCheckpoint === null)).toBe(true);
  });

  it("fails closed for partial, malformed, mismatched, and cross-workspace state", () => {
    expect(deriveCaseProofSyntheticTrialWorkspaceReadout(summaries.slice(0, 2), progressRecords())).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialWorkspaceReadout(
        summaries,
        progressRecords().map((entry, index) =>
          index === 0 ? ({ ...entry, unexpected: "invalid" } as never) : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialWorkspaceReadout(
        summaries,
        progressRecords().map((entry, index) =>
          index === 1 ? { ...entry, summaryId: summaries[2]!.summaryId } : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialWorkspaceReadout(
        summaries,
        progressRecords().map((entry, index) =>
          index === 2 ? { ...entry, workspaceId: "other-workspace" } : entry
        )
      )
    ).toBeNull();
  });

  it("does not mutate inputs and deeply freezes the projected workspace state", () => {
    const inputSummaries = summaries.map((summary) => ({ ...summary }));
    const inputProgress = progressRecords({ 1: ["intake"] }).map((entry) => ({
      ...entry,
      completedCheckpointIds: [...entry.completedCheckpointIds]
    }));
    const before = JSON.stringify({ inputSummaries, inputProgress });
    const readout = deriveCaseProofSyntheticTrialWorkspaceReadout(inputSummaries, inputProgress);

    expect(readout).not.toBeNull();
    expect(Object.isFrozen(readout)).toBe(true);
    expect(Object.isFrozen(readout?.packets)).toBe(true);
    expect(Object.isFrozen(readout?.distribution)).toBe(true);
    expect(Object.isFrozen(readout?.nextAction)).toBe(true);
    expect(readout?.packets.every((packet) => Object.isFrozen(packet))).toBe(true);
    expect(() => {
      (readout!.packets[0] as { recordedCheckpoints: number }).recordedCheckpoints = 99;
    }).toThrow();
    expect(JSON.stringify({ inputSummaries, inputProgress })).toBe(before);
    expect(JSON.stringify(readout)).not.toMatch(/summary-one|workspace|patient|provider|ocr|token|email|approval/i);
  });
});
