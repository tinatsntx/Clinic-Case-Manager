import { describe, expect, it } from "vitest";
import {
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialCaseSummary,
  type CaseProofSyntheticTrialReviewProgress
} from "../types";
import { deriveCaseProofSyntheticTrialReviewQueue } from "../domain/caseProofSyntheticTrialReviewQueue";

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
  completedByDisplayOrder: Readonly<Partial<Record<number, readonly (typeof CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS)[number][]>>> = {}
): readonly CaseProofSyntheticTrialReviewProgress[] {
  return summaries.map((summary) => ({
    workspaceId,
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    completedCheckpointIds: completedByDisplayOrder[summary.displayOrder] ?? [],
    revision: completedByDisplayOrder[summary.displayOrder]?.length ?? 0
  }));
}

describe("CaseProof synthetic trial review queue", () => {
  it("derives an empty immutable queue and first checkpoint", () => {
    const queue = deriveCaseProofSyntheticTrialReviewQueue(summaries, progressRecords());

    expect(queue).toMatchObject({
      recordedCheckpoints: 0,
      reviewedPackets: 0,
      firstIncompletePacketDisplayOrder: 1,
      firstMissingCheckpoint: "intake",
      allPacketsRecorded: false
    });
    expect(queue?.packets.map((packet) => packet.recordedCheckpoints)).toEqual([0, 0, 0]);
  });

  it("accepts reordered valid input while preserving canonical packet order", () => {
    const queue = deriveCaseProofSyntheticTrialReviewQueue(
      [summaries[2]!, summaries[0]!, summaries[1]!],
      [progressRecords()[2]!, progressRecords()[0]!, progressRecords()[1]!]
    );

    expect(queue?.packets.map((packet) => packet.displayOrder)).toEqual([1, 2, 3]);
    expect(queue?.packets.map((packet) => packet.firstMissingCheckpoint)).toEqual([
      "intake",
      "intake",
      "intake"
    ]);
  });

  it("advances through packets and checkpoints without treating recording as approval", () => {
    const queue = deriveCaseProofSyntheticTrialReviewQueue(
      summaries,
      progressRecords({
        1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
        2: ["intake", "evidence"],
        3: []
      })
    );

    expect(queue).toMatchObject({
      recordedCheckpoints: 7,
      reviewedPackets: 1,
      firstIncompletePacketDisplayOrder: 2,
      firstMissingCheckpoint: "missing",
      allPacketsRecorded: false
    });
    expect(queue?.packets.map((packet) => packet.reviewed)).toEqual([true, false, false]);
    expect(JSON.stringify(queue)).not.toMatch(/approval|approved|readiness|completion|patient|provider|ocr|token|email/i);
  });

  it("reports all recorded only after all fifteen checkpoints are present", () => {
    const queue = deriveCaseProofSyntheticTrialReviewQueue(
      summaries,
      progressRecords({
        1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
        2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
        3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
      })
    );

    expect(queue).toMatchObject({
      recordedCheckpoints: 15,
      reviewedPackets: 3,
      firstIncompletePacketDisplayOrder: null,
      firstMissingCheckpoint: null,
      allPacketsRecorded: true
    });
  });

  it("fails closed for incomplete, duplicate, mismatched, cross-workspace, and noncanonical input", () => {
    expect(deriveCaseProofSyntheticTrialReviewQueue(summaries.slice(0, 2), progressRecords())).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        [summaries[0]!, null as never, summaries[2]!],
        progressRecords()
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords().map((entry, index) =>
          index === 0 ? ({ ...entry, unexpected: "sensitive" } as never) : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        [{ ...summaries[0]!, displayOrder: 2 }, summaries[1]!, summaries[2]!],
        progressRecords()
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        [{ ...summaries[0]!, summaryId: summaries[1]!.summaryId }, summaries[1]!, summaries[2]!],
        progressRecords()
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords().map((entry, index) =>
          index === 1 ? { ...entry, summaryId: summaries[2]!.summaryId } : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords().map((entry, index) =>
          index === 2 ? { ...entry, workspaceId: "other-workspace" } : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords().map((entry, index) =>
          index === 0 ? { ...entry, revision: -1 } : entry
        )
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords({ 1: ["evidence", "intake"] })
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords({ 1: ["intake", "intake"] })
      )
    ).toBeNull();
    expect(
      deriveCaseProofSyntheticTrialReviewQueue(
        summaries,
        progressRecords({ 1: ["intake", "unknown" as never] })
      )
    ).toBeNull();
  });

  it("does not mutate inputs and deeply freezes the derived state", () => {
    const inputSummaries = summaries.map((summary) => ({ ...summary }));
    const inputProgress = progressRecords().map((entry) => ({
      ...entry,
      completedCheckpointIds: [...entry.completedCheckpointIds]
    }));
    const before = JSON.stringify({ inputSummaries, inputProgress });
    const queue = deriveCaseProofSyntheticTrialReviewQueue(inputSummaries, inputProgress);

    expect(queue).not.toBeNull();
    expect(Object.isFrozen(queue)).toBe(true);
    expect(Object.isFrozen(queue?.packets)).toBe(true);
    expect(queue?.packets.every((packet) => Object.isFrozen(packet))).toBe(true);
    expect(() => {
      (queue!.packets[0] as { recordedCheckpoints: number }).recordedCheckpoints = 99;
    }).toThrow();
    expect(JSON.stringify({ inputSummaries, inputProgress })).toBe(before);
  });
});
