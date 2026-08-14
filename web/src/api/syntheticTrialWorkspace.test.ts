import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "./client";

const path = "http://test.local/v1/caseproof/synthetic-trial-workspace";
const snapshotPath = `${path}/snapshot`;
const onboardingProgressPath = `${path}/onboarding-progress`;
const invitePreviewPath = `${path}/invite-preview`;
const invitationPath = `${path}/invitation`;
const acceptInvitationPath = "http://test.local/v1/caseproof/synthetic-trial-invitations/accept";
const caseSummariesPath = `${path}/case-summaries`;
const reviewProgressPath = `${path}/review-progress`;
const missingInformationResolutionPath = `${path}/missing-information-resolution`;
const handoffRehearsalsPath = `${path}/handoff-rehearsals`;
const reportBackPath = `${path}/report-back`;
const participantReportBackPath = `${path}/participant-report-back`;
const evaluationReceiptPath = `${path}/evaluation-receipt`;
const observationPath = `${path}/internal-observation`;
const followUpRetestPath = `${path}/follow-up-retest`;
const workspace = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  accountKind: "demo",
  environment: "demo",
  synthetic: true,
  membershipRole: "owner"
} as const;

const onboardingProgress = {
  workspaceId: workspace.workspaceId,
  completedStepIds: ["review-demo-workflow", "identify-next-safe-action"],
  revision: 3
} as const;

const invitePreview = {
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
} as const;

const invitation = {
  invitationId: "33333333-3333-4333-8333-333333333333",
  workspaceId: workspace.workspaceId,
  status: "pending",
  participantRole: "operator",
  delivery: "manual_code_only",
  publicLink: "disabled",
  createdAt: "2026-07-13T12:00:00.000Z",
  acceptedAt: null
} as const;
const replacementInvitation = {
  ...invitation,
  invitationId: "44444444-4444-4444-8444-444444444444"
} as const;

const claimCode = "CPTRIAL-AAAAAAAAAAAAAAAAAAAAAAAA";
const participantWorkspace = {
  ...workspace,
  membershipRole: "operator"
} as const;

const caseSummaries = [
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
] as const;

const reviewProgress = caseSummaries.map((summary, index) => ({
  workspaceId: workspace.workspaceId,
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  completedCheckpointIds:
    index === 0 ? (["intake", "evidence"] as const) : ([] as const),
  revision: index === 0 ? 2 : 0
}));

const missingInformationResolution = {
  workspaceId: workspace.workspaceId,
  summaryId: caseSummaries[0].summaryId,
  displayOrder: 1,
  resolutionState: "recorded",
  revision: 1,
  sourceReviewRevision: 3
} as const;

const handoffRehearsals = caseSummaries.map((summary, index) => ({
  workspaceId: workspace.workspaceId,
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  labDirectoryEntryId: "33333333-3333-4333-8333-333333333333",
  state: index === 0 ? ("rehearsal_prepared" as const) : ("not_started" as const),
  followUpRequired: index === 0,
  revision: index === 0 ? 1 : 0
}));

const labRoute = {
  labDirectoryEntryId: "33333333-3333-4333-8333-333333333333",
  displayName: "Synthetic Review Lab",
  routeMode: "manual_review",
  manualPacketAllowed: true,
  seamlessExchangeEligible: false,
  synthetic: true
} as const;

const summaryBindings = caseSummaries.map((summary) => ({
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  labDirectoryEntryId: labRoute.labDirectoryEntryId
}));

const reportBack = {
  workspaceId: workspace.workspaceId,
  workflowClarity: "clear",
  packetEvidenceClarity: "unanswered",
  missingInformationClarity: "needs_follow_up",
  routeOwnerClarity: "unanswered",
  trialReadoutClarity: "clear",
  revision: 2
} as const;
const participantReportBack = {
  workspaceId: workspace.workspaceId,
  participantStatus: "joined",
  stage: "report_back",
  reportBack,
  evaluationReceipt: null,
  observation: null
} as const;
const answeredReportBack = {
  ...reportBack,
  workflowClarity: "clear",
  packetEvidenceClarity: "needs_follow_up",
  missingInformationClarity: "clear",
  routeOwnerClarity: "clear",
  trialReadoutClarity: "clear"
} as const;
const evaluationReceipt = {
  workspaceId: workspace.workspaceId,
  contractVersion: 1,
  receiptType: "synthetic_trial_evaluation",
  status: "recorded",
  evaluationVersion: 1,
  synthetic: true,
  sourceReportBackRevision: answeredReportBack.revision,
  recordedAt: "2026-07-15T12:00:00.000Z",
  approval: "not_granted",
  humanVerification: "not_proven",
  staging: "not_started",
  production: "closed",
  phi: "excluded"
} as const;
const observation = {
  workspaceId: workspace.workspaceId,
  contractVersion: 1,
  observationVersion: 2,
  status: "recorded",
  sourceReportBackRevision: answeredReportBack.revision,
  frictionCategories: ["trial_entry", "readout_next_action"],
  facilitatedSessionContext: "assisted_rehearsal",
  sessionConditions: {
    participantControlledBrowser: true,
    visibleGuidanceOnly: true,
    syntheticDataOnly: true
  },
  recordedAt: "2026-07-15T12:05:00.000Z",
  observationScope: "facilitated_internal_synthetic",
  independentHumanIdentity: "not_proven",
  outsideLabValidation: "not_claimed",
  approval: "not_granted",
  production: "closed",
  phi: "excluded"
} as const;
const followUpRetest = {
  workspaceId: workspace.workspaceId,
  contractVersion: 1,
  retestVersion: 1,
  status: "prepared",
  sourceReportBackRevision: answeredReportBack.revision,
  focusCategories: ["trial_entry", "readout_next_action"],
  facilitatedSessionContext: "assisted_rehearsal",
  preparedAt: "2026-07-15T12:10:00.000Z",
  attempt: 2,
  attemptLimit: 2,
  observationScope: "facilitated_internal_synthetic",
  independentHumanIdentity: "not_proven",
  outsideLabValidation: "not_claimed",
  approval: "not_granted",
  production: "closed",
  phi: "excluded"
} as const;

const completeOnboardingProgress = {
  workspaceId: workspace.workspaceId,
  completedStepIds: [
    "review-demo-workflow",
    "inspect-packet-readiness",
    "review-closed-actions",
    "identify-next-safe-action"
  ],
  revision: 4
} as const;

const completeReviewProgress = caseSummaries.map((summary) => ({
  workspaceId: workspace.workspaceId,
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  completedCheckpointIds: ["intake", "evidence", "missing", "route", "review"] as const,
  revision: 5
}));

const completeHandoffRehearsals = caseSummaries.map((summary) => ({
  workspaceId: workspace.workspaceId,
  summaryId: summary.summaryId,
  displayOrder: summary.displayOrder,
  labDirectoryEntryId: labRoute.labDirectoryEntryId,
  state: "rehearsal_recorded" as const,
  followUpRequired: false,
  revision: 2
}));

const readySnapshot = {
  workspace,
  participantStatus: "joined",
  onboardingProgress: completeOnboardingProgress,
  caseSummaries,
  labRoute,
  summaryBindings,
  reviewProgress: completeReviewProgress,
  handoffRehearsals: completeHandoffRehearsals,
  reportBackState: "ready",
  reportBack,
  evaluationReceipt: null
} as const;

const lockedSnapshot = {
  workspace,
  participantStatus: "claim_pending",
  onboardingProgress,
  caseSummaries,
  labRoute,
  summaryBindings,
  reviewProgress,
  handoffRehearsals,
  reportBackState: "locked",
  reportBack: null,
  evaluationReceipt: null
} as const;

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body))
  };
}

function makeClient() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "synthetic-owner", role: "admin", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

describe("ApiClient synthetic trial workspace lifecycle", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gets an enabled workspace and minimizes the response", async () => {
    fetchMock.mockResolvedValue(response(200, { workspace: { ...workspace, actorId: "hidden" } }));

    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: true,
      workspace
    });
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({ credentials: "omit" }));
  });

  it("distinguishes a disabled 404 from an enabled empty workspace", async () => {
    fetchMock.mockResolvedValueOnce(response(404, { error: "not found" }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: false,
      workspace: null
    });

    fetchMock.mockResolvedValueOnce(response(200, { workspace: null }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: true,
      workspace: null
    });
  });

  it("gets one exact atomic synthetic trial snapshot with a read-only request", async () => {
    fetchMock.mockResolvedValue(response(200, readySnapshot));

    await expect(
      makeClient().getCaseProofSyntheticTrialWorkspaceSnapshot!()
    ).resolves.toEqual({ available: true, snapshot: readySnapshot });
    expect(fetchMock).toHaveBeenCalledWith(
      snapshotPath,
      expect.objectContaining({ credentials: "omit" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.method).toBeUndefined();
    expect(request.body).toBeUndefined();
  });

  it("preserves a coherent locked snapshot and returns unavailable/null for a 404", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, lockedSnapshot))
      .mockResolvedValueOnce(response(404, { error: "not_found" }));

    await expect(
      makeClient().getCaseProofSyntheticTrialWorkspaceSnapshot!()
    ).resolves.toEqual({ available: true, snapshot: lockedSnapshot });
    await expect(
      makeClient().getCaseProofSyntheticTrialWorkspaceSnapshot!()
    ).resolves.toEqual({ available: false, snapshot: null });
  });

  it.each([
    ["expanded envelope", { ...readySnapshot, actorId: "hidden" }],
    ["expanded workspace", { ...readySnapshot, workspace: { ...workspace, actorId: "hidden" } }],
    [
      "cross-workspace onboarding",
      {
        ...readySnapshot,
        onboardingProgress: {
          ...completeOnboardingProgress,
          workspaceId: "22222222-2222-4222-8222-222222222222"
        }
      }
    ],
    [
      "non-canonical onboarding order",
      {
        ...readySnapshot,
        onboardingProgress: {
          ...completeOnboardingProgress,
          completedStepIds: [
            "inspect-packet-readiness",
            "review-demo-workflow",
            "review-closed-actions",
            "identify-next-safe-action"
          ]
        }
      }
    ],
    [
      "reordered summaries",
      {
        ...readySnapshot,
        caseSummaries: [caseSummaries[1], caseSummaries[0], caseSummaries[2]]
      }
    ],
    [
      "duplicate binding",
      {
        ...readySnapshot,
        summaryBindings: [summaryBindings[0], summaryBindings[0], summaryBindings[2]]
      }
    ],
    [
      "binding-to-summary drift",
      {
        ...readySnapshot,
        summaryBindings: summaryBindings.map((binding, index) =>
          index === 1 ? { ...binding, summaryId: caseSummaries[0].summaryId } : binding
        )
      }
    ],
    [
      "cross-workspace review progress",
      {
        ...readySnapshot,
        reviewProgress: completeReviewProgress.map((entry, index) =>
          index === 1
            ? { ...entry, workspaceId: "22222222-2222-4222-8222-222222222222" }
            : entry
        )
      }
    ],
    [
      "non-canonical checkpoint order",
      {
        ...readySnapshot,
        reviewProgress: completeReviewProgress.map((entry, index) =>
          index === 0
            ? { ...entry, completedCheckpointIds: ["evidence", "intake", "missing", "route", "review"] }
            : entry
        )
      }
    ],
    [
      "reordered rehearsals",
      {
        ...readySnapshot,
        handoffRehearsals: [
          completeHandoffRehearsals[1],
          completeHandoffRehearsals[0],
          completeHandoffRehearsals[2]
        ]
      }
    ],
    [
      "cross-lab rehearsal",
      {
        ...readySnapshot,
        handoffRehearsals: completeHandoffRehearsals.map((entry, index) =>
          index === 2
            ? { ...entry, labDirectoryEntryId: "44444444-4444-4444-8444-444444444444" }
            : entry
        )
      }
    ],
    [
      "contradictory untouched rehearsal",
      {
        ...lockedSnapshot,
        handoffRehearsals: handoffRehearsals.map((entry, index) =>
          index === 1 ? { ...entry, followUpRequired: true } : entry
        )
      }
    ],
    ["ready without report-back", { ...readySnapshot, reportBack: null }],
    ["locked with report-back", { ...lockedSnapshot, reportBack }],
    [
      "ready before prerequisites",
      { ...lockedSnapshot, reportBackState: "ready", reportBack }
    ],
    [
      "locked after prerequisites",
      { ...readySnapshot, reportBackState: "locked", reportBack: null }
    ],
    [
      "cross-workspace report-back",
      {
        ...readySnapshot,
        reportBack: {
          ...reportBack,
          workspaceId: "22222222-2222-4222-8222-222222222222"
        }
      }
    ],
    [
      "expanded report-back",
      { ...readySnapshot, reportBack: { ...reportBack, notes: "hidden" } }
    ],
    [
      "contradictory initial report-back",
      { ...readySnapshot, reportBack: { ...reportBack, revision: 0 } }
    ],
    [
      "unjoined operator",
      {
        ...lockedSnapshot,
        workspace: { ...workspace, membershipRole: "operator" },
        participantStatus: "claim_pending"
      }
    ]
  ])("rejects %s in an atomic snapshot", async (_label, malformedSnapshot) => {
    fetchMock.mockResolvedValue(response(200, malformedSnapshot));

    await expect(
      makeClient().getCaseProofSyntheticTrialWorkspaceSnapshot!()
    ).rejects.toThrow("Malformed synthetic trial workspace snapshot response");
  });

  it("gets the exact synthetic invite preview contract and returns unavailable for a 404", async () => {
    fetchMock.mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, preview: invitePreview }));
    await expect(makeClient().getCaseProofSyntheticTrialInvitePreview!()).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      preview: invitePreview
    });
    expect(fetchMock).toHaveBeenLastCalledWith(invitePreviewPath, expect.objectContaining({ credentials: "omit" }));

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialInvitePreview!()).resolves.toEqual({
      available: false,
      workspaceId: null,
      preview: null
    });
  });

  it("gets, creates, atomically replaces, and revokes the owner invitation with exact request guards", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { invitation }))
      .mockResolvedValueOnce(response(201, { invitation, claimCode }))
      .mockResolvedValueOnce(response(200, { invitation: replacementInvitation, claimCode }))
      .mockResolvedValueOnce(response(204, undefined));

    await expect(makeClient().getCaseProofSyntheticTrialInvitation!()).resolves.toEqual({
      available: true,
      invitation
    });
    let request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(fetchMock).toHaveBeenLastCalledWith(invitationPath, expect.objectContaining({ credentials: "omit" }));
    expect(request.body).toBeUndefined();

    await expect(
      makeClient().createCaseProofSyntheticTrialInvitation!(workspace.workspaceId)
    ).resolves.toEqual({ invitation, claimCode });
    expect(fetchMock).toHaveBeenLastCalledWith(invitationPath, expect.objectContaining({ method: "POST" }));
    request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe(`"${workspace.workspaceId}"`);

    await expect(
      makeClient().replaceCaseProofSyntheticTrialInvitation!(invitation.invitationId)
    ).resolves.toEqual({ invitation: replacementInvitation, claimCode });
    expect(fetchMock).toHaveBeenLastCalledWith(invitationPath, expect.objectContaining({ method: "PUT" }));
    request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe(`"${invitation.invitationId}"`);

    await expect(makeClient().revokeCaseProofSyntheticTrialInvitation!(invitation.invitationId)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenLastCalledWith(invitationPath, expect.objectContaining({ method: "DELETE" }));
    request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe(`"${invitation.invitationId}"`);
  });

  it("fails closed for malformed atomic invitation replacement responses", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { invitation, claimCode }))
      .mockResolvedValueOnce(
        response(200, { invitation: replacementInvitation, claimCode: "CPTRIAL-invalid" })
      )
      .mockResolvedValueOnce(
        response(200, { invitation: { ...replacementInvitation, status: "accepted" }, claimCode })
      )
      .mockResolvedValueOnce(
        response(200, { invitation: replacementInvitation, claimCode, extra: true })
      );

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        makeClient().replaceCaseProofSyntheticTrialInvitation!(invitation.invitationId)
      ).rejects.toThrow("Malformed synthetic trial invitation response");
    }
  });

  it("accepts an exact claim-code envelope into an operator workspace", async () => {
    fetchMock.mockResolvedValue(response(200, { workspace: participantWorkspace }));

    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!(claimCode)).resolves.toEqual({
      available: true,
      workspace: participantWorkspace
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      acceptInvitationPath,
      expect.objectContaining({ method: "POST", credentials: "omit" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBe(JSON.stringify({ claimCode }));
    expect((request.headers as Headers).get("Content-Type")).toBe("application/json");
  });

  it("returns unavailable for absent invitation and claim-code acceptance endpoints", async () => {
    fetchMock
      .mockResolvedValueOnce(response(404, { error: "not_found" }))
      .mockResolvedValueOnce(response(404, { error: "not_found" }));

    await expect(makeClient().getCaseProofSyntheticTrialInvitation!()).resolves.toEqual({
      available: false,
      invitation: null
    });
    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!(claimCode)).resolves.toEqual({
      available: false,
      workspace: null
    });
  });

  it("fails closed for malformed invitation, claim-code, and participant workspace responses", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { invitation: { ...invitation, acceptedAt: "invalid" } }))
      .mockResolvedValueOnce(response(200, { invitation, extra: true }))
      .mockResolvedValueOnce(response(201, { invitation, claimCode: "CPTRIAL-invalid" }))
      .mockResolvedValueOnce(response(201, {
        invitation: { ...invitation, workspaceId: "22222222-2222-4222-8222-222222222222" },
        claimCode
      }))
      .mockResolvedValueOnce(response(200, { workspace: workspace }))
      .mockResolvedValueOnce(response(200, { workspace: { ...participantWorkspace, synthetic: false } }))
      .mockResolvedValueOnce(response(200, { workspace: participantWorkspace, extra: true }));

    await expect(makeClient().getCaseProofSyntheticTrialInvitation!()).rejects.toThrow(
      "Malformed synthetic trial invitation response"
    );
    await expect(makeClient().getCaseProofSyntheticTrialInvitation!()).rejects.toThrow(
      "Malformed synthetic trial invitation response"
    );
    await expect(
      makeClient().createCaseProofSyntheticTrialInvitation!(workspace.workspaceId)
    ).rejects.toThrow("Malformed synthetic trial invitation response");
    await expect(
      makeClient().createCaseProofSyntheticTrialInvitation!(workspace.workspaceId)
    ).rejects.toThrow("Malformed synthetic trial invitation response");
    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!(claimCode)).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );
    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!(claimCode)).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );
    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!(claimCode)).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );
  });

  it("rejects malformed invitation ids and claim codes before making a request", async () => {
    await expect(
      makeClient().createCaseProofSyntheticTrialInvitation!("not-a-workspace")
    ).rejects.toThrow("Invalid synthetic trial workspace id");
    await expect(
      makeClient().revokeCaseProofSyntheticTrialInvitation!("not-an-invitation")
    ).rejects.toThrow("Invalid synthetic trial invitation id");
    await expect(
      makeClient().replaceCaseProofSyntheticTrialInvitation!("not-an-invitation")
    ).rejects.toThrow("Invalid synthetic trial invitation id");
    await expect(makeClient().acceptCaseProofSyntheticTrialInvitation!("cptrial-aaaaaaaaaaaaaaaaaaaaaaaa")).rejects.toThrow(
      "Invalid synthetic trial claim code"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed for missing, null, malformed, or extra invite preview fields", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, preview: null }))
      .mockResolvedValueOnce(response(200, { preview: invitePreview }))
      .mockResolvedValueOnce(response(200, { workspaceId: "unsafe", preview: invitePreview }))
      .mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, preview: { ...invitePreview, delivery: "enabled" } }))
      .mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, preview: { ...invitePreview, extra: true } }))
      .mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, preview: invitePreview, extra: true }));

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await expect(makeClient().getCaseProofSyntheticTrialInvitePreview!()).rejects.toThrow(
        "Malformed synthetic trial invite preview response"
      );
    }
  });

  it("creates a valid workspace and rejects malformed responses", async () => {
    fetchMock.mockResolvedValueOnce(response(201, {
      workspace: { ...workspace, actorId: "hidden" },
      created: true
    }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      workspace,
      created: true
    });
    expect(fetchMock).toHaveBeenLastCalledWith(path, expect.objectContaining({ method: "POST" }));
    expect(fetchMock.mock.lastCall?.[1]).not.toHaveProperty("body");

    fetchMock.mockResolvedValueOnce(response(200, { workspace, created: false }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      workspace,
      created: false
    });

    fetchMock.mockResolvedValueOnce(response(200, {
      workspace: { ...workspace, synthetic: false },
      created: false
    }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );

    fetchMock.mockResolvedValueOnce(response(200, { workspace }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );
  });

  it("resets with a quoted If-Match value and no body", async () => {
    fetchMock.mockResolvedValue(response(204, undefined));

    await expect(makeClient().resetCaseProofSyntheticTrialWorkspace(workspace.workspaceId)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({ method: "DELETE" }));
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe('"11111111-1111-4111-8111-111111111111"');
  });

  it("gets exact minimized synthetic case summaries and returns unavailable for 404", async () => {
    fetchMock.mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, summaries: caseSummaries }));
    await expect(makeClient().getCaseProofSyntheticTrialCaseSummaries!()).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      summaries: caseSummaries
    });
    expect(fetchMock).toHaveBeenLastCalledWith(caseSummariesPath, expect.objectContaining({ credentials: "omit" }));

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialCaseSummaries!()).resolves.toEqual({
      available: false,
      workspaceId: null,
      summaries: []
    });
  });

  it("rejects malformed or expanded synthetic case-summary responses", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { workspaceId: workspace.workspaceId, summaries: caseSummaries.slice(0, 2) }))
      .mockResolvedValueOnce(response(200, {
        workspaceId: workspace.workspaceId,
        summaries: caseSummaries.map((summary, index) => index === 0 ? { ...summary, patientIdentifier: "hidden" } : summary)
      }))
      .mockResolvedValueOnce(response(200, {
        workspaceId: workspace.workspaceId,
        summaries: [caseSummaries[1], caseSummaries[0], caseSummaries[2]]
      }))
      .mockResolvedValueOnce(response(200, {
        workspaceId: workspace.workspaceId,
        summaries: caseSummaries.map((summary, index) =>
          index === 1 ? { ...summary, workflowStatus: "completed" } : summary
        )
      }));

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(makeClient().getCaseProofSyntheticTrialCaseSummaries!()).rejects.toThrow(
        "Malformed synthetic trial case summary response"
      );
    }
  });

  it("rejects an invalid reset id before making a request", async () => {
    await expect(makeClient().resetCaseProofSyntheticTrialWorkspace("not-a-uuid")).rejects.toThrow(
      "Invalid synthetic trial workspace id"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gets onboarding progress, returns unavailable for a 404, and minimizes the response", async () => {
    fetchMock.mockResolvedValueOnce(response(200, {
      progress: { ...onboardingProgress, completedStepIds: [...onboardingProgress.completedStepIds].reverse(), actorId: "hidden" }
    }));
    await expect(makeClient().getCaseProofSyntheticTrialOnboardingProgress!()).resolves.toEqual({
      available: true,
      progress: onboardingProgress
    });
    expect(fetchMock).toHaveBeenLastCalledWith(onboardingProgressPath, expect.objectContaining({ credentials: "omit" }));

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialOnboardingProgress!()).resolves.toEqual({
      available: false,
      progress: null
    });
  });

  it("saves canonical onboarding progress with the expected revision", async () => {
    fetchMock.mockResolvedValue(response(200, { progress: { ...onboardingProgress, revision: 4 } }));

    await expect(
      makeClient().saveCaseProofSyntheticTrialOnboardingProgress!(
        ["identify-next-safe-action", "review-demo-workflow"],
        onboardingProgress
      )
    ).resolves.toEqual({ ...onboardingProgress, revision: 4 });

    expect(fetchMock).toHaveBeenCalledWith(onboardingProgressPath, expect.objectContaining({ method: "PUT" }));
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBe(JSON.stringify({ completedStepIds: onboardingProgress.completedStepIds }));
    expect((request.headers as Headers).get("If-Match")).toBe('"11111111-1111-4111-8111-111111111111:3"');
  });

  it("rejects a saved onboarding response for a different workspace or non-advancing revision", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, {
        progress: { ...onboardingProgress, workspaceId: "22222222-2222-4222-8222-222222222222", revision: 4 }
      }))
      .mockResolvedValueOnce(response(200, { progress: onboardingProgress }));

    await expect(
      makeClient().saveCaseProofSyntheticTrialOnboardingProgress!(
        onboardingProgress.completedStepIds,
        onboardingProgress
      )
    ).rejects.toThrow("Malformed synthetic trial onboarding progress response");
    await expect(
      makeClient().saveCaseProofSyntheticTrialOnboardingProgress!(
        onboardingProgress.completedStepIds,
        onboardingProgress
      )
    ).rejects.toThrow("Malformed synthetic trial onboarding progress response");
  });

  it("rejects malformed onboarding progress responses", async () => {
    fetchMock.mockResolvedValue(response(200, {
      progress: { ...onboardingProgress, completedStepIds: ["review-demo-workflow", "unknown-step"] }
    }));

    await expect(makeClient().getCaseProofSyntheticTrialOnboardingProgress!()).rejects.toThrow(
      "Malformed synthetic trial onboarding progress response"
    );
  });

  it("gets minimized report-back choices and returns unavailable for a 404", async () => {
    fetchMock.mockResolvedValueOnce(response(200, { reportBack: { ...reportBack, actorId: "hidden" } }));
    await expect(makeClient().getCaseProofSyntheticTrialReportBack!()).resolves.toEqual({
      available: true,
      reportBack
    });
    expect(fetchMock).toHaveBeenLastCalledWith(reportBackPath, expect.objectContaining({ credentials: "omit" }));

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialReportBack!()).resolves.toEqual({
      available: false,
      reportBack: null
    });
  });

  it("gets the strict owner-visible participant report-back and preserves response pending", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, participantReportBack))
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          participantStatus: "joined",
          stage: "joined",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        })
      )
      .mockResolvedValueOnce(response(404, { error: "not_found" }));

    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).resolves.toEqual({ available: true, participantReportBack });
    expect(fetchMock).toHaveBeenLastCalledWith(
      participantReportBackPath,
      expect.objectContaining({ credentials: "omit" })
    );

    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).resolves.toEqual({
      available: true,
      participantReportBack: {
        workspaceId: workspace.workspaceId,
        participantStatus: "joined",
        stage: "joined",
        reportBack: null,
        evaluationReceipt: null,
        observation: null
      }
    });

    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).resolves.toEqual({ available: false, participantReportBack: null });
  });

  it("rejects expanded, contradictory, or cross-workspace participant report-back", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { ...participantReportBack, participantId: "hidden" }))
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          participantStatus: "claim_pending"
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          reportBack: {
            ...reportBack,
            workspaceId: "22222222-2222-4222-8222-222222222222"
          }
        })
      );

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(
        makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
      ).rejects.toThrow("Malformed synthetic trial participant report-back response");
    }
  });

  it("saves exact fixed report-back choices with the expected revision ETag", async () => {
    const choices = {
      workflowClarity: "needs_follow_up",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "unanswered",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    } as const;
    fetchMock.mockResolvedValue(response(200, { reportBack: { ...reportBack, ...choices, revision: 3 } }));

    await expect(makeClient().saveCaseProofSyntheticTrialReportBack!(choices, reportBack)).resolves.toEqual({
      ...reportBack,
      ...choices,
      revision: 3
    });
    expect(fetchMock).toHaveBeenCalledWith(reportBackPath, expect.objectContaining({ method: "PUT" }));
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBe(JSON.stringify(choices));
    expect((request.headers as Headers).get("If-Match")).toBe('"11111111-1111-4111-8111-111111111111:2"');
  });

  it("rejects malformed report-back records and invalid fixed-choice saves", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { reportBack: { ...reportBack, routeOwnerClarity: undefined } }))
      .mockResolvedValueOnce(response(200, { reportBack: { ...reportBack, routeOwnerClarity: "approved" } }));

    await expect(makeClient().getCaseProofSyntheticTrialReportBack!()).rejects.toThrow(
      "Malformed synthetic trial report-back response"
    );
    await expect(makeClient().getCaseProofSyntheticTrialReportBack!()).rejects.toThrow(
      "Malformed synthetic trial report-back response"
    );
    await expect(
      makeClient().saveCaseProofSyntheticTrialReportBack!(
        { ...reportBack, workspaceId: "unsafe", revision: 0 } as never,
        reportBack
      )
    ).rejects.toThrow("Invalid synthetic trial report-back request");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("records and strictly parses a bounded synthetic evaluation receipt", async () => {
    fetchMock.mockResolvedValueOnce(response(200, { evaluationReceipt }));

    await expect(
      makeClient().saveCaseProofSyntheticTrialEvaluationReceipt!(answeredReportBack)
    ).resolves.toEqual(evaluationReceipt);
    expect(fetchMock).toHaveBeenCalledWith(
      evaluationReceiptPath,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect((request.headers as Headers).get("If-Match")).toBe(
      '"11111111-1111-4111-8111-111111111111:2"'
    );

    fetchMock
      .mockResolvedValueOnce(
        response(200, { evaluationReceipt: { ...evaluationReceipt, actorId: "hidden" } })
      )
      .mockResolvedValueOnce(
        response(200, { evaluationReceipt: { ...evaluationReceipt, approval: "granted" } })
      );
    await expect(
      makeClient().saveCaseProofSyntheticTrialEvaluationReceipt!(answeredReportBack)
    ).rejects.toThrow("Malformed synthetic trial evaluation receipt response");
    await expect(
      makeClient().saveCaseProofSyntheticTrialEvaluationReceipt!(answeredReportBack)
    ).rejects.toThrow("Malformed synthetic trial evaluation receipt response");
    await expect(
      makeClient().saveCaseProofSyntheticTrialEvaluationReceipt!(reportBack)
    ).rejects.toThrow("Invalid synthetic trial evaluation receipt request");
  });

  it("records and strictly parses a fixed owner observation", async () => {
    fetchMock.mockResolvedValueOnce(response(201, { observation }));

    await expect(
      makeClient().saveCaseProofSyntheticTrialObservation!(
        ["readout_next_action", "trial_entry"],
        "assisted_rehearsal",
        answeredReportBack
      )
    ).resolves.toEqual(observation);
    expect(fetchMock).toHaveBeenCalledWith(
      observationPath,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect((request.headers as Headers).get("If-Match")).toBe(
      '"11111111-1111-4111-8111-111111111111:2"'
    );
    expect(JSON.parse(String(request.body))).toEqual({
      frictionCategories: ["trial_entry", "readout_next_action"],
      facilitatedSessionContext: "assisted_rehearsal",
      sessionConditions: observation.sessionConditions
    });
  });

  it("rejects expanded or contradictory owner observations", async () => {
    for (const extra of [
      { participantId: "hidden" },
      { actorId: "hidden" },
      { claimCode: "hidden" },
      { note: "hidden" },
      { url: "https://example.invalid" },
      { screenshot: "hidden" }
    ]) {
      fetchMock.mockResolvedValueOnce(response(200, { observation: { ...observation, ...extra } }));
    }
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          observation: {
            ...observation,
            workspaceId: "22222222-2222-4222-8222-222222222222"
          }
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          observation: { ...observation, sourceReportBackRevision: 3 }
        })
      );

    for (let attempt = 0; attempt < 8; attempt += 1) {
      await expect(
        makeClient().saveCaseProofSyntheticTrialObservation!(
          ["trial_entry", "readout_next_action"],
          "assisted_rehearsal",
          answeredReportBack
        )
      ).rejects.toThrow("Malformed synthetic trial observation response");
    }

    await expect(
      makeClient().saveCaseProofSyntheticTrialObservation!(
        ["trial_entry", "trial_entry"] as never,
        "assisted_rehearsal",
        answeredReportBack
      )
    ).rejects.toThrow("Invalid synthetic trial observation request");
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it("parses an observation only with a matching participant readout", async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          stage: "readout",
          reportBack: answeredReportBack,
          evaluationReceipt,
          observation
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          stage: "readout",
          reportBack: answeredReportBack,
          evaluationReceipt,
          observation: { ...observation, sourceReportBackRevision: 3 }
        })
      );

    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).resolves.toMatchObject({
      available: true,
      participantReportBack: { stage: "readout", observation }
    });
    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).rejects.toThrow("Malformed synthetic trial participant report-back response");
  });

  it("preserves an explicit not-recorded context only for legacy observations", async () => {
    const legacyObservation = {
      ...observation,
      observationVersion: 1,
      facilitatedSessionContext: "not_recorded"
    };
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          stage: "readout",
          reportBack: answeredReportBack,
          evaluationReceipt,
          observation: legacyObservation
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          ...participantReportBack,
          stage: "readout",
          reportBack: answeredReportBack,
          evaluationReceipt,
          observation: {
            ...legacyObservation,
            facilitatedSessionContext: "assisted_rehearsal"
          }
        })
      );

    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).resolves.toMatchObject({
      available: true,
      participantReportBack: { observation: legacyObservation }
    });
    await expect(
      makeClient().getCaseProofSyntheticTrialParticipantReportBack!()
    ).rejects.toThrow("Malformed synthetic trial observation response");
  });

  it("gets and prepares one strict bodyless follow-up retest", async () => {
    fetchMock
      .mockResolvedValueOnce(response(200, { followUpRetest }))
      .mockResolvedValueOnce(response(201, { followUpRetest }));

    await expect(
      makeClient().getCaseProofSyntheticTrialFollowUpRetest!()
    ).resolves.toEqual({ available: true, followUpRetest });
    expect(fetchMock).toHaveBeenNthCalledWith(1, followUpRetestPath, expect.any(Object));

    await expect(
      makeClient().prepareCaseProofSyntheticTrialFollowUpRetest!(answeredReportBack)
    ).resolves.toEqual(followUpRetest);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      followUpRetestPath,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect((request.headers as Headers).get("If-Match")).toBe(
      '"11111111-1111-4111-8111-111111111111:2"'
    );
    expect(request.body).toBeUndefined();

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(
      makeClient().getCaseProofSyntheticTrialFollowUpRetest!()
    ).resolves.toEqual({ available: false, followUpRetest: null });
  });

  it("rejects expanded, contradictory, or cross-workspace follow-up retests", async () => {
    const malformed = [
      { ...followUpRetest, actorId: "hidden" },
      { ...followUpRetest, claimCode: "hidden" },
      { ...followUpRetest, note: "hidden" },
      { ...followUpRetest, focusCategories: [] },
      { ...followUpRetest, focusCategories: ["trial_entry", "trial_entry"] },
      { ...followUpRetest, attempt: 3 },
      { ...followUpRetest, production: "open" }
    ];
    for (const value of malformed) {
      fetchMock.mockResolvedValueOnce(response(200, { followUpRetest: value }));
    }
    for (let attempt = 0; attempt < malformed.length; attempt += 1) {
      await expect(
        makeClient().getCaseProofSyntheticTrialFollowUpRetest!()
      ).rejects.toThrow("Malformed synthetic trial follow-up retest response");
    }

    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          followUpRetest: {
            ...followUpRetest,
            workspaceId: "22222222-2222-4222-8222-222222222222"
          }
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          followUpRetest: { ...followUpRetest, sourceReportBackRevision: 3 }
        })
      );
    await expect(
      makeClient().prepareCaseProofSyntheticTrialFollowUpRetest!(answeredReportBack)
    ).rejects.toThrow("Malformed synthetic trial follow-up retest response");
    await expect(
      makeClient().prepareCaseProofSyntheticTrialFollowUpRetest!(answeredReportBack)
    ).rejects.toThrow("Malformed synthetic trial follow-up retest response");
    await expect(
      makeClient().prepareCaseProofSyntheticTrialFollowUpRetest!({
        workspaceId: workspace.workspaceId,
        workflowClarity: "unanswered",
        packetEvidenceClarity: "unanswered",
        missingInformationClarity: "unanswered",
        routeOwnerClarity: "unanswered",
        trialReadoutClarity: "unanswered",
        revision: 0
      })
    ).rejects.toThrow("Invalid synthetic trial follow-up retest request");
  });

  it("gets exact actor-scoped packet review progress and returns unavailable for 404", async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, {
        workspaceId: workspace.workspaceId,
        progress: reviewProgress.map((entry) => ({
          ...entry,
          completedCheckpointIds: [...entry.completedCheckpointIds].reverse()
        }))
      })
    );
    await expect(makeClient().getCaseProofSyntheticTrialReviewProgress!()).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      progress: reviewProgress
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      reviewProgressPath,
      expect.objectContaining({ credentials: "omit" })
    );

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialReviewProgress!()).resolves.toEqual({
      available: false,
      workspaceId: null,
      progress: []
    });
  });

  it("saves canonical packet checkpoints with an exact workspace, summary, and revision ETag", async () => {
    const expected = reviewProgress[0];
    fetchMock.mockResolvedValue(
      response(200, {
        progress: {
          ...expected,
          completedCheckpointIds: ["intake", "evidence", "missing"],
          revision: 3
        }
      })
    );

    await expect(
      makeClient().saveCaseProofSyntheticTrialReviewProgress!(
        ["missing", "evidence", "intake"],
        expected
      )
    ).resolves.toEqual({
      ...expected,
      completedCheckpointIds: ["intake", "evidence", "missing"],
      revision: 3
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `${reviewProgressPath}/${expected.summaryId}`,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBe(
      JSON.stringify({ completedCheckpointIds: ["intake", "evidence", "missing"] })
    );
    expect((request.headers as Headers).get("If-Match")).toBe(
      `"${workspace.workspaceId}:${expected.summaryId}:2"`
    );
  });

  it("rejects malformed, partial, cross-workspace, and expanded review progress", async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(200, { workspaceId: workspace.workspaceId, progress: reviewProgress.slice(0, 2) })
      )
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          progress: reviewProgress.map((entry, index) =>
            index === 0 ? { ...entry, notes: "not allowed" } : entry
          )
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: "22222222-2222-4222-8222-222222222222",
          progress: reviewProgress
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          progress: [reviewProgress[1], reviewProgress[0], reviewProgress[2]]
        })
      );

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(makeClient().getCaseProofSyntheticTrialReviewProgress!()).rejects.toThrow(
        "Malformed synthetic trial review progress response"
      );
    }

    await expect(
      makeClient().saveCaseProofSyntheticTrialReviewProgress!(
        ["intake", "intake"],
        reviewProgress[0]
      )
    ).rejects.toThrow("Invalid synthetic trial review progress request");
  });

  it("gets an exact participant resolution, preserves null, and returns unavailable for 404", async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          resolution: missingInformationResolution
        })
      )
      .mockResolvedValueOnce(
        response(200, { workspaceId: workspace.workspaceId, resolution: null })
      )
      .mockResolvedValueOnce(response(404, { error: "not_found" }));

    await expect(
      makeClient().getCaseProofSyntheticTrialMissingInformationResolution!()
    ).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      resolution: missingInformationResolution
    });
    await expect(
      makeClient().getCaseProofSyntheticTrialMissingInformationResolution!()
    ).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      resolution: null
    });
    await expect(
      makeClient().getCaseProofSyntheticTrialMissingInformationResolution!()
    ).resolves.toEqual({ available: false, workspaceId: null, resolution: null });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      missingInformationResolutionPath,
      expect.objectContaining({ credentials: "omit" })
    );
  });

  it("records a resolution bodylessly with the exact review ETag", async () => {
    const expected = {
      ...reviewProgress[0],
      completedCheckpointIds: ["intake", "evidence", "missing"] as const,
      revision: 3
    };
    fetchMock.mockResolvedValueOnce(
      response(201, { resolution: missingInformationResolution })
    );

    await expect(
      makeClient().saveCaseProofSyntheticTrialMissingInformationResolution!(expected)
    ).resolves.toEqual(missingInformationResolution);
    expect(fetchMock).toHaveBeenCalledWith(
      `${missingInformationResolutionPath}/${expected.summaryId}`,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe(
      `"${workspace.workspaceId}:${expected.summaryId}:3"`
    );
  });

  it("rejects malformed, expanded, cross-workspace, and premature resolution contracts", async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          resolution: { ...missingInformationResolution, note: "not allowed" }
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          workspaceId: workspace.workspaceId,
          resolution: {
            ...missingInformationResolution,
            workspaceId: "22222222-2222-4222-8222-222222222222"
          }
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          resolution: missingInformationResolution,
          actorId: "hidden"
        })
      );

    await expect(
      makeClient().getCaseProofSyntheticTrialMissingInformationResolution!()
    ).rejects.toThrow("Malformed synthetic trial missing-information resolution response");
    await expect(
      makeClient().getCaseProofSyntheticTrialMissingInformationResolution!()
    ).rejects.toThrow("Malformed synthetic trial missing-information resolution response");

    const expected = {
      ...reviewProgress[0],
      completedCheckpointIds: ["intake", "evidence", "missing"] as const,
      revision: 3
    };
    await expect(
      makeClient().saveCaseProofSyntheticTrialMissingInformationResolution!(expected)
    ).rejects.toThrow("Malformed synthetic trial missing-information resolution response");
    await expect(
      makeClient().saveCaseProofSyntheticTrialMissingInformationResolution!({
        ...expected,
        completedCheckpointIds: ["intake", "evidence"],
        revision: 2
      })
    ).rejects.toThrow("Invalid synthetic trial missing-information resolution request");
    await expect(
      makeClient().saveCaseProofSyntheticTrialMissingInformationResolution!({
        ...expected,
        revision: 0
      })
    ).rejects.toThrow("Invalid synthetic trial missing-information resolution request");
  });

  it("gets exact actor-scoped handoff rehearsals and returns unavailable for 404", async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, { workspaceId: workspace.workspaceId, rehearsals: handoffRehearsals })
    );
    await expect(makeClient().getCaseProofSyntheticTrialHandoffRehearsals!()).resolves.toEqual({
      available: true,
      workspaceId: workspace.workspaceId,
      rehearsals: handoffRehearsals
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      handoffRehearsalsPath,
      expect.objectContaining({ credentials: "omit" })
    );

    fetchMock.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(makeClient().getCaseProofSyntheticTrialHandoffRehearsals!()).resolves.toEqual({
      available: false,
      workspaceId: null,
      rehearsals: []
    });
  });

  it("saves one canonical handoff transition with the exact body and optimistic ETag", async () => {
    const expected = handoffRehearsals[0];
    const saved = {
      ...expected,
      state: "rehearsal_recorded" as const,
      followUpRequired: false,
      revision: 2
    };
    fetchMock.mockResolvedValue(response(200, { rehearsal: saved }));

    await expect(
      makeClient().saveCaseProofSyntheticTrialHandoffRehearsal!(
        "rehearsal_recorded",
        false,
        expected
      )
    ).resolves.toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(
      `${handoffRehearsalsPath}/${expected.summaryId}`,
      expect.objectContaining({ method: "PUT" })
    );
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBe(
      JSON.stringify({ state: "rehearsal_recorded", followUpRequired: false })
    );
    expect((request.headers as Headers).get("If-Match")).toBe(
      `"${workspace.workspaceId}:${expected.summaryId}:1"`
    );
  });

  it.each([
    ["not-started revision drift", { ...handoffRehearsals[1], revision: 1 }],
    ["prepared revision drift", { ...handoffRehearsals[0], revision: 0 }],
    [
      "recorded revision drift",
      { ...handoffRehearsals[2], state: "rehearsal_recorded", revision: 3 }
    ]
  ])("rejects %s in a handoff rehearsal response", async (_label, malformed) => {
    fetchMock.mockResolvedValue(
      response(200, {
        workspaceId: workspace.workspaceId,
        rehearsals: handoffRehearsals.map((entry, index) => (index === malformed.displayOrder - 1 ? malformed : entry))
      })
    );

    await expect(makeClient().getCaseProofSyntheticTrialHandoffRehearsals!()).rejects.toThrow(
      "Malformed synthetic trial handoff rehearsal response"
    );
  });

  it("rejects partial, unordered, duplicate, cross-workspace, and cross-lab handoff projections", async () => {
    const bodies = [
      { workspaceId: workspace.workspaceId, rehearsals: handoffRehearsals.slice(0, 2) },
      {
        workspaceId: workspace.workspaceId,
        rehearsals: [handoffRehearsals[1], handoffRehearsals[0], handoffRehearsals[2]]
      },
      {
        workspaceId: workspace.workspaceId,
        rehearsals: [handoffRehearsals[0], handoffRehearsals[0], handoffRehearsals[2]]
      },
      {
        workspaceId: "22222222-2222-4222-8222-222222222222",
        rehearsals: handoffRehearsals
      },
      {
        workspaceId: workspace.workspaceId,
        rehearsals: handoffRehearsals.map((entry, index) =>
          index === 1
            ? { ...entry, labDirectoryEntryId: "44444444-4444-4444-8444-444444444444" }
            : entry
        )
      }
    ];
    fetchMock.mockImplementation(() => Promise.resolve(response(200, bodies.shift())));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(makeClient().getCaseProofSyntheticTrialHandoffRehearsals!()).rejects.toThrow(
        "Malformed synthetic trial handoff rehearsal response"
      );
    }
  });

  it("rejects skipped transitions and non-canonical successful save revisions", async () => {
    const expected = handoffRehearsals[1];
    await expect(
      makeClient().saveCaseProofSyntheticTrialHandoffRehearsal!(
        "rehearsal_recorded",
        false,
        expected
      )
    ).rejects.toThrow("Invalid synthetic trial handoff rehearsal request");
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      response(200, {
        rehearsal: {
          ...expected,
          state: "rehearsal_prepared",
          revision: 2
        }
      })
    );
    await expect(
      makeClient().saveCaseProofSyntheticTrialHandoffRehearsal!(
        "rehearsal_prepared",
        false,
        expected
      )
    ).rejects.toThrow("Malformed synthetic trial handoff rehearsal response");
  });

  it("propagates non-404 failures", async () => {
    fetchMock.mockResolvedValue(response(503, { error: "unavailable" }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).rejects.toEqual(
      expect.objectContaining({ status: 503 })
    );
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).rejects.toBeInstanceOf(ApiError);
  });
});
