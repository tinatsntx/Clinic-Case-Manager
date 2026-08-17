import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY } from "../domain/caseProofSyntheticTrialFollowUpRecoveryStore";
import {
  CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX,
  saveCaseProofSyntheticTrialEvaluationRun
} from "../domain/caseProofSyntheticTrialEvaluationRunStore";
import { CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY } from "../domain/caseProofSyntheticTrialWorkspaceDraftStore";
import { CaseProofPage } from "../pages/CaseProofPage";
import { getCaseProofParticipantStageIndex } from "../pages/caseproof/CaseProofTrialWorkbench";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialInvitation,
  CaseProofSyntheticTrialInvitePreviewContract,
  CaseProofRuntimePosture,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialFollowUpRetest,
  CaseProofSyntheticTrialLabRoute,
  CaseProofSyntheticTrialMissingInformationResolution,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReviewProgress,
  CaseProofSyntheticTrialWorkspace,
  CaseProofSyntheticTrialWorkspaceSnapshot
} from "../types";
import { CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS } from "../types";

type TrialWorkspaceClient = Pick<
  ApiClient,
  | "getCaseProofSyntheticTrialWorkspace"
  | "createCaseProofSyntheticTrialWorkspace"
  | "resetCaseProofSyntheticTrialWorkspace"
> &
  Partial<
    Pick<
      ApiClient,
      | "acceptCaseProofSyntheticTrialInvitation"
      | "createCaseProofSyntheticTrialInvitation"
      | "getCaseProofSyntheticTrialInvitePreview"
      | "getCaseProofSyntheticTrialInvitation"
      | "getCaseProofSyntheticTrialWorkspaceSnapshot"
      | "getCaseProofSyntheticTrialCaseSummaries"
      | "getCaseProofSyntheticTrialOnboardingProgress"
      | "saveCaseProofSyntheticTrialOnboardingProgress"
      | "getCaseProofSyntheticTrialParticipantReportBack"
      | "getCaseProofSyntheticTrialFollowUpRetest"
      | "getCaseProofSyntheticTrialReportBack"
      | "saveCaseProofSyntheticTrialEvaluationReceipt"
      | "saveCaseProofSyntheticTrialObservation"
      | "prepareCaseProofSyntheticTrialFollowUpRetest"
      | "saveCaseProofSyntheticTrialReportBack"
      | "getCaseProofSyntheticTrialReviewProgress"
      | "saveCaseProofSyntheticTrialReviewProgress"
      | "getCaseProofSyntheticTrialMissingInformationResolution"
      | "saveCaseProofSyntheticTrialMissingInformationResolution"
      | "getCaseProofSyntheticTrialProductionHoldChoice"
      | "saveCaseProofSyntheticTrialProductionHoldChoice"
      | "getCaseProofSyntheticTrialHandoffRehearsals"
      | "saveCaseProofSyntheticTrialHandoffRehearsal"
      | "revokeCaseProofSyntheticTrialInvitation"
      | "replaceCaseProofSyntheticTrialInvitation"
    >
  >;

const activeWorkspace: CaseProofSyntheticTrialWorkspace = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  accountKind: "demo",
  environment: "demo",
  synthetic: true,
  membershipRole: "owner"
};

const pendingTrialInvitation: CaseProofSyntheticTrialInvitation = {
  invitationId: "22222222-2222-4222-8222-222222222222",
  workspaceId: activeWorkspace.workspaceId,
  status: "pending",
  participantRole: "operator",
  delivery: "manual_code_only",
  publicLink: "disabled",
  createdAt: "2026-07-13T16:00:00.000Z",
  acceptedAt: null
};

const acceptedTrialInvitation: CaseProofSyntheticTrialInvitation = {
  ...pendingTrialInvitation,
  status: "accepted",
  acceptedAt: "2026-07-13T16:05:00.000Z"
};

function expectedTesterHandoff(claimCode: string): string {
  return [
    "CaseProof Internal Synthetic Test",
    "Open /caseproof/internal-test on this CaseProof site in a separate browser or device.",
    "Sign in as a distinct operator test user.",
    'Choose "Join with code".',
    `One-time code: ${claimCode}`,
    "Use synthetic data only. Do not enter patient information."
  ].join("\n");
}

const followUpRetestRecord: CaseProofSyntheticTrialFollowUpRetest = {
  workspaceId: activeWorkspace.workspaceId,
  contractVersion: 1,
  retestVersion: 1,
  status: "prepared",
  sourceReportBackRevision: 2,
  focusCategories: ["trial_entry", "readout_next_action"],
  facilitatedSessionContext: "assisted_rehearsal",
  preparedAt: "2026-07-15T05:10:00.000Z",
  attempt: 2,
  attemptLimit: 2,
  observationScope: "facilitated_internal_synthetic",
  independentHumanIdentity: "not_proven",
  outsideLabValidation: "not_claimed",
  approval: "not_granted",
  production: "closed",
  phi: "excluded"
};

const activeWorkspaceCaseSummaries: readonly CaseProofSyntheticTrialCaseSummary[] = [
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

const activeWorkspaceLabRoute: CaseProofSyntheticTrialLabRoute = {
  workspaceId: activeWorkspace.workspaceId,
  labRoute: {
    labDirectoryEntryId: "33333333-3333-4333-8333-333333333333",
    displayName: "Synthetic Review Lab",
    routeMode: "manual_review",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    synthetic: true
  },
  summaryBindings: activeWorkspaceCaseSummaries.map((summary) => ({
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    labDirectoryEntryId: "33333333-3333-4333-8333-333333333333"
  }))
};

const handoffEnabledRuntimePosture: CaseProofRuntimePosture = {
  contractVersion: 1,
  environment: "synthetic_staging",
  dataBoundary: "synthetic_only",
  auth: { mode: "oidc", mfa: "verified" },
  gates: {
    accountsEnabled: true,
    labDirectoryEnabled: true,
    externalExchangeEnabled: false,
    syntheticTrialWorkspaceEnabled: true,
    syntheticCaseSummariesEnabled: true,
    syntheticTrialReviewProgressEnabled: true,
    syntheticTrialMissingInformationResolutionEnabled: true,
    syntheticTrialProductionHoldChoiceEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: true,
    packetReadinessEnabled: false,
    productionEnabled: false
  },
  actions: {
    workspaceResetAvailable: true,
    sendingAvailable: false,
    uploadsAvailable: false,
    aiAvailable: false
  }
};

const followUpRecoveryRuntimePosture: CaseProofRuntimePosture = {
  ...handoffEnabledRuntimePosture,
  gates: {
    ...handoffEnabledRuntimePosture.gates,
    syntheticTrialHandoffRehearsalEnabled: false
  }
};

function mockActiveWorkspaceCaseSummaryRead(workspaceId = activeWorkspace.workspaceId) {
  return vi.fn().mockResolvedValue({
    available: true,
    workspaceId,
    summaries: activeWorkspaceCaseSummaries
  });
}

function reviewProgressRecords(
  completedByDisplayOrder: Readonly<Record<number, readonly ("intake" | "evidence" | "missing" | "route" | "review")[]>> = {}
): readonly CaseProofSyntheticTrialReviewProgress[] {
  return activeWorkspaceCaseSummaries.map((summary) => ({
    workspaceId: activeWorkspace.workspaceId,
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    completedCheckpointIds: completedByDisplayOrder[summary.displayOrder] ?? [],
    revision: completedByDisplayOrder[summary.displayOrder]?.length ? 1 : 0
  }));
}

function mockActiveWorkspaceReviewProgressRead(
  progress: readonly CaseProofSyntheticTrialReviewProgress[] = reviewProgressRecords()
) {
  return vi.fn().mockResolvedValue({
    available: true,
    workspaceId: activeWorkspace.workspaceId,
    progress
  });
}

function handoffRehearsalRecords(
  states: readonly CaseProofSyntheticTrialHandoffRehearsal["state"][] = [
    "not_started",
    "not_started",
    "not_started"
  ],
  followUpByDisplayOrder: Readonly<Record<number, boolean>> = {}
): readonly CaseProofSyntheticTrialHandoffRehearsal[] {
  return activeWorkspaceCaseSummaries.map((summary, index) => ({
    workspaceId: activeWorkspace.workspaceId,
    summaryId: summary.summaryId,
    displayOrder: summary.displayOrder,
    labDirectoryEntryId: activeWorkspaceLabRoute.labRoute.labDirectoryEntryId,
    state: states[index] ?? "not_started",
    followUpRequired: followUpByDisplayOrder[summary.displayOrder] ?? false,
    revision:
      states[index] === "rehearsal_recorded"
        ? 2
        : states[index] === "rehearsal_prepared"
          ? 1
          : 0
  }));
}

function mockActiveWorkspaceHandoffRehearsalRead(
  rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[] = handoffRehearsalRecords()
) {
  return vi.fn().mockResolvedValue({
    available: true,
    workspaceId: activeWorkspace.workspaceId,
    rehearsals
  });
}

function trialWorkspaceSnapshot({
  participantStatus = "not_invited",
  onboarding = onboardingProgress(),
  review = reviewProgressRecords(),
  rehearsals = handoffRehearsalRecords(),
  savedReportBack = null,
  evaluationReceipt = null
}: {
  participantStatus?: CaseProofSyntheticTrialWorkspaceSnapshot["participantStatus"];
  onboarding?: CaseProofSyntheticTrialOnboardingProgress;
  review?: readonly CaseProofSyntheticTrialReviewProgress[];
  rehearsals?: readonly CaseProofSyntheticTrialHandoffRehearsal[];
  savedReportBack?: CaseProofSyntheticTrialReportBack | null;
  evaluationReceipt?: CaseProofSyntheticTrialWorkspaceSnapshot["evaluationReceipt"];
} = {}): CaseProofSyntheticTrialWorkspaceSnapshot {
  return {
    workspace: activeWorkspace,
    participantStatus,
    onboardingProgress: onboarding,
    caseSummaries: activeWorkspaceCaseSummaries,
    labRoute: activeWorkspaceLabRoute.labRoute,
    summaryBindings: activeWorkspaceLabRoute.summaryBindings,
    reviewProgress: review,
    handoffRehearsals: rehearsals,
    reportBackState: savedReportBack ? "ready" : "locked",
    reportBack: savedReportBack,
    evaluationReceipt
  };
}

function snapshotTrialWorkspaceClient({
  snapshotRead,
  onboarding = onboardingProgress(),
  review = reviewProgressRecords(),
  rehearsals = handoffRehearsalRecords()
}: {
  snapshotRead: TrialWorkspaceClient["getCaseProofSyntheticTrialWorkspaceSnapshot"];
  onboarding?: CaseProofSyntheticTrialOnboardingProgress;
  review?: readonly CaseProofSyntheticTrialReviewProgress[];
  rehearsals?: readonly CaseProofSyntheticTrialHandoffRehearsal[];
}): TrialWorkspaceClient {
  return {
    getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
      available: true,
      workspace: activeWorkspace
    }),
    getCaseProofSyntheticTrialWorkspaceSnapshot: snapshotRead,
    getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
    getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
      available: true,
      progress: onboarding
    }),
    getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(review),
    getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(rehearsals),
    createCaseProofSyntheticTrialWorkspace: vi.fn(),
    resetCaseProofSyntheticTrialWorkspace: vi.fn(),
    acceptCaseProofSyntheticTrialInvitation: vi.fn()
  };
}

function fullyRecordedReviewProgress() {
  return reviewProgressRecords({
    1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
    2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
    3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
  });
}

function mockCompletedOnboardingProgressRead() {
  return vi.fn().mockResolvedValue({
    available: true,
    progress: onboardingProgress(
      activeWorkspace.workspaceId,
      [
        "review-demo-workflow",
        "inspect-packet-readiness",
        "review-closed-actions",
        "identify-next-safe-action"
      ],
      4
    )
  });
}

const invitePreviewContract: CaseProofSyntheticTrialInvitePreviewContract = {
  contractVersion: 1,
  mode: "internal_synthetic_invite_simulation",
  scope: "current_actor_workspace",
  ownerReview: "required",
  landing: "caseproof_trial_start",
  recipientAccess: "none",
  delivery: "disabled",
  workspaceProvisioning: "not_provisioned",
  externalSharing: "disabled",
  production: "closed",
  phi: "excluded",
  uploads: "excluded",
  exchange: "excluded",
  aiRuntime: "excluded"
};

function onboardingProgress(
  workspaceId = activeWorkspace.workspaceId,
  completedStepIds: CaseProofSyntheticTrialOnboardingProgress["completedStepIds"] = [],
  revision = 0
): CaseProofSyntheticTrialOnboardingProgress {
  return { workspaceId, completedStepIds, revision };
}

function reportBack(
  choices: Partial<Omit<CaseProofSyntheticTrialReportBack, "workspaceId" | "revision">> = {},
  revision = 0
): CaseProofSyntheticTrialReportBack {
  return {
    workspaceId: activeWorkspace.workspaceId,
    workflowClarity: "unanswered",
    packetEvidenceClarity: "unanswered",
    missingInformationClarity: "unanswered",
    routeOwnerClarity: "unanswered",
    trialReadoutClarity: "unanswered",
    revision,
    ...choices
  };
}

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

type RenderCaseProofPageOptions = {
  referenceView?: boolean;
  internalSyntheticTestMode?: boolean;
  persistenceEnabled?: boolean;
  storage?: Storage | null;
  recoveryStorage?: Storage | null;
  trialWorkspaceClient?: TrialWorkspaceClient;
  defaultInvitationRead?: boolean;
  trialWorkspaceActorKey?: string | null;
  canManageTrialWorkspace?: boolean;
  syntheticTrialLabRoute?: CaseProofSyntheticTrialLabRoute | null;
  syntheticTrialLabRouteError?: boolean;
  runtimePosture?: CaseProofRuntimePosture;
  onRefreshReadiness?: () => Promise<void>;
};

const defaultInvitationClientCache = new WeakMap<TrialWorkspaceClient, TrialWorkspaceClient>();

function withDefaultInvitationRead(client: TrialWorkspaceClient) {
  const cached = defaultInvitationClientCache.get(client);
  if (cached) {
    return cached;
  }
  const resolved: TrialWorkspaceClient = {
    ...client,
    getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
      available: true,
      invitation: null
    })
  };
  defaultInvitationClientCache.set(client, resolved);
  return resolved;
}

function caseProofPage({
  internalSyntheticTestMode = false,
  persistenceEnabled = false,
  storage = window.localStorage,
  recoveryStorage = window.sessionStorage,
  trialWorkspaceClient,
  defaultInvitationRead = true,
  trialWorkspaceActorKey = "synthetic-operator",
  canManageTrialWorkspace = false,
  syntheticTrialLabRoute = activeWorkspaceLabRoute,
  syntheticTrialLabRouteError = false,
  runtimePosture,
  onRefreshReadiness
}: RenderCaseProofPageOptions = {}) {
  const resolvedTrialWorkspaceClient =
    trialWorkspaceClient &&
    defaultInvitationRead &&
    !trialWorkspaceClient.getCaseProofSyntheticTrialInvitation
      ? withDefaultInvitationRead(trialWorkspaceClient)
      : trialWorkspaceClient;
  return (
    <CaseProofPage
      backendConnected
      backendService="sync-backend"
      accountScopes={accountScopes}
      labDirectoryEntries={labDirectoryEntries}
      labDirectoryError={false}
      syntheticTrialLabRoute={syntheticTrialLabRoute}
      syntheticTrialLabRouteError={syntheticTrialLabRouteError}
      runtimePosture={runtimePosture}
      lastRefreshedAt="2026-07-09T20:00:00.000Z"
      webBuildLabel="synthetic-build"
      onOpenSettings={vi.fn()}
      onRefreshReadiness={onRefreshReadiness}
      trialWorkspaceClient={resolvedTrialWorkspaceClient}
      trialWorkspaceActorKey={trialWorkspaceActorKey}
      canManageTrialWorkspace={canManageTrialWorkspace}
      internalSyntheticTestMode={internalSyntheticTestMode}
      syntheticDraftPersistenceEnabled={persistenceEnabled}
      syntheticDraftStorage={storage}
      syntheticFollowUpRecoveryStorage={recoveryStorage}
    />
  );
}

function renderCaseProofPage(options: RenderCaseProofPageOptions = {}) {
  const view = render(caseProofPage(options));
  if (options.referenceView !== false) {
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
  }
  return view;
}

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CaseProof synthetic trial workbench page", () => {
  it.each([
    ["ready_for_tester", 0],
    ["joined", 1],
    ["setup", 1],
    ["review", 2],
    ["report_back", 3],
    ["readout", 4]
  ] as const)("maps authoritative participant stage %s to trial step %i", (stage, expectedIndex) => {
    expect(getCaseProofParticipantStageIndex(stage)).toBe(expectedIndex);
  });

  it("keeps owner workspace setup authoritative before tester preparation", () => {
    expect(getCaseProofParticipantStageIndex("not_prepared")).toBeNull();
  });

  it("does not invent a participant stage when the owner projection is unavailable", () => {
    expect(getCaseProofParticipantStageIndex(null)).toBeNull();
  });

  it("guides an owner through one primary Internal Synthetic Test preparation action at a time", async () => {
    const claimCode = `CPTRIAL-${"I".repeat(24)}`;
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: null
      }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        invitation: pendingTrialInvitation,
        claimCode
      })
    };

    renderCaseProofPage({
      referenceView: false,
      internalSyntheticTestMode: true,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Review the tester setup" })
    ).toBeInTheDocument();
    const trialProgress = within(trialHome).getByRole("list", { name: "CaseProof trial progress" });
    expect(within(trialProgress).getByText("Invite / Join").closest("li")).toHaveAttribute(
      "aria-current",
      "step"
    );
    expect(within(trialProgress).getByText("Invite / Join").closest("li")).toHaveTextContent("Current");
    expect(within(trialProgress).getByText("Setup").closest("li")).toHaveTextContent("Upcoming");
    expect(
      within(within(trialHome).getByLabelText("CaseProof trial primary action")).getAllByRole("button")
    ).toHaveLength(1);

    fireEvent.click(within(trialHome).getByRole("button", { name: "Review tester setup" }));
    expect(
      await within(trialHome).findByRole("button", { name: "Mark setup reviewed" })
    ).toBeInTheDocument();
    expect(
      within(within(trialHome).getByLabelText("CaseProof trial primary action")).getAllByRole("button")
    ).toHaveLength(1);

    fireEvent.click(within(trialHome).getByRole("button", { name: "Mark setup reviewed" }));
    expect(
      await within(trialHome).findByRole("button", { name: "Create tester code" })
    ).toBeInTheDocument();

    fireEvent.click(within(trialHome).getByRole("button", { name: "Create tester code" }));
    expect(
      await within(trialHome).findByRole("button", { name: "Copy tester handoff" })
    ).toBeInTheDocument();
    expect(
      within(within(trialHome).getByLabelText("CaseProof trial primary action")).getAllByRole("button")
    ).toHaveLength(1);
    fireEvent.click(within(trialHome).getByRole("button", { name: "Copy tester handoff" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(expectedTesterHandoff(claimCode));

    writeText.mockRejectedValueOnce(new Error("clipboard denied"));
    fireEvent.click(within(trialHome).getByRole("button", { name: "Copy tester handoff again" }));
    expect(
      await screen.findByText(
        'Copy unavailable. Manually share /caseproof/internal-test, a distinct operator test user, "Join with code", the visible one-time code, and synthetic data only.'
      )
    ).toBeInTheDocument();
    expect(
      within(trialHome).getByLabelText("CaseProof trial primary action")
    ).toHaveAttribute("aria-live", "polite");
    expect(
      within(trialHome).getByLabelText("CaseProof trial primary action")
    ).toHaveTextContent("Copy unavailable");
  });

  it("creates, continues, and resets one actor-scoped synthetic workspace", async () => {
    const workspace: CaseProofSyntheticTrialWorkspace = {
      workspaceId: "11111111-1111-4111-8111-111111111111",
      accountKind: "demo",
      environment: "demo",
      synthetic: true,
      membershipRole: "owner"
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: null
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace, created: true }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(workspace.workspaceId),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(workspace.workspaceId)
      }),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: null
      }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      acceptCaseProofSyntheticTrialInvitation: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    expect(
      within(trialEntry).getByRole("heading", { name: "Create your synthetic trial workspace" })
    ).toBeInTheDocument();
    const workspacePath = within(trialEntry).getByRole("group", { name: "Trial workspace path" });
    expect(within(runtime).queryByRole("button", { name: "Create synthetic workspace" })).not.toBeInTheDocument();
    expect(within(workspacePath).getByRole("button", { name: "Create workspace" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(workspacePath).getByRole("button", { name: "Join with code" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(within(trialEntry).queryByRole("group", { name: "Join synthetic trial code" })).not.toBeInTheDocument();

    fireEvent.click(within(workspacePath).getByRole("button", { name: "Join with code" }));
    expect(
      within(trialEntry).getByRole("heading", { name: "Join a synthetic trial workspace" })
    ).toBeInTheDocument();
    expect(within(workspacePath).getByRole("button", { name: "Create workspace" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(within(workspacePath).getByRole("button", { name: "Join with code" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const joinEntry = within(trialEntry).getByRole("group", { name: "Join synthetic trial code" });
    expect(within(joinEntry).getByLabelText("Synthetic trial code")).toHaveFocus();
    expect(within(trialEntry).queryByRole("button", { name: "Create synthetic workspace" })).not.toBeInTheDocument();

    fireEvent.click(within(workspacePath).getByRole("button", { name: "Create workspace" }));
    expect(
      within(trialEntry).getByRole("heading", { name: "Create your synthetic trial workspace" })
    ).toBeInTheDocument();

    fireEvent.click(within(trialEntry).getByRole("button", { name: "Create synthetic workspace" }));
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialWorkspace).toHaveBeenCalledTimes(1);
    expect(
      within(runtime).getByText(
        "Synthetic workspace, three read-only case summaries, and one manual-review lab preview created for this signed-in user. No clinic case, claim code, upload, routing decision, exchange, or send channel was created."
      )
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: "Prepared synthetic workspace entry preview" })
    ).toBeInTheDocument();
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue Getting Started" })
    ).toBeInTheDocument();

    fireEvent.click(within(trialEntry).getByRole("button", { name: "Continue onboarding" }));
    const gettingStarted = screen.getByRole("region", { name: "CaseProof getting started checklist" });
    const passiveEvaluation = document.getElementById("caseproof-trial-evaluation");
    const referenceLibrary = gettingStarted.closest(".caseproof-reference-library");
    expect(gettingStarted).toHaveFocus();
    expect(gettingStarted).not.toHaveAttribute("hidden");
    expect(passiveEvaluation).toHaveAttribute("hidden");
    expect(referenceLibrary).not.toHaveAttribute("hidden");
    expect(screen.getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Synthetic demo packet inbox")).toHaveTextContent("Current workspace");

    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    expect(gettingStarted).not.toHaveAttribute("hidden");
    expect(passiveEvaluation).not.toHaveAttribute("hidden");
    expect(referenceLibrary).not.toHaveAttribute("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    expect(referenceLibrary).not.toBeInTheDocument();
    expect(gettingStarted).not.toBeInTheDocument();
    expect(passiveEvaluation).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof getting started checklist" })).not.toBeInTheDocument();

    fireEvent.click(within(runtime).getByRole("button", { name: "Reset workspace" }));
    await waitFor(() =>
      expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).toHaveBeenCalledWith(
        workspace.workspaceId
      )
    );
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    expect(within(runtime).queryByRole("button", { name: "Reset workspace" })).not.toBeInTheDocument();
    expect(
      within(runtime).getByText(
        "Backend synthetic workspace reset. Its demo account, memberships, and manual-review lab preview are inactive; the scoped evaluation checkpoint was cleared and any browser-local demo draft was left unchanged."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();
    expect(
      within(trialEntry).getByRole("heading", { name: "Create your synthetic trial workspace" })
    ).toBeInTheDocument();
  }, 10_000);

  it("uses one matching server snapshot as the Trial Home consistency gate", async () => {
    const getSnapshot = vi.fn().mockResolvedValue({
      available: true,
      snapshot: trialWorkspaceSnapshot()
    });
    const trialWorkspaceClient = snapshotTrialWorkspaceClient({ snapshotRead: getSnapshot });

    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialEntry).findByText("Verified synthetic workspace")).toBeInTheDocument();
    const continueOnboarding = within(trialEntry).getByRole("button", {
      name: "Continue onboarding"
    });
    await waitFor(() => expect(continueOnboarding).toBeEnabled());
    expect(getSnapshot).toHaveBeenCalled();
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
  });

  it("reconciles once and stays fail closed when the atomic snapshot disagrees with detailed reads", async () => {
    const getSnapshot = vi.fn().mockResolvedValue({
      available: true,
      snapshot: trialWorkspaceSnapshot({
        onboarding: onboardingProgress(
          activeWorkspace.workspaceId,
          [
            "review-demo-workflow",
            "inspect-packet-readiness",
            "review-closed-actions",
            "identify-next-safe-action"
          ],
          4
        )
      })
    });
    const trialWorkspaceClient = snapshotTrialWorkspaceClient({ snapshotRead: getSnapshot });
    const onRefreshReadiness = vi.fn().mockResolvedValue(undefined);

    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture,
      onRefreshReadiness
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("button", {
        name: "Reconciling verified trial state"
      })
    ).toBeDisabled();
    expect(within(trialEntry).getByText("Verifying synthetic workspace")).toBeInTheDocument();
    await waitFor(() => expect(getSnapshot.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(onRefreshReadiness).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    });
    expect(onRefreshReadiness).toHaveBeenCalledTimes(1);
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
  });

  it("keeps hidden claim-code replacement closed until the atomic snapshot is verified", async () => {
    const resetWorkspace = vi.fn();
    const prepareInvitePreview = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      preview: invitePreviewContract
    });
    const saveOnboarding = vi.fn();
    const revokeInvitation = vi.fn();
    const createInvitation = vi.fn();
    const replaceInvitation = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      ...snapshotTrialWorkspaceClient({
        snapshotRead: vi.fn().mockResolvedValue({ available: false, snapshot: null })
      }),
      resetCaseProofSyntheticTrialWorkspace: resetWorkspace,
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      getCaseProofSyntheticTrialInvitePreview: prepareInvitePreview,
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboarding,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      createCaseProofSyntheticTrialInvitation: createInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };

    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("button", { name: "Verified trial state unavailable" })
    ).toBeDisabled();
    expect(within(screen.getByLabelText("Synthetic workspace runtime")).getByRole("button", { name: "Reset workspace" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const handoff = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    expect(within(handoff).getByRole("button", { name: "Prepare owner review" })).toBeDisabled();
    const claimManagement = screen.getByLabelText("Internal claim code management");
    expect(within(claimManagement).getByRole("button", { name: "Replace hidden code" })).toBeDisabled();
    const gettingStarted = screen.getByRole("region", { name: "CaseProof getting started checklist" });
    within(gettingStarted)
      .getAllByRole("checkbox")
      .forEach((checkbox) => expect(checkbox).toBeDisabled());
    const stages = within(trialEntry).getByRole("list", { name: "CaseProof trial progress" });
    expect(within(stages).getByText("Invite / Join").closest("li")).toHaveAttribute(
      "aria-current",
      "step"
    );
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(replaceInvitation).not.toHaveBeenCalled();
    expect(prepareInvitePreview).not.toHaveBeenCalled();
    expect(saveOnboarding).not.toHaveBeenCalled();
    expect(resetWorkspace).not.toHaveBeenCalled();
  });

  it("hides a revealed claim code as soon as the active workspace snapshot loses verification", async () => {
    const replacementClaimCode = `CPTRIAL-${"V".repeat(24)}`;
    const replacementInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "77777777-7777-4777-8777-777777777777",
      createdAt: "2026-07-13T16:20:00.000Z"
    };
    const getSnapshot = vi
      .fn()
      .mockResolvedValueOnce({
        available: true,
        snapshot: trialWorkspaceSnapshot({ participantStatus: "claim_pending" })
      })
      .mockResolvedValue({ available: false, snapshot: null });
    const savedOnboarding = onboardingProgress(
      activeWorkspace.workspaceId,
      ["review-demo-workflow"],
      1
    );
    const replaceInvitation = vi.fn().mockResolvedValue({
      invitation: replacementInvitation,
      claimCode: replacementClaimCode
    });
    const saveOnboarding = vi.fn().mockResolvedValue(savedOnboarding);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      ...snapshotTrialWorkspaceClient({ snapshotRead: getSnapshot }),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn(),
      revokeCaseProofSyntheticTrialInvitation: vi.fn(),
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation,
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboarding
    };

    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialEntry).findByText("Verified synthetic workspace")).toBeInTheDocument();
    fireEvent.click(within(trialEntry).getByRole("button", { name: "Replace hidden code" }));
    await waitFor(() => expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId));
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const claimManagement = screen.getByLabelText("Internal claim code management");
    expect(await within(claimManagement).findByText(replacementClaimCode)).toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Copy tester handoff" })).toBeInTheDocument();

    const gettingStarted = screen.getByRole("region", { name: "CaseProof getting started checklist" });
    fireEvent.click(
      within(gettingStarted).getByRole("checkbox", { name: "Review synthetic demo workflow" })
    );
    await waitFor(() => expect(saveOnboarding).toHaveBeenCalled());
    await waitFor(() => expect(getSnapshot.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(within(claimManagement).queryByText(replacementClaimCode)).not.toBeInTheDocument());
    expect(within(claimManagement).queryByRole("button", { name: "Copy tester handoff" })).not.toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("discards an in-flight replacement when the same workspace snapshot loses verification", async () => {
    const replacementClaimCode = `CPTRIAL-${"W".repeat(24)}`;
    const replacementInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "88888888-8888-4888-8888-888888888888",
      createdAt: "2026-07-13T16:25:00.000Z"
    };
    type ReplaceInvitationResult = Awaited<
      ReturnType<NonNullable<ApiClient["replaceCaseProofSyntheticTrialInvitation"]>>
    >;
    let resolveReplacement: ((result: ReplaceInvitationResult) => void) | null = null;
    const replaceInvitation = vi.fn(
      () =>
        new Promise<ReplaceInvitationResult>((resolve) => {
          resolveReplacement = resolve;
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      ...snapshotTrialWorkspaceClient({
        snapshotRead: vi.fn().mockResolvedValue({
          available: true,
          snapshot: trialWorkspaceSnapshot({ participantStatus: "claim_pending" })
        })
      }),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn(),
      revokeCaseProofSyntheticTrialInvitation: vi.fn(),
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    const view = renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialEntry).findByText("Verified synthetic workspace")).toBeInTheDocument();
    fireEvent.click(within(trialEntry).getByRole("button", { name: "Replace hidden code" }));
    await waitFor(() => expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId));

    view.rerender(
      caseProofPage({
        referenceView: false,
        trialWorkspaceClient,
        canManageTrialWorkspace: true,
        runtimePosture: handoffEnabledRuntimePosture,
        syntheticTrialLabRouteError: true
      })
    );
    expect(
      await within(trialEntry).findByRole("button", { name: "Verified trial state could not be loaded" })
    ).toBeDisabled();
    await act(async () => {
      resolveReplacement?.({ invitation: replacementInvitation, claimCode: replacementClaimCode });
    });

    expect(screen.queryByText(replacementClaimCode)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy tester handoff" })).not.toBeInTheDocument();
  });

  it("ignores a stale snapshot response after the signed-in actor changes", async () => {
    let resolveFirstSnapshot: ((value: {
      available: boolean;
      snapshot: CaseProofSyntheticTrialWorkspaceSnapshot | null;
    }) => void) | null = null;
    const firstSnapshot = new Promise<{
      available: boolean;
      snapshot: CaseProofSyntheticTrialWorkspaceSnapshot | null;
    }>((resolve) => {
      resolveFirstSnapshot = resolve;
    });
    const getFirstSnapshot = vi.fn().mockImplementation(() => firstSnapshot);
    const firstTrialWorkspaceClient = snapshotTrialWorkspaceClient({
      snapshotRead: getFirstSnapshot
    });
    const getSecondSnapshot = vi.fn().mockResolvedValue({
      available: true,
      snapshot: trialWorkspaceSnapshot()
    });
    const secondTrialWorkspaceClient = snapshotTrialWorkspaceClient({
      snapshotRead: getSecondSnapshot
    });
    const view = renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient: firstTrialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-operator-a",
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    await waitFor(() => expect(getFirstSnapshot).toHaveBeenCalledTimes(1));

    view.rerender(
      caseProofPage({
        referenceView: false,
        trialWorkspaceClient: secondTrialWorkspaceClient,
        trialWorkspaceActorKey: "synthetic-operator-b",
        canManageTrialWorkspace: true,
        runtimePosture: handoffEnabledRuntimePosture
      })
    );
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialEntry).findByText("Verified synthetic workspace")).toBeInTheDocument();
    const continueOnboarding = within(trialEntry).getByRole("button", {
      name: "Continue onboarding"
    });
    await waitFor(() => expect(continueOnboarding).toBeEnabled());
    expect(getSecondSnapshot).toHaveBeenCalled();

    await act(async () => {
      resolveFirstSnapshot?.({
        available: true,
        snapshot: {
          ...trialWorkspaceSnapshot(),
          workspace: {
            ...activeWorkspace,
            workspaceId: "99999999-9999-4999-8999-999999999999"
          }
        }
      });
      await Promise.resolve();
    });
    expect(within(trialEntry).getByText("Verified synthetic workspace")).toBeInTheDocument();
    expect(
      within(trialEntry).getByRole("button", { name: "Continue onboarding" })
    ).toBeEnabled();
  });

  it("keeps a viewer without a workspace read-only at the primary trial entry", async () => {
    const createWorkspace = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: createWorkspace,
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      acceptCaseProofSyntheticTrialInvitation: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("heading", { name: "Trial workspace setup required" })
    ).toBeInTheDocument();
    expect(within(trialEntry).getByRole("button", { name: "Operator access required" })).toBeDisabled();
    expect(within(trialEntry).getByText("Workspace not created")).toBeInTheDocument();
    expect(within(trialEntry).getByText("Read-only viewer")).toBeInTheDocument();
    const trialProgress = within(trialEntry).getByRole("list", { name: "CaseProof trial progress" });
    expect(within(trialProgress).getAllByRole("listitem")).toHaveLength(5);
    expect(within(trialProgress).getByText("Invite / Join").closest("li")).toHaveAttribute(
      "aria-current",
      "step"
    );
    expect(within(trialEntry).queryByRole("group", { name: "Trial workspace path" })).not.toBeInTheDocument();
    expect(within(trialEntry).queryByRole("textbox", { name: "Synthetic trial code" })).not.toBeInTheDocument();
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    expect(within(workbench).queryByRole("button", { name: "Prepare entry preview" })).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    within(workbench)
      .getAllByRole("button", { name: /All|Ready|Needs info|Reference/u })
      .forEach((filter) => expect(filter).toBeDisabled());
    expect(createWorkspace).not.toHaveBeenCalled();
  });

  it("uses the fixed local primary fallback only when no workspace client exists", () => {
    renderCaseProofPage({ canManageTrialWorkspace: true, referenceView: false });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(within(trialEntry).getByRole("heading", { name: "Start the synthetic demo" })).toBeInTheDocument();
    fireEvent.click(within(trialEntry).getByRole("button", { name: "Start demo" }));
    expect(screen.getByRole("region", { name: "Guided synthetic packet review" })).toBeInTheDocument();
  });

  it("fails closed when the authenticated workspace lifecycle is unavailable", async () => {
    const createWorkspace = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: false, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: createWorkspace,
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true, referenceView: false });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("heading", { name: "Trial workspace unavailable" })
    ).toBeInTheDocument();
    expect(within(trialEntry).getByRole("button", { name: "Workspace unavailable" })).toBeDisabled();
    expect(within(trialEntry).queryByRole("button", { name: "Start demo" })).not.toBeInTheDocument();
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    expect(within(workbench).getByText("Workspace workflow unavailable")).toBeInTheDocument();
    expect(within(workbench).queryByRole("button", { name: "Prepare entry preview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    expect(createWorkspace).not.toHaveBeenCalled();
  });

  it("restores backend truth after a reset conflict", async () => {
    const workspace: CaseProofSyntheticTrialWorkspace = {
      workspaceId: "11111111-1111-4111-8111-111111111111",
      accountKind: "demo",
      environment: "demo",
      synthetic: true,
      membershipRole: "owner"
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi
        .fn()
        .mockResolvedValueOnce({ available: true, workspace })
        .mockResolvedValueOnce({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockRejectedValue(new Error("stale"))
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    fireEvent.click(within(runtime).getByRole("button", { name: "Reset workspace" }));

    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    expect(
      within(runtime).getByText("Reset response could not be applied. Backend workspace status was refreshed.")
    ).toBeInTheDocument();
    expect(trialWorkspaceClient.getCaseProofSyntheticTrialWorkspace).toHaveBeenCalledTimes(2);
  });

  it("ignores a completed workspace mutation after the signed-in actor changes", async () => {
    const staleWorkspace: CaseProofSyntheticTrialWorkspace = {
      workspaceId: "11111111-1111-4111-8111-111111111111",
      accountKind: "demo",
      environment: "demo",
      synthetic: true,
      membershipRole: "owner"
    };
    let resolveCreate: ((result: { workspace: CaseProofSyntheticTrialWorkspace; created: boolean }) => void) | null = null;
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(
        () => new Promise((resolve) => {
          resolveCreate = resolve;
        })
      ),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined)
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: staleWorkspace, created: true }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined)
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );

    view.rerender(caseProofPage({
      trialWorkspaceClient: actorBClient,
      trialWorkspaceActorKey: "actor-b",
      canManageTrialWorkspace: true
    }));
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();

    await act(async () => {
      resolveCreate?.({ workspace: staleWorkspace, created: true });
    });
    expect(within(runtime).getByText("Ready to create or join")).toBeInTheDocument();
    expect(within(runtime).queryByText("Workspace active")).not.toBeInTheDocument();
  });

  it("closes workspace controls and the local inbox during lookup failure or actor transition", async () => {
    let resolveActorBWorkspace:
      | ((value: { available: true; workspace: CaseProofSyntheticTrialWorkspace | null }) => void)
      | null = null;
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveActorBWorkspace = resolve;
          })
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    expect(await screen.findByLabelText("Synthetic demo packet inbox")).toBeInTheDocument();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient: actorBClient,
        trialWorkspaceActorKey: "actor-b",
        canManageTrialWorkspace: true
      })
    );

    expect(within(runtime).getByText("Checking workspace")).toBeInTheDocument();
    expect(within(runtime).queryByRole("button", { name: "Continue onboarding" })).not.toBeInTheDocument();
    expect(within(runtime).queryByRole("button", { name: "Reset workspace" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(demoEntry).getByRole("heading", { name: "Checking your synthetic workspace" })
    ).toBeInTheDocument();
    expect(within(demoEntry).getByRole("button", { name: "Checking workspace" })).toBeDisabled();
    expect(within(demoEntry).queryByText(/Step \d of 5 open/u)).not.toBeInTheDocument();

    await act(async () => {
      resolveActorBWorkspace?.({ available: true, workspace: null });
    });
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();

    const failingClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockRejectedValue(new Error("offline")),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    view.rerender(
      caseProofPage({
        trialWorkspaceClient: failingClient,
        trialWorkspaceActorKey: "actor-c",
        canManageTrialWorkspace: true
      })
    );
    expect(await within(runtime).findByText("Status unavailable")).toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();
    expect(
      within(demoEntry).getByRole("heading", { name: "Trial workspace unavailable" })
    ).toBeInTheDocument();
    expect(within(demoEntry).getByRole("button", { name: "Workspace unavailable" })).toBeDisabled();
  });

  it("does not carry runtime-create draft intent into a different actor workspace", async () => {
    let resolveActorASummaries:
      | ((value: {
          available: boolean;
          workspaceId: string | null;
          summaries: readonly CaseProofSyntheticTrialCaseSummary[];
        }) => void)
      | null = null;
    const actorBWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "22222222-2222-4222-8222-222222222222"
    };
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveActorASummaries = resolve;
          })
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        workspace: activeWorkspace,
        created: true
      }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: actorBWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(
        actorBWorkspace.workspaceId
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    fireEvent.click(
      await within(screen.getByRole("region", { name: "CaseProof Trial Home" })).findByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient: actorBClient,
        trialWorkspaceActorKey: "actor-b",
        canManageTrialWorkspace: true
      })
    );
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    expect(await screen.findByLabelText("Synthetic demo packet inbox")).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Prepared synthetic workspace entry preview" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("Entry preview not prepared")).toBeInTheDocument();

    await act(async () => {
      resolveActorASummaries?.({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        summaries: activeWorkspaceCaseSummaries
      });
    });
    expect(
      screen.queryByRole("region", { name: "Prepared synthetic workspace entry preview" })
    ).not.toBeInTheDocument();
  });

  it("shows an empty saved onboarding checklist for an active synthetic workspace", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    expect(await within(checklist).findByText("0 of 4 complete")).toBeInTheDocument();
    expect(within(checklist).getByText("Ready to begin")).toBeInTheDocument();
    expect(within(checklist).getByRole("progressbar")).toHaveAttribute("value", "0");
    expect(within(checklist).getAllByRole("checkbox")).toHaveLength(4);
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();
  });

  it("blocks Internal Synthetic Test box-only Setup until the matching surface is opened", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const saveProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Inspect the synthetic demo workflow" })
    ).toBeInTheDocument();
    expect(within(trialHome).getByRole("button", { name: "Open demo workflow" })).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Continue onboarding" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic workspace onboarding progress")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    const firstStep = within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" });
    expect(firstStep).toBeDisabled();
    fireEvent.click(firstStep);
    expect(saveProgress).not.toHaveBeenCalled();
  });

  it("records an Internal Synthetic Test setup step only after the matching surface is opened", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const savedProgress = onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue(savedProgress),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(await within(trialHome).findByRole("button", { name: "Open demo workflow" }));
    const demoWorkflow = screen.getByRole("region", { name: "CaseProof synthetic demo workflow section" });
    expect(demoWorkflow).toHaveFocus();
    expect(demoWorkflow).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    expect(
      await within(trialHome).findByRole("heading", { name: "Record the demo-workflow setup step" })
    ).toBeInTheDocument();
    fireEvent.click(within(trialHome).getByRole("button", { name: "Record this setup step" }));

    await waitFor(() =>
      expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).toHaveBeenCalledWith(
        ["review-demo-workflow"],
        onboardingProgress()
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    expect(
      within(screen.getByLabelText("Synthetic workspace onboarding progress")).getByRole("checkbox", {
        name: "Review synthetic demo workflow"
      })
    ).toBeChecked();
  });

  it("does not invent Internal Synthetic Test inspection after reload", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const savedProgress = onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: savedProgress
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialHome).findByRole("heading", { name: "Inspect packet readiness" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).toBeChecked();
    const nextStep = within(checklist).getByRole("checkbox", { name: "Inspect packet readiness" });
    expect(nextStep).toBeDisabled();
    fireEvent.click(nextStep);
    expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).not.toHaveBeenCalled();
  });

  it("does not credit Internal Synthetic Test inspection after a same-tab actor change", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-operator-a",
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(await within(trialHome).findByRole("button", { name: "Open demo workflow" }));
    expect(screen.getByRole("region", { name: "CaseProof synthetic demo workflow section" })).toHaveFocus();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient,
        trialWorkspaceActorKey: "synthetic-operator-b",
        canManageTrialWorkspace: true,
        internalSyntheticTestMode: true
      })
    );

    expect(
      await within(screen.getByRole("region", { name: "CaseProof Trial Home" })).findByRole(
        "heading",
        { name: "Inspect the synthetic demo workflow" }
      )
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).queryByRole("button", {
        name: "Record this setup step"
      })
    ).not.toBeInTheDocument();
    expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).not.toHaveBeenCalled();
  });

  it("blocks Internal Synthetic Test box-only Review until the matching surface is opened", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords()
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Inspect packet intake evidence" })
    ).toBeInTheDocument();
    expect(within(trialHome).getByRole("button", { name: "Open packet evidence" })).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Continue packet review" })).not.toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Record this review checkpoint" })).not.toBeInTheDocument();

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Begin guided review" }));
    const intake = within(workbench).getByRole("checkbox", { name: "Record intake as reviewed" });
    expect(intake).toBeDisabled();
    fireEvent.click(intake);
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it("records an Internal Synthetic Test review checkpoint only after the matching surface is opened", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const saveReviewProgress = vi.fn().mockImplementation((checkpointIds, expected) =>
      Promise.resolve({
        ...expected,
        completedCheckpointIds: checkpointIds,
        revision: expected.revision + 1
      })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords()
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(await within(trialHome).findByRole("button", { name: "Open packet evidence" }));
    const packets = screen.getByRole("region", { name: "CaseProof case packets section" });
    expect(packets).toHaveFocus();
    expect(packets).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    expect(
      await within(trialHome).findByRole("heading", { name: "Record the intake review checkpoint" })
    ).toBeInTheDocument();
    fireEvent.click(within(trialHome).getByRole("button", { name: "Record this review checkpoint" }));

    await waitFor(() =>
      expect(saveReviewProgress).toHaveBeenCalledWith(
        ["intake"],
        expect.objectContaining({ displayOrder: 1, revision: 0 })
      )
    );
  });

  it("persists a full canonical checklist and reloads the saved progress", async () => {
    const savedProgress = onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi
        .fn()
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress() })
        .mockResolvedValueOnce({ available: true, progress: savedProgress }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue(savedProgress)
    };
    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    const step = await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" });
    fireEvent.click(step);
    await waitFor(() =>
      expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).toHaveBeenCalledWith(
        ["review-demo-workflow"],
        onboardingProgress()
      )
    );
    expect(step).toBeChecked();
    expect(within(checklist).getByText("1 of 4 complete")).toBeInTheDocument();

    view.unmount();
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const reloadedChecklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    expect(
      await within(reloadedChecklist).findByRole("checkbox", { name: "Review synthetic demo workflow" })
    ).toBeChecked();
  });

  it("renders saved onboarding progress as read-only for a viewer", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 2)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(await within(trialEntry).findByText("Read-only viewer")).toBeInTheDocument();
    expect(within(trialEntry).queryByText("Workspace owner")).not.toBeInTheDocument();
    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    const step = await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" });
    expect(step).toBeChecked();
    expect(step).toBeDisabled();
    expect(within(checklist).getByText("View only")).toBeInTheDocument();
  });

  it("blocks Trial Home until an owner handoff can be verified", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      defaultInvitationRead: false,
      canManageTrialWorkspace: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Trial handoff unavailable" })
    ).toBeInTheDocument();
    expect(within(trialHome).getByRole("button", { name: "Handoff unavailable" })).toBeDisabled();
    expect(within(trialHome).getByText("Handoff unavailable", { selector: "strong" })).toBeInTheDocument();
    const currentStage = within(trialHome)
      .getByRole("list", { name: "CaseProof trial progress" })
      .querySelector('[aria-current="step"]');
    expect(currentStage).toHaveAttribute("data-state", "blocked");
    expect(currentStage).toHaveTextContent("Invite / Join");
    expect(within(trialHome).queryByRole("button", { name: "Continue onboarding" })).not.toBeInTheDocument();
  });

  it("restores backend onboarding truth after a failed save", async () => {
    const restoredProgress = onboardingProgress(activeWorkspace.workspaceId, ["review-closed-actions"], 4);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi
        .fn()
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress() })
        .mockResolvedValueOnce({ available: true, progress: restoredProgress }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockRejectedValue(new Error("stale"))
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    fireEvent.click(await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" }));
    expect(
      await within(checklist).findByText(
        "Backend truth was restored. The requested checklist change was not recorded."
      )
    ).toBeInTheDocument();
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();
    expect(within(checklist).getByRole("checkbox", { name: "Review closed actions" })).toBeChecked();
  });

  it("reports a committed checklist change truthfully after an ambiguous save response", async () => {
    const committedProgress = onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi
        .fn()
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress() })
        .mockResolvedValueOnce({ available: true, progress: committedProgress }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockRejectedValue(new Error("connection lost"))
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    fireEvent.click(await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" }));

    expect(
      await within(checklist).findByText("Backend truth was refreshed. The requested checklist change is saved.")
    ).toBeInTheDocument();
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).toBeChecked();
  });

  it("refreshes the workspace lifecycle when failed-save recovery finds no active workspace", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi
        .fn()
        .mockResolvedValueOnce({ available: true, workspace: activeWorkspace })
        .mockResolvedValueOnce({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockRejectedValue(new Error("stale workspace"))
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    fireEvent.click(await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" }));

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    expect(within(checklist).getByText("Workspace required")).toBeInTheDocument();
    expect(
      within(checklist).getByText(
        "Backend workspace state was refreshed. The previous workspace is no longer active, so the checklist change was not applied."
      )
    ).toBeInTheDocument();
  });

  it("suppresses stale onboarding progress after an actor switch", async () => {
    const actorBWorkspace: CaseProofSyntheticTrialWorkspace = { ...activeWorkspace, workspaceId: "22222222-2222-4222-8222-222222222222" };
    let resolveActorAProgress: ((value: { available: boolean; progress: CaseProofSyntheticTrialOnboardingProgress }) => void) | null = null;
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockImplementation(
        () => new Promise((resolve) => {
          resolveActorAProgress = resolve;
        })
      ),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: actorBWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: actorBWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(actorBWorkspace.workspaceId)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    await waitFor(() => expect(actorAClient.getCaseProofSyntheticTrialOnboardingProgress).toHaveBeenCalledTimes(1));

    view.rerender(caseProofPage({
      trialWorkspaceClient: actorBClient,
      trialWorkspaceActorKey: "actor-b",
      canManageTrialWorkspace: true
    }));
    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    expect(await within(checklist).findByText("0 of 4 complete")).toBeInTheDocument();

    await act(async () => {
      resolveActorAProgress?.({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1)
      });
    });
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();
  });

  it("clears old onboarding progress on reset and isolates a new workspace", async () => {
    const newWorkspace: CaseProofSyntheticTrialWorkspace = { ...activeWorkspace, workspaceId: "33333333-3333-4333-8333-333333333333" };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: newWorkspace, created: true }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi
        .fn()
        .mockResolvedValueOnce({
          available: true,
          progress: onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1)
        })
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress(newWorkspace.workspaceId) }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    expect(await within(checklist).findByRole("checkbox", { name: "Review synthetic demo workflow" })).toBeChecked();
    fireEvent.click(within(screen.getByLabelText("Synthetic workspace runtime")).getByRole("button", { name: "Reset workspace" }));
    expect(await within(checklist).findByText("Workspace required")).toBeInTheDocument();
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();

    fireEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    expect(await within(checklist).findByText("0 of 4 complete")).toBeInTheDocument();
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();
  });

  it("ignores a pending save that resolves after the same actor replaces the workspace", async () => {
    const newWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "44444444-4444-4444-8444-444444444444"
    };
    let resolveOldWorkspaceSave:
      | ((progress: CaseProofSyntheticTrialOnboardingProgress) => void)
      | null = null;
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: newWorkspace, created: true }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialOnboardingProgress: vi
        .fn()
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress(activeWorkspace.workspaceId) })
        .mockResolvedValueOnce({ available: true, progress: onboardingProgress(newWorkspace.workspaceId) }),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockImplementation(
        () =>
          new Promise<CaseProofSyntheticTrialOnboardingProgress>((resolve) => {
            resolveOldWorkspaceSave = resolve;
          })
      )
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const checklist = screen.getByLabelText("Synthetic workspace onboarding progress");
    const oldWorkspaceStep = await within(checklist).findByRole("checkbox", {
      name: "Review synthetic demo workflow"
    });
    fireEvent.click(oldWorkspaceStep);
    await waitFor(() => expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).toHaveBeenCalledTimes(1));

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    fireEvent.click(within(runtime).getByRole("button", { name: "Reset workspace" }));
    expect(await within(checklist).findByText("Workspace required")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    expect(await within(checklist).findByText("0 of 4 complete")).toBeInTheDocument();

    await act(async () => {
      resolveOldWorkspaceSave?.(
        onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1)
      );
    });

    expect(within(checklist).getByText("0 of 4 complete")).toBeInTheDocument();
    expect(within(checklist).getByRole("checkbox", { name: "Review synthetic demo workflow" })).not.toBeChecked();
    expect(within(checklist).queryByText("Onboarding completion was saved.", { exact: false })).not.toBeInTheDocument();
  });

  it("requires owner review before creating, copying, and revoking a one-time claim code", async () => {
    const claimCode = `CPTRIAL-${"A".repeat(24)}`;
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({ available: true, invitation: null }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        invitation: pendingTrialInvitation,
        claimCode
      }),
      revokeCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue(undefined)
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    fireEvent.click(within(runtime).getByRole("button", { name: "Claim handoff" }));
    expect(screen.getByRole("region", { name: "CaseProof lab invite readiness section" })).toHaveFocus();

    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(within(simulation).getByRole("button", { name: "Prepare owner review" }));
    expect(await within(simulation).findByText("Synthetic Review Lab")).toBeInTheDocument();
    expect(trialWorkspaceClient.getCaseProofSyntheticTrialInvitePreview).toHaveBeenCalledTimes(1);
    expect(within(simulation).getByText("SYN-TRIAL-001")).toBeInTheDocument();
    expect(within(simulation).getByText("Internal owner review")).toBeInTheDocument();
    expect(within(simulation).getByText("Not sent")).toBeInTheDocument();
    expect(within(simulation).getByText("None")).toBeInTheDocument();
    expect(within(simulation).getByText("Trial Lab Start Here")).toBeInTheDocument();
    expect(within(simulation).getByRole("heading", { name: "Internal Claim Handoff" })).toHaveFocus();
    expect(within(simulation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(simulation).queryByRole("textbox")).not.toBeInTheDocument();

    fireEvent.click(within(simulation).getByRole("button", { name: "Mark preview reviewed" }));
    expect(within(simulation).getByText("Ready to create code")).toBeInTheDocument();
    expect(
      within(simulation).getByText(
        "Preview reviewed for this browser session. This is not approval, authorization, provisioning, or delivery."
      )
    ).toHaveFocus();
    expect(within(simulation).queryByRole("button", { name: "Mark preview reviewed" })).not.toBeInTheDocument();

    const claimManagement = screen.getByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Create claim code" }));
    expect(await within(claimManagement).findByText(claimCode)).toBeInTheDocument();
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialInvitation).toHaveBeenCalledWith(activeWorkspace.workspaceId);
    expect(within(claimManagement).getByText("Pending handoff")).toBeInTheDocument();
    expect(within(claimManagement).getByText("7 days from creation")).toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Copy tester handoff" })).toBeInTheDocument();

    fireEvent.click(within(claimManagement).getByRole("button", { name: "Copy tester handoff" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expectedTesterHandoff(claimCode)));
    expect(await within(simulation).findByText("Tester handoff copied.")).toBeInTheDocument();

    fireEvent.click(within(claimManagement).getByRole("button", { name: "Revoke pending code" }));
    await waitFor(() =>
      expect(trialWorkspaceClient.revokeCaseProofSyntheticTrialInvitation).toHaveBeenCalledWith(
        pendingTrialInvitation.invitationId
      )
    );
    expect(within(claimManagement).getAllByText("Not created")).toHaveLength(3);
    expect(within(claimManagement).queryByText(claimCode)).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Create claim code" })).toBeInTheDocument();
  });

  it("clears a revealed claim code when authoritative refresh returns a different invitation", async () => {
    const claimCode = `CPTRIAL-${"R".repeat(24)}`;
    const rotatedInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "33333333-3333-4333-8333-333333333333",
      createdAt: "2026-07-13T16:10:00.000Z"
    };
    const getInvitation = vi
      .fn()
      .mockResolvedValueOnce({ available: true, invitation: null })
      .mockResolvedValueOnce({ available: true, invitation: rotatedInvitation });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: getInvitation,
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        invitation: pendingTrialInvitation,
        claimCode
      }),
      revokeCaseProofSyntheticTrialInvitation: vi.fn(),
      acceptCaseProofSyntheticTrialInvitation: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));
    fireEvent.click(await within(simulation).findByRole("button", { name: "Mark preview reviewed" }));
    const claimManagement = screen.getByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Create claim code" }));
    expect(await within(claimManagement).findByText(claimCode)).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole("region", { name: "Owner participant report-back" })).getByRole("button", {
        name: "Refresh participant status"
      })
    );

    await waitFor(() => expect(getInvitation).toHaveBeenCalledTimes(2));
    expect(await within(claimManagement).findByText("Hidden after reload")).toBeInTheDocument();
    expect(within(claimManagement).queryByText(claimCode)).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Copy tester handoff" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Replace hidden code" })).toBeInTheDocument();
  });

  it("ignores a stale participant lookup after claim-code creation", async () => {
    const claimCode = `CPTRIAL-${"E".repeat(24)}`;
    type ParticipantLookup = Awaited<
      ReturnType<NonNullable<ApiClient["getCaseProofSyntheticTrialParticipantReportBack"]>>
    >;
    let resolveStaleLookup: ((result: ParticipantLookup) => void) | null = null;
    const getParticipantReportBack = vi.fn(
      () =>
        new Promise<ParticipantLookup>((resolve) => {
          resolveStaleLookup = resolve;
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: null
      }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        invitation: pendingTrialInvitation,
        claimCode
      }),
      getCaseProofSyntheticTrialParticipantReportBack: getParticipantReportBack
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));
    fireEvent.click(await within(simulation).findByRole("button", { name: "Mark preview reviewed" }));
    const claimManagement = screen.getByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Create claim code" }));
    expect(await within(claimManagement).findByText(claimCode)).toBeInTheDocument();

    const ownerReadout = screen.getByRole("region", { name: "Owner participant report-back" });
    expect((await within(ownerReadout).findAllByText("Claim pending")).length).toBeGreaterThan(0);
    await act(async () => {
      resolveStaleLookup?.({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "not_invited",
          stage: "not_prepared",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        }
      });
    });

    expect(within(ownerReadout).getAllByText("Claim pending").length).toBeGreaterThan(0);
    expect(within(ownerReadout).queryByText("Not invited")).not.toBeInTheDocument();
  });

  it("replaces a pending claim code that is hidden after an owner reload", async () => {
    const claimCode = `CPTRIAL-${"B".repeat(24)}`;
    const replacementClaimCode = `CPTRIAL-${"C".repeat(24)}`;
    const replacementInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "33333333-3333-4333-8333-333333333333",
      createdAt: "2026-07-13T16:10:00.000Z"
    };
    const getInvitation = vi
      .fn()
      .mockResolvedValueOnce({ available: true, invitation: null })
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation });
    const createInvitation = vi
      .fn()
      .mockResolvedValue({
        invitation: pendingTrialInvitation,
        claimCode
      });
    const replaceInvitation = vi.fn().mockResolvedValue({
        invitation: replacementInvitation,
        claimCode: replacementClaimCode
      });
    const revokeInvitation = vi.fn().mockResolvedValue(undefined);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: getInvitation,
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));
    fireEvent.click(await within(simulation).findByRole("button", { name: "Mark preview reviewed" }));
    const claimManagement = screen.getByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Create claim code" }));
    expect(await within(claimManagement).findByText(claimCode)).toBeInTheDocument();

    view.unmount();
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      referenceView: false
    });

    const reloadedTrialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(reloadedTrialHome).findByRole("heading", {
        name: "Restore the one-time claim handoff"
      })
    ).toBeInTheDocument();
    expect(within(reloadedTrialHome).getByText("Workspace owner")).toBeInTheDocument();
    expect(within(reloadedTrialHome).getByText("Replacement required")).toBeInTheDocument();
    const reloadedProgress = within(reloadedTrialHome).getByRole("list", {
      name: "CaseProof trial progress"
    });
    expect(within(reloadedProgress).getByText("Invite / Join").closest("li")).toHaveAttribute(
      "aria-current",
      "step"
    );
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));

    const reloadedClaimManagement = await screen.findByLabelText("Internal claim code management");
    expect(within(reloadedClaimManagement).getByText("Pending handoff")).toBeInTheDocument();
    expect(within(reloadedClaimManagement).getByText("Hidden after reload")).toBeInTheDocument();
    expect(within(reloadedClaimManagement).queryByText(claimCode)).not.toBeInTheDocument();
    expect(within(reloadedClaimManagement).queryByRole("button", { name: "Copy tester handoff" })).not.toBeInTheDocument();
    expect(within(reloadedClaimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    fireEvent.click(within(reloadedTrialHome).getByRole("button", { name: "Replace hidden code" }));
    await waitFor(() => expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId));
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));

    const replacedClaimManagement = await screen.findByLabelText("Internal claim code management");
    expect(await within(replacedClaimManagement).findByText(replacementClaimCode)).toBeInTheDocument();
    expect(within(replacedClaimManagement).queryByText(claimCode)).not.toBeInTheDocument();
    expect(within(replacedClaimManagement).getByRole("button", { name: "Copy tester handoff" })).toBeInTheDocument();
    expect(within(replacedClaimManagement).getByRole("button", { name: "Revoke pending code" })).toBeInTheDocument();
    expect(within(replacedClaimManagement).queryByRole("button", { name: "Replace hidden code" })).not.toBeInTheDocument();
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).toHaveBeenCalledTimes(1);
    expect(
      await within(screen.getByRole("region", { name: "Internal synthetic claim handoff" })).findByText(
        "Replacement internal claim code created. The previous code was revoked only when this replacement succeeded."
      )
    ).toBeInTheDocument();
    expect(getInvitation).toHaveBeenCalledTimes(2);
  });

  it("keeps the pending claim code active when atomic replacement fails", async () => {
    const getInvitation = vi
      .fn()
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation })
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation });
    const createInvitation = vi.fn();
    const revokeInvitation = vi.fn();
    const replaceInvitation = vi.fn().mockRejectedValue(new Error("replacement failed"));
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: getInvitation,
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Replace hidden code" }));

    await waitFor(() => expect(getInvitation).toHaveBeenCalledTimes(2));
    expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId);
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(within(claimManagement).getByText("Hidden after reload")).toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Replace hidden code" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The hidden code could not be replaced. The previous pending code remains active while authoritative status is refreshed."
      )
    ).toBeInTheDocument();
  });

  it("refreshes to accepted state when a participant claims the code during replacement", async () => {
    const getInvitation = vi
      .fn()
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation })
      .mockResolvedValueOnce({ available: true, invitation: acceptedTrialInvitation });
    const createInvitation = vi.fn();
    const revokeInvitation = vi.fn();
    const replaceInvitation = vi.fn().mockRejectedValue(new Error("invitation already accepted"));
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: getInvitation,
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Replace hidden code" }));

    await waitFor(() => expect(getInvitation).toHaveBeenCalledTimes(2));
    expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId);
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(await within(claimManagement).findByText("Participant joined")).toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Replace hidden code" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
  });

  it("discards an atomic replacement after the signed-in actor changes", async () => {
    const replacementClaimCode = `CPTRIAL-${"R".repeat(24)}`;
    const replacementInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "44444444-4444-4444-8444-444444444444",
      createdAt: "2026-07-13T16:15:00.000Z"
    };
    type ReplaceInvitationResult = Awaited<
      ReturnType<NonNullable<ApiClient["replaceCaseProofSyntheticTrialInvitation"]>>
    >;
    let resolveReplace: ((result: ReplaceInvitationResult) => void) | null = null;
    const replaceInvitation = vi.fn(
      () =>
        new Promise<ReplaceInvitationResult>((resolve) => {
          resolveReplace = resolve;
        })
    );
    const createInvitation = vi.fn();
    const revokeInvitation = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Replace hidden code" }));
    await waitFor(() => expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId));

    view.rerender(
      caseProofPage({
        trialWorkspaceClient,
        trialWorkspaceActorKey: "different-synthetic-operator",
        canManageTrialWorkspace: true
      })
    );
    await act(async () => {
      resolveReplace?.({ invitation: replacementInvitation, claimCode: replacementClaimCode });
    });

    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(screen.queryByText(replacementClaimCode)).not.toBeInTheDocument();
  });

  it("keeps the pending invitation visible while atomic replacement is in flight", async () => {
    const replacementClaimCode = `CPTRIAL-${"S".repeat(24)}`;
    const replacementInvitation: CaseProofSyntheticTrialInvitation = {
      ...pendingTrialInvitation,
      invitationId: "44444444-4444-4444-8444-444444444444",
      createdAt: "2026-07-13T16:15:00.000Z"
    };
    type ReplaceInvitationResult = Awaited<
      ReturnType<NonNullable<ApiClient["replaceCaseProofSyntheticTrialInvitation"]>>
    >;
    let resolveReplace: ((result: ReplaceInvitationResult) => void) | null = null;
    const replaceInvitation = vi.fn(
      () =>
        new Promise<ReplaceInvitationResult>((resolve) => {
          resolveReplace = resolve;
        })
    );
    const createInvitation = vi.fn();
    const revokeInvitation = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Replace hidden code" }));
    await waitFor(() => expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId));
    expect(within(claimManagement).getByText("Pending handoff")).toBeInTheDocument();
    expect(within(claimManagement).getByText("Hidden after reload")).toBeInTheDocument();
    expect(within(claimManagement).queryByText(replacementClaimCode)).not.toBeInTheDocument();
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();

    await act(async () => {
      resolveReplace?.({ invitation: replacementInvitation, claimCode: replacementClaimCode });
    });

    expect(await within(claimManagement).findByText(replacementClaimCode)).toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Copy tester handoff" })).toBeInTheDocument();
  });

  it("fails closed when atomic replacement returns a mismatched workspace", async () => {
    const getInvitation = vi
      .fn()
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation })
      .mockResolvedValueOnce({ available: true, invitation: pendingTrialInvitation });
    const createInvitation = vi.fn();
    const revokeInvitation = vi.fn();
    const replaceInvitation = vi.fn().mockResolvedValue({
      invitation: {
        ...pendingTrialInvitation,
        invitationId: "55555555-5555-4555-8555-555555555555",
        workspaceId: "66666666-6666-4666-8666-666666666666"
      },
      claimCode: `CPTRIAL-${"T".repeat(24)}`
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: getInvitation,
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      }),
      createCaseProofSyntheticTrialInvitation: createInvitation,
      revokeCaseProofSyntheticTrialInvitation: revokeInvitation,
      replaceCaseProofSyntheticTrialInvitation: replaceInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    fireEvent.click(within(claimManagement).getByRole("button", { name: "Replace hidden code" }));

    await waitFor(() => expect(getInvitation).toHaveBeenCalledTimes(2));
    expect(replaceInvitation).toHaveBeenCalledWith(pendingTrialInvitation.invitationId);
    expect(revokeInvitation).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(within(claimManagement).queryByText(/^CPTRIAL-/)).not.toBeInTheDocument();
    expect(within(claimManagement).getByRole("button", { name: "Replace hidden code" })).toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Create claim code" })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "The hidden code could not be replaced. The previous pending code remains active while authoritative status is refreshed."
      )
    ).toBeInTheDocument();
  });

  it("keeps hidden claim-code recovery read-only without workspace management permission", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: pendingTrialInvitation
      }),
      createCaseProofSyntheticTrialInvitation: vi.fn(),
      revokeCaseProofSyntheticTrialInvitation: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    expect(within(claimManagement).getByText("Hidden after reload")).toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Replace hidden code" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Create claim code" })).not.toBeInTheDocument();
  });

  it("hides participant identity and raw claim code after acceptance", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      })
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const claimManagement = await screen.findByLabelText("Internal claim code management");
    expect(within(claimManagement).getByText("Participant joined")).toBeInTheDocument();
    expect(within(claimManagement).getAllByText("Accepted")).toHaveLength(3);
    expect(within(claimManagement).getByText("Hidden")).toBeInTheDocument();
    expect(within(claimManagement).queryByText(/^CPTRIAL-/)).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Copy tester handoff" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Create claim code" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Revoke pending code" })).not.toBeInTheDocument();
    expect(within(claimManagement).queryByRole("button", { name: "Replace hidden code" })).not.toBeInTheDocument();
  });

  it("lets the owner refresh a joined participant's bounded report-back", async () => {
    const participantReport = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "needs_follow_up",
        missingInformationClarity: "clear",
        routeOwnerClarity: "unanswered",
        trialReadoutClarity: "clear"
      },
      1
    );
    const getParticipantReportBack = vi
      .fn()
      .mockResolvedValueOnce({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          reportBack: null
        }
      })
      .mockResolvedValueOnce({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          reportBack: participantReport,
          evaluationReceipt: {
            workspaceId: activeWorkspace.workspaceId,
            contractVersion: 1,
            receiptType: "synthetic_trial_evaluation",
            status: "recorded",
            evaluationVersion: 1,
            synthetic: true,
            sourceReportBackRevision: 1,
            recordedAt: "2026-07-15T05:00:00.000Z",
            approval: "not_granted",
            humanVerification: "not_proven",
            staging: "not_started",
            production: "closed",
            phi: "excluded"
          }
        }
      });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialParticipantReportBack: getParticipantReportBack
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const ownerReadout = await screen.findByRole("region", {
      name: "Owner participant report-back"
    });
    expect((await within(ownerReadout).findAllByText("Response pending")).length).toBeGreaterThan(0);
    expect(
      within(ownerReadout).getAllByText(
        "A participant joined, but no bounded report-back has been saved yet."
      ).length
    ).toBeGreaterThan(0);

    fireEvent.click(
      within(ownerReadout).getByRole("button", { name: "Refresh participant status" })
    );

    expect(await within(ownerReadout).findByText("4 of 5")).toBeInTheDocument();
    expect(within(ownerReadout).getByText("Synthetic workflow entry")).toBeInTheDocument();
    expect(within(ownerReadout).getByText("Packet evidence")).toBeInTheDocument();
    expect(within(ownerReadout).getAllByText("Needs follow-up").length).toBeGreaterThan(0);
    expect(within(ownerReadout).getAllByText("Unanswered").length).toBeGreaterThan(0);
    expect(within(ownerReadout).getByText("Participant evaluation")).toBeInTheDocument();
    expect(within(ownerReadout).getByText("Evaluation recorded")).toBeInTheDocument();
    expect(
      within(ownerReadout).getByText(
        "The participant recorded the terminal synthetic evaluation for the current fixed feedback. This is not approval, human verification, staging admission, production access, or PHI authority."
      )
    ).toBeInTheDocument();
    expect(getParticipantReportBack).toHaveBeenCalledTimes(2);
    expect(within(ownerReadout).queryByText("synthetic_actor_02")).not.toBeInTheDocument();
    expect(within(ownerReadout).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("lets an authorized owner record fixed synthetic observation friction at readout", async () => {
    const participantReport = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "needs_follow_up",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      2
    );
    const evaluationReceipt = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      receiptType: "synthetic_trial_evaluation" as const,
      status: "recorded" as const,
      evaluationVersion: 1 as const,
      synthetic: true as const,
      sourceReportBackRevision: 2,
      recordedAt: "2026-07-15T05:00:00.000Z",
      approval: "not_granted" as const,
      humanVerification: "not_proven" as const,
      staging: "not_started" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const savedObservation = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      observationVersion: 2 as const,
      status: "recorded" as const,
      sourceReportBackRevision: 2,
      frictionCategories: ["trial_entry", "readout_next_action"] as const,
      facilitatedSessionContext: "unfamiliar_dental_tester_observed" as const,
      sessionConditions: {
        participantControlledBrowser: true as const,
        visibleGuidanceOnly: true as const,
        syntheticDataOnly: true as const
      },
      recordedAt: "2026-07-15T05:05:00.000Z",
      observationScope: "facilitated_internal_synthetic" as const,
      independentHumanIdentity: "not_proven" as const,
      outsideLabValidation: "not_claimed" as const,
      approval: "not_granted" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const saveObservation = vi.fn().mockResolvedValue(savedObservation);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialParticipantReportBack: vi.fn().mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "readout",
          reportBack: participantReport,
          evaluationReceipt,
          observation: null
        }
      }),
      saveCaseProofSyntheticTrialObservation: saveObservation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const observationRegion = await screen.findByRole("region", {
      name: "Internal synthetic observation record"
    });
    const recordButton = within(observationRegion).getByRole("button", {
      name: "Record internal observation"
    });
    expect(recordButton).toBeDisabled();
    fireEvent.click(
      within(observationRegion).getByRole("radio", {
        name: /Unfamiliar dental tester observed/iu
      })
    );
    expect(recordButton).toBeDisabled();
    fireEvent.click(within(observationRegion).getByRole("checkbox", { name: "Finding the trial entry" }));
    fireEvent.click(within(observationRegion).getByRole("checkbox", { name: "Readout next action" }));
    fireEvent.click(
      within(observationRegion).getByRole("checkbox", {
        name: /confirmed this session used a participant-controlled browser, visible guidance, and synthetic data only/iu
      })
    );
    expect(recordButton).toBeEnabled();
    fireEvent.click(recordButton);

    await waitFor(() =>
      expect(saveObservation).toHaveBeenCalledWith(
        ["trial_entry", "readout_next_action"],
        "unfamiliar_dental_tester_observed",
        participantReport
      )
    );
    expect(await within(observationRegion).findByText("Recorded")).toBeInTheDocument();
    expect(within(observationRegion).getByText("Finding the trial entry")).toBeInTheDocument();
    expect(within(observationRegion).getByText("Readout next action")).toBeInTheDocument();
    expect(within(observationRegion).getByText("Unfamiliar dental tester observed")).toBeInTheDocument();
    expect(within(observationRegion).getByText("Not claimed")).toBeInTheDocument();
    expect(within(observationRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(observationRegion).queryByText(/participantId|claimCode|actorId/iu)).not.toBeInTheDocument();
  });

  it("gives the owner one primary action to prepare the bounded follow-up retest", async () => {
    const participantReport = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "needs_follow_up",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      2
    );
    const evaluationReceipt = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      receiptType: "synthetic_trial_evaluation" as const,
      status: "recorded" as const,
      evaluationVersion: 1 as const,
      synthetic: true as const,
      sourceReportBackRevision: 2,
      recordedAt: "2026-07-15T05:00:00.000Z",
      approval: "not_granted" as const,
      humanVerification: "not_proven" as const,
      staging: "not_started" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const observation = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      observationVersion: 2 as const,
      status: "recorded" as const,
      sourceReportBackRevision: 2,
      frictionCategories: ["trial_entry", "readout_next_action"] as const,
      facilitatedSessionContext: "assisted_rehearsal" as const,
      sessionConditions: {
        participantControlledBrowser: true as const,
        visibleGuidanceOnly: true as const,
        syntheticDataOnly: true as const
      },
      recordedAt: "2026-07-15T05:05:00.000Z",
      observationScope: "facilitated_internal_synthetic" as const,
      independentHumanIdentity: "not_proven" as const,
      outsideLabValidation: "not_claimed" as const,
      approval: "not_granted" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const getRetest = vi
      .fn()
      .mockResolvedValueOnce({ available: true, followUpRetest: null })
      .mockResolvedValue({ available: true, followUpRetest: followUpRetestRecord });
    const getParticipantReportBack = vi
      .fn()
      .mockResolvedValueOnce({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "readout",
          reportBack: participantReport,
          evaluationReceipt,
          observation
        }
      })
      .mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "joined",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        }
      });
    const prepareRetest = vi.fn().mockResolvedValue(followUpRetestRecord);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialParticipantReportBack: getParticipantReportBack,
      getCaseProofSyntheticTrialFollowUpRetest: getRetest,
      prepareCaseProofSyntheticTrialFollowUpRetest: prepareRetest
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Prepare one follow-up retest" })
    ).toBeInTheDocument();
    expect(
      within(within(trialHome).getByLabelText("CaseProof trial primary action")).getAllByRole("button")
    ).toHaveLength(1);
    fireEvent.click(
      within(trialHome).getByRole("button", { name: "Prepare follow-up retest" })
    );

    await waitFor(() => expect(prepareRetest).toHaveBeenCalledWith(participantReport));
    expect(
      await screen.findByText(
        "Follow-up retest prepared. The accepted tester remains joined and starts again at Setup; prior fixed friction is retained only for the bounded comparison."
      )
    ).toBeInTheDocument();
    expect(
      await within(trialHome).findByRole("heading", { name: "Follow-up tester is in Joined" })
    ).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Prepare follow-up retest" })).not.toBeInTheDocument();
  });

  it("renders a legacy retest context as recovery-only", async () => {
    const legacyRetest = {
      ...followUpRetestRecord,
      facilitatedSessionContext: "not_recorded" as const
    };
    const legacyReportBack = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      2
    );
    const legacyEvaluationReceipt = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      receiptType: "synthetic_trial_evaluation" as const,
      status: "recorded" as const,
      evaluationVersion: 1 as const,
      synthetic: true as const,
      sourceReportBackRevision: 2,
      recordedAt: "2026-07-15T05:00:00.000Z",
      approval: "not_granted" as const,
      humanVerification: "not_proven" as const,
      staging: "not_started" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialFollowUpRetest: vi.fn().mockResolvedValue({
        available: true,
        followUpRetest: legacyRetest
      }),
      getCaseProofSyntheticTrialParticipantReportBack: vi.fn().mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "readout",
          reportBack: legacyReportBack,
          evaluationReceipt: legacyEvaluationReceipt,
          observation: null
        }
      }),
      saveCaseProofSyntheticTrialObservation: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const observationRegion = await screen.findByRole("region", {
      name: "Internal synthetic observation record"
    });
    expect(within(observationRegion).getByText("Context not recorded")).toBeInTheDocument();
    expect(within(observationRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(
      within(observationRegion).getByText(/legacy retest cannot create a new observation/iu)
    ).toBeInTheDocument();
    expect(
      within(observationRegion).getByRole("button", {
        name: "Reset workspace and discard this synthetic test"
      })
    ).toBeEnabled();
    expect(
      within(observationRegion).queryByRole("button", { name: "Record internal observation" })
    ).not.toBeInTheDocument();
  });

  it("shows the owner a fixed initial-versus-retest friction comparison", async () => {
    const secondReport = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "needs_follow_up",
        trialReadoutClarity: "clear"
      },
      1
    );
    const secondObservation = {
      workspaceId: activeWorkspace.workspaceId,
      contractVersion: 1 as const,
      observationVersion: 2 as const,
      status: "recorded" as const,
      sourceReportBackRevision: 1,
      frictionCategories: ["workspace_setup", "readout_next_action"] as const,
      facilitatedSessionContext: "assisted_rehearsal" as const,
      sessionConditions: {
        participantControlledBrowser: true as const,
        visibleGuidanceOnly: true as const,
        syntheticDataOnly: true as const
      },
      recordedAt: "2026-07-16T05:05:00.000Z",
      observationScope: "facilitated_internal_synthetic" as const,
      independentHumanIdentity: "not_proven" as const,
      outsideLabValidation: "not_claimed" as const,
      approval: "not_granted" as const,
      production: "closed" as const,
      phi: "excluded" as const
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialFollowUpRetest: vi.fn().mockResolvedValue({
        available: true,
        followUpRetest: followUpRetestRecord
      }),
      getCaseProofSyntheticTrialParticipantReportBack: vi.fn().mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "readout",
          reportBack: secondReport,
          evaluationReceipt: {
            workspaceId: activeWorkspace.workspaceId,
            contractVersion: 1,
            receiptType: "synthetic_trial_evaluation",
            status: "recorded",
            evaluationVersion: 1,
            synthetic: true,
            sourceReportBackRevision: 1,
            recordedAt: "2026-07-16T05:00:00.000Z",
            approval: "not_granted",
            humanVerification: "not_proven",
            staging: "not_started",
            production: "closed",
            phi: "excluded"
          },
          observation: secondObservation
        }
      })
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const comparison = await screen.findByRole("region", {
      name: "Follow-up retest comparison"
    });
    expect(within(comparison).getByText("Follow-Up Retest Comparison")).toBeInTheDocument();
    expect(within(comparison).getByText("Resolved from attempt 1").parentElement).toHaveTextContent(
      /Finding the trial entry/iu
    );
    expect(within(comparison).getByText("Repeated in attempt 2").parentElement).toHaveTextContent(
      /Readout next action/iu
    );
    expect(within(comparison).getByText("New in attempt 2").parentElement).toHaveTextContent(
      /Workspace setup/iu
    );
    expect(screen.queryByRole("button", { name: "Prepare follow-up retest" })).not.toBeInTheDocument();
  });

  it("returns the joined participant to Follow-Up Retest Setup without owner actions", async () => {
    const participantWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator"
    };
    const checkpointScope = {
      actorKey: "synthetic-operator",
      workspaceId: activeWorkspace.workspaceId
    };
    expect(
      saveCaseProofSyntheticTrialEvaluationRun(
        {
          scope: checkpointScope,
          status: "complete",
          activeStepId: null
        },
        checkpointScope,
        { enabled: true, storage: window.localStorage }
      ).status
    ).toBe("saved");
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      getCaseProofSyntheticTrialFollowUpRetest: vi.fn().mockResolvedValue({
        available: true,
        followUpRetest: followUpRetestRecord
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      internalSyntheticTestMode: true,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Continue Follow-Up Retest Setup" })
    ).toBeInTheDocument();
    expect(
      within(within(trialHome).getByLabelText("CaseProof trial primary action")).getAllByRole("button")
    ).toHaveLength(1);
    expect(within(trialHome).getByText("Follow-up retest | Participant joined")).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Prepare follow-up retest" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Owner participant report-back" })).not.toBeInTheDocument();
    expect(
      Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
        .filter((key) => key?.startsWith(CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX))
    ).toHaveLength(1);
    fireEvent.click(within(trialHome).getByRole("button", { name: "Continue onboarding" }));
    expect(
      Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
        .filter((key) => key?.startsWith(CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX))
    ).toHaveLength(0);
  });

  it("fails participant continuation closed when the bounded follow-up read fails", async () => {
    const participantWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator"
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress()
      }),
      getCaseProofSyntheticTrialFollowUpRetest: vi.fn().mockRejectedValue(new Error("unavailable")),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      internalSyntheticTestMode: true,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Follow-up trial state unavailable" })
    ).toBeInTheDocument();
    expect(
      within(trialHome).getByRole("button", { name: "Follow-up trial state unavailable" })
    ).toBeDisabled();
    expect(within(trialHome).queryByRole("button", { name: "Continue onboarding" })).not.toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Prepare follow-up retest" })).not.toBeInTheDocument();
  });

  it("keeps observation write controls hidden without owner-management permission", async () => {
    const participantReport = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      2
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialParticipantReportBack: vi.fn().mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          stage: "readout",
          reportBack: participantReport,
          evaluationReceipt: {
            workspaceId: activeWorkspace.workspaceId,
            contractVersion: 1,
            receiptType: "synthetic_trial_evaluation",
            status: "recorded",
            evaluationVersion: 1,
            synthetic: true,
            sourceReportBackRevision: 2,
            recordedAt: "2026-07-15T05:00:00.000Z",
            approval: "not_granted",
            humanVerification: "not_proven",
            staging: "not_started",
            production: "closed",
            phi: "excluded"
          },
          observation: null
        }
      })
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });

    const observationRegion = await screen.findByRole("region", {
      name: "Internal synthetic observation record"
    });
    expect(within(observationRegion).getByText("Owner operator access required")).toBeInTheDocument();
    expect(within(observationRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      within(observationRegion).queryByRole("button", { name: "Record internal observation" })
    ).not.toBeInTheDocument();
  });

  it("does not show a previous actor's participant report-back during a workspace transition", async () => {
    const firstClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: acceptedTrialInvitation
      }),
      getCaseProofSyntheticTrialParticipantReportBack: vi.fn().mockResolvedValue({
        available: true,
        participantReportBack: {
          workspaceId: activeWorkspace.workspaceId,
          participantStatus: "joined",
          reportBack: reportBack(
            {
              workflowClarity: "clear",
              packetEvidenceClarity: "clear",
              missingInformationClarity: "clear",
              routeOwnerClarity: "clear",
              trialReadoutClarity: "clear"
            },
            1
          )
        }
      })
    };
    const firstView = renderCaseProofPage({
      trialWorkspaceClient: firstClient,
      trialWorkspaceActorKey: "synthetic-owner-one",
      canManageTrialWorkspace: true
    });
    const ownerReadout = await screen.findByRole("region", {
      name: "Owner participant report-back"
    });
    expect(await within(ownerReadout).findByText("All 5 clear")).toBeInTheDocument();

    const nextWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "44444444-4444-4444-8444-444444444444"
    };
    type ParticipantLookup = Awaited<
      ReturnType<NonNullable<ApiClient["getCaseProofSyntheticTrialParticipantReportBack"]>>
    >;
    let resolveNextLookup: ((result: ParticipantLookup) => void) | null = null;
    const getNextParticipantReportBack = vi.fn(
      () =>
        new Promise<ParticipantLookup>((resolve) => {
          resolveNextLookup = resolve;
        })
    );
    const nextClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: nextWorkspace
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({
        available: true,
        invitation: { ...pendingTrialInvitation, workspaceId: nextWorkspace.workspaceId }
      }),
      getCaseProofSyntheticTrialParticipantReportBack: getNextParticipantReportBack
    };
    firstView.rerender(
      caseProofPage({
        trialWorkspaceClient: nextClient,
        trialWorkspaceActorKey: "synthetic-owner-two",
        canManageTrialWorkspace: true
      })
    );

    await waitFor(() => expect(screen.queryByText("All 5 clear")).not.toBeInTheDocument());
    await waitFor(() => expect(getNextParticipantReportBack).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolveNextLookup?.({
        available: true,
        participantReportBack: {
          workspaceId: nextWorkspace.workspaceId,
          participantStatus: "claim_pending",
          stage: "ready_for_tester",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        }
      });
    });
    const nextOwnerReadout = await screen.findByRole("region", {
      name: "Owner participant report-back"
    });
    expect((await within(nextOwnerReadout).findAllByText("Claim pending")).length).toBeGreaterThan(0);
    expect(within(nextOwnerReadout).queryByText("All 5 clear")).not.toBeInTheDocument();
  });

  it("joins a distinct operator participant with a normalized code and hides owner controls", async () => {
    const joinedWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator"
    };
    const claimCode = `CPTRIAL-${"C".repeat(24)}`;
    const getWorkspace = vi
      .fn()
      .mockResolvedValueOnce({ available: true, workspace: null })
      .mockResolvedValueOnce({ available: true, workspace: joinedWorkspace });
    const acceptInvitation = vi.fn().mockResolvedValue({ available: true, workspace: joinedWorkspace });
    const getParticipantReportBack = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: getWorkspace,
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(joinedWorkspace.workspaceId),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(joinedWorkspace.workspaceId)
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      acceptCaseProofSyntheticTrialInvitation: acceptInvitation,
      getCaseProofSyntheticTrialParticipantReportBack: getParticipantReportBack
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-operator-participant",
      canManageTrialWorkspace: true
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const workspacePath = await within(trialEntry).findByRole("group", { name: "Trial workspace path" });
    fireEvent.click(
      within(workspacePath).getByRole("button", { name: "Join with code" })
    );
    const claimEntry = within(trialEntry).getByRole("group", { name: "Join synthetic trial code" });
    fireEvent.change(within(claimEntry).getByLabelText("Synthetic trial code"), {
      target: { value: `  cptrial - ${"c ".repeat(24)} ` }
    });
    fireEvent.click(within(claimEntry).getByRole("button", { name: "Join workspace" }));

    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledWith(claimCode));
    const gettingStarted = await screen.findByRole("region", { name: "CaseProof getting started checklist" });
    expect(gettingStarted).toHaveFocus();
    expect(within(gettingStarted).getByRole("heading", { name: "Getting Started" })).toBeInTheDocument();
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue Getting Started" })
    ).toBeInTheDocument();
    expect(within(trialEntry).getByRole("button", { name: "Continue onboarding" })).toBeInTheDocument();
    expect(screen.getAllByText("Participant access active")).toHaveLength(3);
    expect(screen.queryByText("Participant identity")).not.toBeInTheDocument();
    expect(screen.queryByText(/^CPTRIAL-/)).not.toBeInTheDocument();
    expect(screen.queryByText("synthetic-operator-participant")).not.toBeInTheDocument();

    view.unmount();
    renderCaseProofPage({
      trialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-operator-participant",
      canManageTrialWorkspace: true
    });

    expect(await screen.findAllByText("Participant access active")).toHaveLength(3);
    expect(getWorkspace).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("group", { name: "Trial workspace path" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Join synthetic trial code" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Internal claim code management")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Owner participant report-back" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset workspace" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim handoff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prepare owner review" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create claim code" })).not.toBeInTheDocument();
    expect(getParticipantReportBack).not.toHaveBeenCalled();
  });

  it("keeps a malformed or failed claim empty and fail-closed", async () => {
    const acceptInvitation = vi.fn().mockRejectedValue(new Error("claim rejected"));
    const getWorkspace = vi.fn().mockResolvedValue({ available: true, workspace: null });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: getWorkspace,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      acceptCaseProofSyntheticTrialInvitation: acceptInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(
      within(within(trialEntry).getByRole("group", { name: "Trial workspace path" })).getByRole("button", {
        name: "Join with code"
      })
    );
    const claimEntry = within(trialEntry).getByRole("group", { name: "Join synthetic trial code" });
    const input = within(claimEntry).getByLabelText("Synthetic trial code");
    fireEvent.change(input, { target: { value: "not-a-claim-code" } });
    fireEvent.click(within(claimEntry).getByRole("button", { name: "Join workspace" }));
    expect(
      await within(claimEntry).findByText(
        "Enter a valid internal synthetic trial code: CPTRIAL- followed by 24 uppercase letters or digits 2-9."
      )
    ).toBeInTheDocument();
    expect(acceptInvitation).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: `CPTRIAL-${"D".repeat(24)}` } });
    fireEvent.click(within(claimEntry).getByRole("button", { name: "Join workspace" }));
    expect(
      await within(claimEntry).findByText(
        "Claim code could not be accepted for the active session. Workspace state was not changed."
      )
    ).toBeInTheDocument();
    expect(acceptInvitation).toHaveBeenCalledTimes(1);
    expect(getWorkspace).toHaveBeenCalledTimes(1);
    expect(within(runtime).getByText("Ready to create or join")).toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset workspace" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Internal claim code management")).not.toBeInTheDocument();
  });

  it("serializes create and join through the authoritative Trial front door", async () => {
    const workspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      membershipRole: "owner"
    };
    let resolveAccept:
      | ((result: { available: boolean; workspace: CaseProofSyntheticTrialWorkspace | null }) => void)
      | null = null;
    let resolveCreate:
      | ((result: { workspace: CaseProofSyntheticTrialWorkspace; created: boolean }) => void)
      | null = null;
    const acceptInvitation = vi.fn().mockImplementation(
      () =>
        new Promise<{ available: boolean; workspace: CaseProofSyntheticTrialWorkspace | null }>((resolve) => {
          resolveAccept = resolve;
        })
    );
    const createWorkspace = vi.fn().mockImplementation(
      () =>
        new Promise<{ workspace: CaseProofSyntheticTrialWorkspace; created: boolean }>((resolve) => {
          resolveCreate = resolve;
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: createWorkspace,
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      acceptCaseProofSyntheticTrialInvitation: acceptInvitation
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const workspacePath = within(trialEntry).getByRole("group", { name: "Trial workspace path" });
    expect(within(runtime).queryByRole("button", { name: "Create synthetic workspace" })).not.toBeInTheDocument();

    fireEvent.click(within(workspacePath).getByRole("button", { name: "Join with code" }));
    const joinEntry = within(trialEntry).getByRole("group", { name: "Join synthetic trial code" });
    fireEvent.change(within(joinEntry).getByLabelText("Synthetic trial code"), {
      target: { value: `CPTRIAL-${"E".repeat(24)}` }
    });
    fireEvent.click(within(joinEntry).getByRole("button", { name: "Join workspace" }));
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledTimes(1));
    within(workspacePath).getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
    expect(within(joinEntry).getByRole("button", { name: "Joining workspace" })).toBeDisabled();
    expect(createWorkspace).not.toHaveBeenCalled();

    await act(async () => {
      resolveAccept?.({ available: false, workspace: null });
    });
    expect(
      await within(joinEntry).findByText(
        "That synthetic trial code is invalid, expired, already used, or unavailable here. Workspace state was not changed."
      )
    ).toBeInTheDocument();

    fireEvent.click(within(workspacePath).getByRole("button", { name: "Create workspace" }));
    fireEvent.click(within(trialEntry).getByRole("button", { name: "Create synthetic workspace" }));
    await waitFor(() => expect(createWorkspace).toHaveBeenCalledTimes(1));
    within(workspacePath).getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
    expect(within(trialEntry).queryByRole("group", { name: "Join synthetic trial code" })).not.toBeInTheDocument();
    expect(acceptInvitation).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate?.({ workspace, created: true });
    });
    expect(await within(runtime).findByText("Workspace active")).toBeInTheDocument();
    expect(createWorkspace).toHaveBeenCalledTimes(1);
    expect(acceptInvitation).toHaveBeenCalledTimes(1);
  });

  it("keeps internal invite preparation closed without a workspace or management role", async () => {
    const noWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: true }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitePreview: vi.fn()
    };
    const view = renderCaseProofPage({ trialWorkspaceClient: noWorkspaceClient, canManageTrialWorkspace: true });
    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    expect(await within(simulation).findAllByText("Workspace required")).toHaveLength(2);
    expect(within(simulation).queryByRole("button", { name: "Prepare owner review" })).not.toBeInTheDocument();

    const viewerClient: TrialWorkspaceClient = {
      ...noWorkspaceClient,
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace })
    };
    view.rerender(caseProofPage({
      trialWorkspaceClient: viewerClient,
      trialWorkspaceActorKey: "synthetic-viewer",
      canManageTrialWorkspace: false
    }));
    expect(await within(simulation).findAllByText("View only")).toHaveLength(2);
    expect(within(simulation).queryByRole("button", { name: "Prepare owner review" })).not.toBeInTheDocument();
    expect(viewerClient.getCaseProofSyntheticTrialInvitePreview).not.toHaveBeenCalled();
  });

  it("discards an invite preview response after the actor workspace changes", async () => {
    const replacementWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "55555555-5555-4555-8555-555555555555"
    };
    let resolveActorAPreview:
      | ((value: Awaited<ReturnType<NonNullable<TrialWorkspaceClient["getCaseProofSyntheticTrialInvitePreview"]>>>) => void)
      | null = null;
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({ available: true, invitation: null }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockImplementation(
        () => new Promise((resolve) => {
          resolveActorAPreview = resolve;
        })
      )
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: replacementWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(
        replacementWorkspace.workspaceId
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: replacementWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({ available: true, invitation: null }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));
    await waitFor(() => expect(actorAClient.getCaseProofSyntheticTrialInvitePreview).toHaveBeenCalledTimes(1));

    view.rerender(caseProofPage({
      trialWorkspaceClient: actorBClient,
      trialWorkspaceActorKey: "actor-b",
      canManageTrialWorkspace: true
    }));
    expect(await within(simulation).findAllByText("Ready to preview")).toHaveLength(2);
    await act(async () => {
      resolveActorAPreview?.({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      });
    });
    expect(within(simulation).getAllByText("Ready to preview")).toHaveLength(2);
    expect(within(simulation).queryByText("Synthetic Review Lab")).not.toBeInTheDocument();
    expect(within(simulation).queryByRole("button", { name: "Mark preview reviewed" })).not.toBeInTheDocument();
  });

  it("fails closed when the backend validates a different active workspace", async () => {
    const replacementWorkspaceId = "55555555-5555-4555-8555-555555555555";
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({ available: true, invitation: null }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: replacementWorkspaceId,
        preview: invitePreviewContract
      })
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));

    expect(
      await within(simulation).findByText(
        "The active synthetic workspace changed before preview verification completed. Refresh the workspace before trying again."
      )
    ).toBeInTheDocument();
    expect(within(simulation).queryByText("Synthetic Review Lab")).not.toBeInTheDocument();
    expect(within(simulation).queryByRole("button", { name: "Mark preview reviewed" })).not.toBeInTheDocument();
  });

  it("discards an invite preview response after a packet switch-away-and-back", async () => {
    let resolvePreview:
      | ((value: Awaited<ReturnType<NonNullable<TrialWorkspaceClient["getCaseProofSyntheticTrialInvitePreview"]>>>) => void)
      | null = null;
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ workspace: activeWorkspace, created: false }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
      getCaseProofSyntheticTrialInvitation: vi.fn().mockResolvedValue({ available: true, invitation: null }),
      getCaseProofSyntheticTrialInvitePreview: vi.fn().mockImplementation(
        () => new Promise((resolve) => {
          resolvePreview = resolve;
        })
      )
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const simulation = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    fireEvent.click(await within(simulation).findByRole("button", { name: "Prepare owner review" }));
    await waitFor(() => expect(trialWorkspaceClient.getCaseProofSyntheticTrialInvitePreview).toHaveBeenCalledTimes(1));

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" }));
    expect(within(simulation).getAllByText("Ready to preview")).toHaveLength(2);

    await act(async () => {
      resolvePreview?.({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        preview: invitePreviewContract
      });
    });

    expect(within(simulation).getAllByText("Ready to preview")).toHaveLength(2);
    expect(within(simulation).queryByText("Synthetic Review Lab")).not.toBeInTheDocument();
    expect(within(simulation).queryByRole("button", { name: "Mark preview reviewed" })).not.toBeInTheDocument();
  });

  it("switches synthetic packets and opens packet evidence without mounting the reference catalogue", () => {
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
    expect(within(inbox).getByRole("button", { name: "Open SYN-TRIAL-001" })).toBeInTheDocument();
    expect(within(inbox).queryByRole("button", { name: "Open SYN-TRIAL-002" })).not.toBeInTheDocument();
    expect(within(detail).getByRole("heading", { name: "Demo crown readiness review" })).toBeInTheDocument();
    expect(within(detail).getByText("Readiness detail needs review")).toBeInTheDocument();
    expect(within(detail).getByText("Waiting for missing information")).toBeInTheDocument();
    expect(within(detail).getByText("Trial reviewer follow-up")).toBeInTheDocument();
    const needsInformationJourney = within(detail).getByLabelText("Selected packet journey");
    expect(within(needsInformationJourney).getAllByRole("listitem")).toHaveLength(5);
    expect(within(needsInformationJourney).getByText("Current step")).toBeInTheDocument();

    fireEvent.click(within(filters).getByRole("button", { name: "Reference 1" }));
    expect(within(inbox).getAllByRole("button")).toHaveLength(1);
    expect(within(detail).getByRole("heading", { name: "Completed demo reference" })).toBeInTheDocument();
    expect(within(detail).getByText("Reference only; no route action")).toBeInTheDocument();
    expect(within(detail).getByText("Completed synthetic reference")).toBeInTheDocument();
    expect(within(detail).getAllByText("Reference complete").length).toBeGreaterThan(0);

    fireEvent.click(within(filters).getByRole("button", { name: "All 3" }));
    expect(within(inbox).getAllByRole("button")).toHaveLength(3);

    fireEvent.click(within(detail).getByRole("button", { name: "Review packet evidence" }));
    expect(screen.getByRole("region", { name: "CaseProof case packets section" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Reference" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();

    expect(within(workbench).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("combobox")).not.toBeInTheDocument();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
    expect(
      within(workbench).queryByRole("button", {
        name: /save|send|upload|download|approve|provision|deliver invite|create account|route case|start pilot|enable production|run ai/i
      })
    ).not.toBeInTheDocument();
  });

  it("carries the selected actor-scoped summary into packet evidence and its saved review", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const storageClear = vi.spyOn(Storage.prototype, "clear");
    const fetchRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const historyPush = vi.spyOn(window.history, "pushState");
    const historyReplace = vi.spyOn(window.history, "replaceState");
    const openWindow = vi.spyOn(window, "open");
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn(),
      saveCaseProofSyntheticTrialOnboardingProgress: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const inbox = await within(workbench).findByLabelText("Synthetic demo packet inbox");
    fireEvent.click(within(inbox).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    const detail = within(workbench).getByRole("region", { name: "Selected synthetic packet detail" });
    expect(within(detail).getByRole("heading", { name: "Demo bridge route review" })).toBeInTheDocument();
    expect(within(detail).getByText("Synthetic Review Lab", { exact: true })).toBeInTheDocument();
    expect(within(detail).getByText("Human review only", { exact: true })).toBeInTheDocument();

    fireEvent.click(within(detail).getByRole("button", { name: "Review packet evidence" }));
    const casePackets = screen.getByRole("region", { name: "CaseProof case packets section" });

    expect(casePackets).toHaveFocus();
    expect(within(casePackets).getAllByText("SYN-TRIAL-002").length).toBeGreaterThan(0);
    expect(within(casePackets).getByText("Bridge", { exact: true })).toBeInTheDocument();
    expect(within(casePackets).getByText("Routine", { exact: true })).toBeInTheDocument();
    expect(within(casePackets).getAllByText("Ready for review").length).toBeGreaterThan(0);
    expect(within(casePackets).getByText("Synthetic Review Lab", { exact: true })).toBeInTheDocument();
    expect(within(casePackets).getByText(/Human review only/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof missing info section" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof external exchange drafts section" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    const queue = within(workbench).getByRole("region", {
      name: "Synthetic workspace packet review progress"
    });
    fireEvent.click(await within(queue).findByRole("button", { name: "Continue SYN-TRIAL-002" }));
    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(
      within(guidedReview).getByRole("heading", { name: "Check whether a human follow-up is needed." })
    ).toHaveFocus();
    expect(
      within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    fireEvent.click(
      within(within(workbench).getByLabelText("Synthetic demo packet inbox")).getByRole("button", {
        name: "Open SYN-TRIAL-001"
      })
    );
    fireEvent.click(within(detail).getByRole("button", { name: "Review packet evidence" }));
    const updatedCasePackets = screen.getByRole("region", { name: "CaseProof case packets section" });
    expect(within(updatedCasePackets).getAllByText("SYN-TRIAL-001").length).toBeGreaterThan(0);
    expect(within(updatedCasePackets).getByText("Crown", { exact: true })).toBeInTheDocument();
    expect(within(updatedCasePackets).queryByText("SYN-TRIAL-002")).not.toBeInTheDocument();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();
    expect(storageClear).not.toHaveBeenCalled();
    expect(fetchRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(historyPush).not.toHaveBeenCalled();
    expect(historyReplace).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.saveCaseProofSyntheticTrialOnboardingProgress).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.saveCaseProofSyntheticTrialReviewProgress).not.toHaveBeenCalled();
  });

  it("fails closed across packet and lab surfaces when the active workspace route is unavailable", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      syntheticTrialLabRoute: null
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByLabelText("Synthetic demo packet inbox");
    const detail = within(workbench).getByRole("region", { name: "Selected synthetic packet detail" });
    const labs = screen.getByRole("region", { name: "CaseProof labs section" });
    const casePackets = screen.getByRole("region", { name: "CaseProof case packets section" });
    const exchangeDrafts = screen.getByRole("region", {
      name: "CaseProof external exchange drafts section"
    });

    expect(within(detail).getAllByText("Manual-review route unavailable").length).toBeGreaterThan(0);
    expect(within(labs).getByText("Manual-review route unavailable")).toBeInTheDocument();
    expect(within(casePackets).getByText("Manual-review route unavailable")).toBeInTheDocument();
    expect(within(exchangeDrafts).getByText("Manual-review route unavailable")).toBeInTheDocument();
    expect(
      within(labs).queryByRole("button", { name: /selected packet (review|record)/u })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Synthetic Lab Alpha|Synthetic Lab Beta|Synthetic Lab Gamma/u)).not.toBeInTheDocument();
  });

  it("hides the lab review action and fallback when actor-scoped review progress is unavailable", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: vi.fn().mockResolvedValue({
        available: false,
        workspaceId: null,
        progress: []
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Review progress unavailable");
    const labs = screen.getByRole("region", { name: "CaseProof labs section" });
    expect(within(labs).getByText("Synthetic Review Lab", { exact: true })).toBeInTheDocument();
    expect(
      within(labs).queryByRole("button", { name: /selected packet (review|record)/u })
    ).not.toBeInTheDocument();
    expect(within(labs).queryByText(/Opening the review changes no packet/u)).not.toBeInTheDocument();
  });

  it("lets a viewer enter the selected packet review without enabling checkpoint writes", async () => {
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({ 1: ["intake"] })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });

    const labs = screen.getByRole("region", { name: "CaseProof labs section" });
    fireEvent.click(await within(labs).findByRole("button", { name: "View selected packet review" }));

    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    expect(
      within(guidedReview).getByRole("heading", { name: "Compare every required item before moving to route posture." })
    ).toHaveFocus();
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record packet evidence as reviewed" })
    ).toBeDisabled();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it("continues valid review progress at the first missing checkpoint without writing or saving", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const storageClear = vi.spyOn(Storage.prototype, "clear");
    const fetchRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const historyPush = vi.spyOn(window.history, "pushState");
    const historyReplace = vi.spyOn(window.history, "replaceState");
    const openWindow = vi.spyOn(window, "open");
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const queue = screen.getByRole("region", { name: "Synthetic workspace packet review progress" });
    expect(await within(queue).findByText("7 of 15 recorded")).toBeInTheDocument();
    expect(within(queue).getByText("1 of 3 fully reviewed")).toBeInTheDocument();
    expect(within(queue).getByText("SYN-TRIAL-002 | Missing information")).toBeInTheDocument();

    fireEvent.click(within(queue).getByRole("button", { name: "Continue SYN-TRIAL-002" }));

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" })
    ).toHaveAttribute("aria-pressed", "true");
    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(
      within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(saveReviewProgress).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();
    expect(storageClear).not.toHaveBeenCalled();
    expect(fetchRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(historyPush).not.toHaveBeenCalled();
    expect(historyReplace).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("offers the trial readout after all fifteen checkpoints without claiming completion", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const queue = screen.getByRole("region", { name: "Synthetic workspace packet review progress" });
    expect(await within(queue).findByText("15 of 15 recorded")).toBeInTheDocument();
    expect(within(queue).getByText("3 of 3 fully reviewed")).toBeInTheDocument();
    expect(within(queue).getByText("All recorded")).toBeInTheDocument();
    expect(within(queue).getByRole("button", { name: "Open Trial Readout" })).toBeInTheDocument();
    expect(within(queue).queryByText(/review complete|workflow complete|completed review/i)).not.toBeInTheDocument();

    fireEvent.click(within(queue).getByRole("button", { name: "Open Trial Readout" }));
    expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus();
  });

  it("renders the synthetic workspace Trial Readout for valid partial progress without writes", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const storageClear = vi.spyOn(Storage.prototype, "clear");
    const fetchRequest = vi.spyOn(globalThis, "fetch");
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const readout = screen.getByRole("region", { name: "Synthetic workspace Trial Readout" });
    expect(await within(readout).findByText("7 of 15 recorded")).toBeInTheDocument();
    const totals = readout.querySelector<HTMLElement>('[aria-label="Workspace Trial Readout totals"]');
    if (!totals) throw new Error("Workspace Trial Readout totals were not rendered.");
    expect(within(totals).getByText("Packets fully recorded").parentElement).toHaveTextContent("1 of 3");
    expect(within(totals).getByText("Needs information").parentElement).toHaveTextContent("1");
    expect(within(totals).getByText("Ready for review").parentElement).toHaveTextContent("1");
    expect(within(totals).getByText("Reference complete").parentElement).toHaveTextContent("1");

    const packetList = within(readout).getByRole("list", { name: "Workspace Trial Readout packets" });
    const packetRows = within(packetList).getAllByRole("listitem");
    expect(packetRows).toHaveLength(3);
    expect(packetRows.map((row) => within(row).getByText(/^SYN-TRIAL-\d{3}$/u).textContent)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(within(packetRows[0]!).getByText("5 of 5 recorded")).toBeInTheDocument();
    expect(within(packetRows[1]!).getByText("2 of 5 recorded")).toBeInTheDocument();
    expect(within(packetRows[2]!).getByText("0 of 5 recorded")).toBeInTheDocument();
    expect(within(packetRows[0]!).getByText("Crown", { exact: true })).toBeInTheDocument();
    expect(within(packetRows[1]!).getByText("Bridge", { exact: true })).toBeInTheDocument();
    expect(within(packetRows[2]!).getByText("Night guard", { exact: true })).toBeInTheDocument();
    expect(within(packetRows[0]!).getByText("Needs information", { exact: true })).toBeInTheDocument();
    expect(within(packetRows[1]!).getByText("Ready for review", { exact: true })).toBeInTheDocument();
    expect(within(packetRows[2]!).getByText("Reference complete", { exact: true })).toBeInTheDocument();
    expect(packetRows[0]).toHaveAttribute("aria-current", "true");
    expect(within(packetRows[0]!).getByRole("button", { name: "Selected SYN-TRIAL-001" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    expect(within(readout).getByText("SYN-TRIAL-002 | Missing information")).toBeInTheDocument();
    expect(within(readout).getByText("Resume SYN-TRIAL-002 at Missing information.")).toBeInTheDocument();
    const filters = screen.getByRole("group", { name: "Synthetic packet filters" });
    fireEvent.click(within(filters).getByRole("button", { name: "Needs info 1" }));
    expect(within(filters).getByRole("button", { name: "Needs info 1" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(within(packetRows[1]!).getByRole("button", { name: "Inspect SYN-TRIAL-002" }));
    expect(within(filters).getByRole("button", { name: "All 3" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "CaseProof case packets section" })).toHaveFocus();
    expect(
      within(screen.getByRole("region", { name: "Selected synthetic packet detail" })).getByRole(
        "heading",
        { name: "Demo bridge route review" }
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    const reviewQueue = screen.getByRole("region", {
      name: "Synthetic workspace packet review progress"
    });
    fireEvent.click(within(reviewQueue).getByRole("button", { name: "Continue SYN-TRIAL-002" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(
      within(guidedReview).getByRole("heading", { name: "Check whether a human follow-up is needed." })
    ).toHaveFocus();
    expect(saveReviewProgress).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();
    expect(storageClear).not.toHaveBeenCalled();
    expect(fetchRequest).not.toHaveBeenCalled();
  });

  it("uses the runtime to focus the unavailable report-back checklist at 15 of 15", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const readout = screen.getByRole("region", { name: "Synthetic workspace Trial Readout" });
    expect(await within(readout).findByText("15 of 15 recorded")).toBeInTheDocument();
    const totals = readout.querySelector<HTMLElement>('[aria-label="Workspace Trial Readout totals"]');
    if (!totals) throw new Error("Workspace Trial Readout totals were not rendered.");
    expect(within(totals).getByText("Packets fully recorded").parentElement).toHaveTextContent("3 of 3");
    const packetRows = within(
      within(readout).getByRole("list", { name: "Workspace Trial Readout packets" })
    ).getAllByRole("listitem");
    expect(packetRows).toHaveLength(3);
    expect(packetRows.map((row) => within(row).getByText("5 of 5 recorded").textContent)).toEqual([
      "5 of 5 recorded",
      "5 of 5 recorded",
      "5 of 5 recorded"
    ]);
    expect(within(readout).getByText("Prepare the trial report-back")).toBeInTheDocument();
    expect(within(readout).getByRole("button", { name: "Open Report-Back Checklist" })).toBeInTheDocument();
    expect(within(readout).queryByRole("button", { name: /Continue /u })).not.toBeInTheDocument();

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue trial report-back" })
    ).toBeInTheDocument();
    fireEvent.click(
      await within(trialEntry).findByRole("button", { name: "Review report-back status" })
    );
    expect(screen.getByRole("region", { name: "CaseProof trial report-back checklist" })).toHaveFocus();
    expect(saveReviewProgress).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
  });

  it.each([
    ["partial", reviewProgressRecords().slice(0, 2)],
    [
      "malformed",
      reviewProgressRecords().map((entry, index) =>
        index === 1 ? ({ ...entry, unexpected: "invalid" } as never) : entry
      )
    ]
  ] as const)("renders only the unavailable readout for %s review state", async (_kind, progress) => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(progress),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const readout = screen.getByRole("region", { name: "Synthetic workspace Trial Readout" });
    expect(await within(readout).findByText("Workspace readout unavailable")).toBeInTheDocument();
    expect(
      within(readout).getByText(
        "The exact three-packet summary and review records could not be verified, so no fallback workspace totals, packet rows, or continuation are shown."
      )
    ).toBeInTheDocument();
    expect(within(readout).queryByRole("list")).not.toBeInTheDocument();
    expect(within(readout).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readout).queryByText(/of 15 recorded/u)).not.toBeInTheDocument();
    const synthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(synthesis).getByText("Feedback synthesis unavailable")).toBeInTheDocument();
    expect(within(synthesis).queryByRole("list", { name: "Saved report-back categories" })).not.toBeInTheDocument();
    expect(within(synthesis).queryByRole("button")).not.toBeInTheDocument();
    expect(saveReviewProgress).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
  });

  it.each([
    ["partial", reviewProgressRecords().slice(0, 2)],
    [
      "malformed",
      reviewProgressRecords().map((entry, index) =>
        index === 1 ? ({ ...entry, unexpected: "invalid" } as never) : entry
      )
    ]
  ] as const)("fails closed when %s review progress cannot be verified", async (_kind, progress) => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(progress),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const queue = screen.getByRole("region", { name: "Synthetic workspace packet review progress" });
    expect(await within(queue).findByText("Review progress unavailable")).toBeInTheDocument();
    expect(within(queue).queryByText(/0 of 15 recorded/u)).not.toBeInTheDocument();
    expect(within(queue).queryByRole("button", { name: /^(Continue|View) /u })).not.toBeInTheDocument();
  });

  it("continues incomplete onboarding from the runtime without saving onboarding or review state", async () => {
    const saveOnboardingProgress = vi.fn();
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, ["review-demo-workflow"], 1)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    const continueButton = await within(runtime).findByRole("button", { name: "Continue onboarding" });
    expect(continueButton).toBeInTheDocument();
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue Getting Started" })
    ).toBeInTheDocument();

    fireEvent.click(within(trialEntry).getByRole("button", { name: "Continue onboarding" }));

    const checklist = screen.getByRole("region", { name: "CaseProof getting started checklist" });
    expect(checklist).toHaveFocus();
    expect(within(checklist).getByText("1 of 4 complete")).toBeInTheDocument();
    expect(saveOnboardingProgress).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it.each(["missing", "unavailable", "error"] as const)(
    "fails closed when active-workspace onboarding progress is %s",
    async (kind) => {
      const saveOnboardingProgress = vi.fn();
      const saveReviewProgress = vi.fn();
      const getOnboardingProgress =
        kind === "missing"
          ? vi.fn().mockResolvedValue({ available: true, progress: null })
          : kind === "unavailable"
            ? vi.fn().mockResolvedValue({ available: false, progress: null })
            : vi.fn().mockRejectedValue(new Error("onboarding unavailable"));
      const trialWorkspaceClient: TrialWorkspaceClient = {
        getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
          available: true,
          workspace: activeWorkspace
        }),
        getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
        getCaseProofSyntheticTrialOnboardingProgress: getOnboardingProgress,
        saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
        getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(),
        saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
        createCaseProofSyntheticTrialWorkspace: vi.fn(),
        resetCaseProofSyntheticTrialWorkspace: vi.fn()
      };
      renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

      const onboarding = screen.getByLabelText("Synthetic workspace onboarding progress");
      await within(onboarding).findByText(kind === "missing" ? "Workspace required" : "Progress unavailable");
      const runtime = screen.getByLabelText("Synthetic workspace runtime");
      const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
      expect(
        within(trialEntry).getByRole("heading", { name: "Trial progress unavailable" })
      ).toBeInTheDocument();
      const unavailableButton = within(runtime).getByRole("button", {
        name: "Onboarding progress unavailable"
      });
      expect(unavailableButton).toBeDisabled();
      expect(within(trialEntry).getByRole("button", { name: "Onboarding progress unavailable" })).toBeDisabled();
      expect(within(trialEntry).queryByRole("button", { name: "Start demo" })).not.toBeInTheDocument();
      fireEvent.click(unavailableButton);

      expect(screen.queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Synthetic demo packet inbox")).toHaveTextContent("Current workspace");
      expect(saveOnboardingProgress).not.toHaveBeenCalled();
      expect(saveReviewProgress).not.toHaveBeenCalled();
    }
  );

  it("continues from completed onboarding into packet review without writing progress", async () => {
    const saveOnboardingProgress = vi.fn();
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const handoff = await screen.findByRole("region", { name: "Onboarding to packet review handoff" });
    expect(within(handoff).getByText("SYN-TRIAL-002 | Missing information")).toBeInTheDocument();
    fireEvent.click(within(handoff).getByRole("button", { name: "Continue SYN-TRIAL-002" }));

    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("heading", { name: "Check whether a human follow-up is needed." })).toHaveFocus();
    expect(
      within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(3);
    expect(saveOnboardingProgress).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it("continues completed onboarding from the runtime into the first missing packet checkpoint", async () => {
    const saveOnboardingProgress = vi.fn();
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: ["intake", "evidence"]
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    fireEvent.click(await within(runtime).findByRole("button", { name: "Continue packet review" }));

    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("heading", { name: "Check whether a human follow-up is needed." })).toHaveFocus();
    expect(
      within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(saveOnboardingProgress).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it("offers the trial readout from the completed onboarding handoff without writing progress", async () => {
    const saveOnboardingProgress = vi.fn();
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const handoff = await screen.findByRole("region", { name: "Onboarding to packet review handoff" });
    fireEvent.click(within(handoff).getByRole("button", { name: "Open Trial Readout" }));

    expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus();
    expect(saveOnboardingProgress).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it.each(["malformed", "unavailable"] as const)(
    "disables the completed onboarding handoff when %s review progress cannot be verified",
    async (kind) => {
      const saveOnboardingProgress = vi.fn();
      const saveReviewProgress = vi.fn();
      const getReviewProgress =
        kind === "malformed"
          ? mockActiveWorkspaceReviewProgressRead(
              reviewProgressRecords().map((entry, index) =>
                index === 1 ? ({ ...entry, unexpected: "invalid" } as never) : entry
              )
            )
          : vi.fn().mockResolvedValue({
              available: false,
              workspaceId: activeWorkspace.workspaceId,
              progress: []
            });
      const trialWorkspaceClient: TrialWorkspaceClient = {
        getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
          available: true,
          workspace: activeWorkspace
        }),
        getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
        getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
          available: true,
          progress: onboardingProgress(activeWorkspace.workspaceId, [
            "review-demo-workflow",
            "inspect-packet-readiness",
            "review-closed-actions",
            "identify-next-safe-action"
          ], 4)
        }),
        saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
        getCaseProofSyntheticTrialReviewProgress: getReviewProgress,
        saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
        createCaseProofSyntheticTrialWorkspace: vi.fn(),
        resetCaseProofSyntheticTrialWorkspace: vi.fn()
      };
      renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

      const handoff = await screen.findByRole("region", { name: "Onboarding to packet review handoff" });
      const unavailableButton = within(handoff).getByRole("button", {
        name: "Review progress unavailable"
      });
      expect(unavailableButton).toBeDisabled();
      expect(within(handoff).queryByRole("button", { name: "Continue SYN-TRIAL-002" })).not.toBeInTheDocument();
      expect(within(handoff).queryByRole("button", { name: "Open Trial Readout" })).not.toBeInTheDocument();
      expect(saveOnboardingProgress).not.toHaveBeenCalled();
      expect(saveReviewProgress).not.toHaveBeenCalled();
    }
  );

  it("records per-packet review checkpoints, survives reload, and resumes the first unrecorded step", async () => {
    let persisted = reviewProgressRecords();
    const getReviewProgress = vi.fn().mockImplementation(() =>
      Promise.resolve({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        progress: persisted
      })
    );
    const saveReviewProgress = vi.fn().mockImplementation((checkpointIds, expected) => {
      const saved = {
        ...expected,
        completedCheckpointIds: checkpointIds,
        revision: expected.revision + 1
      } as CaseProofSyntheticTrialReviewProgress;
      persisted = persisted.map((entry) =>
        entry.summaryId === saved.summaryId ? saved : entry
      );
      return Promise.resolve(saved);
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: getReviewProgress,
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Begin guided review" }));
    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    const intake = within(guidedReview).getByRole("checkbox", {
      name: "Record intake as reviewed"
    });
    fireEvent.click(intake);
    await waitFor(() => expect(saveReviewProgress).toHaveBeenCalledTimes(1));
    expect(saveReviewProgress).toHaveBeenLastCalledWith(
      ["intake"],
      expect.objectContaining({ displayOrder: 1, revision: 0 })
    );
    expect(intake).toBeChecked();
    expect(
      within(guidedReview).getByText(
        "Packet checkpoint saved to this synthetic workspace. This is not approval or a routing decision."
      )
    ).toBeInTheDocument();
    expect(within(guidedReview).getByText(/Step 1 of 5 \| 1 of 5 recorded/u)).toBeInTheDocument();

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    fireEvent.click(
      within(guidedReview).getByRole("checkbox", {
        name: "Record packet evidence as reviewed",
      })
    );
    await waitFor(() => expect(saveReviewProgress).toHaveBeenCalledTimes(2));
    expect(within(guidedReview).getByText(/Step 2 of 5 \| 2 of 5 recorded/u)).toBeInTheDocument();

    const secondPacket = within(
      within(workbench).getByLabelText("Synthetic demo packet inbox")
    ).getByRole("button", { name: "Open SYN-TRIAL-002" });
    fireEvent.click(secondPacket);
    expect(within(secondPacket).getByText(/0 of 5 recorded/u)).toBeInTheDocument();

    view.unmount();
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const reloadedWorkbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(reloadedWorkbench).findByText(/2 of 5 recorded/u);
    fireEvent.click(within(reloadedWorkbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(reloadedWorkbench).getByRole("button", { name: "Continue saved review" }));
    const reloadedReview = within(reloadedWorkbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(
      within(reloadedReview).getByRole("button", {
        name: "Open guided step 3: Missing information"
      })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(reloadedReview).getByRole("checkbox", {
        name: "Record missing information as reviewed"
      })
    ).not.toBeChecked();
  });

  it("requires and records the participant-owned synthetic missing-information resolution", async () => {
    const participantWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator" as const
    };
    const participantProgress = reviewProgressRecords({
      1: ["intake", "evidence", "missing"]
    }).map((entry) =>
      entry.displayOrder === 1 ? { ...entry, revision: 3 } : entry
    );
    const resolution: CaseProofSyntheticTrialMissingInformationResolution = {
      workspaceId: activeWorkspace.workspaceId,
      summaryId: activeWorkspaceCaseSummaries[0].summaryId,
      displayOrder: 1,
      resolutionState: "recorded",
      revision: 1,
      sourceReviewRevision: 3
    };
    const getResolution = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      resolution: null
    });
    const saveResolution = vi.fn().mockResolvedValue(resolution);
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress:
        mockActiveWorkspaceReviewProgressRead(participantProgress),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      getCaseProofSyntheticTrialMissingInformationResolution: getResolution,
      saveCaseProofSyntheticTrialMissingInformationResolution: saveResolution,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      trialWorkspaceActorKey: "synthetic-participant",
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(workbench).findByText("Current workspace");
    await waitFor(() => expect(getResolution).toHaveBeenCalledTimes(1));
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Continue saved review" }));

    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record route draft as reviewed" })
    ).toBeDisabled();
    const exercise = within(guidedReview).getByRole("region", {
      name: "Synthetic missing-information resolution"
    });
    fireEvent.click(
      within(exercise).getByRole("button", { name: "Record synthetic resolution" })
    );

    await waitFor(() => expect(saveResolution).toHaveBeenCalledTimes(1));
    expect(saveResolution).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: activeWorkspace.workspaceId,
        summaryId: activeWorkspaceCaseSummaries[0].summaryId,
        revision: 3,
        completedCheckpointIds: ["intake", "evidence", "missing"]
      })
    );
    expect(
      await within(exercise).findByText("Synthetic resolution recorded. Continue packet review.")
    ).toBeInTheDocument();
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record route draft as reviewed" })
    ).toBeEnabled();
    expect(JSON.stringify(saveResolution.mock.calls)).not.toMatch(/claimCode|patient|note/iu);
  });

  it("records a synthetic continue choice before later Review can advance", async () => {
    const participantWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator" as const
    };
    const participantProgress = reviewProgressRecords({
      1: ["intake", "evidence", "missing"]
    }).map((entry) =>
      entry.displayOrder === 1 ? { ...entry, revision: 3 } : entry
    );
    const getResolution = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      resolution: {
        workspaceId: activeWorkspace.workspaceId,
        summaryId: activeWorkspaceCaseSummaries[0].summaryId,
        displayOrder: 1,
        resolutionState: "recorded",
        revision: 1,
        sourceReviewRevision: 3
      }
    });
    const getHold = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      productionHoldChoice: null
    });
    const saveHold = vi.fn().mockResolvedValue({
      workspaceId: activeWorkspace.workspaceId,
      summaryId: activeWorkspaceCaseSummaries[0].summaryId,
      displayOrder: 1,
      choice: "continue_human_review",
      revision: 1,
      sourceReviewRevision: 3,
      sourceResolutionRevision: 1
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress:
        mockActiveWorkspaceReviewProgressRead(participantProgress),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      getCaseProofSyntheticTrialMissingInformationResolution: getResolution,
      getCaseProofSyntheticTrialProductionHoldChoice: getHold,
      saveCaseProofSyntheticTrialProductionHoldChoice: saveHold,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      trialWorkspaceActorKey: "synthetic-participant",
      runtimePosture: {
        ...handoffEnabledRuntimePosture,
        gates: {
          ...handoffEnabledRuntimePosture.gates,
          syntheticTrialProductionHoldChoiceEnabled: true
        }
      }
    });

    const workbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(workbench).findByText("Current workspace");
    await waitFor(() => expect(getHold).toHaveBeenCalledTimes(1));
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Continue saved review" }));

    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record route draft as reviewed" })
    ).toBeDisabled();
    const hold = within(guidedReview).getByRole("region", {
      name: "Synthetic production-hold choice"
    });
    fireEvent.click(within(hold).getByRole("button", { name: "Continue human review" }));

    await waitFor(() => expect(saveHold).toHaveBeenCalledTimes(1));
    expect(saveHold).toHaveBeenCalledWith(
      "continue_human_review",
      expect.objectContaining({
        workspaceId: activeWorkspace.workspaceId,
        summaryId: activeWorkspaceCaseSummaries[0].summaryId,
        revision: 3
      }),
      0
    );
    expect(
      await within(hold).findByText(
        "Synthetic continue recorded. You may record route and human-ownership review for this packet."
      )
    ).toBeInTheDocument();
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record route draft as reviewed" })
    ).toBeEnabled();
  });

  it("keeps later Review closed after a synthetic hold for missing information", async () => {
    const participantWorkspace = {
      ...activeWorkspace,
      membershipRole: "operator" as const
    };
    const participantProgress = reviewProgressRecords({
      1: ["intake", "evidence", "missing"]
    }).map((entry) =>
      entry.displayOrder === 1 ? { ...entry, revision: 3 } : entry
    );
    const getResolution = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      resolution: {
        workspaceId: activeWorkspace.workspaceId,
        summaryId: activeWorkspaceCaseSummaries[0].summaryId,
        displayOrder: 1,
        resolutionState: "recorded",
        revision: 1,
        sourceReviewRevision: 3
      }
    });
    const getHold = vi.fn().mockResolvedValue({
      available: true,
      workspaceId: activeWorkspace.workspaceId,
      productionHoldChoice: null
    });
    const saveHold = vi.fn().mockResolvedValue({
      workspaceId: activeWorkspace.workspaceId,
      summaryId: activeWorkspaceCaseSummaries[0].summaryId,
      displayOrder: 1,
      choice: "hold_for_missing_information",
      revision: 1,
      sourceReviewRevision: 3,
      sourceResolutionRevision: 1
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress:
        mockActiveWorkspaceReviewProgressRead(participantProgress),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      getCaseProofSyntheticTrialMissingInformationResolution: getResolution,
      getCaseProofSyntheticTrialProductionHoldChoice: getHold,
      saveCaseProofSyntheticTrialProductionHoldChoice: saveHold,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      trialWorkspaceActorKey: "synthetic-participant",
      runtimePosture: {
        ...handoffEnabledRuntimePosture,
        gates: {
          ...handoffEnabledRuntimePosture.gates,
          syntheticTrialProductionHoldChoiceEnabled: true
        }
      }
    });

    const workbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(workbench).findByText("Current workspace");
    await waitFor(() => expect(getHold).toHaveBeenCalledTimes(1));
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Continue saved review" }));

    const guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    const hold = within(guidedReview).getByRole("region", {
      name: "Synthetic production-hold choice"
    });
    fireEvent.click(within(hold).getByRole("button", { name: "Hold for missing information" }));

    await waitFor(() => expect(saveHold).toHaveBeenCalledTimes(1));
    expect(saveHold).toHaveBeenCalledWith(
      "hold_for_missing_information",
      expect.objectContaining({
        workspaceId: activeWorkspace.workspaceId,
        summaryId: activeWorkspaceCaseSummaries[0].summaryId,
        revision: 3
      }),
      0
    );
    expect(
      await within(hold).findByText(
        "Synthetic hold recorded. Route and human-ownership review stay closed until you choose Continue human review."
      )
    ).toBeInTheDocument();
    expect(
      within(guidedReview).getByRole("checkbox", { name: "Record route draft as reviewed" })
    ).toBeDisabled();
  });

  it("keeps missing-information resolution controls out of the owner experience", async () => {
    const getResolution = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({ 1: ["intake", "evidence", "missing"] })
      ),
      getCaseProofSyntheticTrialMissingInformationResolution: getResolution,
      saveCaseProofSyntheticTrialMissingInformationResolution: vi.fn(),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Continue saved review" }));
    expect(
      within(workbench).queryByRole("region", {
        name: "Synthetic missing-information resolution"
      })
    ).not.toBeInTheDocument();
    expect(getResolution).not.toHaveBeenCalled();
  });

  it("does not show a completed packet save message after selection moves to another packet", async () => {
    let resolveSave: ((value: CaseProofSyntheticTrialReviewProgress) => void) | undefined;
    const saveReviewProgress = vi.fn().mockImplementation((checkpointIds, expected) =>
      new Promise<CaseProofSyntheticTrialReviewProgress>((resolve) => {
        resolveSave = resolve;
      }).then(() => ({
        ...expected,
        completedCheckpointIds: checkpointIds,
        revision: expected.revision + 1
      }))
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords()
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Begin guided review" }));
    fireEvent.click(
      within(workbench).getByRole("checkbox", { name: "Record intake as reviewed" })
    );
    await waitFor(() => expect(saveReviewProgress).toHaveBeenCalledTimes(1));

    const inbox = within(workbench).getByLabelText("Synthetic demo packet inbox");
    const firstPacket = within(inbox).getByRole("button", { name: "Open SYN-TRIAL-001" });
    const secondPacket = within(inbox).getByRole("button", { name: "Open SYN-TRIAL-002" });
    fireEvent.click(secondPacket);
    expect(
      within(workbench).queryByText(
        "Packet checkpoint saved to this synthetic workspace. This is not approval or a routing decision."
      )
    ).not.toBeInTheDocument();

    resolveSave?.(reviewProgressRecords()[0]);
    await waitFor(() => expect(within(firstPacket).getByText(/1 of 5 recorded/u)).toBeInTheDocument());
    expect(within(secondPacket).getByText(/0 of 5 recorded/u)).toBeInTheDocument();
    expect(
      within(workbench).queryByText(
        "Packet checkpoint saved to this synthetic workspace. This is not approval or a routing decision."
      )
    ).not.toBeInTheDocument();
  });

  it("reloads backend truth after a checkpoint conflict and keeps viewers read-only", async () => {
    const initial = reviewProgressRecords();
    const refreshed = reviewProgressRecords({ 1: ["intake"] });
    const getReviewProgress = vi
      .fn()
      .mockResolvedValueOnce({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        progress: initial
      })
      .mockResolvedValueOnce({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        progress: refreshed
      });
    const saveReviewProgress = vi.fn().mockRejectedValue(new Error("stale"));
    const operatorClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: getReviewProgress,
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const operator = renderCaseProofPage({
      trialWorkspaceClient: operatorClient,
      canManageTrialWorkspace: true
    });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Begin guided review" }));
    fireEvent.click(
      within(workbench).getByRole("checkbox", { name: "Record intake as reviewed" })
    );
    expect(
      await within(workbench).findByText("Backend truth was refreshed. The requested checkpoint is saved.")
    ).toBeInTheDocument();
    expect(
      within(workbench).getByRole("checkbox", { name: "Record intake as reviewed" })
    ).toBeChecked();

    operator.unmount();
    const viewerClient: TrialWorkspaceClient = {
      ...operatorClient,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(refreshed),
      saveCaseProofSyntheticTrialReviewProgress: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient: viewerClient, canManageTrialWorkspace: false });
    const viewerWorkbench = screen.getByRole("region", {
      name: "CaseProof synthetic trial workbench"
    });
    await within(viewerWorkbench).findByText(/1 of 5 recorded/u);
    fireEvent.click(within(viewerWorkbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(viewerWorkbench).getByRole("button", { name: "Continue saved review" }));
    expect(
      within(viewerWorkbench).getByRole("checkbox", {
        name: "Record packet evidence as reviewed",
      })
    ).toBeDisabled();
    expect(viewerClient.saveCaseProofSyntheticTrialReviewProgress).not.toHaveBeenCalled();
  });

  it("runs the operator staging rehearsal in the existing section and resets it without browser storage", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    await within(runtime).findByText("Workspace active");
    const networkCallCountBeforeRehearsal = networkRequest.mock.calls.length;
    const rehearsal = screen.getByRole("region", {
      name: "CaseProof controlled staging demo readiness surface"
    });
    expect(within(rehearsal).getByText("Ready")).toBeInTheDocument();
    expect(
      within(rehearsal).queryByRole("button", {
        name: /send|upload|exchange|ai|production|pilot/i
      })
    ).not.toBeInTheDocument();

    fireEvent.click(within(runtime).getByRole("button", { name: "Start staging rehearsal" }));
    expect(screen.getByRole("region", { name: "CaseProof controlled staging demo readiness section" })).toHaveFocus();
    expect(within(rehearsal).getByText("In progress")).toBeInTheDocument();
    expect(within(rehearsal).getByText("11111111...1111")).toBeInTheDocument();
    expect(within(rehearsal).getByText("SYN-TRIAL-001")).toBeInTheDocument();
    expect(within(rehearsal).getByText("0 of 4 complete")).toBeInTheDocument();

    const rehearsalCheckboxes = within(rehearsal).getAllByRole("checkbox");
    for (const checkbox of rehearsalCheckboxes) {
      fireEvent.click(checkbox);
    }
    expect(within(rehearsal).getByText("Rehearsal complete")).toBeInTheDocument();
    expect(within(rehearsal).getByText("4 of 4 complete")).toBeInTheDocument();
    fireEvent.click(rehearsalCheckboxes[0]!);
    expect(within(rehearsal).getByText("In progress")).toBeInTheDocument();
    expect(within(rehearsal).getByText("3 of 4 complete")).toBeInTheDocument();
    fireEvent.click(rehearsalCheckboxes[0]!);
    expect(within(rehearsal).getByText("Rehearsal complete")).toBeInTheDocument();
    expect(
      within(rehearsal).getByText(
        "This browser-session walkthrough is not independent smoke proof, saved staging evidence, approval, deployment, or production authorization."
      )
    ).toBeInTheDocument();

    fireEvent.click(within(rehearsal).getByRole("button", { name: "Reset rehearsal" }));
    expect(within(rehearsal).getByText("Ready")).toBeInTheDocument();
    expect(within(rehearsal).getByText("0 of 4 complete")).toBeInTheDocument();
    expect(storageSet).not.toHaveBeenCalled();
    expect(networkRequest).toHaveBeenCalledTimes(networkCallCountBeforeRehearsal);
    expect(trialWorkspaceClient.getCaseProofSyntheticTrialWorkspace).toHaveBeenCalledTimes(1);
    expect(trialWorkspaceClient.createCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
    expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
  });

  it("keeps rehearsal closed for viewers and without an active workspace", async () => {
    const viewerClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const viewer = renderCaseProofPage({ trialWorkspaceClient: viewerClient, canManageTrialWorkspace: false });
    const viewerRehearsal = screen.getByRole("region", {
      name: "CaseProof controlled staging demo readiness surface"
    });
    expect(await within(viewerRehearsal).findByText("View only")).toBeInTheDocument();
    for (const checkbox of within(viewerRehearsal).getAllByRole("checkbox")) {
      expect(checkbox).toBeDisabled();
    }
    expect(screen.queryByRole("button", { name: "Start staging rehearsal" })).not.toBeInTheDocument();

    viewer.rerender(
      caseProofPage({
        trialWorkspaceClient: {
          getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
          createCaseProofSyntheticTrialWorkspace: vi.fn(),
          resetCaseProofSyntheticTrialWorkspace: vi.fn()
        },
        canManageTrialWorkspace: true
      })
    );
    await waitFor(() =>
      expect(within(viewerRehearsal).getAllByText("Workspace required")).toHaveLength(2)
    );
    for (const checkbox of within(viewerRehearsal).getAllByRole("checkbox")) {
      expect(checkbox).toBeDisabled();
    }
  });

  it("clears the rehearsal and summaries immediately when the same actor's workspace scope changes", async () => {
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        summaries: activeWorkspaceCaseSummaries
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const actorBWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "22222222-2222-4222-8222-222222222222"
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: actorBWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: false,
        workspaceId: null,
        summaries: []
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    await within(runtime).findByText("Workspace active");
    const caseSummaries = screen.getByRole("region", { name: "Workspace case summaries" });
    expect(await within(caseSummaries).findByText("3 isolated summaries")).toBeInTheDocument();
    const inbox = screen.getByLabelText("Synthetic demo packet inbox");
    expect(within(inbox).getByText("Demo crown readiness review")).toBeInTheDocument();
    fireEvent.click(within(runtime).getByRole("button", { name: "Start staging rehearsal" }));
    const rehearsal = screen.getByRole("region", {
      name: "CaseProof controlled staging demo readiness surface"
    });
    fireEvent.click(within(rehearsal).getAllByRole("checkbox")[0]!);
    expect(within(rehearsal).getByText("1 of 4 complete")).toBeInTheDocument();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient: actorBClient,
        trialWorkspaceActorKey: "actor-a",
        canManageTrialWorkspace: true
      })
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument()
    );
    expect(await within(caseSummaries).findByText("Summaries unavailable")).toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start staging rehearsal" })).not.toBeInTheDocument();
    await within(screen.getByLabelText("Synthetic workspace runtime")).findByText("Workspace active");
    expect(rehearsal).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "CaseProof controlled staging demo readiness surface" })
    ).not.toBeInTheDocument();
  });

  it("discards an in-flight case-summary response after the actor changes", async () => {
    let resolveActorASummaries:
      | ((value: {
          available: boolean;
          workspaceId: string | null;
          summaries: readonly CaseProofSyntheticTrialCaseSummary[];
        }) => void)
      | null = null;
    const actorBWorkspace: CaseProofSyntheticTrialWorkspace = {
      ...activeWorkspace,
      workspaceId: "22222222-2222-4222-8222-222222222222"
    };
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveActorASummaries = resolve;
          })
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: actorBWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: false,
        workspaceId: null,
        summaries: []
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true
    });
    await waitFor(() =>
      expect(actorAClient.getCaseProofSyntheticTrialCaseSummaries).toHaveBeenCalledTimes(1)
    );

    view.rerender(
      caseProofPage({
        trialWorkspaceClient: actorBClient,
        trialWorkspaceActorKey: "actor-b",
        canManageTrialWorkspace: true
      })
    );
    await act(async () => {
      resolveActorASummaries?.({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        summaries: activeWorkspaceCaseSummaries
      });
      await Promise.resolve();
    });

    const caseSummaries = screen.getByRole("region", { name: "Workspace case summaries" });
    await within(screen.getByLabelText("Synthetic workspace runtime")).findByText("Workspace active");
    await waitFor(() =>
      expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument()
    );
    expect(await within(caseSummaries).findByText("Summaries unavailable")).toBeInTheDocument();
    expect(actorBClient.getCaseProofSyntheticTrialCaseSummaries).toHaveBeenCalled();
  });

  it("closes the active workspace inbox when scoped summary integrity fails", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        summaries: [
          activeWorkspaceCaseSummaries[0]!,
          { ...activeWorkspaceCaseSummaries[1]!, summaryId: activeWorkspaceCaseSummaries[0]!.summaryId },
          activeWorkspaceCaseSummaries[2]!
        ]
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });

    const summaryStatus = screen.getByRole("region", { name: "Workspace case summaries" });
    expect(await within(summaryStatus).findByText("Summary integrity failed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(screen.getByText("Demo packet inbox closed")).toBeInTheDocument();
    expect(screen.getByText("Workspace workflow unavailable")).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Synthetic workspace runtime")).getByRole("button", {
        name: "Workspace summaries unavailable"
      })
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Start staging rehearsal" })).not.toBeInTheDocument();
    const invite = screen.getByRole("region", { name: "Internal synthetic claim handoff" });
    expect(within(invite).getAllByText("Summaries unavailable").length).toBeGreaterThan(0);
    expect(within(invite).queryByRole("button", { name: "Prepare owner review" })).not.toBeInTheDocument();
    const staging = screen.getByRole("region", {
      name: "CaseProof controlled staging demo readiness surface"
    });
    expect(within(staging).getByText("Summaries unavailable")).toBeInTheDocument();
    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(demoEntry).getByRole("button", { name: "Workspace summaries unavailable" })
    ).toBeDisabled();
    expect(document.body.textContent).not.toContain(activeWorkspaceCaseSummaries[0]!.summaryId);
  });

  it("defaults to one focused trial run, starts in one action, and keeps the catalogue secondary", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    renderCaseProofPage({ referenceView: false });

    const view = screen.getByRole("group", { name: "CaseProof view" });
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();

    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(within(demoEntry).getByText("Read-only viewer")).toBeInTheDocument();
    const trialProgress = within(demoEntry).getByRole("list", { name: "CaseProof trial progress" });
    expect(within(trialProgress).getAllByRole("listitem")).toHaveLength(5);
    for (const stage of ["Invite / Join", "Setup", "Review", "Report-Back", "Readout"]) {
      expect(within(trialProgress).getByText(stage)).toBeInTheDocument();
    }
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Start demo" }));

    const guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(1);
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Confirm the synthetic clinic, lab, case type, and intake stage."
      })
    ).toHaveFocus();
    expect(within(demoEntry).queryByRole("button", { name: "Begin demo" })).not.toBeInTheDocument();

    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    }

    const readout = within(guidedReview).getByRole("region", { name: "Synthetic trial terminal readout" });
    expect(within(readout).getByRole("heading", { name: "Synthetic Trial Readout" })).toBeInTheDocument();
    expect(within(readout).getAllByText("Needs information")).toHaveLength(2);
    expect(within(readout).getByText("Readiness detail needs review")).toBeInTheDocument();
    expect(within(readout).getByText("Waiting for missing information")).toBeInTheDocument();
    expect(within(readout).getByText("Trial reviewer follow-up")).toBeInTheDocument();
    expect(within(readout).getByText("Review the missing-information cue")).toBeInTheDocument();
    expect(within(guidedReview).getByRole("button", { name: "Open reference readout" })).toBeInTheDocument();

    expect(storageWrite).not.toHaveBeenCalled();
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();

    fireEvent.click(within(view).getByRole("button", { name: "Reference" }));
    expect(screen.getByRole("region", { name: "CaseProof module sections" })).toBeInTheDocument();
  });

  it("carries a completed synthetic reference through the same terminal readout", () => {
    renderCaseProofPage({ referenceView: false });
    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-003" }));
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Start demo" }));

    const guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    }

    const readout = within(guidedReview).getByRole("region", { name: "Synthetic trial terminal readout" });
    expect(within(readout).getAllByText("Reference complete")).toHaveLength(2);
    expect(within(readout).getByText("No missing items")).toBeInTheDocument();
    expect(within(readout).getByText("Reference only; no route action")).toBeInTheDocument();
    expect(within(readout).getByText("Completed synthetic reference")).toBeInTheDocument();
    expect(within(readout).getByText("Use as a read-only reference")).toBeInTheDocument();
  });

  it("prepares a workspace entry preview and runs a focus-safe demo without side effects", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    renderCaseProofPage();

    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(demoEntry).getByRole("heading", { name: "Start the synthetic demo" })).toBeInTheDocument();
    expect(within(demoEntry).getByText("Not started")).toBeInTheDocument();
    expect(within(demoEntry).getByText("Synthetic only")).toBeInTheDocument();
    expect(
      demoEntry.compareDocumentPosition(workbench) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(within(workspacePreview).getByText("Synthetic Lab Alpha")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Read-only | Not saved")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "No backend workspace, account, membership, invite, or delivery state is created."
      )
    ).toBeInTheDocument();
    expect(within(workspacePreview).queryByRole("button", { name: "Begin guided demo" })).not.toBeInTheDocument();

    fireEvent.click(within(demoEntry).getByRole("button", { name: "Start demo" }));
    const preparedPreview = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    const guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(demoEntry).getByRole("heading", { name: "Guided demo in progress" })).toBeInTheDocument();
    expect(within(demoEntry).getByRole("button", { name: "Return to step 1" })).toBeInTheDocument();
    expect(within(demoEntry).queryByRole("button", { name: "Begin demo" })).not.toBeInTheDocument();
    expect(within(preparedPreview).getByText("Synthetic Lab Alpha trial preview")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Not created or delivered")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Not provisioned")).toBeInTheDocument();
    expect(within(preparedPreview).getByText("Blocked pending owner evidence")).toBeInTheDocument();
    expect(
      within(preparedPreview).getByRole("list", { name: "Workspace entry preview checklist" })
    ).toBeInTheDocument();
    const intakeHeading = within(guidedReview).getByRole("heading", {
      name: "Confirm the synthetic clinic, lab, case type, and intake stage."
    });
    expect(intakeHeading).toHaveFocus();
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(1);
    expect(within(guidedReview).getByText("Step 1 of 5 | Session only")).toBeInTheDocument();
    expect(within(guidedReview).queryByRole("button", { name: "Open Trial Readout" })).not.toBeInTheDocument();
    expect(within(demoEntry).getByRole("heading", { name: "Guided demo in progress" })).toBeInTheDocument();
    const returnToCurrentStep = within(demoEntry).getByRole("button", { name: "Return to step 1" });
    fireEvent.click(returnToCurrentStep);
    expect(intakeHeading).toHaveFocus();
    expect(
      within(guidedReview).getByText(
        "Workspace context stays synthetic; no workspace or review decision is saved."
      )
    ).toBeInTheDocument();

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Compare every required item before moving to route posture."
      })
    ).toHaveFocus();
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(2);
    expect(within(guidedReview).getByText("3 of 4 required items present")).toBeInTheDocument();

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
    const view = screen.getByRole("group", { name: "CaseProof view" });
    fireEvent.click(within(view).getByRole("button", { name: "Reference" }));
    expect(within(view).getByRole("button", { name: "Reference" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(betaPreview).getByRole("button", { name: "Begin guided demo" }));
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    const restartedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(within(restartedReview).getByRole("button", { name: "Next step" }));
    }

    expect(within(restartedReview).getByText("Final guided checkpoint reached")).toBeInTheDocument();
    const terminalReadout = within(restartedReview).getByRole("region", {
      name: "Synthetic trial terminal readout"
    });
    expect(terminalReadout).toHaveFocus();
    expect(within(terminalReadout).getByRole("heading", { name: "Synthetic Trial Readout" })).toBeInTheDocument();
    expect(within(terminalReadout).getAllByText("Ready for review")).toHaveLength(2);
    expect(within(terminalReadout).getByText("No missing items")).toBeInTheDocument();
    expect(within(terminalReadout).getByText("Draft preview only")).toBeInTheDocument();
    expect(within(terminalReadout).getByText("Pending human review")).toBeInTheDocument();
    expect(within(terminalReadout).getByText("Review the synthetic summary evidence")).toBeInTheDocument();
    expect(
      within(restartedReview).getByText(
        "Demo progress is session-only; no invite, packet, route, approval, or review decision is created."
      )
    ).toBeInTheDocument();

    fireEvent.click(within(restartedReview).getByRole("button", { name: "Open reference readout" }));
    const trialReadout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    const readoutHandoff = within(trialReadout).getByRole("region", {
      name: "Guided demo to Trial Readout handoff"
    });
    expect(trialReadout).toHaveFocus();
    expect(
      within(readoutHandoff).getByRole("heading", { name: "Final checkpoint ready for readout" })
    ).toBeInTheDocument();
    expect(within(readoutHandoff).getByText("Step 5 of 5 open")).toBeInTheDocument();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);

    const readoutToReportBack = within(trialReadout).getByRole("region", {
      name: "Trial Readout to report-back handoff"
    });
    expect(
      within(readoutToReportBack).getByRole("heading", { name: "Prepare the trial report-back" })
    ).toBeInTheDocument();
    fireEvent.click(within(readoutToReportBack).getByRole("button", { name: "Open Report-Back Checklist" }));
    const reportBackChecklist = screen.getByRole("region", {
      name: "CaseProof trial report-back checklist"
    });
    expect(reportBackChecklist).toHaveFocus();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();

    const reportBackToReadiness = screen.getByRole("region", {
      name: "Trial Report-Back to readiness questions handoff"
    });
    expect(
      within(reportBackToReadiness).getByRole("heading", { name: "Frame the trial readiness questions" })
    ).toBeInTheDocument();
    fireEvent.click(
      within(reportBackToReadiness).getByRole("button", { name: "Open Trial Readiness Questions" })
    );
    const trialReadinessQuestions = screen.getByRole("region", {
      name: "CaseProof trial readiness questions"
    });
    expect(trialReadinessQuestions).toHaveFocus();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();

    const locationBeforeEvaluation = window.location.href;
    const historyStateBeforeEvaluation = window.history.state;
    const readinessToEvaluation = screen.getByRole("region", {
      name: "Trial Readiness Questions to evaluation handoff"
    });
    expect(
      within(readinessToEvaluation).getByRole("heading", { name: "Review the trial evaluation" })
    ).toBeInTheDocument();
    fireEvent.click(
      within(readinessToEvaluation).getByRole("button", { name: "Continue to Trial Evaluation" })
    );
    const trialEvaluation = screen.getByRole("region", { name: "CaseProof trial evaluation section" });
    expect(trialEvaluation).toHaveFocus();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.location.href).toBe(locationBeforeEvaluation);
    expect(window.history.state).toBe(historyStateBeforeEvaluation);
    fireEvent.click(within(trialEvaluation).getByRole("button", { name: "Continue to Trial Evaluation Scorecard" }));
    const trialScorecard = screen.getByRole("region", { name: "CaseProof trial evaluation scorecard section" });
    expect(trialScorecard).toHaveFocus();
    fireEvent.click(within(trialScorecard).getByRole("button", { name: "Continue to Trial Review Worksheet" }));
    const trialWorksheet = screen.getByRole("region", { name: "CaseProof trial review worksheet section" });
    expect(trialWorksheet).toHaveFocus();
    fireEvent.click(within(trialWorksheet).getByRole("button", { name: "Continue to Self-Guided Review" }));
    const selfGuidedReview = screen.getByRole("region", { name: "CaseProof self-guided review section" });
    expect(selfGuidedReview).toHaveFocus();
    fireEvent.click(
      within(selfGuidedReview).getByRole("button", { name: "Continue to Review-To-Readout Handoff" })
    );
    const reviewToReadout = screen.getByRole("region", { name: "CaseProof review to readout handoff section" });
    expect(reviewToReadout).toHaveFocus();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.location.href).toBe(locationBeforeEvaluation);
    expect(window.history.state).toBe(historyStateBeforeEvaluation);

    const reviewToTrialReadout = within(reviewToReadout).getByRole("region", {
      name: "Review-To-Readout Handoff to Trial Readout"
    });
    expect(
      within(reviewToTrialReadout).getByRole("button", { name: "Continue to Trial Readout" })
    ).toBeInTheDocument();
    fireEvent.click(within(reviewToTrialReadout).getByRole("button", { name: "Continue to Trial Readout" }));
    const trialReadoutFromHandoff = screen.getByRole("region", { name: "CaseProof trial readout section" });
    expect(trialReadoutFromHandoff).toHaveFocus();
    expect(within(view).getByRole("button", { name: "Trial" })).toHaveAttribute("aria-pressed", "true");
    expect(within(restartedReview).getByRole("progressbar")).toHaveValue(5);
    expect(
      within(within(workbench).getByLabelText("Synthetic demo packet inbox")).getByRole("button", {
        name: "Open SYN-TRIAL-002"
      })
    ).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.location.href).toBe(locationBeforeEvaluation);
    expect(window.history.state).toBe(historyStateBeforeEvaluation);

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

  it("opens the final trial readout without exposing the legacy staging ladder", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    renderCaseProofPage();

    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Start demo" }));

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(within(guidedReview).getByRole("button", { name: "Next step" }));
    }

    const progress = within(guidedReview).getByRole("progressbar");
    const packet = within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" });
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    const locationBeforePath = window.location.href;
    const historyStateBeforePath = window.history.state;

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Open reference readout" }));
    const caseProofView = screen.getByRole("group", { name: "CaseProof view" });
    expect(within(caseProofView).getByRole("button", { name: "Trial" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus();
    expect(screen.queryByRole("group", { name: "CaseProof journey stages" })).not.toBeInTheDocument();
    expect(progress).toHaveValue(5);
    expect(packet).toHaveAttribute("aria-pressed", "true");
    expect(within(workspacePreview).getByText("Read-only | Not saved")).toBeInTheDocument();
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.location.href).toBe(locationBeforePath);
    expect(window.history.state).toBe(historyStateBeforePath);

    expect(storageWrite).not.toHaveBeenCalled();
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
  });

  it("saves, restores, reopens, and removes one gated local synthetic draft", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    const firstRender = renderCaseProofPage({ persistenceEnabled: true });

    let workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    let workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(workbench).getByText("Disabled")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "Local/dev saving is enabled. Only the fixed synthetic packet label, save time, and guided-step pointer can be stored."
      )
    ).toBeInTheDocument();

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    let preparedPreview = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    expect(within(preparedPreview).getByRole("button", { name: "Save draft locally" })).toBeInTheDocument();
    fireEvent.click(within(preparedPreview).getByRole("button", { name: "Save draft locally" }));

    let savedPreview = within(workspacePreview).getByRole("region", {
      name: "Saved synthetic trial workspace draft"
    });
    expect(savedPreview).toHaveFocus();
    expect(within(workspacePreview).getByText("Saved | Ready to begin")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Local browser | Ready")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "Saved on this browser for local development evaluation only. The guided demo is ready to begin and the draft is not shared."
      )
    ).toBeInTheDocument();
    expect(within(savedPreview).queryByRole("button", { name: "Save draft locally" })).not.toBeInTheDocument();
    expect(within(savedPreview).getByRole("button", { name: "Remove saved draft" })).toBeInTheDocument();
    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(within(demoEntry).getByRole("heading", { name: "Saved demo ready" })).toBeInTheDocument();
    expect(within(demoEntry).getByRole("button", { name: "Begin saved demo" })).toBeInTheDocument();

    const serialized = window.localStorage.getItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY
    );
    expect(Object.keys(JSON.parse(serialized ?? "{}")).sort()).toEqual([
      "guidedStepIndex",
      "packetLabel",
      "savedAt",
      "schemaVersion"
    ]);
    expect(JSON.parse(serialized ?? "{}")).toMatchObject({
      schemaVersion: 2,
      packetLabel: "SYN-TRIAL-001",
      guidedStepIndex: null
    });

    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    expect(within(workspacePreview).getByText("Preset changed")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Saved draft belongs to another preset")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "SYN-TRIAL-001 remains unchanged until you open or remove it. Preparing this preset will not overwrite it."
      )
    ).toBeInTheDocument();
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Open saved draft" }));
    savedPreview = within(workspacePreview).getByRole("region", {
      name: "Saved synthetic trial workspace draft"
    });
    expect(savedPreview).toHaveFocus();
    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" })
    ).toHaveAttribute("aria-pressed", "true");

    firstRender.unmount();
    renderCaseProofPage({ persistenceEnabled: true });
    workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    workspacePreview = within(workbench).getByRole("region", { name: "Synthetic trial workspace draft" });
    savedPreview = within(workspacePreview).getByRole("region", {
      name: "Saved synthetic trial workspace draft"
    });
    expect(within(savedPreview).getByText("Synthetic Lab Alpha trial preview")).toBeInTheDocument();
    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" })
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(savedPreview).getByRole("button", { name: "Remove saved draft" }));
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBeNull();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Saved synthetic draft removed from this browser.")).toBeInTheDocument();
    expect(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" })).toHaveFocus();

    expect(storageWrite).toHaveBeenCalledTimes(1);
    expect(storageRemove).toHaveBeenCalledTimes(3);
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
  });

  it("keeps a browser-local saved checkpoint out of an actor-scoped workspace", async () => {
    window.localStorage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        packetLabel: "SYN-TRIAL-002",
        savedAt: "2026-07-12T12:00:00.000Z",
        guidedStepIndex: 3
      })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({
      persistenceEnabled: true,
      trialWorkspaceClient,
      canManageTrialWorkspace: true
    });

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    await within(runtime).findByText("Workspace active");
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByLabelText("Synthetic demo packet inbox");
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(
      within(workspacePreview).getByText(
        "Browser-local draft progress stays in the fixed local demo and is not applied to a signed-in workspace."
      )
    ).toBeInTheDocument();
    expect(
      within(workspacePreview).queryByRole("region", { name: "Saved synthetic trial workspace draft" })
    ).not.toBeInTheDocument();
    fireEvent.click(await within(workspacePreview).findByRole("button", { name: "Prepare entry preview" }));
    const prepared = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    expect(within(prepared).queryByRole("button", { name: "Save draft locally" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).not.toBeNull();
  });

  it("continues a saved guided demo after reload and keeps final-step state non-operative", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    const firstRender = renderCaseProofPage({ persistenceEnabled: true });

    let workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    let workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Save draft locally" }));
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Begin guided demo" }));

    let guidedReview = within(workbench).getByRole("region", {
      name: "Guided synthetic packet review"
    });
    expect(within(guidedReview).getByText("Step 1 of 5 | Saved locally")).toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0 });

    fireEvent.click(
      within(guidedReview).getByRole("button", { name: "Open guided step 3: Missing information" })
    );
    expect(within(workspacePreview).getByText("Step 3 of 5 saved")).toBeInTheDocument();
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Check whether a human follow-up is needed."
      })
    ).toHaveFocus();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ guidedStepIndex: 2 });

    firstRender.unmount();
    const secondRender = renderCaseProofPage({ persistenceEnabled: true });
    workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(workbench).queryByRole("region", { name: "Guided synthetic packet review" })).not.toBeInTheDocument();
    expect(within(workspacePreview).getByText("Step 3 of 5 saved")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Continue at guided step 3")).toBeInTheDocument();
    let demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(within(demoEntry).getByRole("heading", { name: "Continue your saved demo" })).toBeInTheDocument();
    expect(within(demoEntry).getByText("Step 3 of 5 saved")).toBeInTheDocument();
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Continue saved demo" }));

    guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(3);
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Check whether a human follow-up is needed."
      })
    ).toHaveFocus();
    fireEvent.click(
      within(guidedReview).getByRole("button", { name: "Open guided step 5: Human review" })
    );
    expect(within(workspacePreview).getByText("Final demo step saved")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Final guided checkpoint saved")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "Final guided checkpoint saved on this browser. This is not an approval, route, or send decision."
      )
    ).toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toEqual({
      schemaVersion: 2,
      packetLabel: "SYN-TRIAL-001",
      savedAt: expect.any(String),
      guidedStepIndex: 4
    });

    secondRender.unmount();
    renderCaseProofPage({ persistenceEnabled: true });
    workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(workspacePreview).getByRole("button", { name: "Review final demo step" })).toBeInTheDocument();
    demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(demoEntry).getByRole("heading", { name: "Review the saved final checkpoint" })
    ).toBeInTheDocument();
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Review final step" }));
    guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(5);
    expect(
      within(guidedReview).getByRole("region", { name: "Synthetic trial terminal readout" })
    ).toHaveFocus();

    const finalRecordBeforeHandoff =
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "";
    const storageWritesBeforeHandoff = storageWrite.mock.calls.length;
    fireEvent.click(within(guidedReview).getByRole("button", { name: "Open reference readout" }));
    const trialReadout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    const readoutHandoff = within(trialReadout).getByRole("region", {
      name: "Guided demo to Trial Readout handoff"
    });
    expect(trialReadout).toHaveFocus();
    expect(
      within(readoutHandoff).getByRole("heading", { name: "Final checkpoint ready for readout" })
    ).toBeInTheDocument();
    expect(within(readoutHandoff).getByText("SYN-TRIAL-001")).toBeInTheDocument();
    expect(storageWrite).toHaveBeenCalledTimes(storageWritesBeforeHandoff);
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBe(finalRecordBeforeHandoff);
    fireEvent.click(within(trialReadout).getByRole("button", { name: "Open Report-Back Checklist" }));
    expect(screen.getByRole("region", { name: "CaseProof trial report-back checklist" })).toHaveFocus();
    expect(storageWrite).toHaveBeenCalledTimes(storageWritesBeforeHandoff);
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBe(finalRecordBeforeHandoff);
    fireEvent.click(screen.getByRole("button", { name: "Open Trial Readiness Questions" }));
    expect(screen.getByRole("region", { name: "CaseProof trial readiness questions" })).toHaveFocus();
    expect(storageWrite).toHaveBeenCalledTimes(storageWritesBeforeHandoff);
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBe(finalRecordBeforeHandoff);
    fireEvent.click(screen.getByRole("button", { name: "Continue to Trial Evaluation" }));
    expect(screen.getByRole("region", { name: "CaseProof trial evaluation section" })).toHaveFocus();
    expect(storageWrite).toHaveBeenCalledTimes(storageWritesBeforeHandoff);
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBe(finalRecordBeforeHandoff);
    fireEvent.click(screen.getByRole("button", { name: "Continue to Trial Evaluation Scorecard" }));
    expect(screen.getByRole("region", { name: "CaseProof trial evaluation scorecard section" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Trial Review Worksheet" }));
    expect(screen.getByRole("region", { name: "CaseProof trial review worksheet section" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Self-Guided Review" }));
    expect(screen.getByRole("region", { name: "CaseProof self-guided review section" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Review-To-Readout Handoff" }));
    expect(screen.getByRole("region", { name: "CaseProof review to readout handoff section" })).toHaveFocus();
    expect(storageWrite).toHaveBeenCalledTimes(storageWritesBeforeHandoff);
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBe(finalRecordBeforeHandoff);

    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    expect(within(workspacePreview).getByText("Preset changed")).toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ packetLabel: "SYN-TRIAL-001", guidedStepIndex: 4 });
    demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(demoEntry).getByRole("heading", { name: "Review the saved final checkpoint" })
    ).toBeInTheDocument();
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Review final step" }));
    guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(5);

    fireEvent.click(within(guidedReview).getByRole("button", { name: "Restart demo" }));
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(1);
    expect(within(workspacePreview).getByText("Step 1 of 5 saved")).toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0 });

    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));
    expect(within(workspacePreview).getByText("Preset changed")).toBeInTheDocument();
    expect(within(workspacePreview).queryByRole("button", { name: "Continue guided demo" })).not.toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0 });

    demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(within(demoEntry).getByText("SYN-TRIAL-001")).toBeInTheDocument();
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Continue saved demo" }));
    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-001" })
    ).toHaveAttribute("aria-pressed", "true");
    guidedReview = within(workbench).getByRole("region", { name: "Guided synthetic packet review" });
    expect(within(guidedReview).getByRole("progressbar")).toHaveValue(1);
    expect(
      within(guidedReview).getByRole("heading", {
        name: "Confirm the synthetic clinic, lab, case type, and intake stage."
      })
    ).toHaveFocus();

    const serialized =
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "";
    expect(Object.keys(JSON.parse(serialized)).sort()).toEqual([
      "guidedStepIndex",
      "packetLabel",
      "savedAt",
      "schemaVersion"
    ]);
    expect(serialized).not.toMatch(/answer|note|decision|account|member|email|contact|patient|\bphi\b/i);
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();
  });

  it("falls back to an in-memory preview when gated browser storage is unavailable", () => {
    const unavailableStorage = {
      get length() {
        return 0;
      },
      clear: vi.fn(),
      getItem: vi.fn(() => {
        throw new Error("unavailable");
      }),
      key: vi.fn(() => null),
      removeItem: vi.fn(),
      setItem: vi.fn()
    } satisfies Storage;

    renderCaseProofPage({ persistenceEnabled: true, storage: unavailableStorage });
    const demoEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(
      within(workspacePreview).getByText(
        "Browser saving is unavailable. Prepared previews remain in memory for this session."
      )
    ).toBeInTheDocument();
    expect(within(demoEntry).getByText(/Session only \| Browser save unavailable/)).toBeInTheDocument();
    fireEvent.click(within(demoEntry).getByRole("button", { name: "Start demo" }));
    const preparedPreview = within(workspacePreview).getByRole("region", {
      name: "Prepared synthetic workspace entry preview"
    });
    expect(within(preparedPreview).queryByRole("button", { name: "Save draft locally" })).not.toBeInTheDocument();
    expect(within(preparedPreview).getByRole("button", { name: "Restart guided demo" })).toBeInTheDocument();
    expect(unavailableStorage.setItem).not.toHaveBeenCalled();
  });

  it("keeps a saved preset separate and removes it without changing the current packet", () => {
    renderCaseProofPage({ persistenceEnabled: true });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Save draft locally" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" }));

    expect(within(workspacePreview).getByText("Preset changed")).toBeInTheDocument();
    expect(within(workspacePreview).getByRole("button", { name: "Prepare new preview" })).toBeInTheDocument();
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Remove saved draft" }));

    expect(
      within(workbench).getByRole("button", { name: "Open SYN-TRIAL-002" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(within(workspacePreview).getByText("Synthetic Lab Beta")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" })).toBeInTheDocument();
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBeNull();
  });

  it("preserves the saved indication when browser removal fails", () => {
    renderCaseProofPage({ persistenceEnabled: true });
    const workspacePreview = screen.getByRole("region", { name: "Synthetic trial workspace draft" });

    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Save draft locally" }));
    const removeItem = vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    fireEvent.click(within(workspacePreview).getByRole("button", { name: "Remove saved draft" }));

    expect(within(workspacePreview).getByText("Saved | Ready to begin")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "The saved draft could not be removed because browser storage is unavailable."
      )
    ).toBeInTheDocument();
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).not.toBeNull();
    expect(removeItem).toHaveBeenCalledTimes(1);
  });

  it("discards malformed browser state and returns to the fixed synthetic start", () => {
    window.localStorage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, packetLabel: "UNKNOWN", note: "unsafe" })
    );

    renderCaseProofPage({ persistenceEnabled: true });
    const workspacePreview = screen.getByRole("region", { name: "Synthetic trial workspace draft" });
    expect(within(workspacePreview).getByText("Synthetic Lab Alpha")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(
      within(workspacePreview).getByText(
        "An invalid saved draft was discarded. Prepare a fixed synthetic preset to save a clean draft."
      )
    ).toBeInTheDocument();
    expect(
      window.localStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)
    ).toBeNull();
  });

  it("persists the five fixed report-back choices only after exact onboarding and packet review completion", async () => {
    let persisted = reportBack();
    const getReportBack = vi.fn().mockImplementation(() =>
      Promise.resolve({ available: true, reportBack: persisted })
    );
    const saveReportBack = vi.fn().mockImplementation((choices, expected) => {
      persisted = { ...expected, ...choices, revision: expected.revision + 1 };
      return Promise.resolve(persisted);
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: getReportBack,
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const region = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    const workflow = within(region).getByRole("group", { name: "Synthetic workflow entry" });
    const packet = within(region).getByRole("group", { name: "Packet evidence" });
    const synthesis = await screen.findByRole("region", { name: "Saved trial report-back synthesis" });
    const synthesisCategories = within(synthesis).getByRole("list", { name: "Saved report-back categories" });

    expect(within(region).getByText("0 of 5 answered")).toBeInTheDocument();
    expect(within(synthesis).getByText("Not saved")).toBeInTheDocument();
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue trial report-back" })
    ).toBeInTheDocument();
    const continueReportBack = await within(trialEntry).findByRole("button", {
      name: "Continue report-back"
    });
    fireEvent.click(continueReportBack);
    expect(region).toHaveFocus();
    fireEvent.click(within(workflow).getByRole("radio", { name: "Needs follow-up" }));
    fireEvent.click(within(packet).getByRole("radio", { name: "Clear" }));
    expect(within(region).getByText("What needs follow-up about the synthetic workflow entry?")).toBeInTheDocument();
    expect(within(synthesis).getByText("Not saved")).toBeInTheDocument();
    expect(within(synthesisCategories).getAllByText("Unanswered")).toHaveLength(5);
    expect(screen.queryByRole("region", { name: "Saved trial follow-up worklist" })).not.toBeInTheDocument();
    expect(within(synthesis).queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();

    const saveButton = within(region).getByRole("button", { name: "Save report-back" });
    fireEvent.click(saveButton);
    await waitFor(() => expect(saveReportBack).toHaveBeenCalledTimes(1));
    expect(saveReportBack).toHaveBeenLastCalledWith(
      expect.objectContaining({ workflowClarity: "needs_follow_up", packetEvidenceClarity: "clear" }),
      reportBack()
    );
    expect(await within(region).findByText(/Synthetic report-back choices were saved/u)).toBeInTheDocument();
    expect(saveButton).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    expect(await within(synthesis).findByText("1 needs follow-up")).toBeInTheDocument();
    const synthesisTotals = within(synthesis).getByLabelText("Saved report-back totals");
    expect(within(synthesisTotals).getByText("Answered").parentElement).toHaveTextContent(/Answered\s*2 of 5/u);
    expect(within(synthesisTotals).getByText("Clear").parentElement).toHaveTextContent(/Clear\s*1/u);
    expect(within(synthesisTotals).getByText("Needs follow-up").parentElement).toHaveTextContent(
      /Needs follow-up\s*1/u
    );
    expect(within(synthesisTotals).getByText("Unanswered").parentElement).toHaveTextContent(/Unanswered\s*3/u);
    const savedWorkflowCategory = within(synthesisCategories)
      .getByText("Synthetic workflow entry")
      .closest<HTMLElement>('[role="listitem"]');
    if (!savedWorkflowCategory) throw new Error("Saved workflow category was not rendered.");
    expect(within(savedWorkflowCategory).getByText("Needs follow-up")).toBeInTheDocument();
    expect(within(synthesis).getByText("What needs follow-up about the synthetic workflow entry?")).toBeInTheDocument();
    const savedWorklist = within(synthesis).getByRole("region", { name: "Saved trial follow-up worklist" });
    expect(within(savedWorklist).getByText("4 open items")).toBeInTheDocument();
    expect(within(savedWorklist).getAllByRole("listitem")).toHaveLength(4);
    expect(
      within(savedWorklist).queryByRole("button", { name: "Start self-guided evaluation" })
    ).not.toBeInTheDocument();
    expect(within(synthesis).queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();
    const continueSavedFollowUp = await within(trialEntry).findByRole("button", {
      name: "Continue with Synthetic workflow entry"
    });
    expect(continueSavedFollowUp).toBeEnabled();
    fireEvent.click(continueSavedFollowUp);
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await waitFor(() => expect(workbench).toHaveFocus());
    expect(
      within(screen.getByLabelText("Synthetic demo packet inbox")).getByRole("button", {
        name: "Open SYN-TRIAL-001"
      })
    ).toHaveAttribute("aria-pressed", "true");

    view.unmount();
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const restored = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(
      within(
        within(restored).getByRole("group", { name: "Synthetic workflow entry" })
      )
        .getByRole("radio", { name: "Needs follow-up" })
    ).toBeChecked();
    expect(within(restored).getByText("2 of 5 answered")).toBeInTheDocument();
    const restoredSynthesis = await screen.findByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(restoredSynthesis).getByText("1 needs follow-up")).toBeInTheDocument();
    expect(
      within(restoredSynthesis).getByText("What needs follow-up about the synthetic workflow entry?")
    ).toBeInTheDocument();
    expect(
      within(restoredSynthesis).getByRole("region", { name: "Saved trial follow-up worklist" })
    ).toBeInTheDocument();
  });

  it("fails closed across the checklist and readout for an impossible unsaved server record", async () => {
    const saveReportBack = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack({ workflowClarity: "clear" }, 0)
      }),
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const checklist = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(
      await within(checklist).findByText(
        "Report-back state could not be verified. No server choices are shown or treated as saved."
      )
    ).toBeInTheDocument();
    const workflow = within(checklist).getByRole("group", { name: "Synthetic workflow entry" });
    expect(within(workflow).getByRole("radio", { name: "Clear" })).not.toBeChecked();
    expect(within(workflow).getByRole("radio", { name: "Unanswered" })).toBeChecked();
    expect(within(workflow).getByRole("radio", { name: "Unanswered" })).toBeDisabled();
    expect(within(checklist).getByRole("button", { name: "Save report-back" })).toBeDisabled();

    const synthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(synthesis).getByText("Feedback synthesis unavailable")).toBeInTheDocument();
    expect(within(synthesis).queryByRole("list", { name: "Saved report-back categories" })).not.toBeInTheDocument();
    expect(within(synthesis).queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();
    expect(within(synthesis).queryByRole("button")).not.toBeInTheDocument();
    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(trialEntry).getByRole("heading", { name: "Continue trial report-back" })
    ).toBeInTheDocument();
    const reportBackStatus = within(trialEntry).getByRole("button", {
      name: "Review report-back status"
    });
    expect(reportBackStatus).toBeEnabled();
    fireEvent.click(reportBackStatus);
    expect(checklist).toHaveFocus();
    expect(saveReportBack).not.toHaveBeenCalled();
  });

  it("reviews and resolves one exact saved follow-up through the existing fixed-choice checklist", async () => {
    const initialReportBack = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "needs_follow_up",
        trialReadoutClarity: "clear"
      },
      1
    );
    const saveReportBack = vi.fn().mockImplementation((choices, expected) =>
      Promise.resolve({ ...expected, ...choices, revision: expected.revision + 1 })
    );
    const saveReviewProgress = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: initialReportBack
      }),
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const worklist = await screen.findByRole("region", { name: "Saved trial follow-up worklist" });
    expect(within(worklist).getByText("1 open item")).toBeInTheDocument();
    const item = within(
      within(worklist).getByRole("list", { name: "Saved trial follow-up items" })
    ).getByRole("listitem");
    expect(within(item).getByText("Route and owner posture")).toBeInTheDocument();
    expect(within(item).getByText("Needs follow-up")).toBeInTheDocument();
    expect(within(item).getByText("SYN-TRIAL-002")).toBeInTheDocument();

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("heading", { name: "Start self-guided evaluation" })
    ).toBeInTheDocument();
    fireEvent.click(within(item).getByRole("button", { name: "Review route and owner posture" }));
    const exchange = screen.getByRole("region", { name: "CaseProof external exchange drafts section" });
    await waitFor(() => expect(exchange).toHaveFocus());
    expect(within(exchange).getAllByText("SYN-TRIAL-002").length).toBeGreaterThan(0);
    expect(
      within(screen.getByLabelText("Synthetic demo packet inbox")).getByRole("button", {
        name: "Open SYN-TRIAL-002"
      })
    ).toHaveAttribute("aria-pressed", "true");
    const recovery = screen.getByRole("region", { name: "Resolve saved trial follow-up" });
    expect(within(recovery).getByRole("heading", { name: "Review Route and owner posture" })).toBeInTheDocument();
    expect(within(recovery).getByText(/SYN-TRIAL-002 evidence/u)).toBeInTheDocument();
    expect(
      JSON.parse(
        window.sessionStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({
      scope: {
        actorKey: "synthetic-operator",
        workspaceId: activeWorkspace.workspaceId
      },
      itemKey: "routeOwnerClarity"
    });
    expect(saveReportBack).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();

    fireEvent.click(within(recovery).getByRole("button", { name: "Update saved choice" }));
    const checklist = screen.getByRole("region", { name: "CaseProof trial report-back checklist" });
    const routeChoice = within(checklist).getByRole("group", { name: "Route and owner posture" });
    await waitFor(() => expect(routeChoice).toHaveFocus());
    expect(
      within(routeChoice).getByText(/Saved follow-up selected\. Choose Clear only after reviewing/u)
    ).toBeInTheDocument();
    fireEvent.click(within(routeChoice).getByRole("radio", { name: "Clear" }));
    fireEvent.click(within(checklist).getByRole("button", { name: "Save report-back" }));

    await waitFor(() => expect(saveReportBack).toHaveBeenCalledTimes(1));
    expect(saveReportBack).toHaveBeenLastCalledWith(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      initialReportBack
    );
    const readout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    await waitFor(() => expect(readout).toHaveFocus());
    expect(await within(worklist).findByText("All clear")).toBeInTheDocument();
    expect(within(worklist).queryByRole("list", { name: "Saved trial follow-up items" })).not.toBeInTheDocument();
    expect(within(worklist).getByText(/Route and owner posture resolved/u)).toBeInTheDocument();
    expect(within(worklist).getByRole("button", { name: "Start self-guided evaluation" })).toBeEnabled();
    expect(
      window.sessionStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY)
    ).toBeNull();
    expect(saveReviewProgress).not.toHaveBeenCalled();
  });

  it("restores a non-first saved follow-up after reload and rejects a changed actor scope", async () => {
    const initialReportBack = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "needs_follow_up",
        missingInformationClarity: "clear",
        routeOwnerClarity: "needs_follow_up",
        trialReadoutClarity: "clear"
      },
      1
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: initialReportBack
      }),
      saveCaseProofSyntheticTrialReportBack: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    const firstView = renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const worklist = await screen.findByRole("region", { name: "Saved trial follow-up worklist" });
    fireEvent.click(within(worklist).getByRole("button", { name: "Review route and owner posture" }));
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "CaseProof external exchange drafts section" })
      ).toHaveFocus()
    );
    expect(
      JSON.parse(
        window.sessionStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY) ?? "{}"
      )
    ).toMatchObject({ itemKey: "routeOwnerClarity" });

    firstView.unmount();
    const restoredView = renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const trialEntry = await screen.findByRole("region", { name: "CaseProof Trial Home" });
    const restoredContinuation = await within(trialEntry).findByRole("button", {
      name: "Continue with Route and owner posture"
    });
    expect(
      within(trialEntry).queryByRole("button", { name: "Continue with Packet evidence" })
    ).not.toBeInTheDocument();
    fireEvent.click(restoredContinuation);
    const exchange = screen.getByRole("region", { name: "CaseProof external exchange drafts section" });
    await waitFor(() => expect(exchange).toHaveFocus());
    const recovery = screen.getByRole("region", { name: "Resolve saved trial follow-up" });
    expect(within(recovery).getByRole("heading", { name: "Review Route and owner posture" })).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Synthetic demo packet inbox")).getByRole("button", {
        name: "Open SYN-TRIAL-002"
      })
    ).toHaveAttribute("aria-pressed", "true");

    restoredView.unmount();
    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-viewer",
      canManageTrialWorkspace: false,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const changedActorEntry = await screen.findByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(changedActorEntry).findByRole("button", { name: "Start self-guided evaluation" })
    ).toBeEnabled();
    expect(
      within(changedActorEntry).queryByRole("button", { name: "Continue with Route and owner posture" })
    ).not.toBeInTheDocument();
    expect(
      window.sessionStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY)
    ).toBeNull();
  });

  it("discards a malformed recovery marker and keeps the server-first continuation", async () => {
    window.sessionStorage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        savedAt: "2026-07-13T18:00:00.000Z",
        scope: { actorKey: "synthetic-operator", workspaceId: activeWorkspace.workspaceId },
        itemKey: "routeOwnerClarity",
        note: "not allowed"
      })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack(
          {
            workflowClarity: "clear",
            packetEvidenceClarity: "needs_follow_up",
            missingInformationClarity: "clear",
            routeOwnerClarity: "needs_follow_up",
            trialReadoutClarity: "clear"
          },
          1
        )
      }),
      saveCaseProofSyntheticTrialReportBack: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({
      referenceView: false,
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const trialEntry = await screen.findByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialEntry).findByRole("button", { name: "Start self-guided evaluation" })
    ).toBeEnabled();
    expect(
      window.sessionStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY)
    ).toBeNull();
  });

  it("lets a viewer inspect saved follow-up evidence without exposing its update action", async () => {
    const saveReportBack = vi.fn();
    const unavailableRecoveryStorage: Storage = {
      length: 0,
      clear: vi.fn(),
      getItem: vi.fn(() => null),
      key: vi.fn(() => null),
      removeItem: vi.fn(),
      setItem: vi.fn(() => {
        throw new Error("storage unavailable");
      })
    };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack(
          {
            workflowClarity: "clear",
            packetEvidenceClarity: "needs_follow_up",
            missingInformationClarity: "clear",
            routeOwnerClarity: "clear",
            trialReadoutClarity: "clear"
          },
          1
        )
      }),
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      recoveryStorage: unavailableRecoveryStorage,
      runtimePosture: followUpRecoveryRuntimePosture
    });
    const worklist = await screen.findByRole("region", { name: "Saved trial follow-up worklist" });
    fireEvent.click(within(worklist).getByRole("button", { name: "Review packet evidence" }));

    const packets = screen.getByRole("region", { name: "CaseProof case packets section" });
    await waitFor(() => expect(packets).toHaveFocus());
    const recovery = screen.getByRole("region", { name: "Resolve saved trial follow-up" });
    expect(within(recovery).getByRole("button", { name: "Update saved choice" })).toBeDisabled();
    expect(within(recovery).getByText(/View-only evidence remains available/u)).toBeInTheDocument();
    expect(within(worklist).getByText(/browser recovery is unavailable/u)).toBeInTheDocument();
    expect(saveReportBack).not.toHaveBeenCalled();
  });

  it("drops an unsaved report-back draft immediately when the actor scope changes", async () => {
    const getReportBack = vi
      .fn()
      .mockResolvedValueOnce({ available: true, reportBack: reportBack() })
      .mockImplementation(() => new Promise(() => undefined));
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: getReportBack,
      saveCaseProofSyntheticTrialReportBack: vi.fn(),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient,
      trialWorkspaceActorKey: "synthetic-operator-a",
      canManageTrialWorkspace: true
    });
    const region = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    const workflow = within(region).getByRole("group", { name: "Synthetic workflow entry" });
    fireEvent.click(within(workflow).getByRole("radio", { name: "Needs follow-up" }));
    expect(within(workflow).getByRole("radio", { name: "Needs follow-up" })).toBeChecked();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient,
        trialWorkspaceActorKey: "synthetic-operator-b",
        canManageTrialWorkspace: true
      })
    );

    const switchedWorkflow = within(
      screen.getByRole("region", { name: "CaseProof trial report-back checklist" })
    ).getByRole("group", { name: "Synthetic workflow entry" });
    expect(within(switchedWorkflow).getByRole("radio", { name: "Needs follow-up" })).not.toBeChecked();
    expect(within(switchedWorkflow).getByRole("radio", { name: "Unanswered" })).toBeChecked();
    expect(within(switchedWorkflow).getByRole("radio", { name: "Unanswered" })).toBeDisabled();
    const switchedSynthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(switchedSynthesis).getByText("Feedback synthesis unavailable")).toBeInTheDocument();
    expect(within(switchedSynthesis).queryByRole("list", { name: "Saved report-back categories" })).not.toBeInTheDocument();

    await waitFor(() => expect(getReportBack).toHaveBeenCalledTimes(2));
    view.rerender(
      caseProofPage({
        trialWorkspaceClient,
        trialWorkspaceActorKey: "synthetic-operator-a",
        canManageTrialWorkspace: true
      })
    );
    await waitFor(() => expect(getReportBack).toHaveBeenCalledTimes(3));
    const returnedWorkflow = within(
      screen.getByRole("region", { name: "CaseProof trial report-back checklist" })
    ).getByRole("group", { name: "Synthetic workflow entry" });
    expect(within(returnedWorkflow).getByRole("radio", { name: "Needs follow-up" })).not.toBeChecked();
    expect(within(returnedWorkflow).getByRole("radio", { name: "Unanswered" })).toBeChecked();
    expect(within(returnedWorkflow).getByRole("radio", { name: "Unanswered" })).toBeDisabled();
    const returnedSynthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(returnedSynthesis).getByText("Feedback synthesis unavailable")).toBeInTheDocument();
    expect(within(returnedSynthesis).queryByRole("button")).not.toBeInTheDocument();
  });

  it("locks onboarding and packet-review writes while a report-back save is pending", async () => {
    let resolveReportBackSave: ((value: CaseProofSyntheticTrialReportBack) => void) | undefined;
    const saveOnboardingProgress = vi.fn();
    const saveReviewProgress = vi.fn();
    const saveReportBack = vi.fn().mockImplementation(
      () =>
        new Promise<CaseProofSyntheticTrialReportBack>((resolve) => {
          resolveReportBackSave = resolve;
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      saveCaseProofSyntheticTrialOnboardingProgress: saveOnboardingProgress,
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      saveCaseProofSyntheticTrialReviewProgress: saveReviewProgress,
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack()
      }),
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: true });
    const viewSwitcher = screen.getByRole("group", { name: "CaseProof view" });
    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));
    fireEvent.click(within(viewSwitcher).getByRole("button", { name: "Reference" }));
    const onboardingCheckbox = screen.getByRole("checkbox", { name: "Review synthetic demo workflow" });
    const region = screen.getByRole("region", { name: "CaseProof trial report-back checklist" });
    const workflow = within(region).getByRole("group", { name: "Synthetic workflow entry" });
    fireEvent.click(within(workflow).getByRole("radio", { name: "Clear" }));
    fireEvent.click(within(region).getByRole("button", { name: "Save report-back" }));

    await waitFor(() => expect(saveReportBack).toHaveBeenCalledTimes(1));
    expect(onboardingCheckbox).toBeDisabled();
    fireEvent.click(onboardingCheckbox);
    fireEvent.click(within(viewSwitcher).getByRole("button", { name: "Trial" }));
    const pendingReview = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    const reviewCheckbox = within(pendingReview).getByRole("checkbox", { name: "Record human review as reviewed" });
    expect(reviewCheckbox).toBeDisabled();
    fireEvent.click(reviewCheckbox);
    expect(saveOnboardingProgress).not.toHaveBeenCalled();
    expect(saveReviewProgress).not.toHaveBeenCalled();

    await act(async () => {
      resolveReportBackSave?.(reportBack({ workflowClarity: "clear" }, 1));
    });
    fireEvent.click(within(viewSwitcher).getByRole("button", { name: "Reference" }));
    const savedRegion = await screen.findByRole("region", {
      name: "CaseProof trial report-back checklist"
    });
    expect(await within(savedRegion).findByText(/Synthetic report-back choices were saved/u)).toBeInTheDocument();
  });

  it("refreshes report-back backend truth after a stale save and keeps viewers read-only", async () => {
    const initial = reportBack({}, 1);
    const refreshed = reportBack({ routeOwnerClarity: "clear" }, 2);
    const getReportBack = vi
      .fn()
      .mockResolvedValueOnce({ available: true, reportBack: initial })
      .mockResolvedValueOnce({ available: true, reportBack: refreshed });
    const operatorClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: getReportBack,
      saveCaseProofSyntheticTrialReportBack: vi.fn().mockRejectedValue(new Error("stale")),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const operator = renderCaseProofPage({ trialWorkspaceClient: operatorClient, canManageTrialWorkspace: true });
    const region = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    const staleWorklist = await screen.findByRole("region", { name: "Saved trial follow-up worklist" });
    fireEvent.click(within(staleWorklist).getByRole("button", { name: "Review route and owner posture" }));
    const recovery = screen.getByRole("region", { name: "Resolve saved trial follow-up" });
    fireEvent.click(within(recovery).getByRole("button", { name: "Update saved choice" }));
    const routeChoice = within(region).getByRole("group", { name: "Route and owner posture" });
    await waitFor(() => expect(routeChoice).toHaveFocus());
    fireEvent.click(
      within(routeChoice).getByRole("radio", { name: "Needs follow-up" })
    );
    fireEvent.click(within(region).getByRole("button", { name: "Save report-back" }));
    expect(await within(region).findByText(/Backend truth was restored/u)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    expect(
      within(within(region).getByRole("group", { name: "Route and owner posture" })).getByRole("radio", {
        name: "Clear"
      })
    ).toBeChecked();
    const restoredSynthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(restoredSynthesis).getByText("1 of 5 saved")).toBeInTheDocument();
    const restoredRouteCategory = within(restoredSynthesis)
      .getByText("Route and owner posture")
      .closest<HTMLElement>('[role="listitem"]');
    if (!restoredRouteCategory) throw new Error("Restored route category was not rendered.");
    expect(within(restoredRouteCategory).getByText("Clear")).toBeInTheDocument();
    expect(within(restoredRouteCategory).queryByText("Needs follow-up")).not.toBeInTheDocument();
    const restoredWorklist = within(restoredSynthesis).getByRole("region", { name: "Saved trial follow-up worklist" });
    expect(within(restoredWorklist).getByText("4 open items")).toBeInTheDocument();
    expect(within(restoredWorklist).getByText(/Route and owner posture resolved after backend truth/u)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus()
    );

    operator.unmount();
    const viewerClient: TrialWorkspaceClient = { ...operatorClient, getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({ available: true, reportBack: refreshed }) };
    renderCaseProofPage({ trialWorkspaceClient: viewerClient, canManageTrialWorkspace: false });
    const viewerRegion = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(within(viewerRegion).getByText("View only")).toBeInTheDocument();
    expect(within(viewerRegion).getByRole("button", { name: "Save report-back" })).toBeDisabled();
    expect(
      within(
        within(viewerRegion).getByRole("group", { name: "Route and owner posture" })
      )
        .getByRole("radio", { name: "Clear" })
    ).toBeDisabled();
    const viewerSynthesis = await screen.findByRole("region", { name: "Saved trial report-back synthesis" });
    expect(within(viewerSynthesis).getByText("1 of 5 saved")).toBeInTheDocument();
    expect(within(viewerSynthesis).queryByRole("button", { name: "Open Trial Readiness Questions" })).not.toBeInTheDocument();
    expect(within(viewerSynthesis).queryByRole("button", { name: /Save/u })).not.toBeInTheDocument();
  });

  it("runs fully answered feedback through the evaluation without clearing a follow-up finding", async () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const historyWrite = vi.spyOn(window.history, "pushState");
    const networkRequest = vi.spyOn(globalThis, "fetch");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const openWindow = vi.spyOn(window, "open");
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: activeWorkspace }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(activeWorkspace.workspaceId, [
          "review-demo-workflow",
          "inspect-packet-readiness",
          "review-closed-actions",
          "identify-next-safe-action"
        ], 4)
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack(
          {
            workflowClarity: "clear",
            packetEvidenceClarity: "clear",
            missingInformationClarity: "clear",
            routeOwnerClarity: "clear",
            trialReadoutClarity: "needs_follow_up"
          },
          1
        )
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };

    const view = renderCaseProofPage({ trialWorkspaceClient, canManageTrialWorkspace: false });
    const synthesis = await screen.findByRole("region", { name: "Saved trial report-back synthesis" });
    const worklist = within(synthesis).getByRole("region", { name: "Saved trial follow-up worklist" });
    expect(within(worklist).getByText("1 open item")).toBeInTheDocument();
    expect(within(worklist).getByText("Trial readout")).toBeInTheDocument();
    expect(within(worklist).getByText("Needs follow-up")).toBeInTheDocument();
    expect(worklist).toHaveTextContent(
      "Saved follow-up findings remain unchanged and visible; completing the evaluation is not approval or staging."
    );
    expect(
      within(worklist).getByRole("button", { name: "Start self-guided evaluation" })
    ).toBeEnabled();

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const reportBackStage = within(trialEntry).getByText("Report-Back").closest("li");
    expect(reportBackStage).toHaveTextContent("Answered");
    const readiness = screen.getByRole("region", { name: "CaseProof trial readiness questions" });
    expect(
      await within(trialEntry).findByRole("heading", { name: "Start self-guided evaluation" })
    ).toBeInTheDocument();
    const continuation = await within(trialEntry).findByRole("button", {
      name: "Start self-guided evaluation"
    });
    expect(continuation).toBeEnabled();
    const locationBeforeRun = window.location.href;
    const historyStateBeforeRun = window.history.state;
    fireEvent.click(within(worklist).getByRole("button", { name: "Review trial readout" }));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus()
    );
    const recoveryContinuation = await within(trialEntry).findByRole("button", {
      name: "Continue with Trial readout"
    });
    expect(recoveryContinuation).toBeEnabled();
    fireEvent.click(recoveryContinuation);
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "CaseProof trial readout section" })).toHaveFocus()
    );
    fireEvent.click(within(worklist).getByRole("button", { name: "Start self-guided evaluation" }));
    await waitFor(() => expect(readiness).toHaveFocus());

    for (const [
      step,
      activeStepLabel,
      activeTargetLabel,
      continuationLabel,
      actionLabel,
      nextTargetLabel
    ] of [
      [
        1,
        "Trial Readiness Questions",
        "CaseProof trial readiness questions",
        "Trial Readiness Questions to evaluation handoff",
        "Continue to Trial Evaluation",
        "CaseProof trial evaluation section"
      ],
      [
        2,
        "Trial Evaluation",
        "CaseProof trial evaluation section",
        "Trial Evaluation to scorecard handoff",
        "Continue to Trial Evaluation Scorecard",
        "CaseProof trial evaluation scorecard section"
      ],
      [
        3,
        "Trial Evaluation Scorecard",
        "CaseProof trial evaluation scorecard section",
        "Trial Evaluation Scorecard to worksheet handoff",
        "Continue to Trial Review Worksheet",
        "CaseProof trial review worksheet section"
      ],
      [
        4,
        "Trial Review Worksheet",
        "CaseProof trial review worksheet section",
        "Trial Review Worksheet to self-guided review handoff",
        "Continue to Self-Guided Review",
        "CaseProof self-guided review section"
      ],
      [
        5,
        "Self-Guided Review",
        "CaseProof self-guided review section",
        "Self-Guided Review to readout handoff",
        "Continue to Review-To-Readout Handoff",
        "CaseProof review to readout handoff section"
      ],
      [
        6,
        "Review-To-Readout Handoff",
        "CaseProof review to readout handoff section",
        "Review-To-Readout Handoff to Trial Readout",
        "Continue to Trial Readout",
        "CaseProof trial readout section"
      ]
    ] as const) {
      fireEvent.click(
        await within(trialEntry).findByRole("button", { name: `Continue ${activeStepLabel}` })
      );
      await waitFor(() => expect(screen.getByRole("region", { name: activeTargetLabel })).toHaveFocus());
      const runContinuation = screen.getByRole("region", { name: continuationLabel });
      expect(
        within(runContinuation).getByText(`Self-guided evaluation | Step ${step} of 6`)
      ).toBeInTheDocument();
      expect(within(runContinuation).getByRole("progressbar", { name: "Self-guided evaluation progress" }))
        .toHaveAttribute("value", String(step));
      expect(within(runContinuation).getByRole("progressbar", { name: "Self-guided evaluation progress" }))
        .toHaveAttribute("max", "6");
      fireEvent.click(within(runContinuation).getByRole("button", { name: actionLabel }));
      await waitFor(() => expect(screen.getByRole("region", { name: nextTargetLabel })).toHaveFocus());
    }

    const readout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    expect(within(readout).getByRole("heading", { name: "Trial Readout" })).toBeInTheDocument();
    expect(within(readout).getByText("Self-guided evaluation complete")).toBeInTheDocument();
    expect(within(readout).getByRole("progressbar", { name: "Self-guided evaluation progress" }))
      .toHaveAttribute("value", "6");
    expect(within(readout).getByRole("progressbar", { name: "Self-guided evaluation progress" }))
      .toHaveAttribute("max", "6");
    expect(within(worklist).getByText("1 open item")).toBeInTheDocument();
    expect(within(worklist).getByText("Needs follow-up")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const navigator = screen.getByRole("region", { name: "CaseProof module sections" });
    fireEvent.click(within(navigator).getByRole("button", { name: "Trial Readiness Questions" }));
    await waitFor(() => expect(readiness).toHaveFocus());
    fireEvent.click(await within(trialEntry).findByRole("button", { name: "Open Trial Readout" }));
    await waitFor(() => expect(readout).toHaveFocus());
    expect(window.location.href).toBe(locationBeforeRun);
    expect(window.history.state).toBe(historyStateBeforeRun);
    expect(storageWrite).not.toHaveBeenCalled();
    expect(historyWrite).not.toHaveBeenCalled();
    expect(networkRequest).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();

    view.rerender(
      caseProofPage({
        trialWorkspaceClient,
        trialWorkspaceActorKey: "other-evaluator",
        canManageTrialWorkspace: false
      })
    );
    await waitFor(() =>
      expect(screen.queryByText("Self-guided evaluation complete")).not.toBeInTheDocument()
    );
    expect(
      await within(trialEntry).findByRole("button", { name: "Start self-guided evaluation" })
    ).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const invalidatedContinuations = [
      "Trial Readiness Questions to evaluation handoff",
      "Trial Evaluation to scorecard handoff",
      "Trial Evaluation Scorecard to worksheet handoff",
      "Trial Review Worksheet to self-guided review handoff",
      "Self-Guided Review to readout handoff",
      "Review-To-Readout Handoff to Trial Readout"
    ];
    for (const continuationLabel of invalidatedContinuations) {
      const invalidatedContinuation = screen.getByRole("region", { name: continuationLabel });
      expect(within(invalidatedContinuation).getByText("Next review step")).toBeInTheDocument();
      expect(
        within(invalidatedContinuation).queryByRole("progressbar", { name: "Self-guided evaluation progress" })
      ).not.toBeInTheDocument();
    }
    fireEvent.click(
      within(screen.getByRole("region", { name: invalidatedContinuations[0] })).getByRole("button", {
        name: "Continue to Trial Evaluation"
      })
    );
    expect(screen.queryByText(/Self-guided evaluation \| Step/u)).not.toBeInTheDocument();
    expect(screen.queryByText("Self-guided evaluation complete")).not.toBeInTheDocument();
  });

  it("restores a server-recorded synthetic evaluation receipt after reload", async () => {
    const savedReportBack = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "needs_follow_up",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      2
    );
    const onboarding = onboardingProgress(
      activeWorkspace.workspaceId,
      [
        "review-demo-workflow",
        "inspect-packet-readiness",
        "review-closed-actions",
        "identify-next-safe-action"
      ],
      4
    );
    const review = fullyRecordedReviewProgress();
    const rehearsals = handoffRehearsalRecords([
      "rehearsal_recorded",
      "rehearsal_recorded",
      "rehearsal_recorded"
    ]);
    const snapshot = trialWorkspaceSnapshot({
      onboarding,
      review,
      rehearsals,
      savedReportBack,
      evaluationReceipt: {
        workspaceId: activeWorkspace.workspaceId,
        contractVersion: 1,
        receiptType: "synthetic_trial_evaluation",
        status: "recorded",
        evaluationVersion: 1,
        synthetic: true,
        sourceReportBackRevision: 2,
        recordedAt: "2026-07-15T05:00:00.000Z",
        approval: "not_granted",
        humanVerification: "not_proven",
        staging: "not_started",
        production: "closed",
        phi: "excluded"
      }
    });
    const client = snapshotTrialWorkspaceClient({
      snapshotRead: vi.fn().mockResolvedValue({ available: true, snapshot }),
      onboarding,
      review,
      rehearsals
    });
    client.getCaseProofSyntheticTrialReportBack = vi.fn().mockResolvedValue({
      available: true,
      reportBack: savedReportBack
    });

    renderCaseProofPage({
      trialWorkspaceClient: client,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(await within(trialHome).findByRole("button", { name: "Open Trial Readout" }));

    const readout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    expect(within(readout).getByText("Evaluation recorded")).toBeInTheDocument();
    expect(
      within(readout).getByText(
        "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback."
      )
    ).toBeInTheDocument();
    expect(
      within(readout).getByText(
        "Synthetic evaluation receipt recorded for this workspace. It grants no approval, human verification, staging admission, production access, or PHI authority."
      )
    ).toBeInTheDocument();
    expect(within(readout).getAllByText("Needs follow-up").length).toBeGreaterThan(0);
  });

  it("refreshes server truth after a stale receipt write and blocks reset while it is pending", async () => {
    const actorKey = "synthetic-operator";
    const scope = { actorKey, workspaceId: activeWorkspace.workspaceId };
    expect(
      saveCaseProofSyntheticTrialEvaluationRun(
        {
          scope,
          status: "in_progress",
          activeStepId: "review_to_readout_handoff"
        },
        scope,
        {
          enabled: true,
          storage: window.localStorage,
          now: () => new Date()
        }
      ).status
    ).toBe("saved");

    const onboarding = onboardingProgress(
      activeWorkspace.workspaceId,
      [
        "review-demo-workflow",
        "inspect-packet-readiness",
        "review-closed-actions",
        "identify-next-safe-action"
      ],
      4
    );
    const review = fullyRecordedReviewProgress();
    const rehearsals = handoffRehearsalRecords([
      "rehearsal_recorded",
      "rehearsal_recorded",
      "rehearsal_recorded"
    ]);
    const initialReportBack = reportBack(
      {
        workflowClarity: "clear",
        packetEvidenceClarity: "clear",
        missingInformationClarity: "clear",
        routeOwnerClarity: "clear",
        trialReadoutClarity: "clear"
      },
      1
    );
    const refreshedReportBack = { ...initialReportBack, revision: 2 };
    const snapshot = trialWorkspaceSnapshot({
      onboarding,
      review,
      rehearsals,
      savedReportBack: initialReportBack
    });
    const refreshedSnapshot = trialWorkspaceSnapshot({
      onboarding,
      review,
      rehearsals,
      savedReportBack: refreshedReportBack
    });
    const getSnapshot = vi.fn().mockResolvedValue({ available: true, snapshot });
    const getReportBack = vi.fn().mockResolvedValue({
      available: true,
      reportBack: initialReportBack
    });
    let rejectReceipt: ((reason?: unknown) => void) | null = null;
    const saveReceipt = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          rejectReceipt = reject;
        })
    );
    const client = snapshotTrialWorkspaceClient({
      snapshotRead: getSnapshot,
      onboarding,
      review,
      rehearsals
    });
    client.getCaseProofSyntheticTrialReportBack = getReportBack;
    client.saveCaseProofSyntheticTrialEvaluationReceipt = saveReceipt;

    renderCaseProofPage({
      trialWorkspaceClient: client,
      trialWorkspaceActorKey: actorKey,
      canManageTrialWorkspace: true,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture,
      referenceView: false
    });

    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(
      await within(trialHome).findByRole("button", {
        name: "Continue Review-To-Readout Handoff"
      })
    );
    const finalHandoff = screen.getByRole("region", {
      name: "Review-To-Readout Handoff to Trial Readout"
    });
    const reset = screen.getByRole("button", { name: "Reset workspace" });
    getReportBack.mockResolvedValue({ available: true, reportBack: refreshedReportBack });
    getSnapshot.mockResolvedValue({ available: true, snapshot: refreshedSnapshot });
    fireEvent.click(
      within(finalHandoff).getByRole("button", { name: "Continue to Trial Readout" })
    );
    await waitFor(() => expect(saveReceipt).toHaveBeenCalledWith(initialReportBack));
    expect(reset).toBeDisabled();

    await act(async () => {
      rejectReceipt?.(new Error("stale receipt"));
      await Promise.resolve();
    });

    expect(
      await within(finalHandoff).findByText(
        "The synthetic evaluation receipt was not recorded. Backend truth was refreshed; resume from the current fixed feedback before retrying. No approval or runtime state changed."
      )
    ).toBeInTheDocument();
    expect(getReportBack.mock.calls.length).toBeGreaterThanOrEqual(2);
    await waitFor(() => expect(reset).not.toBeDisabled());
    expect(screen.queryByText(/retry this final step/u)).not.toBeInTheDocument();
  });

  it("resumes a scoped follow-up evaluation after reload and clears it with workspace reset", async () => {
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialOnboardingProgress: vi.fn().mockResolvedValue({
        available: true,
        progress: onboardingProgress(
          activeWorkspace.workspaceId,
          [
            "review-demo-workflow",
            "inspect-packet-readiness",
            "review-closed-actions",
            "identify-next-safe-action"
          ],
          4
        )
      }),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        reviewProgressRecords({
          1: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          2: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
          3: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
        })
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(
        handoffRehearsalRecords([
          "rehearsal_recorded",
          "rehearsal_recorded",
          "rehearsal_recorded"
        ])
      ),
      getCaseProofSyntheticTrialReportBack: vi.fn().mockResolvedValue({
        available: true,
        reportBack: reportBack(
          {
            workflowClarity: "clear",
            packetEvidenceClarity: "clear",
            missingInformationClarity: "clear",
            routeOwnerClarity: "clear",
            trialReadoutClarity: "clear"
          },
          1
        )
      }),
      getCaseProofSyntheticTrialFollowUpRetest: vi.fn().mockResolvedValue({
        available: true,
        followUpRetest: followUpRetestRecord
      }),
      saveCaseProofSyntheticTrialEvaluationReceipt: vi.fn().mockResolvedValue({
        workspaceId: activeWorkspace.workspaceId,
        contractVersion: 1,
        receiptType: "synthetic_trial_evaluation",
        status: "recorded",
        evaluationVersion: 1,
        synthetic: true,
        sourceReportBackRevision: 1,
        recordedAt: "2026-07-15T05:00:00.000Z",
        approval: "not_granted",
        humanVerification: "not_proven",
        staging: "not_started",
        production: "closed",
        phi: "excluded"
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined)
    };
    const evaluationStorageKeys = () =>
      Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).filter(
        (key): key is string =>
          typeof key === "string" &&
          key.startsWith(CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX)
      );

    const firstVisit = renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    const firstEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(
      await within(firstEntry).findByRole("button", { name: "Start self-guided evaluation" })
    );
    const readinessHandoff = screen.getByRole("region", {
      name: "Trial Readiness Questions to evaluation handoff"
    });
    fireEvent.click(
      within(readinessHandoff).getByRole("button", { name: "Continue to Trial Evaluation" })
    );
    const evaluationHandoff = screen.getByRole("region", {
      name: "Trial Evaluation to scorecard handoff"
    });
    fireEvent.click(
      within(evaluationHandoff).getByRole("button", {
        name: "Continue to Trial Evaluation Scorecard"
      })
    );
    expect(evaluationStorageKeys()).toHaveLength(1);
    firstVisit.unmount();

    const resumedVisit = renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    const resumedEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(resumedEntry).findByRole("heading", { name: "Resume self-guided evaluation" })
    ).toBeInTheDocument();
    expect(
      within(resumedEntry).getByText(
        "Return to the exact browser-saved evaluation step for this verified actor and workspace."
      )
    ).toBeInTheDocument();
    fireEvent.click(
      within(resumedEntry).getByRole("button", { name: "Continue Trial Evaluation Scorecard" })
    );
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "CaseProof trial evaluation scorecard section" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const synthesis = screen.getByRole("region", { name: "Saved trial report-back synthesis" });
    expect(
      within(synthesis).getByRole("button", { name: "Resume Trial Evaluation Scorecard" })
    ).toBeEnabled();
    expect(
      within(synthesis).getByText(
        "This browser remembers only the synthetic evaluation step for the verified actor and workspace."
      )
    ).toBeInTheDocument();
    resumedVisit.unmount();

    const otherActorVisit = renderCaseProofPage({
      trialWorkspaceClient,
      trialWorkspaceActorKey: "other-synthetic-evaluator",
      canManageTrialWorkspace: false,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    const otherActorEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(otherActorEntry).findByRole("button", { name: "Start self-guided evaluation" })
    ).toBeEnabled();
    expect(within(otherActorEntry).queryByText("Resume self-guided evaluation")).not.toBeInTheDocument();
    otherActorVisit.unmount();

    const completionVisit = renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    const completionEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    fireEvent.click(
      await within(completionEntry).findByRole("button", {
        name: "Continue Trial Evaluation Scorecard"
      })
    );
    for (const [regionName, buttonName] of [
      ["Trial Evaluation Scorecard to worksheet handoff", "Continue to Trial Review Worksheet"],
      ["Trial Review Worksheet to self-guided review handoff", "Continue to Self-Guided Review"],
      ["Self-Guided Review to readout handoff", "Continue to Review-To-Readout Handoff"],
      ["Review-To-Readout Handoff to Trial Readout", "Continue to Trial Readout"]
    ] as const) {
      fireEvent.click(
        within(screen.getByRole("region", { name: regionName })).getByRole("button", {
          name: buttonName
        })
      );
    }
    completionVisit.unmount();

    const completedReload = renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      persistenceEnabled: true,
      runtimePosture: handoffEnabledRuntimePosture
    });
    const completedEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(completedEntry).findByRole("heading", { name: "Resume self-guided evaluation" })
    ).toBeInTheDocument();
    fireEvent.click(
      within(completedEntry).getByRole("button", { name: "Resume Review-To-Readout Handoff" })
    );
    const finalHandoff = screen.getByRole("region", {
      name: "Review-To-Readout Handoff to Trial Readout"
    });
    fireEvent.click(
      within(finalHandoff).getByRole("button", { name: "Continue to Trial Readout" })
    );
    await waitFor(() =>
      expect(
        trialWorkspaceClient.saveCaseProofSyntheticTrialEvaluationReceipt
      ).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: activeWorkspace.workspaceId, revision: 1 })
      )
    );
    const readout = screen.getByRole("region", { name: "CaseProof trial readout section" });
    await waitFor(() => expect(readout).toHaveFocus());
    expect(
      within(readout).getByText(
        "Trial Readout reached and the completed synthetic evaluation checkpoint is saved in this browser."
      )
    ).toBeInTheDocument();

    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    fireEvent.click(within(runtime).getByRole("button", { name: "Reset workspace" }));
    await waitFor(() =>
      expect(trialWorkspaceClient.resetCaseProofSyntheticTrialWorkspace).toHaveBeenCalledWith(
        activeWorkspace.workspaceId
      )
    );
    expect(evaluationStorageKeys()).toHaveLength(0);
    expect(
      within(runtime).getByText(
        "Backend synthetic workspace reset. Its demo account, memberships, and manual-review lab preview are inactive; the scoped evaluation checkpoint was cleared and any browser-local demo draft was left unchanged."
      )
    ).toBeInTheDocument();
    completedReload.unmount();
  }, 10_000);

  it("keeps the handoff loader and Report-Back closed until the exact lab route is verified", async () => {
    const getHandoffRehearsals = mockActiveWorkspaceHandoffRehearsalRead();
    const getReportBack = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialHandoffRehearsals: getHandoffRehearsals,
      getCaseProofSyntheticTrialReportBack: getReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture,
      syntheticTrialLabRoute: null
    });

    const checklist = screen.getByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(
      await within(checklist).findByText(
        "The exact three-packet rehearsal state could not be verified. Report-Back remains locked."
      )
    ).toBeInTheDocument();
    expect(getHandoffRehearsals).not.toHaveBeenCalled();
    expect(getReportBack).not.toHaveBeenCalled();
    expect(within(checklist).getByRole("button", { name: "Save report-back" })).toBeDisabled();
  });

  it("lets an operator prepare then record one packet rehearsal with a fixed follow-up choice", async () => {
    const initial = handoffRehearsalRecords();
    const saveHandoffRehearsal = vi.fn().mockImplementation(
      (
        state: "rehearsal_prepared" | "rehearsal_recorded",
        followUpRequired: boolean,
        expected: CaseProofSyntheticTrialHandoffRehearsal
      ) =>
        Promise.resolve({
          ...expected,
          state,
          followUpRequired,
          revision: expected.revision + 1
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(initial),
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    const followUp = await within(guidedReview).findByRole("checkbox", {
      name: "Mark follow-up as required for this rehearsal"
    });
    fireEvent.click(followUp);
    fireEvent.click(within(guidedReview).getByRole("button", { name: "Prepare rehearsal" }));

    await waitFor(() => expect(saveHandoffRehearsal).toHaveBeenCalledTimes(1));
    expect(saveHandoffRehearsal).toHaveBeenLastCalledWith(
      "rehearsal_prepared",
      true,
      initial[0]
    );
    expect(await within(guidedReview).findAllByText("Prepared")).toHaveLength(2);
    expect(within(guidedReview).getByRole("checkbox", {
      name: "Mark follow-up as required for this rehearsal"
    })).toBeChecked();
    fireEvent.click(within(guidedReview).getByRole("button", { name: "Record rehearsal" }));

    await waitFor(() => expect(saveHandoffRehearsal).toHaveBeenCalledTimes(2));
    expect(saveHandoffRehearsal.mock.calls[1]?.[0]).toBe("rehearsal_recorded");
    expect(saveHandoffRehearsal.mock.calls[1]?.[1]).toBe(true);
    expect(await within(guidedReview).findAllByText("Recorded")).toHaveLength(2);
    expect(within(guidedReview).queryByRole("button", { name: "Prepare rehearsal" })).not.toBeInTheDocument();
    expect(within(guidedReview).queryByRole("button", { name: "Record rehearsal" })).not.toBeInTheDocument();
    expect(
      within(guidedReview).getByRole("button", { name: "Prepare SYN-TRIAL-002 rehearsal" })
    ).toBeEnabled();
  });

  it("keeps later packet rehearsal controls locked until the first pending packet is recorded", async () => {
    const saveHandoffRehearsal = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(),
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Open SYN-TRIAL-003" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));

    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    const rehearsal = await within(guidedReview).findByRole("group", {
      name: "Synthetic manual-handoff rehearsal"
    });
    const followUp = within(rehearsal).getByRole("checkbox", {
      name: "Mark follow-up as required for this rehearsal"
    });
    const prepare = within(rehearsal).getByRole("button", { name: "Prepare rehearsal" });
    expect(followUp).toBeDisabled();
    expect(prepare).toBeDisabled();
    expect(
      within(rehearsal).getByText("Complete SYN-TRIAL-001 before this rehearsal.")
    ).toBeInTheDocument();
    fireEvent.click(followUp);
    fireEvent.click(prepare);
    expect(saveHandoffRehearsal).not.toHaveBeenCalled();
  });

  it("shows viewer rehearsal state and follow-up without mutation controls", async () => {
    const saveHandoffRehearsal = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(
        handoffRehearsalRecords(["rehearsal_prepared", "not_started", "not_started"], { 1: true })
      ),
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: false,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    const readout = screen.getByRole("region", { name: "Synthetic workspace Trial Readout" });
    const firstReadoutPacket = within(
      within(readout).getByRole("list", { name: "Workspace Trial Readout packets" })
    ).getAllByRole("listitem")[0]!;
    expect(within(firstReadoutPacket).getByText("Prepared")).toBeInTheDocument();
    expect(within(firstReadoutPacket).getByText(/Follow-up required/u)).toBeInTheDocument();
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    expect(await within(guidedReview).findAllByText("Prepared")).toHaveLength(2);
    const followUp = within(guidedReview).getByRole("checkbox", {
      name: "Mark follow-up as required for this rehearsal"
    });
    expect(followUp).toBeChecked();
    expect(followUp).toBeDisabled();
    expect(within(guidedReview).getByText("View only. Follow-up is required.")).toBeInTheDocument();
    expect(within(guidedReview).queryByRole("button", { name: "Record rehearsal" })).not.toBeInTheDocument();
    expect(saveHandoffRehearsal).not.toHaveBeenCalled();
  });

  it("disables rehearsal controls in flight and reconciles a stale save from backend truth", async () => {
    const initial = handoffRehearsalRecords();
    const refreshed = handoffRehearsalRecords([
      "rehearsal_prepared",
      "not_started",
      "not_started"
    ]);
    let rejectSave: ((reason?: unknown) => void) | undefined;
    const saveHandoffRehearsal = vi.fn().mockImplementation(
      () =>
        new Promise<CaseProofSyntheticTrialHandoffRehearsal>((_resolve, reject) => {
          rejectSave = reject;
        })
    );
    const getHandoffRehearsals = vi
      .fn()
      .mockResolvedValueOnce({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        rehearsals: initial
      })
      .mockResolvedValueOnce({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        rehearsals: refreshed
      });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: getHandoffRehearsals,
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    const prepare = await within(guidedReview).findByRole("button", { name: "Prepare rehearsal" });
    fireEvent.click(prepare);
    await waitFor(() => expect(saveHandoffRehearsal).toHaveBeenCalledTimes(1));
    expect(prepare).toBeDisabled();
    expect(within(guidedReview).getByRole("checkbox", {
      name: "Mark follow-up as required for this rehearsal"
    })).toBeDisabled();

    await act(async () => {
      rejectSave?.(new Error("stale"));
    });
    expect(
      await within(guidedReview).findByText(
        "Backend truth was refreshed. The requested rehearsal state is recorded."
      )
    ).toBeInTheDocument();
    expect(within(guidedReview).getAllByText("Prepared")).toHaveLength(2);
    expect(getHandoffRehearsals).toHaveBeenCalledTimes(2);
  });

  it("ignores rehearsal save failure and recovery reads after the signed-in actor changes", async () => {
    let rejectSave: ((reason?: unknown) => void) | undefined;
    const saveHandoffRehearsal = vi.fn().mockImplementation(
      () =>
        new Promise<CaseProofSyntheticTrialHandoffRehearsal>((_resolve, reject) => {
          rejectSave = reject;
        })
    );
    const actorAWorkspaceRead = vi.fn().mockResolvedValue({
      available: true,
      workspace: activeWorkspace
    });
    const actorAHandoffRead = mockActiveWorkspaceHandoffRehearsalRead();
    const actorAClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: actorAWorkspaceRead,
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialHandoffRehearsals: actorAHandoffRead,
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const actorBClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: null
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    const view = renderCaseProofPage({
      trialWorkspaceClient: actorAClient,
      trialWorkspaceActorKey: "actor-a",
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    fireEvent.click(within(workbench).getByRole("button", { name: "Prepare entry preview" }));
    fireEvent.click(within(workbench).getByRole("button", { name: "Review recorded checkpoints" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    fireEvent.click(
      await within(guidedReview).findByRole("button", { name: "Prepare rehearsal" })
    );
    await waitFor(() => expect(saveHandoffRehearsal).toHaveBeenCalledTimes(1));

    view.rerender(
      caseProofPage({
        trialWorkspaceClient: actorBClient,
        trialWorkspaceActorKey: "actor-b",
        canManageTrialWorkspace: true,
        runtimePosture: handoffEnabledRuntimePosture
      })
    );
    const runtime = screen.getByLabelText("Synthetic workspace runtime");
    expect(await within(runtime).findByText("Ready to create or join")).toBeInTheDocument();

    await act(async () => {
      rejectSave?.(new Error("stale actor save"));
    });
    expect(actorAWorkspaceRead).toHaveBeenCalledTimes(1);
    expect(actorAHandoffRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Backend truth was (refreshed|restored)/u)).not.toBeInTheDocument();
    expect(within(runtime).getByText("Ready to create or join")).toBeInTheDocument();
  });

  it("fails closed on partial rehearsal state and keeps direct Report-Back unavailable", async () => {
    const getReportBack = vi.fn();
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialHandoffRehearsals: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        rehearsals: handoffRehearsalRecords().slice(0, 2)
      }),
      getCaseProofSyntheticTrialReportBack: getReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const checklist = screen.getByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(
      await within(checklist).findByText(
        "The exact three-packet rehearsal state could not be verified. Report-Back remains locked."
      )
    ).toBeInTheDocument();
    const readout = screen.getByRole("region", { name: "Synthetic workspace Trial Readout" });
    expect(await within(readout).findByText("Rehearsal progress unavailable")).toBeInTheDocument();
    expect(within(readout).queryByRole("button", { name: "Open Report-Back Checklist" })).not.toBeInTheDocument();
    expect(getReportBack).not.toHaveBeenCalled();
  });

  it("continues all three packet rehearsals in order before loading Report-Back", async () => {
    const initial = handoffRehearsalRecords();
    const saveHandoffRehearsal = vi.fn().mockImplementation(
      (
        state: "rehearsal_prepared" | "rehearsal_recorded",
        followUpRequired: boolean,
        expected: CaseProofSyntheticTrialHandoffRehearsal
      ) =>
        Promise.resolve({
          ...expected,
          state,
          followUpRequired,
          revision: expected.revision + 1
        })
    );
    const getReportBack = vi.fn().mockResolvedValue({
      available: true,
      reportBack: reportBack()
    });
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: activeWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(initial),
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      getCaseProofSyntheticTrialReportBack: getReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      runtimePosture: handoffEnabledRuntimePosture
    });

    const trialEntry = screen.getByRole("region", { name: "CaseProof Trial Home" });
    const sequence = [
      ["Prepare SYN-TRIAL-001 rehearsal", "Prepare rehearsal"],
      ["Record SYN-TRIAL-001 rehearsal", "Record rehearsal"],
      ["Prepare SYN-TRIAL-002 rehearsal", "Prepare rehearsal"],
      ["Record SYN-TRIAL-002 rehearsal", "Record rehearsal"],
      ["Prepare SYN-TRIAL-003 rehearsal", "Prepare rehearsal"],
      ["Record SYN-TRIAL-003 rehearsal", "Record rehearsal"]
    ] as const;
    for (const [continuationLabel, actionLabel] of sequence) {
      expect(getReportBack).not.toHaveBeenCalled();
      fireEvent.click(await within(trialEntry).findByRole("button", { name: continuationLabel }));
      const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
      await waitFor(() =>
        expect(
          within(guidedReview).getByRole("region", { name: "Synthetic trial terminal readout" })
        ).toHaveFocus()
      );
      fireEvent.click(await within(guidedReview).findByRole("button", { name: actionLabel }));
      await waitFor(() =>
        expect(saveHandoffRehearsal).toHaveBeenCalledTimes(
          sequence.findIndex((entry) => entry[0] === continuationLabel) + 1
        )
      );
    }

    await waitFor(() => expect(getReportBack).toHaveBeenCalledTimes(1));
    expect(saveHandoffRehearsal.mock.calls.map((call) => call[2].displayOrder)).toEqual([
      1,
      1,
      2,
      2,
      3,
      3
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Reference" }));
    const checklist = screen.getByRole("region", { name: "CaseProof trial report-back checklist" });
    expect(await within(checklist).findByText("Only these five fixed synthetic choices can be saved. No note, approval, or decision is captured.")).toBeInTheDocument();
    expect(within(checklist).getByRole("button", { name: "Save report-back" })).toBeEnabled();
  });

  it("records an Internal Synthetic Test rehearsal only after External Exchange Drafts is opened", async () => {
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const saveHandoffRehearsal = vi.fn().mockImplementation(
      (
        state: "rehearsal_prepared" | "rehearsal_recorded",
        followUpRequired: boolean,
        expected: CaseProofSyntheticTrialHandoffRehearsal
      ) =>
        Promise.resolve({
          ...expected,
          state,
          followUpRequired,
          revision: expected.revision + 1
        })
    );
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(
        handoffRehearsalRecords()
      ),
      saveCaseProofSyntheticTrialHandoffRehearsal: saveHandoffRehearsal,
      getCaseProofSyntheticTrialMissingInformationResolution: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: activeWorkspace.workspaceId,
        resolution: {
          workspaceId: activeWorkspace.workspaceId,
          summaryId: activeWorkspaceCaseSummaries[0].summaryId,
          displayOrder: 1,
          resolutionState: "recorded",
          revision: 1,
          sourceReviewRevision: 5
        }
      }),
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      trialWorkspaceActorKey: "synthetic-participant",
      runtimePosture: handoffEnabledRuntimePosture,
      referenceView: false
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Inspect the route draft before prepare" })
    ).toBeInTheDocument();
    expect(within(trialHome).getByRole("button", { name: "Open route draft" })).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Prepare SYN-TRIAL-001 rehearsal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prepare rehearsal" })).not.toBeInTheDocument();

    fireEvent.click(within(trialHome).getByRole("button", { name: "Open route draft" }));
    const drafts = screen.getByRole("region", { name: "CaseProof external exchange drafts section" });
    expect(drafts).toHaveFocus();
    expect(drafts).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    expect(await within(trialHome).findByRole("heading", { name: "Prepare this rehearsal" })).toBeInTheDocument();
    fireEvent.click(within(trialHome).getByRole("button", { name: "Prepare this rehearsal" }));
    const guidedReview = screen.getByRole("region", { name: "Guided synthetic packet review" });
    const prepare = await within(guidedReview).findByRole("button", { name: "Prepare rehearsal" });
    await waitFor(() => expect(prepare).toBeEnabled());
    fireEvent.click(prepare);
    await waitFor(() => expect(saveHandoffRehearsal).toHaveBeenCalledTimes(1));
  });

  it("answers an Internal Synthetic Test report-back choice only after the matching surface is opened", async () => {
    let persisted = reportBack();
    const getReportBack = vi.fn().mockImplementation(() =>
      Promise.resolve({ available: true, reportBack: persisted })
    );
    const saveReportBack = vi.fn().mockImplementation((choices, expected) => {
      persisted = { ...expected, ...choices, revision: expected.revision + 1 };
      return Promise.resolve(persisted);
    });
    const participantWorkspace = { ...activeWorkspace, membershipRole: "operator" as const };
    const trialWorkspaceClient: TrialWorkspaceClient = {
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: participantWorkspace
      }),
      getCaseProofSyntheticTrialCaseSummaries: mockActiveWorkspaceCaseSummaryRead(),
      getCaseProofSyntheticTrialReviewProgress: mockActiveWorkspaceReviewProgressRead(
        fullyRecordedReviewProgress()
      ),
      getCaseProofSyntheticTrialOnboardingProgress: mockCompletedOnboardingProgressRead(),
      getCaseProofSyntheticTrialHandoffRehearsals: mockActiveWorkspaceHandoffRehearsalRead(
        handoffRehearsalRecords(["rehearsal_recorded", "rehearsal_recorded", "rehearsal_recorded"])
      ),
      getCaseProofSyntheticTrialReportBack: getReportBack,
      saveCaseProofSyntheticTrialReportBack: saveReportBack,
      createCaseProofSyntheticTrialWorkspace: vi.fn(),
      resetCaseProofSyntheticTrialWorkspace: vi.fn()
    };
    renderCaseProofPage({
      trialWorkspaceClient,
      canManageTrialWorkspace: true,
      internalSyntheticTestMode: true,
      trialWorkspaceActorKey: "synthetic-participant",
      runtimePosture: handoffEnabledRuntimePosture,
      referenceView: false
    });

    const workbench = screen.getByRole("region", { name: "CaseProof synthetic trial workbench" });
    await within(workbench).findByText("Current workspace");
    const trialHome = screen.getByRole("region", { name: "CaseProof Trial Home" });
    expect(
      await within(trialHome).findByRole("heading", { name: "Inspect the synthetic workflow entry" })
    ).toBeInTheDocument();
    expect(within(trialHome).getByRole("button", { name: "Open workflow entry" })).toBeInTheDocument();
    expect(within(trialHome).queryByRole("button", { name: "Continue report-back" })).not.toBeInTheDocument();

    fireEvent.click(within(trialHome).getByRole("button", { name: "Open workflow entry" }));
    expect(workbench).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Trial" }));
    expect(
      await within(trialHome).findByRole("heading", { name: "Answer this report-back choice" })
    ).toBeInTheDocument();
    fireEvent.click(within(trialHome).getByRole("button", { name: "Answer this report-back choice" }));
    const checklist = await screen.findByRole("region", { name: "CaseProof trial report-back checklist" });
    const workflow = within(checklist).getByRole("group", { name: "Synthetic workflow entry" });
    expect(workflow).toHaveFocus();
    expect(within(workflow).getByRole("radio", { name: "Needs follow-up" })).toBeEnabled();
    expect(
      within(within(checklist).getByRole("group", { name: "Packet evidence" })).getByRole("radio", {
        name: "Clear"
      })
    ).toBeDisabled();

    fireEvent.click(within(workflow).getByRole("radio", { name: "Needs follow-up" }));
    fireEvent.click(within(checklist).getByRole("button", { name: "Save report-back" }));
    await waitFor(() => expect(saveReportBack).toHaveBeenCalledTimes(1));
    expect(saveReportBack.mock.calls[0][0]).toMatchObject({
      workflowClarity: "needs_follow_up",
      packetEvidenceClarity: "unanswered"
    });
  });
});
