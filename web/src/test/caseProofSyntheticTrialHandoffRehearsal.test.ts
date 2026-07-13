import { describe, expect, it } from "vitest";
import {
  deriveCaseProofSyntheticTrialHandoffRehearsalQueue,
  getCaseProofSyntheticTrialHandoffRehearsalNextState,
  getCaseProofSyntheticTrialHandoffRehearsalStateLabel
} from "../domain/caseProofSyntheticTrialHandoffRehearsal";
import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialLabRoute
} from "../types";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const labDirectoryEntryId = "33333333-3333-4333-8333-333333333333";
const summaries: readonly CaseProofSyntheticTrialCaseSummary[] = [
  {
    summaryId: "00000000-0000-4000-8000-000000000001",
    displayOrder: 1,
    summaryLabel: "Demo crown readiness review",
    caseType: "Crown",
    workflowStatus: "needs_review",
    priority: "urgent",
    readinessStatus: "missing_information"
  },
  {
    summaryId: "00000000-0000-4000-8000-000000000002",
    displayOrder: 2,
    summaryLabel: "Demo bridge route review",
    caseType: "Bridge",
    workflowStatus: "ready",
    priority: "routine",
    readinessStatus: "ready_for_review"
  },
  {
    summaryId: "00000000-0000-4000-8000-000000000003",
    displayOrder: 3,
    summaryLabel: "Completed demo reference",
    caseType: "Night guard",
    workflowStatus: "completed",
    priority: "routine",
    readinessStatus: "reference_complete"
  }
];
const labRoute: CaseProofSyntheticTrialLabRoute = {
  workspaceId,
  labRoute: {
    labDirectoryEntryId,
    displayName: "Synthetic Review Lab",
    routeMode: "manual_review",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    synthetic: true
  },
  summaryBindings: summaries.map((summary) => ({
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    labDirectoryEntryId
  }))
};
const rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[] = [
  {
    workspaceId,
    summaryId: summaries[0]!.summaryId,
    displayOrder: 1,
    labDirectoryEntryId,
    state: "rehearsal_recorded",
    followUpRequired: true,
    revision: 2
  },
  {
    workspaceId,
    summaryId: summaries[1]!.summaryId,
    displayOrder: 2,
    labDirectoryEntryId,
    state: "rehearsal_prepared",
    followUpRequired: false,
    revision: 1
  },
  {
    workspaceId,
    summaryId: summaries[2]!.summaryId,
    displayOrder: 3,
    labDirectoryEntryId,
    state: "not_started",
    followUpRequired: false,
    revision: 0
  }
];

describe("CaseProof synthetic trial handoff rehearsal queue", () => {
  it("derives the exact three-packet rehearsal continuation", () => {
    expect(
      deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
        workspaceId,
        summaries,
        labRoute,
        rehearsals
      )
    ).toMatchObject({
      workspaceId,
      preparedCount: 1,
      recordedCount: 1,
      allRecorded: false,
      firstPendingDisplayOrder: 2
    });
  });

  it.each([
    ["not_started", 1],
    ["rehearsal_prepared", 0],
    ["rehearsal_recorded", 3]
  ] as const)("fails closed for %s with revision %i", (state, revision) => {
    const malformed = rehearsals.map((rehearsal, index) =>
      index === 2 ? { ...rehearsal, state, revision } : rehearsal
    ) as readonly CaseProofSyntheticTrialHandoffRehearsal[];
    expect(
      deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
        workspaceId,
        summaries,
        labRoute,
        malformed
      )
    ).toBeNull();
  });

  it("fails closed on duplicate, unordered, workspace, summary, and lab-binding drift", () => {
    const cases: readonly (readonly CaseProofSyntheticTrialHandoffRehearsal[])[] = [
      [rehearsals[0]!, rehearsals[0]!, rehearsals[2]!],
      [rehearsals[1]!, rehearsals[0]!, rehearsals[2]!],
      rehearsals.map((rehearsal, index) =>
        index === 0 ? { ...rehearsal, workspaceId: "other" } : rehearsal
      ),
      rehearsals.map((rehearsal, index) =>
        index === 1 ? { ...rehearsal, summaryId: summaries[0]!.summaryId } : rehearsal
      ),
      rehearsals.map((rehearsal, index) =>
        index === 2 ? { ...rehearsal, labDirectoryEntryId: "other" } : rehearsal
      )
    ];
    for (const candidate of cases) {
      expect(
        deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
          workspaceId,
          summaries,
          labRoute,
          candidate
        )
      ).toBeNull();
    }
  });

  it("exposes only the two forward transitions and fixed display labels", () => {
    expect(getCaseProofSyntheticTrialHandoffRehearsalNextState("not_started")).toBe(
      "rehearsal_prepared"
    );
    expect(getCaseProofSyntheticTrialHandoffRehearsalNextState("rehearsal_prepared")).toBe(
      "rehearsal_recorded"
    );
    expect(getCaseProofSyntheticTrialHandoffRehearsalNextState("rehearsal_recorded")).toBeNull();
    expect(getCaseProofSyntheticTrialHandoffRehearsalStateLabel("not_started")).toBe("Not started");
    expect(getCaseProofSyntheticTrialHandoffRehearsalStateLabel("rehearsal_prepared")).toBe(
      "Prepared"
    );
    expect(getCaseProofSyntheticTrialHandoffRehearsalStateLabel("rehearsal_recorded")).toBe(
      "Recorded"
    );
  });
});
