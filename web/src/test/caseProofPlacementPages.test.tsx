import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { DashboardPage } from "../pages/DashboardPage";
import { ExecutiveReportPage } from "../pages/ExecutiveReportPage";
import { SettingsPage } from "../pages/SettingsPage";

function expectReviewToReadoutBridgeAbsent() {
  expect(screen.queryByRole("button", { name: "Continue to Trial Readout" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Review-To-Readout Handoff to Trial Readout" })
  ).not.toBeInTheDocument();
}

function expectCaseProofAbsent(container: HTMLElement) {
  expect(container.textContent).not.toMatch(/CaseProof/i);
  expect(screen.queryByText("Synthetic Trial Workbench")).not.toBeInTheDocument();
  expect(screen.queryByText("Demo packet inbox")).not.toBeInTheDocument();
  expect(screen.queryByText("Guided module navigator")).not.toBeInTheDocument();
  expect(screen.queryByText("Packet journey")).not.toBeInTheDocument();
  expect(screen.queryByText("Trial workspace entry draft")).not.toBeInTheDocument();
  expect(screen.queryByText("Entry preview ready")).not.toBeInTheDocument();
  expect(screen.queryByText("Prepare entry preview")).not.toBeInTheDocument();
  expect(screen.queryByText("Saved locally")).not.toBeInTheDocument();
  expect(screen.queryByText("Local saving available")).not.toBeInTheDocument();
  expect(screen.queryByText("Preset changed")).not.toBeInTheDocument();
  expect(screen.queryByText("Save draft locally")).not.toBeInTheDocument();
  expect(screen.queryByText("Open saved draft")).not.toBeInTheDocument();
  expect(screen.queryByText("Remove saved draft")).not.toBeInTheDocument();
  expect(screen.queryByText("Prepare new preview")).not.toBeInTheDocument();
  expect(screen.queryByText("Continue saved demo")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open Trial Readout" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Guided demo to Trial Readout handoff" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open Report-Back Checklist" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Trial Readout to report-back handoff" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Trial Report-Back to readiness questions handoff" })
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue to Trial Evaluation" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Trial Readiness Questions to evaluation handoff" })
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue to Trial Evaluation Scorecard" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue to Trial Review Worksheet" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue to Self-Guided Review" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continue to Review-To-Readout Handoff" })).not.toBeInTheDocument();
  expectReviewToReadoutBridgeAbsent();
  expect(screen.queryByRole("region", { name: "CaseProof demo start" })).not.toBeInTheDocument();
  expect(screen.queryByText("Trial Milestone Map")).not.toBeInTheDocument();
  expect(screen.queryByText("Milestone Path")).not.toBeInTheDocument();
  expect(screen.queryByText("Milestone Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Trial Runway Summary")).not.toBeInTheDocument();
  expect(screen.queryByText("Review Runway")).not.toBeInTheDocument();
  expect(screen.queryByText("Runway Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Trial Workspace Setup Snapshot")).not.toBeInTheDocument();
  expect(screen.queryByText("Workspace Snapshot")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Lab Invite Readiness")).not.toBeInTheDocument();
  expect(screen.queryByText("Invite Readiness")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Invite Actions")).not.toBeInTheDocument();
  expect(screen.queryByText("Lab Onboarding Flow")).not.toBeInTheDocument();
  expect(screen.queryByText("Onboarding Path")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Onboarding Actions")).not.toBeInTheDocument();
  expect(screen.queryByText("Setup Checklist Guide")).not.toBeInTheDocument();
  expect(screen.queryByText("Checklist Path")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Checklist State")).not.toBeInTheDocument();
  expect(screen.queryByText("Quick Answers")).not.toBeInTheDocument();
  expect(screen.queryByText("What is CaseProof?")).not.toBeInTheDocument();
  expect(screen.queryByText("Where do I learn more?")).not.toBeInTheDocument();
  expect(screen.queryByText("Trial Evaluation Scorecard")).not.toBeInTheDocument();
  expect(screen.queryByText("Evaluation Signals")).not.toBeInTheDocument();
  expect(screen.queryByText("Scorecard Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Trial Review Worksheet")).not.toBeInTheDocument();
  expect(screen.queryByText("Review Worksheet")).not.toBeInTheDocument();
  expect(screen.queryByText("Worksheet Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Review-To-Readout Handoff")).not.toBeInTheDocument();
  expect(screen.queryByText("Handoff Steps")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Handoff Actions")).not.toBeInTheDocument();
  expect(screen.queryByText("Readout-To-Decision Brief")).not.toBeInTheDocument();
  expect(screen.queryByText("Decision Prep")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Decision Actions")).not.toBeInTheDocument();
  expect(screen.queryByText("Controlled Staging Demo Readiness")).not.toBeInTheDocument();
  expect(screen.queryByText("Demo Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Controlled Staging Demo Review")).not.toBeInTheDocument();
  expect(screen.queryByText("Review Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Production Pilot Gate Review")).not.toBeInTheDocument();
  expect(screen.queryByText("Gate Review Packet")).not.toBeInTheDocument();
  expect(screen.queryByText("Launch Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Pilot Gate Next Action")).not.toBeInTheDocument();
  expect(screen.queryByText("Next Action Packet")).not.toBeInTheDocument();
  expect(screen.queryByText("Closed Runtime Actions")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: /CaseProof/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CaseProof/i })).not.toBeInTheDocument();
}

describe("CaseProof page placement boundaries", () => {
  it("keeps the Dashboard directly mounted surface to one compact CaseProof module shortcut", () => {
    const openCaseProof = vi.fn();

    render(
      <DashboardPage
        cases={[]}
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        health={{ ok: true, service: "sync-backend", time: "2026-07-04T12:00:00.000Z" }}
        iphoneDashboardSnapshot={null}
        lastRefreshedAt={null}
        stale={false}
        onOpenCase={vi.fn()}
        onOpenCaseQueue={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenPatients={vi.fn()}
        onOpenCaseProof={openCaseProof}
        onOpenExecutiveReport={vi.fn()}
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open synced patients" })).toBeInTheDocument();
    const caseProofButton = screen.getByRole("button", { name: "Open CaseProof module" });
    expect(caseProofButton).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /CaseProof/i })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: /CaseProof/i })).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof section map")).not.toBeInTheDocument();
    expect(screen.queryByText("Synthetic Trial Workbench")).not.toBeInTheDocument();
    expect(screen.queryByText("Demo packet inbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Guided module navigator")).not.toBeInTheDocument();
    expect(screen.queryByText("Packet journey")).not.toBeInTheDocument();
    expect(screen.queryByText("Trial workspace entry draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Entry preview ready")).not.toBeInTheDocument();
    expect(screen.queryByText("Prepare entry preview")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved locally")).not.toBeInTheDocument();
    expect(screen.queryByText("Local saving available")).not.toBeInTheDocument();
    expect(screen.queryByText("Preset changed")).not.toBeInTheDocument();
    expect(screen.queryByText("Save draft locally")).not.toBeInTheDocument();
    expect(screen.queryByText("Open saved draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Remove saved draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Prepare new preview")).not.toBeInTheDocument();
    expect(screen.queryByText("Continue saved demo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Trial Readout" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Guided demo to Trial Readout handoff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Report-Back Checklist" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Trial Readout to report-back handoff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Trial Report-Back to readiness questions handoff" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to Trial Evaluation" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Trial Readiness Questions to evaluation handoff" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to Trial Evaluation Scorecard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to Trial Review Worksheet" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to Self-Guided Review" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to Review-To-Readout Handoff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof demo start" })).not.toBeInTheDocument();
    expect(screen.queryByText("Trial Milestone Map")).not.toBeInTheDocument();
    expect(screen.queryByText("Milestone Path")).not.toBeInTheDocument();
    expect(screen.queryByText("Milestone Boundaries")).not.toBeInTheDocument();
    expect(screen.queryByText("Synthetic Demo Workflow")).not.toBeInTheDocument();
    expect(screen.queryByText("External Exchange Drafts")).not.toBeInTheDocument();
    expect(screen.queryByText("Getting Started")).not.toBeInTheDocument();
    expect(screen.queryByText("Trial Runway Summary")).not.toBeInTheDocument();
    expect(screen.queryByText("Trial Workspace Setup Snapshot")).not.toBeInTheDocument();
    expect(screen.queryByText("Lab Invite Readiness")).not.toBeInTheDocument();
    expect(screen.queryByText("Lab Onboarding Flow")).not.toBeInTheDocument();
    expect(screen.queryByText("Setup Checklist Guide")).not.toBeInTheDocument();
    expect(screen.queryByText("Quick Answers")).not.toBeInTheDocument();
    expect(screen.queryByText("Trial Evaluation Scorecard")).not.toBeInTheDocument();
    expect(screen.queryByText("Evaluation Signals")).not.toBeInTheDocument();
    expect(screen.queryByText("Scorecard Boundaries")).not.toBeInTheDocument();
    expect(screen.queryByText("Trial Review Worksheet")).not.toBeInTheDocument();
    expect(screen.queryByText("Review Worksheet")).not.toBeInTheDocument();
    expect(screen.queryByText("Worksheet Boundaries")).not.toBeInTheDocument();
    expect(screen.queryByText("Review-To-Readout Handoff")).not.toBeInTheDocument();
    expect(screen.queryByText("Handoff Steps")).not.toBeInTheDocument();
    expect(screen.queryByText("Closed Handoff Actions")).not.toBeInTheDocument();
    expect(screen.queryByText("Readout-To-Decision Brief")).not.toBeInTheDocument();
    expect(screen.queryByText("Decision Prep")).not.toBeInTheDocument();
    expect(screen.queryByText("Closed Decision Actions")).not.toBeInTheDocument();
    expect(screen.queryByText("Controlled Staging Demo Readiness")).not.toBeInTheDocument();
    expect(screen.queryByText("Controlled Staging Demo Review")).not.toBeInTheDocument();
    expect(screen.queryByText("Production Pilot Gate Review")).not.toBeInTheDocument();
    expect(screen.queryByText("Pilot Gate Next Action")).not.toBeInTheDocument();
    fireEvent.click(caseProofButton);
    expect(openCaseProof).toHaveBeenCalledTimes(1);
  });

  it("keeps the Executive Report directly mounted surface CaseProof-free", () => {
    const { container } = render(
      <ExecutiveReportPage cases={[]} iphoneDashboardSnapshot={null} turnaroundSettings={defaultCdlTurnaroundRuleSettings()} />
    );

    expect(screen.getByRole("heading", { name: "Executive Report" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Executive report preview" })).toBeInTheDocument();
    expectCaseProofAbsent(container);
  });

  it("keeps the Settings directly mounted surface free of the Review-To-Readout bridge", () => {
    const { container } = render(
      <SettingsPage
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        onOpenReports={vi.fn()}
        backendConnected={true}
        backendService="sync-backend"
        doctorContactsAvailable={false}
        pendingReviewsAvailable={false}
        patientsAvailable={false}
        taskItemsAvailable={false}
        operationalAssetsAvailable={false}
        caseProofAccountScopes={null}
        caseProofLabDirectoryEntries={null}
        caseProofLabDirectoryError={false}
        lastRefreshedAt={null}
        webBuildLabel="test"
      />
    );

    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(container.textContent).toMatch(/CaseProof readiness/i);
    expectReviewToReadoutBridgeAbsent();
  });
});
