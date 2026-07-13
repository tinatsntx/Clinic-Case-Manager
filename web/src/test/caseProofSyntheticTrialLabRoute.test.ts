import { describe, expect, it } from "vitest";
import { projectCaseProofSyntheticTrialManualLabRoute } from "../domain/caseProofSyntheticTrialLabRoute";
import type { CaseProofSyntheticTrialLabRoute } from "../types";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const labDirectoryEntryId = "22222222-2222-4222-8222-222222222222";
const summaryIds = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
  "00000000-0000-4000-8000-000000000003"
] as const;

function routeContract(): CaseProofSyntheticTrialLabRoute {
  return {
    workspaceId,
    labRoute: {
      labDirectoryEntryId,
      displayName: "Synthetic Review Lab",
      routeMode: "manual_review",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      synthetic: true
    },
    summaryBindings: summaryIds.map((summaryId, index) => ({
      summaryId,
      displayOrder: index + 1,
      labDirectoryEntryId
    }))
  };
}

describe("synthetic trial manual lab route projection", () => {
  it("projects only the minimized manual-review presentation for the exact selected binding", () => {
    const projection = projectCaseProofSyntheticTrialManualLabRoute(
      workspaceId,
      { summaryId: summaryIds[1], displayOrder: 2 },
      routeContract()
    );

    expect(projection).toEqual({
      displayName: "Synthetic Review Lab",
      routeMode: "manual_review",
      postureLabel: "Human review only",
      detail: "Manual packet preview only; seamless exchange remains unavailable."
    });
    expect(JSON.stringify(projection)).not.toContain(workspaceId);
    expect(JSON.stringify(projection)).not.toContain(labDirectoryEntryId);
    expect(JSON.stringify(projection)).not.toContain(summaryIds[1]);
  });

  it("fails closed for a workspace, summary ID, display-order, or lab binding mismatch", () => {
    const wrongWorkspace = "33333333-3333-4333-8333-333333333333";
    const wrongLabId = "44444444-4444-4444-8444-444444444444";
    const cases: Array<[
      string,
      Parameters<typeof projectCaseProofSyntheticTrialManualLabRoute>
    ]> = [
      [
        "workspace mismatch",
        [wrongWorkspace, { summaryId: summaryIds[0], displayOrder: 1 }, routeContract()]
      ],
      [
        "summary mismatch",
        [workspaceId, { summaryId: wrongWorkspace, displayOrder: 1 }, routeContract()]
      ],
      [
        "display-order mismatch",
        [workspaceId, { summaryId: summaryIds[0], displayOrder: 2 }, routeContract()]
      ],
      [
        "lab binding mismatch",
        [
          workspaceId,
          { summaryId: summaryIds[0], displayOrder: 1 },
          {
            ...routeContract(),
            summaryBindings: routeContract().summaryBindings.map((binding, index) =>
              index === 0 ? { ...binding, labDirectoryEntryId: wrongLabId } : binding
            )
          }
        ]
      ]
    ];

    for (const [_label, args] of cases) {
      expect(projectCaseProofSyntheticTrialManualLabRoute(...args)).toBeNull();
    }
  });

  it("does not trust a matching display name when the route contract is ambiguous or non-manual", () => {
    const duplicateBinding = routeContract();
    duplicateBinding.summaryBindings = [
      duplicateBinding.summaryBindings[0]!,
      duplicateBinding.summaryBindings[0]!,
      duplicateBinding.summaryBindings[2]!
    ];
    const seamlessRoute = routeContract() as unknown as {
      labRoute: { seamlessExchangeEligible: boolean };
    };
    seamlessRoute.labRoute.seamlessExchangeEligible = true;
    const renamedRoute = routeContract();
    renamedRoute.labRoute.displayName = "Synthetic Review Lab Copy";

    expect(
      projectCaseProofSyntheticTrialManualLabRoute(
        workspaceId,
        { summaryId: summaryIds[0], displayOrder: 1 },
        duplicateBinding
      )
    ).toBeNull();
    expect(
      projectCaseProofSyntheticTrialManualLabRoute(
        workspaceId,
        { summaryId: summaryIds[0], displayOrder: 1 },
        renamedRoute
      )
    ).toBeNull();
    expect(
      projectCaseProofSyntheticTrialManualLabRoute(
        workspaceId,
        { summaryId: summaryIds[0], displayOrder: 1 },
        seamlessRoute as unknown as CaseProofSyntheticTrialLabRoute
      )
    ).toBeNull();
  });

  it("fails closed while route state is loading or unavailable", () => {
    const selectedSummary = { summaryId: summaryIds[0], displayOrder: 1 };
    expect(projectCaseProofSyntheticTrialManualLabRoute(workspaceId, selectedSummary, undefined)).toBeNull();
    expect(projectCaseProofSyntheticTrialManualLabRoute(workspaceId, selectedSummary, null)).toBeNull();
  });
});
