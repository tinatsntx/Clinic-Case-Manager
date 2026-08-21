import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { DashboardPage } from "../pages/DashboardPage";
import { CaseProofPage } from "../pages/CaseProofPage";
import { ExecutiveReportPage } from "../pages/ExecutiveReportPage";
import { SettingsPage } from "../pages/SettingsPage";
import { SessionImprovementOutbox } from "../improvement/sessionImprovementOutbox";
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
  const view = render(
    <CaseProofPage
      backendConnected
      backendService="sync-backend"
      accountScopes={accountScopes}
      labDirectoryEntries={labDirectoryEntries}
      labDirectoryError={false}
      lastRefreshedAt="2026-07-09T20:00:00.000Z"
      webBuildLabel="synthetic-build"
      onOpenSettings={vi.fn()}
      syntheticDraftPersistenceEnabled={false}
      syntheticDraftStorage={window.localStorage}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "Reference" }));
  return view;
}

function expectReviewToReadoutBridgeAbsent() {
  expect(screen.queryByRole("button", { name: "Continue to Trial Readout" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Review-To-Readout Handoff to Trial Readout" })
  ).not.toBeInTheDocument();
}

function expectDecisionPathAbsent() {
  for (const buttonName of [
    "Continue to Readout-To-Decision Brief",
    "Continue to Trial Decision Brief",
    "Continue to Controlled Staging Scope Brief",
    "Continue to Controlled Staging Readiness"
  ]) {
    expect(screen.queryByRole("button", { name: buttonName })).not.toBeInTheDocument();
  }
  for (const regionName of [
    "Trial Readout to decision brief handoff",
    "Readout-To-Decision Brief to Trial Decision Brief",
    "Trial Decision Brief to staging scope handoff",
    "Controlled Staging Scope Brief to staging readiness handoff"
  ]) {
    expect(screen.queryByRole("region", { name: regionName })).not.toBeInTheDocument();
  }
}

function expectStagingDemoPathAbsent() {
  for (const buttonName of [
    "Continue to Controlled Staging Demo Readiness",
    "Continue to Controlled Staging Demo Review",
    "Continue to Production Pilot Path",
    "Continue to Pilot Evidence Checklist",
    "Continue to Production Pilot Gate Review",
    "Continue to Pilot Gate Next Action",
    "Continue to Trial Outcome Brief",
    "Continue to Trial Setup Handoff",
    "Continue to Controlled Staging Prerequisites",
    "Continue to Staging And Pilot Review"
  ]) {
    expect(screen.queryByRole("button", { name: buttonName })).not.toBeInTheDocument();
  }
  for (const regionName of [
    "Controlled Staging Readiness to staging demo readiness",
    "Controlled Staging Demo Readiness to demo review",
    "Controlled Staging Demo Review to production pilot path",
    "Production Pilot Path to pilot evidence checklist",
    "Pilot Evidence Checklist to production pilot gate review",
    "Production Pilot Gate Review to pilot gate next action",
    "Pilot Gate Next Action to trial outcome brief",
    "Trial Outcome Brief to trial setup handoff",
    "Trial Setup Handoff to controlled staging prerequisites",
    "Controlled Staging Prerequisites to staging and pilot review"
  ]) {
    expect(screen.queryByRole("region", { name: regionName })).not.toBeInTheDocument();
  }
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
  expect(screen.queryByRole("region", { name: "CaseProof Trial Home" })).not.toBeInTheDocument();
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
  expect(screen.queryByText("Onboarding Boundaries")).not.toBeInTheDocument();
  expect(screen.queryByText("Setup Checklist Guide")).not.toBeInTheDocument();
  expect(screen.queryByText("Checklist Path")).not.toBeInTheDocument();
  expect(screen.queryByText("Checklist Boundaries")).not.toBeInTheDocument();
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
  expect(screen.queryByText("Pilot Evidence Checklist")).not.toBeInTheDocument();
  expect(screen.queryByText("Pilot Evidence")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: /CaseProof/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CaseProof/i })).not.toBeInTheDocument();
}

describe("CaseProof page placement boundaries", () => {
  it("hides the Dashboard CaseProof shortcut when the module is not enabled", () => {
    render(
      <DashboardPage
        cases={[]}
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        health={{ ok: true, service: "sync-backend", time: "2026-07-04T12:00:00.000Z" }}
        iphoneDashboardSnapshot={null}
        patientDirectory={null}
        lastRefreshedAt={null}
        stale={false}
        onOpenCase={vi.fn()}
        onOpenCaseQueue={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenPatients={vi.fn()}
        onOpenCaseProof={vi.fn()}
        onOpenExecutiveReport={vi.fn()}
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: "Open CaseProof module" })).not.toBeInTheDocument();
  });

  it("keeps the Dashboard directly mounted surface to one compact CaseProof module shortcut", () => {
    const openCaseProof = vi.fn();

    render(
      <DashboardPage
        cases={[]}
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        health={{ ok: true, service: "sync-backend", time: "2026-07-04T12:00:00.000Z" }}
        iphoneDashboardSnapshot={null}
        patientDirectory={null}
        lastRefreshedAt={null}
        stale={false}
        onOpenCase={vi.fn()}
        onOpenCaseQueue={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenPatients={vi.fn()}
        onOpenCaseProof={openCaseProof}
        caseProofEnabled
        onOpenExecutiveReport={vi.fn()}
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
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
    expect(screen.queryByRole("region", { name: "CaseProof Trial Home" })).not.toBeInTheDocument();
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
    expectDecisionPathAbsent();
    expectStagingDemoPathAbsent();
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
    expectDecisionPathAbsent();
    expectStagingDemoPathAbsent();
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
        improvementApiClient={{}}
        improvementOutbox={new SessionImprovementOutbox()}
        improvementCanUpload={false}
      />
    );

    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(container.textContent).toMatch(/CaseProof readiness/i);
    expectReviewToReadoutBridgeAbsent();
    expectDecisionPathAbsent();
    expectStagingDemoPathAbsent();
  });

  it("keeps the exact-focus owner path inside the CaseProof review and staging sections", () => {
    renderCaseProofPage();

    const handoffs = [
      ["CaseProof trial readout section", "Trial Readout to decision brief handoff", "Continue to Readout-To-Decision Brief"],
      [
        "CaseProof readout to decision brief section",
        "Readout-To-Decision Brief to Trial Decision Brief",
        "Continue to Trial Decision Brief"
      ],
      [
        "CaseProof trial decision brief section",
        "Trial Decision Brief to staging scope handoff",
        "Continue to Controlled Staging Scope Brief"
      ],
      [
        "CaseProof controlled staging scope brief section",
        "Controlled Staging Scope Brief to staging readiness handoff",
        "Continue to Controlled Staging Readiness"
      ],
      [
        "CaseProof controlled staging readiness section",
        "Controlled Staging Readiness to staging demo readiness",
        "Continue to Controlled Staging Demo Readiness"
      ],
      [
        "CaseProof controlled staging demo readiness section",
        "Controlled Staging Demo Readiness to demo review",
        "Continue to Controlled Staging Demo Review"
      ],
      [
        "CaseProof controlled staging demo review section",
        "Controlled Staging Demo Review to production pilot path",
        "Continue to Production Pilot Path"
      ],
      [
        "CaseProof production pilot path section",
        "Production Pilot Path to pilot evidence checklist",
        "Continue to Pilot Evidence Checklist"
      ],
      [
        "CaseProof pilot evidence checklist section",
        "Pilot Evidence Checklist to production pilot gate review",
        "Continue to Production Pilot Gate Review"
      ],
      [
        "CaseProof production pilot gate review section",
        "Production Pilot Gate Review to pilot gate next action",
        "Continue to Pilot Gate Next Action"
      ],
      [
        "CaseProof pilot gate next action section",
        "Pilot Gate Next Action to trial outcome brief",
        "Continue to Trial Outcome Brief"
      ],
      [
        "CaseProof trial outcome brief section",
        "Trial Outcome Brief to trial setup handoff",
        "Continue to Trial Setup Handoff"
      ],
      [
        "CaseProof next safe action section",
        "Trial Setup Handoff to controlled staging prerequisites",
        "Continue to Controlled Staging Prerequisites"
      ],
      [
        "CaseProof next safe action section",
        "Controlled Staging Prerequisites to staging and pilot review",
        "Continue to Staging And Pilot Review"
      ],
      [
        "CaseProof next safe action section",
        "Staging And Pilot Review to gates and setup",
        "Continue to Gates/Setup"
      ]
    ] as const;

    for (const [sectionName, regionName, buttonName] of handoffs) {
      const section = screen.getByRole("region", { name: sectionName });
      const handoff = within(section).getByRole("region", { name: regionName });
      expect(within(handoff).getByRole("button", { name: buttonName })).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: buttonName })).toHaveLength(1);
      expect(screen.getAllByRole("region", { name: regionName })).toHaveLength(1);
    }

    const statusCloseout = screen.getByRole("region", { name: "CaseProof status closeout" });
    expect(within(statusCloseout).getByRole("button", { name: "Continue to Next Safe Action" })).toBeInTheDocument();
    expect(within(statusCloseout).getByRole("button", { name: "Continue to Workflow Boundaries" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Continue to Next Safe Action" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Continue to Workflow Boundaries" })).toHaveLength(1);
  });
});
