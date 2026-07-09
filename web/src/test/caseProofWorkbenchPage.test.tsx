import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaseProofPage } from "../pages/CaseProofPage";
import type { CaseProofAccountScope, CaseProofLabDirectoryEntry } from "../types";

const accountScopes = [
  {
    accountId: "acct-synthetic-clinic",
    accountKind: "doctor_office",
    userId: "synthetic-operator",
    membershipRole: "operator"
  }
] as CaseProofAccountScope[];

const labDirectoryEntries = [
  {
    id: "lab.synthetic-ready",
    entryKind: "caseproof_lab",
    displayName: "Synthetic Ready Lab",
    connectionStatus: "connected",
    caseProofVerificationStatus: "verified",
    manualPacketAllowed: true,
    seamlessExchangeEligible: true,
    synthetic: true
  }
] as CaseProofLabDirectoryEntry[];

function renderCaseProofPage() {
  return render(
    <CaseProofPage
      backendConnected
      backendService="sync-backend"
      accountScopes={accountScopes}
      labDirectoryEntries={labDirectoryEntries}
      labDirectoryError={false}
      lastRefreshedAt="2026-07-09T20:00:00.000Z"
      webBuildLabel="synthetic-build"
      onOpenSettings={vi.fn()}
    />
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CaseProof synthetic trial workbench page", () => {
  it("switches synthetic packets and navigates every visible module stage without runtime controls", () => {
    renderCaseProofPage();

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const inbox = within(workbench).getByLabelText("Synthetic demo packet inbox");
    const detail = within(workbench).getByRole("region", { name: "Selected synthetic packet detail" });
    const filters = within(workbench).getByRole("group", { name: "Synthetic packet filters" });

    expect(within(filters).getAllByRole("button")).toHaveLength(4);
    expect(within(filters).getByRole("button", { name: "All 3" })).toHaveAttribute("aria-pressed", "true");

    const needsInfoFilter = within(filters).getByRole("button", { name: "Needs info 1" });
    needsInfoFilter.focus();
    fireEvent.click(needsInfoFilter);
    expect(needsInfoFilter).toHaveFocus();
    expect(within(inbox).getAllByRole("button")).toHaveLength(1);
    expect(within(inbox).queryByRole("button", { name: "Open SYN-TRIAL-001" })).not.toBeInTheDocument();
    expect(within(detail).getByRole("heading", { name: "SYN-TRIAL-002" })).toBeInTheDocument();
    expect(within(detail).getByText("Finish note needs detail")).toBeInTheDocument();
    expect(within(detail).getByText("Blocked by missing information")).toBeInTheDocument();
    expect(within(detail).getByText("Clinic follow-up needed")).toBeInTheDocument();
    const needsInformationJourney = within(detail).getByLabelText("Selected packet journey");
    expect(within(needsInformationJourney).getAllByRole("listitem")).toHaveLength(5);
    expect(within(needsInformationJourney).getByText("Current step")).toBeInTheDocument();

    fireEvent.click(within(filters).getByRole("button", { name: "Blocked 1" }));
    expect(within(inbox).getAllByRole("button")).toHaveLength(1);
    expect(within(detail).getByRole("heading", { name: "SYN-TRIAL-003" })).toBeInTheDocument();
    expect(within(detail).getByText("Blocked by route gate")).toBeInTheDocument();
    expect(within(detail).getByText("Owner route review")).toBeInTheDocument();
    expect(within(detail).getByText("Owner review")).toBeInTheDocument();

    fireEvent.click(within(filters).getByRole("button", { name: "All 3" }));
    expect(within(inbox).getAllByRole("button")).toHaveLength(3);

    const navigator = screen.getByRole("region", { name: "CaseProof module sections" });
    const stages = within(navigator).getByRole("group", { name: "CaseProof journey stages" });
    const phaseSections = [
      {
        phase: "Start",
        labels: [
          "Trial Lab Start Here",
          "Trial Workspace Entry Draft",
          "Trial Workspace",
          "Lab Onboarding Flow",
          "Guided Onboarding"
        ]
      },
      {
        phase: "Demo",
        labels: ["Synthetic Demo Workflow", "Case Packets", "Missing Info", "External Exchange Drafts"]
      },
      {
        phase: "Review",
        labels: ["Trial Evaluation", "Self-Guided Review", "Trial Readout", "Trial Outcome Brief"]
      },
      {
        phase: "Staging",
        labels: ["Trial Decision Brief", "Controlled Staging Readiness", "Production Pilot Gate Review"]
      },
      {
        phase: "Status",
        labels: ["Overview/Readiness", "Accounts", "Labs", "Gates/Setup", "Next Safe Action"]
      }
    ];

    for (const phaseSection of phaseSections) {
      fireEvent.click(within(stages).getByRole("button", { name: phaseSection.phase }));
      expect(within(stages).getByRole("button", { name: phaseSection.phase })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      for (const sectionLabel of phaseSection.labels) {
        expect(within(navigator).getByRole("button", { name: sectionLabel })).toBeInTheDocument();
      }
    }

    fireEvent.click(within(stages).getByRole("button", { name: "Demo" }));
    fireEvent.click(within(navigator).getByRole("button", { name: "Case Packets" }));
    expect(screen.getByRole("region", { name: "CaseProof case packets section" })).toHaveFocus();

    expect(within(workbench).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("combobox")).not.toBeInTheDocument();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
    expect(
      within(workbench).queryByRole("button", {
        name: /save|send|upload|download|approve|provision|deliver invite|create account|route case|start staging|start pilot|enable production|run ai/i
      })
    ).not.toBeInTheDocument();
  });

  it("prepares a workspace entry preview and runs a focus-safe demo without side effects", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    renderCaseProofPage();

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(workspacePreview).getByText("Synthetic Lab Alpha")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Read-only | Not saved")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("No workspace, account, membership, invite, or delivery state is created.")).toBeInTheDocument();
    expect(within(workspacePreview).queryByRole("button", { name: "Begin guided demo" })).not.toBeInTheDocument();

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    const preparedPreview = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    expect(preparedPreview).toHaveFocus();
    expect(within(preparedPreview).getByText("Synthetic Lab Alpha trial preview")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Not created or delivered")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Not provisioned")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Blocked pending owner evidence")).toBeInTheDocument();
    expect(
      within(preparedPreview).getByRole("list", { name: "Workspace entry preview checklist" })
    ).toBeInTheDocument();

    fireEvent.click(within(preparedPreview).getByRole("button", { name: "Begin guided demo" }));
    const guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    const intakeHeading = within(guidedReview).getByRole("heading", {
      name: "Confirm the synthetic clinic, lab, case type, and intake stage."
    });
    expect(intakeHeading).toHaveFocus();
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(1);
    expect(within(guidedReview).getByText("Step 1 of 5")).toBeInTheDocument();
    expect(within(guidedReview).getByText("Workspace context is synthetic and not saved.")).toBeInTheDocument();

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Compare every required item before moving to route posture."
      })
    ).toHaveFocus();
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(2);
    expect(within(guidedReview).getByText("4 of 4 required items present")).toBeInTheDocument();

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Open guided step 4: Route draft" }));
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Inspect the draft route posture without changing it."
      })
    ).toHaveFocus();
    fireEvent.click(within(guidedReview).getByRole("button", { name: "Previous" }));
    expect(
      within(guidedReview).getByRole("heading", { name: "Check whether a human follow-up is needed." })
    ).toHaveFocus();

    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    expect(within(workbench).queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    expect(within(workspacePreview).getByText("Synthetic Lab Beta")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(
      within(workspacePreview).queryByRole("region", { name: "Prepared synthetic workspace entry preview" })
    ).not.toBeInTheDocument();

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    const betaPreview = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    expect(within(betaPreview).getByText("Synthetic Lab Beta trial preview")).toBeInTheDocument();
    fireEvent.click(within(betaPreview).getByRole("button", { name: "Begin guided demo" }));
    const restartedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(within(restartedReview).getByRole("button", { name: "Next step" }));
    }

    expect(
      within(restartedReview).getByRole("heading", { name: "Confirm who owns the next decision." })
    ).toHaveFocus();
    expect(within(restartedReview).getByText("Final human-review step reached")).toBeInTheDocument();
    expect(
      within(restartedReview).getByText("Next safe action: Review missing-information draft")
    ).toBeInTheDocument();
    expect(within(restartedReview).getByText("Demo progress is transient; no workspace, invite, packet, route, or review state is created.")).toBeInTheDocument();

    fireEvent.click(within(restartedReview).getByRole("button", { name: "Restart demo" }));
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(1);
    expect(
      within(restartedReview).getByRole("heading", {
        name: "Confirm the synthetic clinic, lab, case type, and intake stage."
      })
    ).toHaveFocus();

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Reset preview" }));
    expect(within(workbench).queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    expect(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" })).toHaveFocus();

    expect(storageWrite).not.toHaveBeenCalled();
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
  });
});
