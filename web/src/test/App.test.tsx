import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError, createApiClient, type ApiClient } from "../api/client";
import { CDL_TURNAROUND_SETTINGS_STORAGE_KEY } from "../domain/cdlTurnaroundPolicy";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofPacketReadiness,
  CaseProofRuntimePosture,
  CaseProofSyntheticTrialLabRoute,
  CDLCaseSyncEnvelope,
  DoctorContactEnvelope,
  IPhoneDashboardSnapshot,
  OperationalAssetEnvelope,
  PatientEnvelope,
  PendingReviewProjection,
  Session,
  TaskItemEnvelope
} from "../types";

const operatorSession: Session = {
  userId: "synthetic-operator",
  role: "operator",
  authMode: "dev",
  backendVerified: true
};

const adminSession: Session = {
  userId: "synthetic-admin",
  role: "admin",
  authMode: "dev",
  backendVerified: true
};

const viewerSession: Session = {
  userId: "synthetic-viewer",
  role: "viewer",
  authMode: "dev",
  backendVerified: true
};

const localCaseProofRuntimePosture: CaseProofRuntimePosture = {
  contractVersion: 1,
  environment: "local_development",
  dataBoundary: "local_configuration",
  auth: { mode: "dev", mfa: "not_applicable" },
  gates: {
    accountsEnabled: true,
    labDirectoryEnabled: true,
    externalExchangeEnabled: false,
    syntheticTrialWorkspaceEnabled: true,
    syntheticCaseSummariesEnabled: true,
    syntheticTrialReviewProgressEnabled: true,
    syntheticTrialHandoffRehearsalEnabled: true,
    packetReadinessEnabled: false,
    productionEnabled: false
  },
  actions: {
    workspaceResetAvailable: false,
    sendingAvailable: false,
    uploadsAvailable: false,
    aiAvailable: false
  }
};

const testCaseProofRuntimePosture: CaseProofRuntimePosture = {
  ...localCaseProofRuntimePosture,
  environment: "test",
  dataBoundary: "local_configuration",
  auth: { mode: "token", mfa: "not_configured" }
};

const syntheticStagingCaseProofRuntimePosture: CaseProofRuntimePosture = {
  ...localCaseProofRuntimePosture,
  environment: "synthetic_staging",
  dataBoundary: "synthetic_only",
  auth: { mode: "oidc", mfa: "verified" },
  actions: { ...localCaseProofRuntimePosture.actions, workspaceResetAvailable: true }
};

const productionClosedCaseProofRuntimePosture: CaseProofRuntimePosture = {
  ...localCaseProofRuntimePosture,
  environment: "production_closed",
  dataBoundary: "production_closed",
  auth: { mode: "oidc", mfa: "not_configured" },
  gates: {
    ...localCaseProofRuntimePosture.gates,
    accountsEnabled: false,
    labDirectoryEnabled: false,
    syntheticTrialWorkspaceEnabled: false,
    syntheticCaseSummariesEnabled: false,
    syntheticTrialReviewProgressEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: false
  }
};

const packetReadinessEnabledPosture: CaseProofRuntimePosture = {
  ...localCaseProofRuntimePosture,
  gates: {
    ...localCaseProofRuntimePosture.gates,
    packetReadinessEnabled: true
  }
};

const syntheticTrialLabRoute: CaseProofSyntheticTrialLabRoute = {
  workspaceId: "00000000-0000-4000-8000-00000000de00",
  labRoute: {
    labDirectoryEntryId: "00000000-0000-4000-8000-00000000ab01",
    displayName: "Synthetic Review Lab",
    routeMode: "manual_review",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    synthetic: true
  },
  summaryBindings: [1, 2, 3].map((displayOrder) => ({
    summaryId: `00000000-0000-4000-8000-${String(displayOrder).padStart(12, "0")}`,
    displayOrder,
    labDirectoryEntryId: "00000000-0000-4000-8000-00000000ab01"
  }))
};

const caseProofPreviewBoundaryApiMethods = [
  "listCaseProofAccountScopes",
  "listCaseProofLabDirectoryEntries",
  "getCaseProofSyntheticTrialLabRoute",
  "listCases",
  "getCase",
  "createCase",
  "updateCase",
  "deleteCase",
  "syncSince",
  "auditForCase",
  "listSyncConflictAudit",
  "listDoctorContacts",
  "listPendingReviews",
  "listPatients",
  "createPatient",
  "updatePatient",
  "deletePatient",
  "listTaskItems",
  "createTaskItem",
  "updateTaskItem",
  "deleteTaskItem",
  "listOperationalAssets",
  "exportBackendData",
  "extractCaseFields",
  "aiExtractAvailable"
] as const satisfies readonly (keyof ApiClient)[];

const cases: CDLCaseSyncEnvelope[] = [
  {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000101",
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider Alpha",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "urgent",
      labName: "CDL",
      doctorCaseId: "SYN-CASE-101",
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Synthetic Crown",
      tooth: "12",
      shade: "A1",
      shipDate: "2026-05-20T18:00:00.000Z",
      estimatedArrivalAtCdl: "2026-05-21T15:00:00.000Z",
      requestedReturnDate: "2026-05-24T20:00:00.000Z",
      nextWalkoverDate: "2026-05-20T18:00:00.000Z",
      sentToCdlAt: "2026-05-20T15:30:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: true
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000101",
      syncVersion: 1,
      createdAt: "2026-05-20T14:05:00.000Z",
      updatedAt: "2026-05-25T12:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  },
  {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000102",
      caseDate: "2026-05-21T14:00:00.000Z",
      direction: "Incoming",
      status: "completed",
      providerName: "Synthetic Provider Beta",
      patientIdentifier: "SYNTHETIC, S0001",
      caseType: "Bridge",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-CASE-102",
      digitalCase: true,
      deliveryMode: "digital",
      product: "Synthetic Bridge",
      tooth: "19",
      shade: "B2",
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-05-29T20:00:00.000Z",
      nextWalkoverDate: null,
      sentToCdlAt: "2026-05-21T15:00:00.000Z",
      receivedFromCdlAt: "2026-05-22T15:00:00.000Z",
      completedAt: "2026-05-22T16:00:00.000Z",
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000102",
      syncVersion: 3,
      createdAt: "2026-05-21T14:05:00.000Z",
      updatedAt: "2026-05-25T13:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 2,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  }
];

const iphoneDashboardSnapshot: IPhoneDashboardSnapshot = {
  source: "iphone_dashboard",
  schemaVersion: 1,
  capturedAt: "2026-06-03T20:30:00.000Z",
  deviceId: "iphone-test-device",
  updatedAt: "2026-06-03T20:31:00.000Z",
  updatedByActorId: "synthetic-operator",
  counts: {
    patients: 453,
    openTasks: 0,
    dueTodayTasks: 0,
    casesOpen: 67,
    overdueCases: 9,
    reviewQueue: 0,
    inHouseLab: 1,
    overdueLab: 0,
    reports: 9,
    equipmentDue: 0,
    equipmentDueSoon: 0,
    assetDataMissing: 7
  }
};

const iphoneDashboardSnapshotV2: IPhoneDashboardSnapshot = {
  ...iphoneDashboardSnapshot,
  schemaVersion: 2,
  capturedAt: "2026-07-13T15:30:00.000Z",
  counts: {
    ...iphoneDashboardSnapshot.counts,
    casesOpen: 2,
    overdueCases: 2,
    reports: 2
  },
  overdue: {
    policyVersion: "ios_cdl_turnaround_v1",
    timeZone: "America/Chicago",
    caseStableIds: [
      "00000000-0000-0000-0000-000000000103",
      "00000000-0000-0000-0000-000000000199"
    ]
  }
};

function makeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    health: vi.fn().mockResolvedValue({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-05-26T00:00:00.000Z" }),
    me: vi.fn().mockResolvedValue({ id: "synthetic-operator", role: "operator", authMode: "dev" }),
    listCases: vi.fn().mockResolvedValue(cases),
    getCase: vi.fn().mockImplementation((id: string) => Promise.resolve(cases.find((item) => item.record.id === id) ?? cases[0])),
    createCase: vi.fn().mockImplementation((payload: CDLCaseSyncEnvelope) => Promise.resolve(payload)),
    updateCase: vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: 2 } })),
    deleteCase: vi.fn().mockResolvedValue(cases[0]),
    syncSince: vi.fn().mockResolvedValue(cases),
    auditForCase: vi.fn().mockResolvedValue([
      {
        id: "00000000-0000-0000-0000-000000000901",
        actorId: "synthetic-operator",
        role: "operator",
        action: "update",
        recordId: cases[0].record.id,
        sourceClient: "synthetic-web",
        timestamp: "2026-05-26T12:00:00.000Z",
        changedFields: ["status"]
      }
    ]),
    listSyncConflictAudit: vi.fn().mockResolvedValue([]),
    getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
    listDoctorContacts: vi.fn().mockResolvedValue(null),
    listPendingReviews: vi.fn().mockResolvedValue(null),
    listPatients: vi.fn().mockResolvedValue(null),
    createPatient: vi.fn().mockImplementation((payload: PatientEnvelope) => Promise.resolve(payload)),
    updatePatient: vi.fn().mockImplementation((_id: string, payload: PatientEnvelope) => Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: (payload.sync.syncVersion ?? 1) + 1 } })),
    deletePatient: vi.fn().mockImplementation((stableId: string) => Promise.resolve({ contractVersion: 1 as const, recordType: "patient" as const, record: { id: stableId, displayKey: "", last4: "", riskLevel: "low", createdAt: "", updatedAt: "" }, sync: { stableId, syncVersion: 1, createdAt: "", updatedAt: "", deletedAt: new Date().toISOString() } })),
    listTaskItems: vi.fn().mockResolvedValue(null),
    createTaskItem: vi.fn().mockImplementation((payload: TaskItemEnvelope) => Promise.resolve(payload)),
    updateTaskItem: vi.fn().mockImplementation((_id: string, payload: TaskItemEnvelope) => Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: (payload.sync.syncVersion ?? 1) + 1 } })),
    deleteTaskItem: vi.fn().mockImplementation((stableId: string) => Promise.resolve({ contractVersion: 1 as const, recordType: "taskItem" as const, record: { id: stableId, patientId: "", dueDate: "", status: "canceled", createdAt: "", updatedAt: "" }, sync: { stableId, syncVersion: 1, createdAt: "", updatedAt: "", deletedAt: new Date().toISOString() } })),
    listOperationalAssets: vi.fn().mockResolvedValue(null),
    listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
    listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null),
    getCaseProofSyntheticTrialLabRoute: vi.fn().mockResolvedValue(null),
    getCaseProofRuntimePosture: vi.fn().mockResolvedValue(localCaseProofRuntimePosture),
    getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: false, workspace: null }),
    createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
      created: true,
      workspace: {
        workspaceId: "00000000-0000-4000-8000-00000000de00",
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    } as const),
    resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
    getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
      available: false,
      workspaceId: null,
      summaries: []
    }),
    dryRunIphoneBackup: vi.fn().mockResolvedValue({
      source: "iphone_backup",
      sourceType: "metadata_json",
      schemaVersion: 5,
      recordsFound: 1,
      newCases: 1,
      updates: 0,
      unchanged: 0,
      conflicts: 0,
      skipped: 0,
      warnings: ["Attachment/photo references were present and were not imported."],
      committed: false
    }),
    commitIphoneBackup: vi.fn().mockResolvedValue({
      source: "iphone_backup",
      sourceType: "metadata_json",
      schemaVersion: 5,
      recordsFound: 1,
      newCases: 1,
      updates: 0,
      unchanged: 0,
      conflicts: 0,
      skipped: 0,
      warnings: [],
      committed: true
    }),
    createIphoneImportSession: vi.fn().mockResolvedValue({
      id: "00000000-0000-0000-0000-00000000abcd",
      uploadCode: "ABCD-1234",
      expiresAt: "2026-05-28T23:10:00.000Z",
      session: {
        id: "00000000-0000-0000-0000-00000000abcd",
        status: "pending",
        expiresAt: "2026-05-28T23:10:00.000Z",
        usedAt: null,
        createdAt: "2026-05-28T23:00:00.000Z",
        updatedAt: "2026-05-28T23:00:00.000Z",
        dryRunSummary: null,
        commitSummary: null,
        sourceType: null
      }
    }),
    getIphoneImportSession: vi.fn().mockResolvedValue({
      id: "00000000-0000-0000-0000-00000000abcd",
      status: "dry_run_complete",
      expiresAt: "2026-05-28T23:10:00.000Z",
      usedAt: null,
      createdAt: "2026-05-28T23:00:00.000Z",
      updatedAt: "2026-05-28T23:01:00.000Z",
      dryRunSummary: {
        source: "iphone_backup",
        sourceType: "ccmbackup_package",
        schemaVersion: 5,
        recordsFound: 1,
        newCases: 1,
        updates: 0,
        unchanged: 0,
        conflicts: 0,
        skipped: 0,
        warnings: [],
        committed: false
      },
      commitSummary: null,
      sourceType: "ccmbackup_package"
    }),
    cancelIphoneImportSession: vi.fn().mockResolvedValue({
      id: "00000000-0000-0000-0000-00000000abcd",
      status: "cancelled",
      expiresAt: "2026-05-28T23:10:00.000Z",
      usedAt: null,
      createdAt: "2026-05-28T23:00:00.000Z",
      updatedAt: "2026-05-28T23:02:00.000Z",
      dryRunSummary: null,
      commitSummary: null,
      sourceType: null
    }),
    exportBackendData: vi.fn().mockRejectedValue(new ApiError(404, { error: "not_found" })),
    extractCaseFields: vi.fn().mockResolvedValue(null),
    aiExtractAvailable: vi.fn().mockResolvedValue(false),
    ...overrides
  };
}

function withCaseUpdate(item: CDLCaseSyncEnvelope, patch: Partial<CDLCaseSyncEnvelope["record"]>): CDLCaseSyncEnvelope {
  return {
    ...item,
    record: {
      ...item.record,
      ...patch
    },
    sync: {
      ...item.sync,
      syncVersion: item.sync.syncVersion + 1,
      updatedAt: "2026-05-26T14:00:00.000Z"
    }
  };
}

function doctorCaseTransferCases(): CDLCaseSyncEnvelope[] {
  const first = withCaseUpdate(cases[0], {
    providerName: "Dr Departing",
    doctorCaseId: "SYN-TRANSITION-401"
  });
  const second = JSON.parse(JSON.stringify(first)) as CDLCaseSyncEnvelope;
  second.record.id = "00000000-0000-0000-0000-000000000402";
  second.record.patientIdentifier = "SYNTHETIC, S0402";
  second.record.doctorCaseId = "SYN-TRANSITION-402";
  second.record.providerName = "Departing, DDS";
  second.sync.stableId = second.record.id;
  second.sync.syncVersion = 4;
  second.sync.updatedAt = "2026-07-14T15:00:00.000Z";

  const completed = withCaseUpdate(cases[1], {
    providerName: "Doctor Departing, DMD",
    doctorCaseId: "SYN-TRANSITION-HISTORY"
  });
  completed.record.id = "00000000-0000-0000-0000-000000000403";
  completed.record.patientIdentifier = "SYNTHETIC, S0403";
  completed.sync.stableId = completed.record.id;
  return [first, second, completed];
}

function doctorCaseTransferContacts(): DoctorContactEnvelope[] {
  return [
    {
      contractVersion: 1,
      recordType: "doctorContact",
      record: {
        id: "00000000-0000-0000-0001-000000000401",
        doctorDisplayName: "Dr Rodriguez",
        emailTo: "rodriguez.synthetic@example.invalid",
        emailCC: "program.synthetic@example.invalid",
        sendDailyReport: true,
        preferredTimezone: "America/Chicago",
        createdAt: "2026-07-14T14:00:00.000Z",
        updatedAt: "2026-07-14T14:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0001-000000000401",
        syncVersion: 1,
        createdAt: "2026-07-14T14:00:00.000Z",
        updatedAt: "2026-07-14T14:00:00.000Z",
        deletedAt: null
      }
    },
    {
      contractVersion: 1,
      recordType: "doctorContact",
      record: {
        id: "00000000-0000-0000-0001-000000000402",
        doctorDisplayName: "Dr Incoming",
        emailTo: "incoming.synthetic@example.invalid",
        emailCC: "program.synthetic@example.invalid",
        sendDailyReport: true,
        preferredTimezone: "America/Chicago",
        createdAt: "2026-07-14T14:00:00.000Z",
        updatedAt: "2026-07-14T14:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0001-000000000402",
        syncVersion: 1,
        createdAt: "2026-07-14T14:00:00.000Z",
        updatedAt: "2026-07-14T14:00:00.000Z",
        deletedAt: null
      }
    }
  ];
}

function setDocumentVisibility(value: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => value
  });
}

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

function fileWithRelativePath(file: File, relativePath: string): File {
  Object.defineProperty(file, "webkitRelativePath", {
    configurable: true,
    value: relativePath
  });
  return file;
}

function apiCallCountsFor(api: ApiClient): Record<string, number> {
  return Object.fromEntries(
    caseProofPreviewBoundaryApiMethods.map((methodName) => [
      methodName,
      (api[methodName] as unknown as { mock: { calls: unknown[] } }).mock.calls.length
    ])
  );
}

describe("Clinic Case Manager web app", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    setDocumentVisibility("visible");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("renders token-mode staging login", () => {
    render(<App apiClient={makeApi()} initialSession={null} authOptions={{ authMode: "token", devAuthEnabled: true }} />);
    expect(screen.getByText("Local dev access")).toBeInTheDocument();
    expect(screen.getByLabelText("Role")).toBeInTheDocument();
    expect(screen.queryByLabelText("API token")).not.toBeInTheDocument();
  });

  it("renders OIDC sign-in flow without manual token or role fields", () => {
    const oidcHandlers = {
      signIn: vi.fn().mockResolvedValue(undefined),
      completeSignIn: vi.fn(),
      signOut: vi.fn()
    };
    render(
      <App
        apiClient={makeApi()}
        initialSession={null}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
      />
    );
    expect(screen.getByText("Staff sign-in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign in/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("API token")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Role")).not.toBeInTheDocument();
  });

  it("starts OIDC redirect from the sign-in button", async () => {
    const oidcHandlers = {
      signIn: vi.fn().mockResolvedValue(undefined),
      completeSignIn: vi.fn(),
      signOut: vi.fn()
    };
    render(
      <App
        apiClient={makeApi()}
        initialSession={null}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: /Sign in/i }));
    expect(oidcHandlers.signIn).toHaveBeenCalledTimes(1);
  });

  it("shows current and available build evidence in the update banner", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        buildId: "new-build-id",
        buildCommit: "future123",
        buildTimestamp: "2026-07-04T12:00:00.000Z"
      })
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    const banner = await screen.findByRole("status");
    expect(banner).toHaveTextContent(/New web build available/i);
    expect(banner).toHaveTextContent(/Current build .+; available build future123\./i);
    expect(within(banner).getByRole("button", { name: "Update now" })).toBeInTheDocument();
    expect(await screen.findByText("New web updates available")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/version.json", { cache: "no-store" });
  });

  it("uses route-neutral app shell branding outside the Dashboard page title", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    expect(screen.getByText("CDL sync workspace")).toBeInTheDocument();
    expect(screen.queryByText("CDL sync dashboard")).not.toBeInTheDocument();
  });

  it("handles OIDC callback, stores session token in session storage, and uses /v1/me role", async () => {
    window.history.replaceState({}, "", "/auth/callback");
    const api = makeApi({
      me: vi.fn().mockResolvedValue({
        id: "staff-synthetic-operator",
        role: "operator",
        email: "operator.synthetic@example.invalid",
        authMode: "oidc"
      })
    });
    const oidcHandlers = {
      signIn: vi.fn(),
      completeSignIn: vi.fn().mockResolvedValue({
        accessToken: "synthetic-oidc-access-token",
        userId: "staff-synthetic-operator",
        email: "operator.synthetic@example.invalid",
        expiresAt: Math.floor(Date.now() / 1000) + 600
      }),
      signOut: vi.fn()
    };

    render(
      <App
        apiClient={api}
        initialSession={null}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
      />
    );

    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(oidcHandlers.completeSignIn).toHaveBeenCalledTimes(1);
    const stored = sessionStorage.getItem("clinic-case-manager-web-oidc-session");
    expect(stored).toContain("synthetic-oidc-access-token");
    expect(screen.getByText("operator.synthetic@example.invalid")).toBeInTheDocument();
    expect(screen.getByText("operator")).toBeInTheDocument();
    expect(localStorage.getItem("clinic-case-manager-web-oidc-session")).toBeNull();
  });

  it("lets users return to sign in after a failed OIDC callback", async () => {
    window.history.replaceState({}, "", "/auth/callback");
    const oidcHandlers = {
      signIn: vi.fn(),
      completeSignIn: vi.fn().mockRejectedValue(new Error("synthetic callback failure")),
      signOut: vi.fn()
    };

    render(
      <App
        apiClient={makeApi()}
        initialSession={null}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
      />
    );

    expect(await screen.findByText("Sign-in callback could not be verified.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByText("Staff sign-in")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Return to sign in/i }));

    expect(window.location.pathname).toBe("/");
    expect(await screen.findByText("Staff sign-in")).toBeInTheDocument();
    expect(screen.getByText("Sign-in callback could not be verified. Try again.")).toBeInTheDocument();
  });

  it("uses backend-confirmed /v1/me role for OIDC permissions", async () => {
    const api = makeApi({
      me: vi.fn().mockResolvedValue({
        id: "staff-synthetic-viewer",
        role: "viewer",
        email: "viewer.synthetic@example.invalid",
        authMode: "oidc"
      })
    });
    render(
      <App
        apiClient={api}
        initialSession={{
          userId: "client-claimed-admin",
          role: "admin",
          authMode: "oidc",
          accessToken: "synthetic-oidc-access-token",
          backendVerified: false
        }}
        authOptions={{ authMode: "oidc", devAuthEnabled: false }}
      />
    );

    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    expect(screen.getByText("viewer.synthetic@example.invalid")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New Case/i })).not.toBeInTheDocument();
  });

  it("does not send manual role or user spoofing headers in OIDC mode", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify({ data: [] }))
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: false,
      authMode: "oidc",
      getSession: () => ({
        userId: "client-claimed-admin",
        role: "admin",
        authMode: "oidc",
        accessToken: "synthetic-oidc-access-token",
        backendVerified: true
      })
    });

    await client.listCases();

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer synthetic-oidc-access-token");
    expect(headers.has("X-User-Role")).toBe(false);
    expect(headers.has("X-User-Id")).toBe(false);
  });

  it("treats a disabled iPhone dashboard snapshot endpoint as no snapshot", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: () => Promise.resolve(JSON.stringify({ error: "not_found" }))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.getIphoneDashboardSnapshot()).resolves.toBeNull();
  });

  it("reads patient and task sync route envelopes by their backend keys", async () => {
    const patient = {
      contractVersion: 1 as const,
      recordType: "patient" as const,
      record: {
        id: "00000000-0000-0000-0000-000000003001",
        displayKey: "SYNTHETIC, P3001",
        last4: "3001",
        riskLevel: "low",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000003001",
        syncVersion: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null
      }
    } satisfies PatientEnvelope;
    const taskItem = {
      contractVersion: 1 as const,
      recordType: "taskItem" as const,
      record: {
        id: "00000000-0000-0000-0000-000000004001",
        patientId: patient.record.id,
        dueDate: "2026-01-02T00:00:00.000Z",
        status: "pending",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000004001",
        syncVersion: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null
      }
    } satisfies TaskItemEnvelope;
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      const bodies: Record<string, unknown> = {
        "/v1/sync/patients": { patients: [patient] },
        "/v1/sync/task-items": { taskItems: [taskItem] }
      };
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(bodies[path] ?? {}))
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listPatients()).resolves.toEqual([patient]);
    await expect(client.listTaskItems()).resolves.toEqual([taskItem]);
  });

  it("reads patient sync route raw array responses", async () => {
    const patient = {
      contractVersion: 1 as const,
      recordType: "patient" as const,
      record: {
        id: "00000000-0000-0000-0000-000000003101",
        displayKey: "SYNTHETIC, P3101",
        last4: "3101",
        riskLevel: "low",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000003101",
        syncVersion: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null
      }
    } satisfies PatientEnvelope;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify([patient]))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listPatients()).resolves.toEqual([patient]);
  });

  it("lists CaseProof account scopes without user or account query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve(
          JSON.stringify({
            scopes: [
              {
                accountId: "acct-va",
                accountKind: "va_clinic",
                userId: "synthetic-operator",
                membershipRole: "operator"
              }
            ]
          })
        )
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofAccountScopes()).resolves.toEqual([
      {
        accountId: "acct-va",
        accountKind: "va_clinic",
        userId: "synthetic-operator",
        membershipRole: "operator"
      }
    ]);

    const requestedUrl = fetchMock.mock.calls[0][0] as string;
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestedUrl).toBe("https://backend.synthetic.invalid/v1/caseproof/account-scopes");
    expect(requestedUrl).not.toContain("?");
    expect(requestedUrl).not.toContain("userId");
    expect(requestedUrl).not.toContain("accountId");
    expect(requestInit.method).toBeUndefined();
    expect(requestInit.body).toBeUndefined();
  });

  it("treats a disabled CaseProof account-scope endpoint as no display data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: () => Promise.resolve(JSON.stringify({ error: "not_found" }))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofAccountScopes()).resolves.toBeNull();
  });

  it("treats a forbidden CaseProof account-scope endpoint as no display data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: () => Promise.resolve(JSON.stringify({ error: "forbidden" }))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofAccountScopes()).resolves.toBeNull();
  });

  it("preserves CaseProof account-scope errors other than 403 or 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve(JSON.stringify({ error: "synthetic_failure" }))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofAccountScopes()).rejects.toMatchObject({ status: 500 });
  });

  it("lists CaseProof lab-directory entries without user or account query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve(
          JSON.stringify({
            entries: [
              {
                id: "lab.synthetic-verified",
                entryKind: "caseproof_lab",
                displayName: "Synthetic Verified CaseProof Lab",
                connectionStatus: "connected",
                caseProofVerificationStatus: "verified",
                manualPacketAllowed: true,
                seamlessExchangeEligible: true,
                synthetic: true,
                owningAccountId: "acct-do-not-render",
                rawDbRow: "raw-row-do-not-render"
              }
            ]
          })
        )
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofLabDirectoryEntries()).resolves.toEqual([
      {
        id: "lab.synthetic-verified",
        entryKind: "caseproof_lab",
        displayName: "Synthetic Verified CaseProof Lab",
        connectionStatus: "connected",
        caseProofVerificationStatus: "verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: true,
        synthetic: true
      }
    ]);

    const requestedUrl = fetchMock.mock.calls[0][0] as string;
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestedUrl).toBe("https://backend.synthetic.invalid/v1/caseproof/lab-directory");
    expect(requestedUrl).not.toContain("?");
    expect(requestedUrl).not.toContain("userId");
    expect(requestedUrl).not.toContain("accountId");
    expect(requestInit.method).toBeUndefined();
    expect(requestInit.body).toBeUndefined();
  });

  it("treats disabled or forbidden CaseProof lab-directory endpoints as no display data", async () => {
    const clientForStatus = (status: number) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status,
          text: () => Promise.resolve(JSON.stringify({ error: "not_available" }))
        })
      );
      return createApiClient({
        baseUrl: "https://backend.synthetic.invalid",
        devAuthEnabled: true,
        authMode: "token",
        getSession: () => operatorSession
      });
    };

    await expect(clientForStatus(404).listCaseProofLabDirectoryEntries()).resolves.toBeNull();
    await expect(clientForStatus(403).listCaseProofLabDirectoryEntries()).resolves.toBeNull();
  });

  it("preserves CaseProof lab-directory errors other than 403 or 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: () => Promise.resolve(JSON.stringify({ error: "synthetic_failure" }))
      })
    );
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.listCaseProofLabDirectoryEntries()).rejects.toMatchObject({ status: 503 });
  });

  it("reads the exact actor-scoped synthetic trial lab route without query parameters or a body", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify(syntheticTrialLabRoute))
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => operatorSession
    });

    await expect(client.getCaseProofSyntheticTrialLabRoute!()).resolves.toEqual(syntheticTrialLabRoute);

    const requestedUrl = fetchMock.mock.calls[0][0] as string;
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestedUrl).toBe(
      "https://backend.synthetic.invalid/v1/caseproof/synthetic-trial-workspace/lab-route"
    );
    expect(requestedUrl).not.toContain("?");
    expect(requestInit.method).toBeUndefined();
    expect(requestInit.body).toBeUndefined();
  });

  it.each([403, 404, 409])(
    "treats synthetic trial lab route status %s as unavailable",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status,
          text: () => Promise.resolve(JSON.stringify({ error: "not_available" }))
        })
      );
      const client = createApiClient({
        baseUrl: "https://backend.synthetic.invalid",
        devAuthEnabled: true,
        authMode: "token",
        getSession: () => operatorSession
      });

      await expect(client.getCaseProofSyntheticTrialLabRoute!()).resolves.toBeNull();
    }
  );

  it("rejects extra, reordered, duplicated, or non-manual synthetic trial lab route data", async () => {
    const malformedResponses = [
      { ...syntheticTrialLabRoute, owningAccountId: "do-not-accept" },
      {
        ...syntheticTrialLabRoute,
        summaryBindings: [
          syntheticTrialLabRoute.summaryBindings[1],
          syntheticTrialLabRoute.summaryBindings[0],
          syntheticTrialLabRoute.summaryBindings[2]
        ]
      },
      {
        ...syntheticTrialLabRoute,
        summaryBindings: [
          syntheticTrialLabRoute.summaryBindings[0],
          syntheticTrialLabRoute.summaryBindings[0],
          syntheticTrialLabRoute.summaryBindings[2]
        ]
      },
      {
        ...syntheticTrialLabRoute,
        labRoute: { ...syntheticTrialLabRoute.labRoute, seamlessExchangeEligible: true }
      },
      {
        ...syntheticTrialLabRoute,
        labRoute: { ...syntheticTrialLabRoute.labRoute, displayName: "Synthetic Review Lab Copy" }
      }
    ];

    for (const malformedResponse of malformedResponses) {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          text: () => Promise.resolve(JSON.stringify(malformedResponse))
        })
      );
      const client = createApiClient({
        baseUrl: "https://backend.synthetic.invalid",
        devAuthEnabled: true,
        authMode: "token",
        getSession: () => operatorSession
      });

      await expect(client.getCaseProofSyntheticTrialLabRoute!()).rejects.toThrow(
        "Malformed synthetic trial lab route response"
      );
    }
  });

  it("renders the dashboard from backend data", async () => {
    const api = makeApi();

    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const primaryNavigation = screen.getByRole("navigation", { name: "Primary" });
    expect(within(primaryNavigation).getByText("Overview")).toBeInTheDocument();
    expect(within(primaryNavigation).getByText("Clinical work")).toBeInTheDocument();
    expect(within(primaryNavigation).getByText("Insights")).toBeInTheDocument();
    expect(within(primaryNavigation).getByText("Platform module")).toBeInTheDocument();
    expect(within(primaryNavigation).getByText("System")).toBeInTheDocument();
    expect(within(primaryNavigation).getByRole("button", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Open active queue" })).toBeInTheDocument();
    const webOverdueCard = screen.getByRole("button", { name: "Open overdue queue" });
    expect(within(webOverdueCard).getAllByText("Web estimate").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Open executive report" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open reports" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "CaseProof" })).toBeInTheDocument();
    const mainSurface = screen.getByRole("main");
    const caseProofShortcut = screen.getByRole("button", { name: "Open CaseProof module" });
    expect(caseProofShortcut).toBeInTheDocument();
    expect(within(caseProofShortcut).getByText("Check lab-case packet readiness")).toBeInTheDocument();
    expect(within(caseProofShortcut).getByText("Packet check")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CaseProof readiness" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CaseProof demo workflow" })).not.toBeInTheDocument();
    expect(within(mainSurface).queryByText("CaseProof Demo")).not.toBeInTheDocument();
    expect(within(mainSurface).queryByText("SYN-WORKFLOW-001 - Demo readiness only")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard summary" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Archived CaseProof dashboard proof details")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard account-scope snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard account-isolation snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard external-exchange draft snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard lab-directory snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof demo workflow detail" })).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof account isolation")).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof external exchange")).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof lab directory")).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof demo workflow")).not.toBeInTheDocument();
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();
    expect(screen.getAllByText("Patients").length).toBeGreaterThan(0);
    expect(screen.getByRole("complementary", { name: "Data status" })).toBeInTheDocument();
    const dataStatusDisclosure = screen.getByRole("complementary", { name: "Data status" }).querySelector("details");
    expect(dataStatusDisclosure).not.toHaveAttribute("open");
    fireEvent.click(dataStatusDisclosure!.querySelector("summary")!);
    expect(dataStatusDisclosure).toHaveAttribute("open");
    expect(screen.getByText("Phone capture")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Today's priorities" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Priority queue" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Workspaces" })).toBeInTheDocument();
    expect(screen.getByText("Active cases")).toBeInTheDocument();
    expect(screen.queryByText("CDL Workboard")).not.toBeInTheDocument();
    expect(screen.queryByText("Daily report queue")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Operations snapshot" })).not.toBeInTheDocument();
    expect(screen.getByText("Data status")).toBeInTheDocument();
    expect(screen.getByText("Overdue Returns")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus overdue queue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus due today queue" })).toBeInTheDocument();
    expect(screen.getAllByText("Backend online").length).toBeGreaterThan(0);
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(screen.getByText(/Web fetched/i)).toBeInTheDocument();
    expect(screen.getByText("Web build")).toBeInTheDocument();
    expect(screen.getByText("CDL row")).toBeInTheDocument();
    expect(screen.getByText("Live web refresh on")).toBeInTheDocument();
  }, 10000);

  it("opens the CaseProof module from the compact Dashboard shortcut", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    const caseProofShortcut = screen.getByRole("button", { name: "Open CaseProof module" });
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();

    await userEvent.click(caseProofShortcut);

    const mainSurface = screen.getByRole("main");
    expect(
      await within(mainSurface).findByRole(
        "heading",
        { name: "CaseProof" },
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    await userEvent.click(within(mainSurface).getByRole("button", { name: "Reference" }));
    expect(within(mainSurface).getByRole("region", { name: "CaseProof module sections" })).toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));
  });

  it("requests packet readiness only when the runtime gate is enabled", async () => {
    const readiness: CaseProofPacketReadiness = {
      contractVersion: 1,
      caseId: cases[0].record.id,
      templateKey: "single_crown",
      templateLabel: "Single Crown",
      status: "complete",
      ready: true,
      counts: { required: 1, present: 1, missing: 0, recommendedMissing: 0 },
      items: [
        {
          key: "shade",
          label: "Shade",
          importance: "required",
          evidenceKind: "scalar_field",
          status: "present",
          blocking: true
        }
      ]
    };
    const getCaseProofPacketReadiness = vi.fn().mockResolvedValue(readiness);
    window.history.replaceState({}, "", `/cases/${cases[0].record.id}`);
    render(
      <App
        apiClient={makeApi({
          getCaseProofPacketReadiness,
          getCaseProofRuntimePosture: vi.fn().mockResolvedValue(packetReadinessEnabledPosture)
        })}
        initialSession={operatorSession}
      />
    );

    expect(await screen.findByRole("region", { name: "CaseProof packet readiness" })).toBeInTheDocument();
    expect(getCaseProofPacketReadiness).toHaveBeenCalledTimes(1);
    expect(getCaseProofPacketReadiness).toHaveBeenCalledWith(cases[0].record.id);
  });

  it("does not probe the disabled packet-readiness route", async () => {
    const getCaseProofPacketReadiness = vi.fn();
    const api = makeApi({ getCaseProofPacketReadiness });
    window.history.replaceState({}, "", `/cases/${cases[0].record.id}`);
    render(<App apiClient={api} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: cases[0].record.patientIdentifier })).toBeInTheDocument();
    await waitFor(() => expect(api.getCaseProofRuntimePosture).toHaveBeenCalledTimes(1));
    await flushReact();
    expect(getCaseProofPacketReadiness).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "CaseProof packet readiness" })).not.toBeInTheDocument();
  });

  it("keeps Settings rendered while runtime posture loads and fails closed on error", async () => {
    let rejectPosture!: (reason?: unknown) => void;
    const postureRequest = new Promise<CaseProofRuntimePosture>((_resolve, reject) => {
      rejectPosture = reject;
    });
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue([]),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue([]),
      getCaseProofRuntimePosture: vi.fn().mockReturnValue(postureRequest)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readiness = await screen.findByRole("region", { name: "CaseProof readiness" });
    expect(within(readiness).getByRole("heading", { name: "CaseProof readiness" })).toBeInTheDocument();
    expect(within(readiness).getAllByText("Runtime posture").length).toBeGreaterThan(0);
    expect(within(readiness).getAllByText("Loading").length).toBeGreaterThan(0);
    await waitFor(() => expect(within(readiness).getAllByText("No scopes").length).toBeGreaterThan(0));
    expect(within(readiness).getAllByText("No entries").length).toBeGreaterThan(0);
    expect(
      within(readiness).getAllByText(
        "Runtime posture is loading. Sending, uploads, AI, production, and workspace reset remain treated as closed."
      ).length
    ).toBeGreaterThan(0);

    await act(async () => {
      rejectPosture(new Error("forbidden raw server failure"));
      await postureRequest.catch(() => undefined);
    });

    await waitFor(() => {
      expect(within(readiness).getAllByText("Unavailable").length).toBeGreaterThan(0);
    });
    expect(
      within(readiness).getAllByText(
        "Runtime posture is unavailable. Sending, uploads, AI, production, and workspace reset remain treated as closed."
      ).length
    ).toBeGreaterThan(0);
    expect(screen.queryByText("forbidden raw server failure")).not.toBeInTheDocument();
  });

  it.each([
    ["local development", localCaseProofRuntimePosture, "Local development", "Local configuration; Dev auth; MFA not applicable."],
    ["test", testCaseProofRuntimePosture, "Test", "Local configuration; Token auth; MFA not configured."]
  ])("shows the fixed %s posture in the existing CaseProof readiness surfaces", async (_label, posture, status, prefix) => {
    const api = makeApi({ getCaseProofRuntimePosture: vi.fn().mockResolvedValue(posture) });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "CaseProof" }));
    await userEvent.click(screen.getByRole("button", { name: "Reference" }));

    const readiness = await screen.findByRole("region", { name: "CaseProof readiness status" });
    await waitFor(() => expect(within(readiness).getAllByText(status).length).toBeGreaterThan(0));
    expect(screen.getByText("Workspace availability")).toBeInTheDocument();
    expect(
      within(readiness).getByText(
        `${prefix} Sending closed; uploads closed; AI closed; production closed. Workspace reset closed.`
      )
    ).toBeInTheDocument();
    expect(api.getCaseProofRuntimePosture).toHaveBeenCalledTimes(2);
  });

  it("shows verified synthetic staging and the reset gate in CaseProof and Settings without leaking payload fields", async () => {
    const api = makeApi({
      getCaseProofRuntimePosture: vi.fn().mockResolvedValue({
        ...syntheticStagingCaseProofRuntimePosture,
        internalId: "forbidden-runtime-id",
        endpointUrl: "https://forbidden.example/runtime",
        token: "forbidden-runtime-token",
        capturedAt: "2026-07-10T12:00:00.000Z",
        serverMessage: "forbidden arbitrary server text"
      } as CaseProofRuntimePosture)
    });
    const expectedDetail =
      "Synthetic-only; OIDC/MFA verified. Sending closed; uploads closed; AI closed; production closed. Workspace reset available.";

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "CaseProof" }));
    await userEvent.click(screen.getByRole("button", { name: "Reference" }));

    const readiness = await screen.findByRole("region", { name: "CaseProof readiness status" });
    await waitFor(() => expect(within(readiness).getAllByText("Synthetic staging").length).toBeGreaterThan(0));
    expect(within(readiness).getByText(expectedDetail)).toBeInTheDocument();
    const controlledStaging = screen.getByRole("region", { name: "CaseProof controlled staging readiness surface" });
    expect(within(controlledStaging).getByText(expectedDetail)).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const settingsReadiness = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(within(settingsReadiness).getAllByText(expectedDetail).length).toBeGreaterThan(0));
    expect(api.getCaseProofRuntimePosture).toHaveBeenCalledTimes(3);

    for (const forbiddenText of [
      "forbidden-runtime-id",
      "https://forbidden.example/runtime",
      "forbidden-runtime-token",
      "2026-07-10T12:00:00.000Z",
      "forbidden arbitrary server text"
    ]) {
      expect(screen.queryByText(forbiddenText), forbiddenText).not.toBeInTheDocument();
    }
  });

  it("shows production closed in the existing Settings readiness panel", async () => {
    const api = makeApi({
      getCaseProofRuntimePosture: vi.fn().mockResolvedValue(productionClosedCaseProofRuntimePosture)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readiness = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(within(readiness).getAllByText("Production closed").length).toBeGreaterThan(0));
    expect(
      within(readiness).getAllByText(
        "Production closed; OIDC; MFA not configured. Sending closed; uploads closed; AI closed; production closed. Workspace reset closed."
      ).length
    ).toBeGreaterThan(0);
  });

  it("opens the read-only CaseProof readiness panel from Settings navigation", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CaseProof readiness" })).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    expect(within(readinessRegion).getByRole("heading", { name: "CaseProof readiness" })).toBeInTheDocument();
    expect(within(readinessRegion).getByText("Always visible, read-only, synthetic-safe")).toBeInTheDocument();
    expect(within(readinessRegion).getByText("15 readiness signals")).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Read-only").length).toBeGreaterThan(0);
    expect(
      within(readinessRegion).getByText(
        /backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag\/gate status, and the next setup action/i
      )
    ).toBeInTheDocument();
    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Setup needed")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("Backend availability").length).toBeGreaterThan(0);
    expect(document.getElementById("caseproof-backend-availability")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Connected")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("clinic-case-manager-sync-backend health check has responded.")
    ).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("Account-scope status").length).toBeGreaterThan(0);
    expect(within(readinessOverview).getAllByText("Lab-directory status").length).toBeGreaterThan(0);
    expect(within(readinessOverview).getAllByText("External-exchange draft status").length).toBeGreaterThan(0);
    expect(document.getElementById("caseproof-external-exchange-draft-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Gated off")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Draft preparation and exchange routes remain disabled here; this panel does not call draft APIs or create drafts.")
    ).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("Feature flag/gate status").length).toBeGreaterThan(0);
    expect(document.getElementById("caseproof-feature-gate-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Partly off")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "accounts off or inaccessible; lab directory off or inaccessible; external-exchange drafts gated off; production and PHI behavior disabled"
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Enabled in this view")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Settings display, read-only probes, and the synthetic demo workflow.")
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Setup overview")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Settings detail")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "Account scope, lab directory, draft gates, synthetic workflow, and human review proof stay available in this Settings setup detail."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Module home")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("CaseProof tab").length).toBeGreaterThan(0);
    expect(document.getElementById("caseproof-current-home")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "CaseProof now has its own primary navigation module; detailed setup proof remains available in Settings."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Visible surface")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("CaseProof tab").length).toBeGreaterThan(0);
    expect(
      within(readinessOverview).getByText(
        "CaseProof readiness is visible in its own read-only module; Dashboard keeps only the compact module shortcut."
      )
    ).toBeInTheDocument();
    const placementDetails = within(readinessOverview).getByLabelText("Visible surface details");
    expect(within(placementDetails).getByText("CaseProof module")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Primary navigation tab for overview and readiness.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Setup proof")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Settings retains deeper read-only setup/proof detail.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Operational screens")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Synced clinical operations stay separate from setup proof.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Reports")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Operations reporting stays separate from CaseProof setup proof.")).toBeInTheDocument();
    expect(document.getElementById("caseproof-placement-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Freshness evidence")).toBeInTheDocument();
    expect(document.getElementById("caseproof-freshness-evidence")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        /Use these labels, then compare the Patients page's Patient source status, Endpoint Rows, Next Check, and Patient list mismatch before changing patient data flow|Refresh web data, then compare the Patients page's Patient source status before treating this browser session as current live-bundle evidence/i
      )
    ).toBeInTheDocument();
    const freshnessDetails = within(readinessOverview).getByLabelText("Freshness evidence details");
    expect(within(freshnessDetails).getByText("Web build")).toBeInTheDocument();
    expect(within(freshnessDetails).getByText("Last web refresh")).toBeInTheDocument();
    expect(within(freshnessDetails).getByText("Patients source status")).toBeInTheDocument();
    expect(
      within(freshnessDetails).getByText(
        "Compare Patient source status, Endpoint Rows, Next Check, and Patient list mismatch before changing data flow."
      )
    ).toBeInTheDocument();
    expect(freshnessDetails).toHaveTextContent(/Web build.+Last web refresh.+Patients source status/s);
    expect(within(readinessOverview).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(document.getElementById("caseproof-disabled-safeguards")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off.")
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Next setup action")).toBeInTheDocument();
    expect(document.getElementById("caseproof-next-setup-action")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Enable the local/dev account-scope route with synthetic memberships.")
    ).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("The account-scope probe returned no display data.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The lab-directory probe returned no display data.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("No synthetic lab entries are visible yet; add demo rows before previewing a workflow.")).toBeInTheDocument();
    expect(within(readinessRegion).getByRole("status")).toHaveTextContent(
      /Next setup action:\s*Enable the local\/dev account-scope route with synthetic memberships\./
    );
    const sectionMapRegion = screen.getByRole("region", { name: "CaseProof section map" });
    expect(within(sectionMapRegion).getByRole("heading", { name: "CaseProof section map" })).toBeInTheDocument();
    expect(
      within(sectionMapRegion).getByText(
        "Grouped read-only map for setup status, packet proof, connections, and review"
      )
    ).toBeInTheDocument();
    expect(
      within(sectionMapRegion).getByText(
        /Settings read-only table of contents:\s*detailed CaseProof setup proof stays here with grouped setup, packet,\s*and connection\/review sections; no account switches, writes, sends, uploads, or packet actions\./
      )
    ).toBeInTheDocument();
    expect(within(sectionMapRegion).getAllByText("Settings").length).toBeGreaterThan(0);
    const sectionMap = within(sectionMapRegion).getByRole("group", { name: "CaseProof setup sections" });
    expect(within(sectionMap).getByRole("group", { name: "CaseProof Setup status (9) sections" })).toBeInTheDocument();
    expect(within(sectionMap).getByRole("group", { name: "CaseProof Packet proof (10) sections" })).toBeInTheDocument();
    expect(
      within(sectionMap).getByRole("group", { name: "CaseProof Connections and review (3) sections" })
    ).toBeInTheDocument();
    expect(
      within(sectionMap).getByText("Backend, surface, freshness, gates, safeguards, and next setup action.")
    ).toBeInTheDocument();
    expect(
      within(sectionMap).getByText(
        "Synthetic checklist, workflow, packet, readiness checkpoints, timeline, and release proof."
      )
    ).toBeInTheDocument();
    expect(within(sectionMap).getByText("Account scope, lab directory, and human-review proof.")).toBeInTheDocument();
    expect(within(sectionMap).getByRole("button", { name: /Readiness\s+15 readiness signals/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Module home\s+CaseProof tab/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Backend\s+Connected/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Surface\s+CaseProof tab/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Freshness\s+(Captured|Waiting)/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Draft gate\s+Gated off/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Gates\s+Partly off/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Safeguards\s+Off/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Next action\s+Next/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Checklist\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Workflow\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Packet\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Packet overview\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Readiness checkpoints\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Release\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Requirements\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Next steps\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Timeline\s+Visible/i })).toBeEnabled();
    await userEvent.click(within(sectionMap).getByRole("button", { name: /Synthetic proof\s+Collapsed/i }));
    expect(within(sectionMap).getByRole("button", { name: /Synthetic proof\s+Open/i })).toBeEnabled();
    expect((document.getElementById("caseproof-synthetic-proof-ladder") as HTMLDetailsElement | null)?.open).toBe(true);
    expect(document.getElementById("caseproof-demo-workflow")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-detail")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-overview")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-readiness-rollup")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-release-readiness")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-requirements")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-next-steps")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-progress-timeline")).toBeInTheDocument();
    expect(within(sectionMap).getByRole("button", { name: /Account scopes\s+Unavailable/i })).toBeDisabled();
    expect(within(sectionMap).getByRole("button", { name: /Lab directory\s+Disabled/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Human review\s+1 needs review/i })).toBeEnabled();
    expect(within(sectionMapRegion).queryByRole("link")).not.toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(api.createCase).not.toHaveBeenCalled();
    expect(api.updateCase).not.toHaveBeenCalled();
    expect(api.deleteCase).not.toHaveBeenCalled();
    expect(api.extractCaseFields).not.toHaveBeenCalled();
    expect(api.exportBackendData).not.toHaveBeenCalled();
    expect(api.commitIphoneBackup).not.toHaveBeenCalled();
    expect(api.createIphoneImportSession).not.toHaveBeenCalled();
    expect(api.aiExtractAvailable).not.toHaveBeenCalled();
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
  });

  it("refreshes visible CaseProof account scope after workspace create and reset", async () => {
    const scope: CaseProofAccountScope = {
      accountId: "acct-synthetic-workspace",
      accountKind: "demo",
      userId: "synthetic-operator",
      membershipRole: "owner"
    };
    const listAccountScopes = vi
      .fn<() => Promise<CaseProofAccountScope[] | null>>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([scope])
      .mockResolvedValueOnce([]);
    const api = makeApi({
      listCaseProofAccountScopes: listAccountScopes,
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: true, workspace: null }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: "00000000-0000-4000-8000-00000000de00",
        summaries: [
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
        ]
      })
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "CaseProof" })
    );
    await userEvent.click(screen.getByRole("button", { name: "Reference" }));

    const workbench = await screen.findByRole("region", { name: "CaseProof synthetic trial workbench" });
    const readiness = screen.getByRole("region", { name: "CaseProof readiness status" });
    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(1));
    expect(within(readiness).getByText("No scopes")).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(2));
    expect(within(readiness).getByText("1 active")).toBeInTheDocument();
    expect(within(workbench).getByRole("button", { name: "Reset workspace" })).toBeInTheDocument();
    const caseSummaries = within(workbench).getByRole("region", { name: "Workspace case summaries" });
    expect(await within(caseSummaries).findByText("3 isolated summaries")).toBeInTheDocument();
    const inbox = within(workbench).getByLabelText("Synthetic demo packet inbox");
    expect(within(inbox).getByText("Demo crown readiness review")).toBeInTheDocument();
    expect(within(inbox).getByText("Demo bridge route review")).toBeInTheDocument();
    expect(within(inbox).getByText("Completed demo reference")).toBeInTheDocument();
    expect(inbox).toHaveTextContent("Current workspace");
    expect(inbox.textContent).not.toMatch(/SYNTHETIC,|doctor case|raw-row|do-not-return/i);
    expect(api.getCaseProofSyntheticTrialCaseSummaries).toHaveBeenCalledTimes(1);

    await userEvent.click(within(workbench).getByRole("button", { name: "Reset workspace" }));
    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(3));
    expect(within(readiness).getByText("No scopes")).toBeInTheDocument();
    expect(within(caseSummaries).getByText("Workspace required")).toBeInTheDocument();
  });

  it("ignores stale overlapping CaseProof readiness results after navigation starts a newer request", async () => {
    const routeResolvers: Array<(value: CaseProofSyntheticTrialLabRoute | null) => void> = [];
    const getCaseProofSyntheticTrialLabRoute = vi.fn(
      () =>
        new Promise<CaseProofSyntheticTrialLabRoute | null>((resolve) => {
          routeResolvers.push(resolve);
        })
    );
    const api = makeApi({
      getCaseProofSyntheticTrialLabRoute,
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: {
          workspaceId: syntheticTrialLabRoute.workspaceId,
          accountKind: "demo",
          environment: "demo",
          synthetic: true,
          membershipRole: "owner"
        }
      }),
      getCaseProofSyntheticTrialCaseSummaries: vi.fn().mockResolvedValue({
        available: true,
        workspaceId: syntheticTrialLabRoute.workspaceId,
        summaries: [
          {
            summaryId: syntheticTrialLabRoute.summaryBindings[0]!.summaryId,
            displayOrder: 1,
            summaryLabel: "Demo crown readiness review",
            caseType: "Crown",
            workflowStatus: "needs_review",
            priority: "urgent",
            readinessStatus: "missing_information"
          },
          {
            summaryId: syntheticTrialLabRoute.summaryBindings[1]!.summaryId,
            displayOrder: 2,
            summaryLabel: "Demo bridge route review",
            caseType: "Bridge",
            workflowStatus: "ready",
            priority: "routine",
            readinessStatus: "ready_for_review"
          },
          {
            summaryId: syntheticTrialLabRoute.summaryBindings[2]!.summaryId,
            displayOrder: 3,
            summaryLabel: "Completed demo reference",
            caseType: "Night guard",
            workflowStatus: "completed",
            priority: "routine",
            readinessStatus: "reference_complete"
          }
        ]
      })
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    const primaryNavigation = screen.getByRole("navigation", { name: "Primary" });
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "CaseProof" }));
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(1));
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "Settings" }));
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(2));
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "CaseProof" }));
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(3));

    await act(async () => {
      routeResolvers[2]!(syntheticTrialLabRoute);
      await Promise.resolve();
    });
    const workbench = await screen.findByRole("region", { name: "CaseProof synthetic trial workbench" });
    const detail = await within(workbench).findByRole("region", { name: "Selected synthetic packet detail" });
    expect(await within(detail).findByText("Synthetic Review Lab", { exact: true })).toBeInTheDocument();

    const staleRoute = {
      ...syntheticTrialLabRoute,
      labRoute: { ...syntheticTrialLabRoute.labRoute, displayName: "Stale Synthetic Lab" }
    };
    await act(async () => {
      routeResolvers[0]!(staleRoute);
      routeResolvers[1]!(staleRoute);
      await Promise.resolve();
    });

    expect(within(detail).getByText("Synthetic Review Lab", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText("Stale Synthetic Lab")).not.toBeInTheDocument();
  });

  it("opens the CaseProof module tab as a visible safeguarded surface", async () => {
    const scopes = [
      {
        accountId: "acct-synthetic-clinic",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "operator",
        patientData: "SYNTHETIC, S1234",
        caseData: "SYN-CASE-DO-NOT-RENDER",
        rawDbRow: "raw-row-do-not-render",
        phi: "phi-do-not-render"
      }
    ] as unknown as CaseProofAccountScope[];
    const labEntries = [
      {
        id: "lab.synthetic-review",
        entryKind: "unmanaged_lab",
        displayName: "Synthetic Review Lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "not_applicable",
        manualPacketAllowed: true,
        seamlessExchangeEligible: false,
        synthetic: true,
        patientData: "SYNTHETIC, S5678",
        attachmentData: "attachment-do-not-render",
        ocrText: "ocr-do-not-render",
        aiResult: "ai-do-not-render"
      }
    ] as unknown as CaseProofLabDirectoryEntry[];
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    await userEvent.click(within(primaryNav).getByRole("button", { name: "CaseProof" }));

    const mainSurface = screen.getByRole("main");
    expect(await within(mainSurface).findByRole("heading", { name: "CaseProof" })).toBeInTheDocument();
    expect(within(mainSurface).getByText("Doctor-office module")).toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    const caseProofView = within(mainSurface).getByRole("group", { name: "CaseProof view" });
    expect(within(caseProofView).getByRole("button", { name: "Trial" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(mainSurface).queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();
    expect(
      within(mainSurface).getByRole("region", { name: "CaseProof synthetic trial workbench" })
    ).toBeInTheDocument();
    await userEvent.click(within(caseProofView).getByRole("button", { name: "Reference" }));
    expect(within(caseProofView).getByRole("button", { name: "Reference" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    const summary = within(mainSurface).getByRole("region", { name: "CaseProof module summary" });
    expect(within(summary).getByText("Visible surface")).toBeInTheDocument();
    expect(within(summary).getByText("CaseProof tab")).toBeInTheDocument();
    expect(within(summary).getByText("Primary navigation module with one compact Dashboard shortcut.")).toBeInTheDocument();
    expect(within(summary).getByText("Next setup action")).toBeInTheDocument();

    const workbench = within(mainSurface).getByRole("region", { name: "CaseProof synthetic trial workbench" });
    expect(within(workbench).getByRole("heading", { name: "Synthetic Trial Workbench" })).toBeInTheDocument();
    expect(within(workbench).getByText("0 demo packets")).toBeInTheDocument();
    expect(within(workbench).getByText("Disabled")).toBeInTheDocument();
    const packetFilters = within(workbench).getByRole("group", { name: "Synthetic packet filters" });
    expect(within(packetFilters).getAllByRole("button")).toHaveLength(4);
    expect(within(packetFilters).getByRole("button", { name: "All 0" })).toHaveAttribute("aria-pressed", "true");
    within(packetFilters).getAllByRole("button").forEach((filter) => expect(filter).toBeDisabled());
    expect(within(workbench).queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("region", { name: "Selected synthetic packet detail" })).not.toBeInTheDocument();
    expect(within(workbench).getByText("Demo packet inbox closed")).toBeInTheDocument();
    const workspacePreview = within(workbench).getByRole("region", {
      name: "Synthetic trial workspace draft"
    });
    expect(within(workspacePreview).getByText("Workspace summaries unavailable")).toBeInTheDocument();
    expect(within(workspacePreview).getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(within(workspacePreview).getByText("Read-only | Not saved")).toBeInTheDocument();
    expect(within(workspacePreview).getByText("Not prepared")).toBeInTheDocument();
    expect(within(workspacePreview).queryByRole("button", { name: "Prepare entry preview" })).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("button", { name: "Begin guided demo" })).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workbench).queryByRole("combobox")).not.toBeInTheDocument();
    expect(workbench.querySelector("a,input,select,textarea,form")).toBeNull();

    const moduleSections = within(mainSurface).getByRole("region", { name: "CaseProof module sections" });
    expect(within(moduleSections).getByRole("heading", { name: "Guided module navigator" })).toBeInTheDocument();
    const journeyStages = within(moduleSections).getByRole("group", { name: "CaseProof journey stages" });
    expect(within(journeyStages).getAllByRole("button")).toHaveLength(5);
    expect(within(journeyStages).getByRole("button", { name: "Start" })).toHaveAttribute("aria-pressed", "true");
    for (const sectionLabel of [
      "Trial Lab Start Here",
      "Trial Workspace Entry Draft",
      "Trial Demo Route Map",
      "Trial Milestone Map",
      "Trial Runway Summary",
      "Getting Started",
      "Static Help",
      "Trial Help Center",
      "Trial Workspace",
      "Trial Workspace Setup Snapshot",
      "Lab Invite Readiness",
      "Lab Onboarding Flow",
      "Setup Checklist Guide",
      "Trial Setup Handoff",
      "Guided Onboarding"
    ]) {
      expect(within(moduleSections).getByRole("button", { name: sectionLabel })).toBeInTheDocument();
    }

    const trialLabStartHere = within(mainSurface).getByRole("region", {
      name: "CaseProof trial lab start here section"
    });
    expect(within(trialLabStartHere).getByRole("heading", { name: "Trial Lab Start Here" })).toBeInTheDocument();
    expect(
      within(trialLabStartHere).getByText("First-visit landing guide for a lab evaluating the synthetic CaseProof demo.")
    ).toBeInTheDocument();
    expect(within(trialLabStartHere).getAllByText("Start here")).toHaveLength(2);
    const trialLabStartHereSurface = within(trialLabStartHere).getByRole("region", {
      name: "CaseProof trial lab start here surface"
    });
    expect(within(trialLabStartHereSurface).getByRole("heading", { name: "Start Path" })).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("First visit")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Demo path")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Walkthrough")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Evaluation path")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Self-guided")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Next safe action")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByRole("heading", { name: "Closed Actions" })).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Trial access")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Workspace creation")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getAllByText("Disabled")).toHaveLength(2);
    expect(within(trialLabStartHereSurface).getByText("Live data")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Pilot execution")).toBeInTheDocument();
    expect(within(trialLabStartHereSurface).getByText("Blocked")).toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialLabStartHere).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialLabStartHere.querySelector("form")).not.toBeInTheDocument();

    const trialDemoRouteMap = within(mainSurface).getByRole("region", {
      name: "CaseProof trial demo route map section"
    });
    expect(within(trialDemoRouteMap).getByRole("heading", { name: "Trial Demo Route Map" })).toBeInTheDocument();
    expect(
      within(trialDemoRouteMap).getByText(
        "One-page route for scanning the synthetic clinic-to-lab demo before evaluation."
      )
    ).toBeInTheDocument();
    expect(within(trialDemoRouteMap).getByText("Route map")).toBeInTheDocument();
    const trialDemoRouteMapSurface = within(trialDemoRouteMap).getByRole("region", {
      name: "CaseProof trial demo route map surface"
    });
    expect(within(trialDemoRouteMapSurface).getByRole("heading", { name: "Demo Route" })).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("1. Open demo")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Synthetic workspace")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("2. Review packet")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("3. Check missing info")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Draft-only")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("4. Preview exchange")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("5. Review gates")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("6. Confirm next")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByRole("heading", { name: "Route Outcomes" })).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("What the lab learns")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Demo clarity")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("What Tina sees")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Setup gaps")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("What stays off")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Runtime closed")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Where to go next")).toBeInTheDocument();
    expect(within(trialDemoRouteMapSurface).getByText("Evaluation")).toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialDemoRouteMap).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialDemoRouteMap.querySelector("form")).not.toBeInTheDocument();

    const trialMilestoneMap = within(mainSurface).getByRole("region", {
      name: "CaseProof trial milestone map section"
    });
    expect(within(trialMilestoneMap).getByRole("heading", { name: "Trial Milestone Map" })).toBeInTheDocument();
    expect(
      within(trialMilestoneMap).getByText(
        "One-screen path from first trial visit to demo review, staging rehearsal, and the closed pilot gate."
      )
    ).toBeInTheDocument();
    expect(within(trialMilestoneMap).getByText("Guidance only")).toBeInTheDocument();
    const trialMilestoneMapSurface = within(trialMilestoneMap).getByRole("region", {
      name: "CaseProof trial milestone map surface"
    });
    expect(within(trialMilestoneMapSurface).getByRole("heading", { name: "Milestone Path" })).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Demo review")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Staging rehearsal")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Pilot gate")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByRole("heading", { name: "Milestone Boundaries" })).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Workspace")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Disabled")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Decisions")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialMilestoneMapSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialMilestoneMap).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialMilestoneMap.querySelector("form")).not.toBeInTheDocument();

    const trialRunwaySummary = within(mainSurface).getByRole("region", {
      name: "CaseProof trial runway summary section"
    });
    expect(within(trialRunwaySummary).getByRole("heading", { name: "Trial Runway Summary" })).toBeInTheDocument();
    expect(
      within(trialRunwaySummary).getByText(
        "Plain path from synthetic demo review to owner-held staging and pilot gates."
      )
    ).toBeInTheDocument();
    expect(within(trialRunwaySummary).getByText("Runway")).toBeInTheDocument();
    const trialRunwaySummarySurface = within(trialRunwaySummary).getByRole("region", {
      name: "CaseProof trial runway summary surface"
    });
    expect(within(trialRunwaySummarySurface).getByRole("heading", { name: "Review Runway" })).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Demo review")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Reviewable now")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Owner review")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Staging readiness")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Prerequisite only")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Pilot gate")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByRole("heading", { name: "Runway Boundaries" })).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Decision state")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Production path")).toBeInTheDocument();
    expect(within(trialRunwaySummarySurface).getByText("Owner gate")).toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(trialRunwaySummary).queryByRole("switch")).not.toBeInTheDocument();
    expect(trialRunwaySummary.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const gettingStartedAndHelp = within(mainSurface).getByRole("region", {
      name: "CaseProof getting started and help"
    });
    const gettingStarted = within(gettingStartedAndHelp).getByRole("region", {
      name: "CaseProof getting started checklist"
    });
    expect(within(gettingStarted).getByRole("heading", { name: "Getting Started" })).toBeInTheDocument();
    expect(
      within(gettingStarted).getByText(
        "Onboarding progress for this workspace alongside the visible CaseProof readiness context."
      )
    ).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Onboarding checklist")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Demo workspace")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Visible")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Loaded")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("AI help")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Planned only")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Production pilot")).toBeInTheDocument();
    expect(within(gettingStarted).getByText("Blocked")).toBeInTheDocument();
    const staticHelp = within(gettingStartedAndHelp).getByRole("region", {
      name: "CaseProof static help section"
    });
    expect(within(staticHelp).getByRole("heading", { name: "Static Help" })).toBeInTheDocument();
    expect(within(staticHelp).getByText("In-app guidance before any AI help assistant is enabled.")).toBeInTheDocument();
    expect(within(staticHelp).getByText("Help first")).toBeInTheDocument();
    expect(within(staticHelp).getByText("What can I try now?")).toBeInTheDocument();
    expect(within(staticHelp).getByText("Inspect demo")).toBeInTheDocument();
    expect(within(staticHelp).getByText("What is disabled?")).toBeInTheDocument();
    expect(within(staticHelp).getByText("Protected")).toBeInTheDocument();
    expect(within(staticHelp).getByText("What is missing?")).toBeInTheDocument();
    expect(within(staticHelp).getByText("Trial execution")).toBeInTheDocument();
    expect(within(staticHelp).getByText("What comes next?")).toBeInTheDocument();
    expect(within(staticHelp).getByText("Setup checklist")).toBeInTheDocument();

    const trialHelpCenter = within(mainSurface).getByRole("region", {
      name: "CaseProof trial help center section"
    });
    expect(within(trialHelpCenter).getByRole("heading", { name: "Trial Help Center" })).toBeInTheDocument();
    expect(
      within(trialHelpCenter).getByText("Static trial guidance and AI-help boundaries before any assistant exists.")
    ).toBeInTheDocument();
    expect(within(trialHelpCenter).getAllByText("Static guidance")).toHaveLength(2);
    const trialHelpCenterSurface = within(trialHelpCenter).getByRole("region", {
      name: "CaseProof trial help center surface"
    });
    expect(within(trialHelpCenterSurface).getByRole("heading", { name: "Help Topics" })).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Where should I start?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Trial Lab Start Here")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("How do I review a packet?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Why can't I send?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Closed gates")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("What do I report back?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Trial questions")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByRole("heading", { name: "Quick Answers" })).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("What is CaseProof?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Lab handoff loop")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("What can I inspect?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Read-only demo")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("What stays outside the app?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Owner follow-up")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Where do I learn more?")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Static guidance")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByRole("heading", { name: "AI Help Boundaries" })).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Static help now")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Enabled")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Future AI help")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Docs only")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Clinical questions")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Out of scope")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Packet review AI")).toBeInTheDocument();
    expect(within(trialHelpCenterSurface).getByText("Future gated")).toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialHelpCenter).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialHelpCenter.querySelector("form")).not.toBeInTheDocument();

    const trialWorkspace = within(mainSurface).getByRole("region", {
      name: "CaseProof trial workspace onboarding section"
    });
    expect(within(trialWorkspace).getByRole("heading", { name: "Trial Workspace" })).toBeInTheDocument();
    expect(
      within(trialWorkspace).getByText("Sample trial path for this workspace; joining stays code-only and protected actions remain unavailable.")
    ).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Synthetic trial workspace")).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Gated runtime")).toBeInTheDocument();
    expect(within(trialWorkspace).getAllByText("Disabled")).toHaveLength(4);
    expect(within(trialWorkspace).getByText("Lab invite path")).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Guided onboarding")).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Checklist first")).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Demo mode")).toBeInTheDocument();
    expect(within(trialWorkspace).getAllByText("Synthetic only")).toHaveLength(2);
    expect(within(trialWorkspace).getByText("Controlled staging demo")).toBeInTheDocument();
    expect(within(trialWorkspace).getByText("Future gate")).toBeInTheDocument();
    const trialPath = within(trialWorkspace).getByRole("region", {
      name: "CaseProof trial onboarding path"
    });
    expect(within(trialPath).getByRole("heading", { name: "Trial Onboarding Path" })).toBeInTheDocument();
    expect(within(trialPath).getByText("Open demo workspace")).toBeInTheDocument();
    expect(within(trialPath).getByText("Review setup checklist")).toBeInTheDocument();
    expect(within(trialPath).getByText("Inspect packet readiness")).toBeInTheDocument();
    expect(within(trialPath).getByText("Confirm next setup action")).toBeInTheDocument();
    expect(within(trialPath).getByRole("heading", { name: "Trial Gate Checklist" })).toBeInTheDocument();
    expect(within(trialPath).getByText("Workspace creation")).toBeInTheDocument();
    expect(within(trialPath).getAllByText("Disabled")).toHaveLength(2);
    expect(within(trialPath).getByText("Invite delivery")).toBeInTheDocument();
    expect(within(trialPath).getByText("Exchange actions")).toBeInTheDocument();
    expect(within(trialPath).getByText("Blocked")).toBeInTheDocument();
    expect(within(trialPath).getByText("Production pilot")).toBeInTheDocument();
    expect(within(trialPath).getByText("Closed gate")).toBeInTheDocument();
    expect(within(trialWorkspace).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialWorkspace).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialWorkspace).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialWorkspace).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialWorkspace).queryByRole("radio")).not.toBeInTheDocument();

    const trialWorkspaceSetupSnapshot = within(mainSurface).getByRole("region", {
      name: "CaseProof trial workspace setup snapshot section"
    });
    expect(
      within(trialWorkspaceSetupSnapshot).getByRole("heading", { name: "Trial Workspace Setup Snapshot" })
    ).toBeInTheDocument();
    expect(
      within(trialWorkspaceSetupSnapshot).getByText(
        "Current sample workspace availability and the actions that remain unavailable."
      )
    ).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).getByText("Snapshot only")).toBeInTheDocument();
    const trialWorkspaceSetupSurface = within(trialWorkspaceSetupSnapshot).getByRole("region", {
      name: "CaseProof trial workspace setup snapshot surface"
    });
    expect(within(trialWorkspaceSetupSurface).getByRole("heading", { name: "Workspace Snapshot" })).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Lab profile")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Needed later")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Trial contact")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Demo scope")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Setup handoff")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByRole("heading", { name: "Closed Boundaries" })).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Workspace provisioning")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Disabled")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Setup state")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Runtime path")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Production boundary")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(trialWorkspaceSetupSnapshot).queryByRole("switch")).not.toBeInTheDocument();
    expect(trialWorkspaceSetupSnapshot.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const labInviteReadiness = within(mainSurface).getByRole("region", {
      name: "CaseProof lab invite readiness section"
    });
    expect(within(labInviteReadiness).getByRole("heading", { name: "Lab Invite Readiness" })).toBeInTheDocument();
    expect(
      within(labInviteReadiness).getByText(
        "Owner-reviewed internal synthetic claim handoff with manual-code-only delivery and no public link."
      )
    ).toBeInTheDocument();
    expect(within(labInviteReadiness).getAllByText("Workspace required")).toHaveLength(3);
    const labInviteReadinessSurface = within(labInviteReadiness).getByRole("region", {
      name: "CaseProof lab invite readiness surface"
    });
    expect(within(labInviteReadinessSurface).getByRole("heading", { name: "Invite Readiness" })).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Handoff mode")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Defined only")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Review status")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Review first")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Workspace landing")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Defined")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Demo boundary")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByRole("heading", { name: "Closed Invite Actions" })).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Delivery path")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Public link")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getAllByText("Disabled")).toHaveLength(2);
    expect(within(labInviteReadinessSurface).getByText("Identity")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Not collected")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Protected runtime")).toBeInTheDocument();
    expect(within(labInviteReadinessSurface).getByText("Scoped only")).toBeInTheDocument();
    const inviteSimulation = within(labInviteReadinessSurface).getByRole("region", {
      name: "Internal synthetic claim handoff"
    });
    expect(
      within(inviteSimulation).getByRole("heading", { name: "Internal Claim Handoff" })
    ).toBeInTheDocument();
    expect(within(inviteSimulation).getByText("Session-only owner review before claim-code creation")).toBeInTheDocument();
    expect(
      within(inviteSimulation).getByText(
        "Manual-code-only internal handoff. No email, public link, recipient picker, or identity disclosure appears here. Owner review stays session-only, and accepted participant identity remains hidden."
      )
    ).toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("button")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("link")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(labInviteReadiness).queryByRole("switch")).not.toBeInTheDocument();
    expect(labInviteReadiness.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const labOnboardingFlow = within(mainSurface).getByRole("region", {
      name: "CaseProof lab onboarding flow section"
    });
    expect(within(labOnboardingFlow).getByRole("heading", { name: "Lab Onboarding Flow" })).toBeInTheDocument();
    expect(
      within(labOnboardingFlow).getByText(
        "Guided path for how a trial lab should enter and evaluate the synthetic workspace."
      )
    ).toBeInTheDocument();
    expect(within(labOnboardingFlow).getByText("Guidance only")).toBeInTheDocument();
    const labOnboardingFlowSurface = within(labOnboardingFlow).getByRole("region", {
      name: "CaseProof lab onboarding flow surface"
    });
    expect(within(labOnboardingFlowSurface).getByRole("heading", { name: "Onboarding Path" })).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Owner handoff")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("First landing")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Start here")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Demo review")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Guided tour")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Report back")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(
      within(labOnboardingFlowSurface).getByRole("heading", { name: "Onboarding Boundaries" })
    ).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Delivery channel")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Workspace creation")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getAllByText("Disabled")).toHaveLength(2);
    expect(within(labOnboardingFlowSurface).getByText("Progress state")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Progress unavailable")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Data/runtime")).toBeInTheDocument();
    expect(within(labOnboardingFlowSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("button")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("link")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(labOnboardingFlow).queryByRole("switch")).not.toBeInTheDocument();
    expect(labOnboardingFlow.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const setupChecklistGuide = within(mainSurface).getByRole("region", {
      name: "CaseProof setup checklist guide section"
    });
    expect(within(setupChecklistGuide).getByRole("heading", { name: "Setup Checklist Guide" })).toBeInTheDocument();
    expect(
      within(setupChecklistGuide).getByText("Read-only guide for what a trial lab should inspect after onboarding.")
    ).toBeInTheDocument();
    expect(within(setupChecklistGuide).getByText("Checklist guide")).toBeInTheDocument();
    const setupChecklistGuideSurface = within(setupChecklistGuide).getByRole("region", {
      name: "CaseProof setup checklist guide surface"
    });
    expect(within(setupChecklistGuideSurface).getByRole("heading", { name: "Checklist Path" })).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Checklist path")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Scan order")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Trial user view")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Self-serve")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Evidence to compare")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Visible")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Owner follow-up")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(
      within(setupChecklistGuideSurface).getByRole("heading", { name: "Checklist Boundaries" })
    ).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Checklist state")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Progress unavailable")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Setup actions")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Help runtime")).toBeInTheDocument();
    expect(within(setupChecklistGuideSurface).getByText("Off")).toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("button")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("link")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(setupChecklistGuide).queryByRole("switch")).not.toBeInTheDocument();
    expect(setupChecklistGuide.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const trialExecution = within(mainSurface).getByRole("region", {
      name: "CaseProof trial execution state section"
    });
    expect(within(trialExecution).getByRole("heading", { name: "Trial Execution State" })).toBeInTheDocument();
    expect(
      within(trialExecution).getByText("Closed-gate view of what a trial can inspect versus what is still not started.")
    ).toBeInTheDocument();
    expect(within(trialExecution).getAllByText("Not started")).toHaveLength(2);
    const controlledTrialState = within(trialExecution).getByRole("region", {
      name: "CaseProof controlled trial execution state"
    });
    expect(within(controlledTrialState).getByRole("heading", { name: "Execution State" })).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Trial scope")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Demo workspace only")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Trial account")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Trial user landing")).toBeInTheDocument();
    expect(within(controlledTrialState).getAllByText("Disabled")).toHaveLength(2);
    expect(
      within(controlledTrialState).getByText(
        "The guided participant landing remains closed until the internal synthetic claim-code path is available."
      )
    ).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Execution state")).toBeInTheDocument();
    expect(within(controlledTrialState).getByRole("heading", { name: "Controlled Pilot Gates" })).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Controlled staging")).toBeInTheDocument();
    expect(within(controlledTrialState).getAllByText("Closed gate")).toHaveLength(2);
    expect(within(controlledTrialState).getByText("External exchange")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Unavailable")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("AI help/runtime")).toBeInTheDocument();
    expect(within(controlledTrialState).getByText("Off")).toBeInTheDocument();
    expect(within(trialExecution).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialExecution).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialExecution).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialExecution).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialExecution).queryByRole("radio")).not.toBeInTheDocument();

    const trialEvaluation = within(mainSurface).getByRole("region", {
      name: "CaseProof trial evaluation section"
    });
    expect(within(trialEvaluation).getByRole("heading", { name: "Trial Evaluation" })).toBeInTheDocument();
    expect(
      within(trialEvaluation).getByText("Lab-facing readout for judging the synthetic demo without starting trial execution.")
    ).toBeInTheDocument();
    expect(within(trialEvaluation).getByText("Reviewable demo")).toBeInTheDocument();
    const trialEvaluationGuide = within(trialEvaluation).getByRole("region", {
      name: "CaseProof trial evaluation surface"
    });
    expect(within(trialEvaluationGuide).getByRole("heading", { name: "Evaluation Guide" })).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("What should I evaluate?")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Demo clarity")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("What evidence should I inspect?")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Synthetic proof")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("What questions remain?")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Trial fit")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Who owns the next step?")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Owner review")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByRole("heading", { name: "Evaluation Readout" })).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Demo value")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Reviewable")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Data safety")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Trial execution")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Not started")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Go-live path")).toBeInTheDocument();
    expect(within(trialEvaluationGuide).getByText("Closed gate")).toBeInTheDocument();
    const evaluationToScorecard = within(trialEvaluation).getByRole("region", {
      name: "Trial Evaluation to scorecard handoff"
    });
    expect(
      within(evaluationToScorecard).getByRole("button", { name: "Continue to Trial Evaluation Scorecard" })
    ).toBeInTheDocument();
    expect(within(trialEvaluation).getAllByRole("button")).toHaveLength(1);
    expect(within(trialEvaluation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialEvaluation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialEvaluation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialEvaluation).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialEvaluation).queryByRole("combobox")).not.toBeInTheDocument();

    const trialEvaluationScorecard = within(mainSurface).getByRole("region", {
      name: "CaseProof trial evaluation scorecard section"
    });
    expect(
      within(trialEvaluationScorecard).getByRole("heading", { name: "Trial Evaluation Scorecard" })
    ).toBeInTheDocument();
    expect(
      within(trialEvaluationScorecard).getByText(
        "Read-only scorecard for judging whether the synthetic demo is followable before owner review."
      )
    ).toBeInTheDocument();
    expect(within(trialEvaluationScorecard).getByText("Scorecard only")).toBeInTheDocument();
    const trialEvaluationScorecardSurface = within(trialEvaluationScorecard).getByRole("region", {
      name: "CaseProof trial evaluation scorecard surface"
    });
    expect(
      within(trialEvaluationScorecardSurface).getByRole("heading", { name: "Evaluation Signals" })
    ).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Workflow clarity")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Lab can follow")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Packet evidence")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Route blockers")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Owner follow-up")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(
      within(trialEvaluationScorecardSurface).getByRole("heading", { name: "Scorecard Boundaries" })
    ).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Score state")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Runtime path")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("AI help")).toBeInTheDocument();
    expect(within(trialEvaluationScorecardSurface).getByText("Off")).toBeInTheDocument();
    const scorecardToWorksheet = within(trialEvaluationScorecard).getByRole("region", {
      name: "Trial Evaluation Scorecard to worksheet handoff"
    });
    expect(
      within(scorecardToWorksheet).getByRole("button", { name: "Continue to Trial Review Worksheet" })
    ).toBeInTheDocument();
    expect(within(trialEvaluationScorecard).getAllByRole("button")).toHaveLength(1);
    expect(within(trialEvaluationScorecard).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialEvaluationScorecard).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialEvaluationScorecard).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialEvaluationScorecard).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialEvaluationScorecard).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialEvaluationScorecard.querySelector("form")).not.toBeInTheDocument();

    const trialReviewWorksheet = within(mainSurface).getByRole("region", {
      name: "CaseProof trial review worksheet section"
    });
    expect(within(trialReviewWorksheet).getByRole("heading", { name: "Trial Review Worksheet" })).toBeInTheDocument();
    expect(
      within(trialReviewWorksheet).getByText(
        "Static worksheet for carrying the scorecard into self-guided review without saving answers."
      )
    ).toBeInTheDocument();
    expect(within(trialReviewWorksheet).getByText("Worksheet only")).toBeInTheDocument();
    const trialReviewWorksheetSurface = within(trialReviewWorksheet).getByRole("region", {
      name: "CaseProof trial review worksheet surface"
    });
    expect(
      within(trialReviewWorksheetSurface).getByRole("heading", { name: "Review Worksheet" })
    ).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Followability check")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Observe only")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Evidence check")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Blocker check")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Owner handoff check")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Outside app")).toBeInTheDocument();
    expect(
      within(trialReviewWorksheetSurface).getByRole("heading", { name: "Worksheet Boundaries" })
    ).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Answer capture")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Not available")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Runtime action")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("AI/clinical")).toBeInTheDocument();
    expect(within(trialReviewWorksheetSurface).getByText("Off")).toBeInTheDocument();
    const worksheetToSelfReview = within(trialReviewWorksheet).getByRole("region", {
      name: "Trial Review Worksheet to self-guided review handoff"
    });
    expect(
      within(worksheetToSelfReview).getByRole("button", { name: "Continue to Self-Guided Review" })
    ).toBeInTheDocument();
    expect(within(trialReviewWorksheet).getAllByRole("button")).toHaveLength(1);
    expect(within(trialReviewWorksheet).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialReviewWorksheet).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialReviewWorksheet).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialReviewWorksheet).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialReviewWorksheet).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialReviewWorksheet.querySelector("form")).not.toBeInTheDocument();

    const selfGuidedReview = within(mainSurface).getByRole("region", {
      name: "CaseProof self-guided review section"
    });
    expect(within(selfGuidedReview).getByRole("heading", { name: "Self-Guided Review" })).toBeInTheDocument();
    expect(
      within(selfGuidedReview).getByText("Step-by-step script for reviewing the synthetic trial without Tina narrating.")
    ).toBeInTheDocument();
    expect(within(selfGuidedReview).getByText("Self-guided")).toBeInTheDocument();
    const selfGuidedReviewSurface = within(selfGuidedReview).getByRole("region", {
      name: "CaseProof self-guided trial review surface"
    });
    expect(within(selfGuidedReviewSurface).getByRole("heading", { name: "Review Script" })).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("1. Orient to workspace")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Demo workspace")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("2. Walk packet readiness")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("3. Inspect lab route posture")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("4. Confirm closed gates")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("5. Decide trial fit")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByRole("heading", { name: "Review Prompts" })).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Can a lab follow the flow?")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Is synthetic data obvious?")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Are blockers understandable?")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Is the next action clear?")).toBeInTheDocument();
    expect(within(selfGuidedReviewSurface).getByText("Human-owned")).toBeInTheDocument();
    const selfReviewToReadout = within(selfGuidedReview).getByRole("region", {
      name: "Self-Guided Review to readout handoff"
    });
    expect(
      within(selfReviewToReadout).getByRole("button", { name: "Continue to Review-To-Readout Handoff" })
    ).toBeInTheDocument();
    expect(within(selfGuidedReview).getAllByRole("button")).toHaveLength(1);
    expect(within(selfGuidedReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(selfGuidedReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(selfGuidedReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(selfGuidedReview).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(selfGuidedReview).queryByRole("combobox")).not.toBeInTheDocument();

    const reviewToReadoutHandoff = within(mainSurface).getByRole("region", {
      name: "CaseProof review to readout handoff section"
    });
    expect(
      within(reviewToReadoutHandoff).getByRole("heading", { name: "Review-To-Readout Handoff" })
    ).toBeInTheDocument();
    expect(
      within(reviewToReadoutHandoff).getByText(
        "Passive bridge from self-guided review into the trial readout without saving state."
      )
    ).toBeInTheDocument();
    expect(within(reviewToReadoutHandoff).getByText("Handoff only")).toBeInTheDocument();
    const reviewToReadoutHandoffSurface = within(reviewToReadoutHandoff).getByRole("region", {
      name: "CaseProof review to readout handoff surface"
    });
    expect(within(reviewToReadoutHandoffSurface).getByRole("heading", { name: "Handoff Steps" })).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Self-guided checkpoint")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Review complete")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Readout summary")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Prepare narrative")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Blocker translation")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Owner cue")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(
      within(reviewToReadoutHandoffSurface).getByRole("heading", { name: "Closed Handoff Actions" })
    ).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Saved readout")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Runtime transition")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Data boundary")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("AI boundary")).toBeInTheDocument();
    expect(within(reviewToReadoutHandoffSurface).getByText("Off")).toBeInTheDocument();
    const reviewToTrialReadout = within(reviewToReadoutHandoff).getByRole("region", {
      name: "Review-To-Readout Handoff to Trial Readout"
    });
    expect(
      within(reviewToTrialReadout).getByRole("button", { name: "Continue to Trial Readout" })
    ).toBeInTheDocument();
    expect(within(reviewToTrialReadout).getAllByRole("button")).toHaveLength(1);
    expect(within(reviewToReadoutHandoff).queryByRole("link")).not.toBeInTheDocument();
    expect(within(reviewToReadoutHandoff).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(reviewToReadoutHandoff).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(reviewToReadoutHandoff).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(reviewToReadoutHandoff).queryByRole("combobox")).not.toBeInTheDocument();
    expect(reviewToReadoutHandoff.querySelector("form")).not.toBeInTheDocument();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();

    const trialReadout = within(mainSurface).getByRole("region", {
      name: "CaseProof trial readout section"
    });
    expect(within(trialReadout).getByRole("heading", { name: "Trial Readout" })).toBeInTheDocument();
    expect(
      within(trialReadout).getByText("Progress snapshot for the synthetic demo before any staging decision.")
    ).toBeInTheDocument();
    expect(within(trialReadout).getByText("Progress snapshot")).toBeInTheDocument();
    const workspaceTrialReadout = within(trialReadout).getByRole("region", {
      name: "Synthetic workspace Trial Readout"
    });
    expect(within(workspaceTrialReadout).getByText("Workspace readout unavailable")).toBeInTheDocument();
    expect(within(workspaceTrialReadout).queryByRole("list")).not.toBeInTheDocument();
    expect(within(workspaceTrialReadout).queryByRole("button")).not.toBeInTheDocument();
    const reportBackSynthesis = within(trialReadout).getByRole("region", {
      name: "Saved trial report-back synthesis"
    });
    expect(within(reportBackSynthesis).getByRole("heading", { name: "Evaluator feedback synthesis" })).toBeInTheDocument();
    expect(within(reportBackSynthesis).getByText("Feedback synthesis unavailable")).toBeInTheDocument();
    expect(within(reportBackSynthesis).queryByRole("list")).not.toBeInTheDocument();
    expect(within(reportBackSynthesis).queryByRole("button")).not.toBeInTheDocument();
    const trialReadoutSurface = within(trialReadout).getByRole("region", {
      name: "CaseProof trial readout surface"
    });
    expect(within(trialReadoutSurface).getByRole("heading", { name: "Demo Progress" })).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Selected packet")).toBeInTheDocument();
    expect(
      within(trialReadoutSurface).getByText("Actor and workspace scope could not be verified.")
    ).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Review status")).toBeInTheDocument();
    expect(
      within(trialReadoutSurface).getByText("No selected-case review status is available.")
    ).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Route posture")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("No fallback route posture is shown.")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Next safe action")).toBeInTheDocument();
    expect(
      within(trialReadoutSurface).getByText("No action is suggested from unverified evidence.")
    ).toBeInTheDocument();
    expect(within(trialReadoutSurface).getAllByText("Unavailable").length).toBeGreaterThanOrEqual(4);
    expect(within(trialReadoutSurface).getByRole("heading", { name: "Owner Follow-Up" })).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Owner follow-up")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Staging ask")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Setup gaps")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Trial notes")).toBeInTheDocument();
    expect(within(trialReadoutSurface).getByText("Outside app")).toBeInTheDocument();
    const readoutToReportBack = within(trialReadout).getByRole("region", {
      name: "Trial Readout to report-back handoff"
    });
    expect(
      within(readoutToReportBack).getByRole("heading", { name: "Prepare the trial report-back" })
    ).toBeInTheDocument();
    expect(within(readoutToReportBack).getByText("Optional report-back path")).toBeInTheDocument();
    expect(
      within(readoutToReportBack).getByText(
        "The checklist may save only five fixed synthetic choices. No free text, acceptance, decision, or approval is captured."
      )
    ).toBeInTheDocument();
    expect(
      within(readoutToReportBack).getByRole("button", { name: "Open Report-Back Checklist" })
    ).toBeInTheDocument();
    const readoutToDecisionHandoff = within(trialReadout).getByRole("region", {
      name: "Trial Readout to decision brief handoff"
    });
    expect(within(readoutToDecisionHandoff).getByText("Owner decision path")).toBeInTheDocument();
    expect(
      within(readoutToDecisionHandoff).getByRole("heading", { name: "Frame the owner decision" })
    ).toBeInTheDocument();
    expect(
      within(readoutToDecisionHandoff).getByText(
        "Decision framing only. Nothing is saved, approved, submitted, or started."
      )
    ).toBeInTheDocument();
    expect(
      within(readoutToDecisionHandoff).getByRole("button", {
        name: "Continue to Readout-To-Decision Brief"
      })
    ).toBeInTheDocument();
    expect(within(trialReadout).getAllByRole("button")).toHaveLength(2);
    expect(within(trialReadout).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialReadout).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialReadout).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialReadout).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialReadout).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialReadout.querySelector("form")).not.toBeInTheDocument();

    const readoutToDecisionBrief = within(mainSurface).getByRole("region", {
      name: "CaseProof readout to decision brief section"
    });
    expect(
      within(readoutToDecisionBrief).getByRole("heading", { name: "Readout-To-Decision Brief" })
    ).toBeInTheDocument();
    expect(
      within(readoutToDecisionBrief).getByText(
        "Passive bridge from trial readout into owner decision framing without saving decisions."
      )
    ).toBeInTheDocument();
    expect(within(readoutToDecisionBrief).getByText("Decision prep only")).toBeInTheDocument();
    const readoutToDecisionBriefSurface = within(readoutToDecisionBrief).getByRole("region", {
      name: "CaseProof readout to decision brief surface"
    });
    expect(within(readoutToDecisionBriefSurface).getByRole("heading", { name: "Decision Prep" })).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Readout checkpoint")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Summarized")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Decision framing")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Owner question")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Scope cue")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Scope only")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Evidence cue")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Synthetic proof")).toBeInTheDocument();
    expect(
      within(readoutToDecisionBriefSurface).getByRole("heading", { name: "Closed Decision Actions" })
    ).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Decision capture")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Staging transition")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Not started")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("AI/PHI")).toBeInTheDocument();
    expect(within(readoutToDecisionBriefSurface).getByText("Off")).toBeInTheDocument();
    const decisionBriefHandoff = within(readoutToDecisionBrief).getByRole("region", {
      name: "Readout-To-Decision Brief to Trial Decision Brief"
    });
    expect(
      within(decisionBriefHandoff).getByRole("heading", { name: "Review the decision inputs" })
    ).toBeInTheDocument();
    expect(
      within(decisionBriefHandoff).getByText(
        "Viewing aid only. No decision, signoff, approval, or staging transition is created."
      )
    ).toBeInTheDocument();
    expect(
      within(decisionBriefHandoff).getByRole("button", { name: "Continue to Trial Decision Brief" })
    ).toBeInTheDocument();
    expect(within(readoutToDecisionBrief).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readoutToDecisionBrief).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readoutToDecisionBrief).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readoutToDecisionBrief).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(readoutToDecisionBrief).queryByRole("combobox")).not.toBeInTheDocument();
    expect(readoutToDecisionBrief.querySelector("form")).not.toBeInTheDocument();

    const trialDecisionBrief = within(mainSurface).getByRole("region", {
      name: "CaseProof trial decision brief section"
    });
    expect(within(trialDecisionBrief).getByRole("heading", { name: "Trial Decision Brief" })).toBeInTheDocument();
    expect(
      within(trialDecisionBrief).getByText("Owner-facing summary of whether the synthetic demo is ready to scope staging.")
    ).toBeInTheDocument();
    expect(within(trialDecisionBrief).getByText("Decision not saved")).toBeInTheDocument();
    const trialDecisionBriefSurface = within(trialDecisionBrief).getByRole("region", {
      name: "CaseProof trial decision brief surface"
    });
    expect(within(trialDecisionBriefSurface).getByRole("heading", { name: "Decision Inputs" })).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Demo followability")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Reviewable")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Evidence posture")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Route blockers")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Visible")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Gate posture")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByRole("heading", { name: "Decision Boundary" })).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Decision owner")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Decision state")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Not saved")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Allowed next")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Scope only")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Blocked outcomes")).toBeInTheDocument();
    expect(within(trialDecisionBriefSurface).getByText("Still blocked")).toBeInTheDocument();
    const scopeBriefHandoff = within(trialDecisionBrief).getByRole("region", {
      name: "Trial Decision Brief to staging scope handoff"
    });
    expect(
      within(scopeBriefHandoff).getByRole("heading", { name: "Define the staging question" })
    ).toBeInTheDocument();
    expect(
      within(scopeBriefHandoff).getByText(
        "Scope guidance only. No request, schedule, approval, or staging state is created."
      )
    ).toBeInTheDocument();
    expect(
      within(scopeBriefHandoff).getByRole("button", { name: "Continue to Controlled Staging Scope Brief" })
    ).toBeInTheDocument();
    expect(within(trialDecisionBrief).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialDecisionBrief).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialDecisionBrief).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialDecisionBrief).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialDecisionBrief).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialDecisionBrief.querySelector("form")).not.toBeInTheDocument();

    const controlledStagingScopeBrief = within(mainSurface).getByRole("region", {
      name: "CaseProof controlled staging scope brief section"
    });
    expect(
      within(controlledStagingScopeBrief).getByRole("heading", { name: "Controlled Staging Scope Brief" })
    ).toBeInTheDocument();
    expect(
      within(controlledStagingScopeBrief).getByText(
        "Read-only staging-scope preview before any controlled staging demo can start."
      )
    ).toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).getByText("Scope only")).toBeInTheDocument();
    const controlledStagingScopeSurface = within(controlledStagingScopeBrief).getByRole("region", {
      name: "CaseProof controlled staging scope brief surface"
    });
    expect(within(controlledStagingScopeSurface).getByRole("heading", { name: "Scope Inputs" })).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Scope question")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Define only")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Demo candidate")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Workspace need")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Disabled")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Evidence owner")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByRole("heading", { name: "Exclusions" })).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Staging start")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Not started")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("AI and PHI")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Off")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Pilot path")).toBeInTheDocument();
    expect(within(controlledStagingScopeSurface).getByText("Separate gate")).toBeInTheDocument();
    const stagingReadinessHandoff = within(controlledStagingScopeBrief).getByRole("region", {
      name: "Controlled Staging Scope Brief to staging readiness handoff"
    });
    expect(
      within(stagingReadinessHandoff).getByRole("heading", { name: "Inspect staging readiness" })
    ).toBeInTheDocument();
    expect(
      within(stagingReadinessHandoff).getByText(
        "Readiness guidance only. Staging remains closed and no checklist or decision is saved."
      )
    ).toBeInTheDocument();
    expect(
      within(stagingReadinessHandoff).getByRole("button", { name: "Continue to Controlled Staging Readiness" })
    ).toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).queryByRole("link")).not.toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(controlledStagingScopeBrief).queryByRole("combobox")).not.toBeInTheDocument();
    expect(controlledStagingScopeBrief.querySelector("form")).not.toBeInTheDocument();

    const controlledStagingReadiness = within(mainSurface).getByRole("region", {
      name: "CaseProof controlled staging readiness section"
    });
    expect(
      within(controlledStagingReadiness).getByRole("heading", { name: "Controlled Staging Readiness" })
    ).toBeInTheDocument();
    expect(
      within(controlledStagingReadiness).getByText(
        "Closed-gate checklist for what must be true before a controlled staging demo."
      )
    ).toBeInTheDocument();
    expect(within(controlledStagingReadiness).getByText("Closed gate")).toBeInTheDocument();
    const controlledStagingSurface = within(controlledStagingReadiness).getByRole("region", {
      name: "CaseProof controlled staging readiness surface"
    });
    expect(within(controlledStagingSurface).getByRole("heading", { name: "Staging Readiness" })).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Demo review evidence")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Review first")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Workspace scope")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Disabled")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Account/lab proof")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("1 scope / 1 lab")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Route posture")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByRole("heading", { name: "Staging Gates" })).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Owner staging decision")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Required")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Data boundary")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Pilot promotion")).toBeInTheDocument();
    expect(within(controlledStagingSurface).getByText("Separate gate")).toBeInTheDocument();
    const stagingDemoReadinessHandoff = within(controlledStagingReadiness).getByRole("region", {
      name: "Controlled Staging Readiness to staging demo readiness"
    });
    expect(within(stagingDemoReadinessHandoff).getByRole("button", {
      name: "Continue to Controlled Staging Demo Readiness"
    })).toBeInTheDocument();
    expect(within(controlledStagingReadiness).getAllByRole("button")).toHaveLength(1);
    expect(within(controlledStagingReadiness).queryByRole("link")).not.toBeInTheDocument();
    expect(within(controlledStagingReadiness).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(controlledStagingReadiness).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(controlledStagingReadiness).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(controlledStagingReadiness).queryByRole("combobox")).not.toBeInTheDocument();
    expect(controlledStagingReadiness.querySelector("form")).not.toBeInTheDocument();

    const controlledStagingDemoReadiness = within(mainSurface).getByRole("region", {
      name: "CaseProof controlled staging demo readiness section"
    });
    expect(
      within(controlledStagingDemoReadiness).getByRole("heading", { name: "Controlled Staging Demo Readiness" })
    ).toBeInTheDocument();
    expect(
      within(controlledStagingDemoReadiness).getByText(
        "Browser-session walkthrough for the current actor-owned synthetic workspace and fixed packet."
      )
    ).toBeInTheDocument();
    const controlledStagingDemoSurface = within(controlledStagingDemoReadiness).getByRole("region", {
      name: "CaseProof controlled staging demo readiness surface"
    });
    expect(within(controlledStagingDemoSurface).getByText("Packet unavailable")).toBeInTheDocument();
    expect(within(controlledStagingDemoSurface).getByText("0 of 4 complete")).toBeInTheDocument();
    expect(
      within(controlledStagingDemoSurface).getByText(
        "Workspace required. Start from an active actor-owned synthetic workspace."
      )
    ).toBeInTheDocument();
    expect(within(controlledStagingDemoSurface).getByRole("group", { name: "Session checkpoints" })).toBeDisabled();
    expect(within(controlledStagingDemoSurface).getAllByRole("checkbox")).toHaveLength(4);
    for (const checkbox of within(controlledStagingDemoSurface).getAllByRole("checkbox")) {
      expect(checkbox).toBeDisabled();
    }
    expect(
      within(controlledStagingDemoSurface).getByText(
        "This browser-session walkthrough is not independent smoke proof, saved staging evidence, approval, deployment, or production authorization."
      )
    ).toBeInTheDocument();
    expect(within(controlledStagingDemoSurface).getByRole("button", { name: "Reset rehearsal" })).toBeDisabled();
    const stagingDemoReviewHandoff = within(controlledStagingDemoReadiness).getByRole("region", {
      name: "Controlled Staging Demo Readiness to demo review"
    });
    expect(within(stagingDemoReviewHandoff).getByRole("button", {
      name: "Continue to Controlled Staging Demo Review"
    })).toBeInTheDocument();
    expect(within(controlledStagingDemoReadiness).getAllByRole("button")).toHaveLength(2);
    expect(within(controlledStagingDemoReadiness).queryByRole("link")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReadiness).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReadiness).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReadiness).queryByRole("combobox")).not.toBeInTheDocument();
    expect(controlledStagingDemoReadiness.querySelector("form")).not.toBeInTheDocument();

    const controlledStagingDemoReview = within(mainSurface).getByRole("region", {
      name: "CaseProof controlled staging demo review section"
    });
    expect(
      within(controlledStagingDemoReview).getByRole("heading", { name: "Controlled Staging Demo Review" })
    ).toBeInTheDocument();
    expect(
      within(controlledStagingDemoReview).getByText(
        "Passive review packet for what a controlled staging demo would prove before pilot gates."
      )
    ).toBeInTheDocument();
    expect(within(controlledStagingDemoReview).getByText("Review only")).toBeInTheDocument();
    const controlledStagingDemoReviewSurface = within(controlledStagingDemoReview).getByRole("region", {
      name: "CaseProof controlled staging demo review surface"
    });
    expect(
      within(controlledStagingDemoReviewSurface).getByRole("heading", { name: "Demo Review Packet" })
    ).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Review packet")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Lab feedback")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Outside app")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Support rehearsal")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Named only")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Pilot question")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Later gate")).toBeInTheDocument();
    expect(
      within(controlledStagingDemoReviewSurface).getByRole("heading", { name: "Review Boundaries" })
    ).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Saved findings")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("None")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Execution path")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("AI and clinical")).toBeInTheDocument();
    expect(within(controlledStagingDemoReviewSurface).getByText("Off")).toBeInTheDocument();
    const productionPilotPathHandoff = within(controlledStagingDemoReview).getByRole("region", {
      name: "Controlled Staging Demo Review to production pilot path"
    });
    expect(within(productionPilotPathHandoff).getByRole("button", {
      name: "Continue to Production Pilot Path"
    })).toBeInTheDocument();
    expect(within(controlledStagingDemoReview).getAllByRole("button")).toHaveLength(1);
    expect(within(controlledStagingDemoReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReview).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(controlledStagingDemoReview).queryByRole("combobox")).not.toBeInTheDocument();
    expect(controlledStagingDemoReview.querySelector("form")).not.toBeInTheDocument();

    const productionPilotPath = within(mainSurface).getByRole("region", {
      name: "CaseProof production pilot path section"
    });
    expect(within(productionPilotPath).getByRole("heading", { name: "Production Pilot Path" })).toBeInTheDocument();
    expect(
      within(productionPilotPath).getByText(
        "Closed production path for what must be proven after staging before any pilot."
      )
    ).toBeInTheDocument();
    expect(within(productionPilotPath).getByText("Pilot closed")).toBeInTheDocument();
    const productionPilotSurface = within(productionPilotPath).getByRole("region", {
      name: "CaseProof production pilot path surface"
    });
    expect(within(productionPilotSurface).getByRole("heading", { name: "Pilot Path" })).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Staging outcome")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Required first")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Owner go/no-go")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Not granted")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Pilot scope")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("One-case gate")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Evidence package")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByRole("heading", { name: "Pilot Gates" })).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("PHI approval")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Production flag")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Off")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Operational exchange")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Rollback/support")).toBeInTheDocument();
    expect(within(productionPilotSurface).getByText("Required")).toBeInTheDocument();
    const pilotEvidenceChecklistHandoff = within(productionPilotPath).getByRole("region", {
      name: "Production Pilot Path to pilot evidence checklist"
    });
    expect(within(pilotEvidenceChecklistHandoff).getByRole("button", {
      name: "Continue to Pilot Evidence Checklist"
    })).toBeInTheDocument();
    expect(within(productionPilotPath).getAllByRole("button")).toHaveLength(1);
    expect(within(productionPilotPath).queryByRole("link")).not.toBeInTheDocument();
    expect(within(productionPilotPath).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(productionPilotPath).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(productionPilotPath).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(productionPilotPath).queryByRole("combobox")).not.toBeInTheDocument();
    expect(productionPilotPath.querySelector("form")).not.toBeInTheDocument();

    const pilotEvidenceChecklist = within(mainSurface).getByRole("region", {
      name: "CaseProof pilot evidence checklist section"
    });
    expect(
      within(pilotEvidenceChecklist).getByRole("heading", { name: "Pilot Evidence Checklist" })
    ).toBeInTheDocument();
    expect(
      within(pilotEvidenceChecklist).getByText("Read-only proof list for what an owner would review before a pilot.")
    ).toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).getByText("Evidence only")).toBeInTheDocument();
    const pilotEvidenceSurface = within(pilotEvidenceChecklist).getByRole("region", {
      name: "CaseProof pilot evidence checklist surface"
    });
    expect(within(pilotEvidenceSurface).getByRole("heading", { name: "Evidence Checklist" })).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Demo proof")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Available")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Staging proof")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Owner-held")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("PHI gate proof")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Rollback/support proof")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Required")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByRole("heading", { name: "Handoff Boundaries" })).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Owner GO")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Not granted")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Pilot start")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Blocked")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Production flag")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Off")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Runtime path")).toBeInTheDocument();
    expect(within(pilotEvidenceSurface).getByText("Unavailable")).toBeInTheDocument();
    const productionPilotGateReviewHandoff = within(pilotEvidenceChecklist).getByRole("region", {
      name: "Pilot Evidence Checklist to production pilot gate review"
    });
    expect(within(productionPilotGateReviewHandoff).getByRole("button", {
      name: "Continue to Production Pilot Gate Review"
    })).toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).getAllByRole("button")).toHaveLength(1);
    expect(within(pilotEvidenceChecklist).queryByRole("link")).not.toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(pilotEvidenceChecklist).queryByRole("combobox")).not.toBeInTheDocument();
    expect(pilotEvidenceChecklist.querySelector("form")).not.toBeInTheDocument();

    const productionPilotGateReview = within(mainSurface).getByRole("region", {
      name: "CaseProof production pilot gate review section"
    });
    expect(
      within(productionPilotGateReview).getByRole("heading", { name: "Production Pilot Gate Review" })
    ).toBeInTheDocument();
    expect(
      within(productionPilotGateReview).getByText(
        "Read-only gate review for what must stay owner-held before any limited pilot."
      )
    ).toBeInTheDocument();
    expect(within(productionPilotGateReview).getByText("Gate closed")).toBeInTheDocument();
    const productionPilotGateSurface = within(productionPilotGateReview).getByRole("region", {
      name: "CaseProof production pilot gate review surface"
    });
    expect(
      within(productionPilotGateSurface).getByRole("heading", { name: "Gate Review Packet" })
    ).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Staging review")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Owner-reviewed")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Pilot candidate")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Not nominated")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Production packet")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Not assembled")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Support plan")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Required")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByRole("heading", { name: "Launch Boundaries" })).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Gate decision")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Outside app")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("PHI entry")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Closed")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Runtime switch")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Off")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Pilot launch")).toBeInTheDocument();
    expect(within(productionPilotGateSurface).getByText("Blocked")).toBeInTheDocument();
    const pilotGateNextActionHandoff = within(productionPilotGateReview).getByRole("region", {
      name: "Production Pilot Gate Review to pilot gate next action"
    });
    expect(within(pilotGateNextActionHandoff).getByRole("button", {
      name: "Continue to Pilot Gate Next Action"
    })).toBeInTheDocument();
    expect(within(productionPilotGateReview).getAllByRole("button")).toHaveLength(1);
    expect(within(productionPilotGateReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(productionPilotGateReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(productionPilotGateReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(productionPilotGateReview).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(productionPilotGateReview).queryByRole("combobox")).not.toBeInTheDocument();
    expect(productionPilotGateReview.querySelector("form")).not.toBeInTheDocument();

    const pilotGateNextAction = within(mainSurface).getByRole("region", {
      name: "CaseProof pilot gate next action section"
    });
    expect(within(pilotGateNextAction).getByRole("heading", { name: "Pilot Gate Next Action" })).toBeInTheDocument();
    expect(
      within(pilotGateNextAction).getByText(
        "Read-only next step for the closed production pilot gate; no pilot can start here."
      )
    ).toBeInTheDocument();
    expect(within(pilotGateNextAction).getByText("Owner-held")).toBeInTheDocument();
    const pilotGateNextActionSurface = within(pilotGateNextAction).getByRole("region", {
      name: "CaseProof pilot gate next action surface"
    });
    expect(
      within(pilotGateNextActionSurface).getByRole("heading", { name: "Next Action Packet" })
    ).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Owner packet")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Prepare outside app")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Missing proof")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Name only")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Lab follow-up")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Human-owned")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Pilot posture")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Gate closed")).toBeInTheDocument();
    expect(
      within(pilotGateNextActionSurface).getByRole("heading", { name: "Closed Runtime Actions" })
    ).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Saved next step")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("None")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Pilot request")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Runtime change")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Off")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Data scope")).toBeInTheDocument();
    expect(within(pilotGateNextActionSurface).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(pilotGateNextAction).getByRole("button", {
      name: "Continue to Trial Outcome Brief"
    })).toBeInTheDocument();
    expect(within(pilotGateNextAction).getAllByRole("button")).toHaveLength(1);
    expect(within(pilotGateNextAction).queryByRole("link")).not.toBeInTheDocument();
    expect(within(pilotGateNextAction).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(pilotGateNextAction).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(pilotGateNextAction).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(pilotGateNextAction).queryByRole("combobox")).not.toBeInTheDocument();
    expect(pilotGateNextAction.querySelector("a,input,select,textarea,form")).toBeNull();

    const trialOutcomeBrief = within(mainSurface).getByRole("region", {
      name: "CaseProof trial outcome brief section"
    });
    expect(within(trialOutcomeBrief).getByRole("heading", { name: "Trial Outcome Brief" })).toBeInTheDocument();
    expect(
      within(trialOutcomeBrief).getByText(
        "Read-only wrap-up of what the synthetic trial demonstrates and what still blocks staging or pilot."
      )
    ).toBeInTheDocument();
    expect(within(trialOutcomeBrief).getByText("Outcome only")).toBeInTheDocument();
    const trialOutcomeSurface = within(trialOutcomeBrief).getByRole("region", {
      name: "CaseProof trial outcome brief surface"
    });
    expect(within(trialOutcomeSurface).getByRole("heading", { name: "Outcome Signals" })).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Demo outcome")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Reviewable")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Trial fit")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Owner review")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Evidence posture")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Synthetic proof")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Staging path")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Defined only")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByRole("heading", { name: "Still Blocked" })).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Approval")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Not granted")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Runtime")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Unavailable")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Production")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Closed gate")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("AI and clinical")).toBeInTheDocument();
    expect(within(trialOutcomeSurface).getByText("Off")).toBeInTheDocument();
    expect(within(trialOutcomeBrief).getByRole("button", {
      name: "Continue to Trial Setup Handoff"
    })).toBeInTheDocument();
    expect(within(trialOutcomeBrief).getAllByRole("button")).toHaveLength(1);
    expect(within(trialOutcomeBrief).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialOutcomeBrief).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialOutcomeBrief).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialOutcomeBrief).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialOutcomeBrief).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialOutcomeBrief.querySelector("form")).not.toBeInTheDocument();

    const guidedOnboarding = within(mainSurface).getByRole("region", {
      name: "CaseProof guided onboarding section"
    });
    expect(within(guidedOnboarding).getByRole("heading", { name: "Guided Onboarding" })).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Static first-visit guidance for a synthetic trial user.")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Guided tour")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("First screen")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Start here")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Demo walkthrough")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Synthetic tour")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Lab review posture")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Minimized")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Owner handoff")).toBeInTheDocument();
    expect(within(guidedOnboarding).getByText("Gate review")).toBeInTheDocument();
    expect(within(guidedOnboarding).queryByRole("button")).not.toBeInTheDocument();
    expect(within(guidedOnboarding).queryByRole("link")).not.toBeInTheDocument();
    expect(within(guidedOnboarding).queryByRole("textbox")).not.toBeInTheDocument();

    const readiness = within(mainSurface).getByRole("region", { name: "CaseProof readiness status" });
    expect(within(readiness).getByText("CaseProof readiness")).toBeInTheDocument();
    expect(within(readiness).getAllByText("Local development").length).toBeGreaterThan(0);
    expect(within(readiness).getByText("Backend")).toBeInTheDocument();
    expect(within(readiness).getByText("Connected")).toBeInTheDocument();
    expect(within(readiness).getByText("Account scope")).toBeInTheDocument();
    expect(within(readiness).getByText("1 active")).toBeInTheDocument();
    expect(within(readiness).getByText("Lab directory")).toBeInTheDocument();
    expect(within(readiness).getByText("1 entry")).toBeInTheDocument();
    expect(within(readiness).getByText("Draft exchange")).toBeInTheDocument();
    expect(within(readiness).getByText("Gated off")).toBeInTheDocument();
    expect(within(readiness).getByText("Safeguards")).toBeInTheDocument();
    expect(within(readiness).getByText("Locked")).toBeInTheDocument();

    const accountsAndLabs = within(mainSurface).getByRole("region", { name: "CaseProof accounts and labs" });
    const accounts = within(accountsAndLabs).getByRole("region", { name: "CaseProof accounts section" });
    expect(within(accounts).getByRole("heading", { name: "Accounts" })).toBeInTheDocument();
    expect(within(accounts).getByText("doctor office")).toBeInTheDocument();
    expect(within(accounts).getByText("operator")).toBeInTheDocument();
    const labs = within(accountsAndLabs).getByRole("region", { name: "CaseProof labs section" });
    expect(within(labs).getByRole("heading", { name: "Labs" })).toBeInTheDocument();
    expect(within(labs).getByText("0 verified / 1 manual packet / 0 seamless candidates")).toBeInTheDocument();
    expect(within(labs).getByText("Synthetic Review Lab")).toBeInTheDocument();
    expect(within(labs).getByText("Human review only")).toBeInTheDocument();
    expect(within(labs).getByText(/seamless exchange is unavailable/i)).toBeInTheDocument();
    expect(within(labs).getByText("Read-only")).toBeInTheDocument();

    const workflow = within(mainSurface).getByRole("region", { name: "CaseProof synthetic demo workflow section" });
    expect(within(workflow).getByRole("heading", { name: "Synthetic Demo Workflow" })).toBeInTheDocument();
    expect(within(workflow).getByText("Clinic capture")).toBeInTheDocument();
    expect(within(workflow).getByText("Completeness review")).toBeInTheDocument();
    expect(within(workflow).getByText("Manual packet candidate")).toBeInTheDocument();
    expect(within(workflow).getByText("Universal packet preview")).toBeInTheDocument();
    const demoWalkthrough = within(workflow).getByRole("region", {
      name: "CaseProof synthetic demo walkthrough"
    });
    expect(within(demoWalkthrough).getByRole("heading", { name: "Demo Walkthrough" })).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("1. Start in demo workspace")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("2. Check packet readiness")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("3. Review missing info")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("4. Preview route blockers")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("5. Confirm next safe action")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByRole("heading", { name: "Demo Guardrails" })).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Demo data")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Delivery")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Unavailable")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("AI")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Not running")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Trial result")).toBeInTheDocument();
    expect(within(demoWalkthrough).getByText("Readiness preview")).toBeInTheDocument();
    expect(within(demoWalkthrough).queryByRole("button")).not.toBeInTheDocument();
    expect(within(demoWalkthrough).queryByRole("link")).not.toBeInTheDocument();
    expect(within(demoWalkthrough).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(demoWalkthrough).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(demoWalkthrough).queryByRole("radio")).not.toBeInTheDocument();

    const syntheticDemoJourney = within(workflow).getByRole("region", {
      name: "CaseProof synthetic demo journey"
    });
    expect(
      within(syntheticDemoJourney).getByRole("heading", { name: "Synthetic Demo Journey" })
    ).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("1. Synthetic clinic")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Demo account")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("2. Synthetic lab")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("1 entry")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("3. Demo case packet")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("4. Missing-info draft")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Draft only")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("5. Exchange draft")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("6. Human review")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("7. Next safe action")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByRole("heading", { name: "Journey Boundaries" })).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Demo data source")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Generated only")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Runtime actions")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Sample workspace only")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Decision state")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Not saved")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Owner handoff")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).getByText("Outside app")).toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("button")).not.toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("link")).not.toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(syntheticDemoJourney).queryByRole("combobox")).not.toBeInTheDocument();
    expect(syntheticDemoJourney.querySelector("form")).not.toBeInTheDocument();

    const trialReportBackChecklist = within(workflow).getByRole("region", {
      name: "CaseProof trial report-back checklist"
    });
    expect(
      within(trialReportBackChecklist).getByRole("heading", { name: "Trial Report-Back Checklist" })
    ).toBeInTheDocument();
    for (const prompt of [
      "Synthetic workflow entry",
      "Packet evidence",
      "Missing-information cue",
      "Route and owner posture",
      "Trial readout"
    ]) {
      const group = within(trialReportBackChecklist).getByRole("group", { name: prompt });
      expect(within(group).getByRole("radio", { name: "Unanswered" })).toBeChecked();
      expect(within(group).getByRole("radio", { name: "Clear" })).toBeDisabled();
      expect(within(group).getByRole("radio", { name: "Needs follow-up" })).toBeDisabled();
    }
    expect(within(trialReportBackChecklist).getAllByRole("radio")).toHaveLength(15);
    expect(within(trialReportBackChecklist).getByText("0 of 5 answered")).toBeInTheDocument();
    expect(
      within(trialReportBackChecklist).getByText(
        "Save remains locked until exact onboarding 4 of 4 and review 15 of 15 are recorded."
      )
    ).toBeInTheDocument();
    expect(within(trialReportBackChecklist).getByRole("button", { name: "Save report-back" })).toBeDisabled();
    expect(within(trialReportBackChecklist).getByText(/Synthetic only\. No free text/u)).toBeInTheDocument();
    expect(within(trialReportBackChecklist).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialReportBackChecklist).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialReportBackChecklist).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialReportBackChecklist).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialReportBackChecklist.querySelector('input:not([type="radio"]),select,textarea,a')).toBeNull();

    const reportBackToReadiness = within(workflow).getByRole("region", {
      name: "Trial Report-Back to readiness questions handoff"
    });
    expect(
      within(reportBackToReadiness).getByRole("heading", { name: "Frame the trial readiness questions" })
    ).toBeInTheDocument();
    expect(within(reportBackToReadiness).getByText("Next review step")).toBeInTheDocument();
    expect(
      within(reportBackToReadiness).getByText(
        "Question guide only. No response, note, acceptance, decision, staging scope, or approval is captured."
      )
    ).toBeInTheDocument();
    expect(
      within(reportBackToReadiness).getByRole("button", { name: "Open Trial Readiness Questions" })
    ).toBeInTheDocument();

    const trialReadinessQuestions = within(workflow).getByRole("region", {
      name: "CaseProof trial readiness questions"
    });
    expect(
      trialReportBackChecklist.compareDocumentPosition(reportBackToReadiness) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      reportBackToReadiness.compareDocumentPosition(trialReadinessQuestions) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      within(trialReadinessQuestions).getByRole("heading", { name: "Trial Readiness Questions" })
    ).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Can the lab follow the story?")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Ask after demo")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Which setup gaps remain?")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Name gaps")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Is controlled staging worth scoping?")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Owner question")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("What should stay closed?")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Confirm gates")).toBeInTheDocument();
    expect(
      within(trialReadinessQuestions).getByRole("heading", { name: "Question Boundaries" })
    ).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Answers")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Not captured")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Trial next step")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Human-owned")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Approval state")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Not granted")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialReadinessQuestions).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialReadinessQuestions.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const readinessToEvaluation = within(workflow).getByRole("region", {
      name: "Trial Readiness Questions to evaluation handoff"
    });
    expect(
      within(readinessToEvaluation).getByRole("heading", { name: "Review the trial evaluation" })
    ).toBeInTheDocument();
    expect(within(readinessToEvaluation).getByText("Next review step")).toBeInTheDocument();
    expect(
      within(readinessToEvaluation).getByText(
        "Viewing aid only. No response, score, note, decision, staging scope, approval, or runtime action is captured."
      )
    ).toBeInTheDocument();
    expect(
      within(readinessToEvaluation).getByRole("button", { name: "Continue to Trial Evaluation" })
    ).toBeInTheDocument();
    expect(
      trialReadinessQuestions.compareDocumentPosition(readinessToEvaluation) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    const packetSummary = within(mainSurface).getByRole("region", { name: "CaseProof synthetic packet summary" });
    expect(within(packetSummary).getByText("Synthetic packet proof")).toBeInTheDocument();
    expect(within(packetSummary).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(packetSummary).getByText("Workflow")).toBeInTheDocument();
    expect(within(packetSummary).getByText("Packet overview")).toBeInTheDocument();
    expect(within(packetSummary).getByText("Human review")).toBeInTheDocument();

    const casePackets = within(mainSurface).getByRole("region", { name: "CaseProof case packets section" });
    expect(within(casePackets).getByRole("heading", { name: "Case Packets" })).toBeInTheDocument();
    const casePacketEvidencePreview = within(casePackets).getByRole("region", {
      name: "CaseProof case packet evidence preview"
    });
    expect(
      within(casePacketEvidencePreview).getByRole("heading", { name: "Case Packet Evidence Preview" })
    ).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Selected packet")).toBeInTheDocument();
    expect(
      within(casePacketEvidencePreview).getByText(
        "Actor and workspace scope could not be verified, so no packet evidence is shown."
      )
    ).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Minimized facts")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Requirement proof")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Human review cue")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByRole("heading", { name: "Evidence Boundaries" })).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Evidence source")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Approval")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Runtime path")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Storage and sending")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Not granted")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).getByText("Closed")).toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(casePacketEvidencePreview).queryByRole("combobox")).not.toBeInTheDocument();
    expect(casePacketEvidencePreview.querySelector("a,button,input,select,textarea,form")).toBeNull();
    expect(within(casePackets).getAllByText("Selected packet").length).toBeGreaterThanOrEqual(2);
    expect(within(casePackets).getAllByText("Unavailable").length).toBeGreaterThanOrEqual(4);
    expect(
      within(casePackets).getByText("No fallback packet facts are shown when actor or workspace scope cannot be verified.")
    ).toBeInTheDocument();
    expect(within(casePackets).getByText("No fallback requirement rows are shown.")).toBeInTheDocument();

    const missingAndDrafts = within(mainSurface).getByRole("region", { name: "CaseProof missing info and exchange drafts" });
    const missingInfo = within(missingAndDrafts).getByRole("region", { name: "CaseProof missing info section" });
    expect(within(missingInfo).getByRole("heading", { name: "Missing Info" })).toBeInTheDocument();
    expect(within(missingInfo).getAllByText("Selected packet").length).toBeGreaterThan(0);
    expect(within(missingInfo).getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(within(missingInfo).getByText("No fallback missing-information cue is shown.")).toBeInTheDocument();
    expect(within(missingInfo).getByText("Missing-info draft only")).toBeInTheDocument();
    const missingInfoInterpretation = within(missingInfo).getByRole("region", {
      name: "CaseProof missing info interpretation surface"
    });
    expect(
      within(missingInfoInterpretation).getByRole("heading", { name: "Missing Info Interpretation" })
    ).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Selected packet")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Missing information")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Reviewer action")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Human-review scope could not be verified.")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Next safe action")).toBeInTheDocument();
    expect(
      within(missingInfoInterpretation).getByRole("heading", { name: "Interpretation Boundaries" })
    ).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Request state")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Draft only")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Delivery")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Decision state")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Not saved")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Data scope")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("button")).not.toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(missingInfoInterpretation).queryByRole("combobox")).not.toBeInTheDocument();
    expect(missingInfoInterpretation.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const exchangeDrafts = within(missingAndDrafts).getByRole("region", { name: "CaseProof external exchange drafts section" });
    expect(within(exchangeDrafts).getByRole("heading", { name: "External Exchange Drafts" })).toBeInTheDocument();
    expect(within(exchangeDrafts).getAllByText("Selected packet").length).toBeGreaterThan(0);
    expect(within(exchangeDrafts).getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(within(exchangeDrafts).getAllByText("No fallback route posture is shown.").length).toBeGreaterThan(0);
    expect(within(exchangeDrafts).getByText("Human owner")).toBeInTheDocument();
    const exchangeDraftInterpretation = within(exchangeDrafts).getByRole("region", {
      name: "CaseProof external exchange draft interpretation surface"
    });
    expect(
      within(exchangeDraftInterpretation).getByRole("heading", { name: "External Exchange Draft Blockers" })
    ).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Dispatch blocker")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Persistence blocker")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Sharing blocker")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Protected-data blocker")).toBeInTheDocument();
    expect(
      within(exchangeDraftInterpretation).getByRole("heading", { name: "Exchange Draft Interpretation" })
    ).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Selected packet")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Route posture")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Reviewer action")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Human-review scope could not be verified.")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Next safe action")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Draft state")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Delivery")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Decision state")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Not saved")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Data scope")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("button")).not.toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(exchangeDraftInterpretation).queryByRole("combobox")).not.toBeInTheDocument();
    expect(exchangeDraftInterpretation.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const gatesAndNext = within(mainSurface).getByRole("region", { name: "CaseProof gates and next safe action" });
    expect(within(gatesAndNext).getByRole("region", { name: "CaseProof gates and setup section" })).toBeInTheDocument();
    expect(within(gatesAndNext).getByRole("region", { name: "CaseProof next safe action section" })).toBeInTheDocument();
    expect(within(gatesAndNext).getByText("Manual packet")).toBeInTheDocument();
    expect(within(gatesAndNext).getByText("Inspect only")).toBeInTheDocument();
    const trialSetupHandoff = within(gatesAndNext).getByRole("region", {
      name: "CaseProof trial setup handoff surface"
    });
    expect(within(trialSetupHandoff).getByRole("heading", { name: "Trial Setup Handoff" })).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Handoff summary")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Ready to brief")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Owner evidence")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Lab trial question")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Next owner action")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByRole("heading", { name: "Handoff Boundaries" })).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Workspace action")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Exchange action")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Decision record")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Data scope")).toBeInTheDocument();
    expect(within(trialSetupHandoff).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("button")).not.toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("link")).not.toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(trialSetupHandoff).queryByRole("combobox")).not.toBeInTheDocument();
    expect(trialSetupHandoff.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const stagingPrerequisitesHandoff = within(gatesAndNext).getByRole("region", {
      name: "Trial Setup Handoff to controlled staging prerequisites"
    });
    expect(within(stagingPrerequisitesHandoff).getByRole("button", {
      name: "Continue to Controlled Staging Prerequisites"
    })).toBeInTheDocument();
    expect(within(stagingPrerequisitesHandoff).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(moduleSections).getByRole("button", { name: /^Trial Setup Handoff$/ }));
    expect(trialSetupHandoff).toHaveFocus();
    const ownerSetupEvidence = within(gatesAndNext).getByRole("region", {
      name: "CaseProof controlled staging prerequisites surface"
    });
    expect(within(ownerSetupEvidence).getByRole("heading", { name: "Owner Setup Evidence" })).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Evidence packet")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Owner-held")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Scope note")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Setup proof")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Owner question")).toBeInTheDocument();
    expect(
      within(ownerSetupEvidence).getByRole("heading", { name: "Prerequisite Boundaries" })
    ).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Staging decision")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Workspace prerequisite")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Safety prerequisite")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Runtime prerequisite")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Disabled")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).getByText("Closed gate")).toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("button")).not.toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("link")).not.toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(ownerSetupEvidence).queryByRole("combobox")).not.toBeInTheDocument();
    expect(ownerSetupEvidence.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const stagingPilotReviewHandoff = within(gatesAndNext).getByRole("region", {
      name: "Controlled Staging Prerequisites to staging and pilot review"
    });
    expect(within(stagingPilotReviewHandoff).getByRole("button", {
      name: "Continue to Staging And Pilot Review"
    })).toBeInTheDocument();
    expect(within(stagingPilotReviewHandoff).getAllByRole("button")).toHaveLength(1);
    const stagingPilotReview = within(gatesAndNext).getByRole("region", {
      name: "CaseProof staging and pilot review surface"
    });
    expect(within(stagingPilotReview).getByRole("heading", { name: "Review Inputs" })).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Review packet")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Self-serve")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Staging review")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Owner-owned")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Setup gaps")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Pilot question")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Not authorized")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByRole("heading", { name: "Pilot Prerequisites" })).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("PHI gate")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Production flag")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Operational route")).toBeInTheDocument();
    expect(within(stagingPilotReview).getByText("Pilot decision")).toBeInTheDocument();
    expect(within(stagingPilotReview).getAllByText("Not saved").length).toBeGreaterThanOrEqual(1);
    expect(within(stagingPilotReview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(stagingPilotReview).queryByRole("switch")).not.toBeInTheDocument();
    expect(stagingPilotReview.querySelector("a,button,input,select,textarea,form")).toBeNull();

    const stagingToGates = within(gatesAndNext).getByRole("region", {
      name: "Staging And Pilot Review to gates and setup"
    });
    expect(within(stagingToGates).getByRole("button", { name: "Continue to Gates/Setup" })).toBeInTheDocument();
    expect(within(stagingToGates).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(stagingToGates).getByRole("button", { name: "Continue to Gates/Setup" }));
    const gatesSetup = within(gatesAndNext).getByRole("region", { name: "CaseProof gates and setup section" });
    expect(gatesSetup).toHaveFocus();
    expect(gatesSetup).toHaveAttribute("id", "caseproof-gates");
    expect(within(journeyStages).getByRole("button", { name: "Status" })).toHaveAttribute("aria-pressed", "true");

    const statusCloseout = within(gatesAndNext).getByRole("region", { name: "CaseProof status closeout" });
    expect(within(statusCloseout).getByRole("button", { name: "Continue to Next Safe Action" })).toBeInTheDocument();
    expect(within(statusCloseout).getByRole("button", { name: "Continue to Workflow Boundaries" })).toBeInTheDocument();
    fireEvent.click(within(statusCloseout).getByRole("button", { name: "Continue to Next Safe Action" }));
    const nextSafeAction = within(gatesAndNext).getByRole("region", { name: "CaseProof next safe action section" });
    expect(nextSafeAction).toHaveFocus();
    expect(nextSafeAction).toHaveAttribute("id", "caseproof-next-safe-action");
    expect(within(journeyStages).getByRole("button", { name: "Status" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(statusCloseout).getByRole("button", { name: "Continue to Workflow Boundaries" }));
    const workflowBoundaries = within(mainSurface).getByRole("region", { name: "CaseProof workflow boundaries" });
    expect(workflowBoundaries).toHaveFocus();
    expect(workflowBoundaries).toHaveAttribute("id", "caseproof-workflow-boundaries");
    expect(within(journeyStages).getByRole("button", { name: "Status" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(moduleSections).getByRole("button", { name: "Workflow Boundaries" }));
    expect(workflowBoundaries).toHaveFocus();

    fireEvent.click(within(journeyStages).getByRole("button", { name: "Staging" }));
    expect(within(journeyStages).getByRole("button", { name: "Staging" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(moduleSections).getByRole("button", { name: "Controlled Staging Prerequisites" }));
    expect(ownerSetupEvidence).toHaveFocus();
    fireEvent.click(within(moduleSections).getByRole("button", { name: "Staging And Pilot Review" }));
    expect(stagingPilotReview).toHaveFocus();

    const boundaries = within(mainSurface).getByRole("region", { name: "CaseProof workflow boundaries" });
    expect(
      within(boundaries).getByText("No real-case, route, exchange, staging, or production write is available.")
    ).toBeInTheDocument();
    expect(within(boundaries).getByText("No sending, dispatch, lab exchange, uploads, storage, or public links.")).toBeInTheDocument();
    expect(within(boundaries).getByText("No AI/model calls or diagnostic behavior.")).toBeInTheDocument();
    expect(within(boundaries).getByText("No production flag enablement, account switching, or PHI behavior.")).toBeInTheDocument();

    for (const deniedText of [
      "SYNTHETIC, S1234",
      "SYNTHETIC, S5678",
      "SYN-CASE-DO-NOT-RENDER",
      "raw-row-do-not-render",
      "attachment-do-not-render",
      "ocr-do-not-render",
      "ai-do-not-render",
      "phi-do-not-render"
    ]) {
      expect(within(mainSurface).queryByText(deniedText), deniedText).not.toBeInTheDocument();
    }

    expect(api.createCase).not.toHaveBeenCalled();
    expect(api.updateCase).not.toHaveBeenCalled();
    expect(api.deleteCase).not.toHaveBeenCalled();
    expect(api.createPatient).not.toHaveBeenCalled();
    expect(api.updatePatient).not.toHaveBeenCalled();
    expect(api.deletePatient).not.toHaveBeenCalled();
    expect(api.extractCaseFields).not.toHaveBeenCalled();
    expect(api.aiExtractAvailable).not.toHaveBeenCalled();
    expect(api.commitIphoneBackup).not.toHaveBeenCalled();
    expect(within(mainSurface).queryByRole("textbox")).not.toBeInTheDocument();
    const readOnlyCheckboxes = within(mainSurface).getAllByRole("checkbox");
    expect(readOnlyCheckboxes).toHaveLength(8);
    for (const checkbox of readOnlyCheckboxes) {
      expect(checkbox).toBeDisabled();
    }
    const reportBackRadios = within(mainSurface).getAllByRole("radio");
    expect(reportBackRadios).toHaveLength(15);
    for (const radio of reportBackRadios) {
      expect(radio).toBeDisabled();
    }
    expect(within(mainSurface).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(summary).getByRole("button", { name: "Open setup details" })).toBeInTheDocument();
    expect(within(mainSurface).queryByLabelText("Synthetic demo packet inbox")).not.toBeInTheDocument();
    expect(within(journeyStages).getAllByRole("button")).toHaveLength(5);
    expect(within(mainSurface).getByRole("button", { name: "Save report-back" })).toBeDisabled();
    expect(
      within(mainSurface).queryByRole("button", {
        name: /send|upload|approve|start staging|start pilot|enable production/i
      })
    ).not.toBeInTheDocument();
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|account|lab|packet/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|account|lab|packet/i.test(String(key)))).toBe(false);

    await userEvent.click(within(summary).getByRole("button", { name: "Open setup details" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();

    storageSet.mockRestore();
    storageRemove.mockRestore();
  }, 15_000);

  it("opens the collapsed CaseProof proof ladder from direct section-map proof jumps", async () => {
    render(
      <App
        apiClient={makeApi({
          listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
          listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByRole("heading", { name: "Dashboard" });

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const sectionMap = within(
      screen.getByRole("region", { name: "CaseProof section map" })
    ).getByRole("group", { name: "CaseProof setup sections" });
    const proofLadder = document.getElementById("caseproof-synthetic-proof-ladder") as HTMLDetailsElement | null;
    expect(proofLadder?.open).toBe(false);

    await userEvent.click(within(sectionMap).getByRole("button", { name: /Timeline\s+Visible/i }));

    await waitFor(() => expect(proofLadder?.open).toBe(true));
    expect(await screen.findByRole("region", { name: "CaseProof demo workflow" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet detail preview" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet requirements" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet next steps" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet progress timeline" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet overview summary" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet readiness rollup" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof packet release-readiness summary" })).toBeInTheDocument();
    expect(document.getElementById("caseproof-demo-workflow")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-detail")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-overview")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-readiness-rollup")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-release-readiness")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-requirements")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-next-steps")).toBeInTheDocument();
    expect(document.getElementById("caseproof-packet-progress-timeline")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CaseProof readiness" })).not.toBeInTheDocument();
  });

  it("renders iPhone dashboard snapshot counts when available", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot)
    });
    render(
      <App
        apiClient={api}
        initialSession={operatorSession}
      />
    );

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const dataStatus = screen.getByRole("complementary", { name: "Data status" });
    expect(dataStatus).toBeInTheDocument();
    expect(dataStatus.querySelector("summary")).toHaveTextContent(/Phone and web are out of sync/i);
    expect(screen.getByText("Phone capture")).toBeInTheDocument();
    expect(screen.queryByText(/Live operations snapshot/)).not.toBeInTheDocument();
    const priorities = screen.getByRole("region", { name: "Today's priorities" });
    expect(within(priorities).getByText("Active cases")).toBeInTheDocument();
    const overdueCard = within(priorities).getByText("Overdue returns").closest("article");
    expect(overdueCard).not.toBeNull();
    expect(within(priorities).getByText("Needs review")).toBeInTheDocument();
    expect(within(priorities).getByText("Due today")).toBeInTheDocument();
    expect(within(overdueCard as HTMLElement).getByText("9")).toBeInTheDocument();
    expect(within(overdueCard as HTMLElement).getByText("Latest iPhone count; exact rows unavailable")).toBeInTheDocument();
    expect(within(overdueCard as HTMLElement).getByText("Count only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View overdue source details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open overdue queue" })).not.toBeInTheDocument();
    const casesOpenCard = screen.getByRole("button", { name: "Open active queue" });
    expect(within(casesOpenCard).queryByText("67")).not.toBeInTheDocument();
    expect(within(casesOpenCard).getByText(/currently at CDL/i)).toBeInTheDocument();
    const reviewCard = screen.getByRole("button", { name: "Open review queue" });
    expect(within(reviewCard).getByText("Missing or inconsistent fields")).toBeInTheDocument();
    const patientCard = screen.getByRole("button", { name: "Open synced patients" });
    expect(within(patientCard).getByText("453")).toBeInTheDocument();
    expect(within(patientCard).getByText("iPhone snapshot records")).toBeInTheDocument();
    const labCard = screen.getByRole("button", { name: "Open In-House Lab operations" });
    expect(within(labCard).getByText("1")).toBeInTheDocument();
    expect(within(labCard).getByText("0 overdue in phone snapshot")).toBeInTheDocument();
    const reportsCard = screen.getByRole("button", { name: "Open reports" });
    expect(within(reportsCard).getByText("Daily and operational reporting")).toBeInTheDocument();
    expect(within(reportsCard).getByText("View")).toBeInTheDocument();
    expect(screen.queryByText("Equipment Due")).not.toBeInTheDocument();
    expect(screen.queryByText("Asset Data")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Phone and web are out of sync/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Review the differences in Sync Review/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Foreground Auto-Sync on/)).not.toBeInTheDocument();
    expect(screen.getByText(/synced CDL rows/i)).toBeInTheDocument();

    expect(screen.getByText(/Latest count-only phone snapshot captured/i)).toBeInTheDocument();
    expect(screen.getByText(/legacy iPhone snapshot has a count but no case IDs/i)).toBeInTheDocument();
    const reviewWebCandidates = screen.getByRole("button", { name: "Review 1 web estimate for overdue status" });
    await userEvent.click(reviewWebCandidates);

    expect(await screen.findByRole("heading", { name: "CDL Cases" })).toBeInTheDocument();
    expect(screen.getByText("9 iPhone count only")).toBeInTheDocument();
    expect(screen.getByText(/Legacy iPhone snapshot:/i)).toBeInTheDocument();
    expect(screen.getByText(/The 1 web estimate is shown separately/i)).toBeInTheDocument();
    expect(screen.getByText("Web overdue estimates queue - 1 cases in view")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show web overdue estimates" })).toBeInTheDocument();
  });

  it("uses v2 iPhone overdue IDs for dashboard, list, doctors, status, and case detail", async () => {
    const exactIphoneCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        id: "00000000-0000-0000-0000-000000000103",
        patientIdentifier: "SYNTHETIC, S0002",
        providerName: "Synthetic Provider Gamma",
        caseType: "Implant",
        product: "Synthetic Implant Crown",
        deliveryMode: "digital",
        shipDate: null,
        estimatedArrivalAtCdl: null,
        nextWalkoverDate: null,
        sentToCdlAt: "2026-07-10T15:00:00.000Z",
        requestedReturnDate: "2026-07-31T20:00:00.000Z",
        needsReview: false
      },
      sync: {
        ...cases[0].sync,
        stableId: "00000000-0000-0000-0000-000000000103",
        updatedAt: "2026-07-13T15:00:00.000Z"
      }
    };
    const api = makeApi({
      listCases: vi.fn().mockResolvedValue([cases[0], exactIphoneCase]),
      getCase: vi.fn().mockImplementation((id: string) => Promise.resolve(id === exactIphoneCase.record.id ? exactIphoneCase : cases[0])),
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshotV2)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const priorities = screen.getByRole("region", { name: "Today's priorities" });
    const overdueCard = within(priorities).getByText("Overdue returns").closest("button");
    expect(overdueCard).not.toBeNull();
    expect(within(overdueCard as HTMLElement).getByText("2")).toBeInTheDocument();
    expect(within(overdueCard as HTMLElement).getByText(/1 synced active row; 1 still missing/i)).toBeInTheDocument();
    const priorityQueue = screen.getByLabelText("Priority work queue");
    expect(within(priorityQueue).getByText(/SYNTHETIC, S0002/)).toBeInTheDocument();
    expect(within(priorityQueue).queryByText(/SYNTHETIC, S0000/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Phone and web are out of sync/i).length).toBeGreaterThan(0);

    await userEvent.click(overdueCard as HTMLElement);
    expect(await screen.findByRole("heading", { name: "CDL Cases" })).toBeInTheDocument();
    expect(screen.getByText(/Overdue sync incomplete:/i)).toBeInTheDocument();
    const results = screen.getByRole("region", { name: "Case results" });
    expect(within(results).getByText("SYNTHETIC, S0002")).toBeInTheDocument();
    expect(within(results).queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(within(results).getByText("Late")).toBeInTheDocument();

    await userEvent.click(within(results).getByRole("button", { name: "SYNTHETIC, S0002" }));
    expect(await screen.findByText("Overdue in the latest iPhone case list")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Doctors" }));
    expect(await screen.findByRole("heading", { name: "Doctors" })).toBeInTheDocument();
    expect(screen.getAllByText("2 iPhone overdue").length).toBeGreaterThan(0);
    expect(screen.getByText(/1 assigned synced active row; 1 unavailable/i)).toBeInTheDocument();
    const gammaDoctor = screen.getByRole("button", { name: /Synthetic Provider Gamma/i });
    expect(within(gammaDoctor).getByText("1 overdue")).toBeInTheDocument();
  });

  it("opens synced patients from the dashboard patient count", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
      listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("453")).toBeInTheDocument();
    expect(within(patientButton).getByText("iPhone snapshot records")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    expect(api.listTaskItems).toHaveBeenCalledTimes(1);
  });

  it("shows drillable case-derived patients while patient endpoint rows are loading", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn(() => new Promise<PatientEnvelope[] | null>(() => {})),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByRole("heading", { name: "Patient source status" })).toBeInTheDocument();
    expect(within(sourceStatus).getByText(/Freshness: web build .+; last web refresh .+\./i)).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Dashboard Snapshot")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("453")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Patient Endpoint")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Waiting")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Showing case-derived rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Visible Rows")).toBeInTheDocument();
    expect(within(sourceStatus).getAllByText("2").length).toBeGreaterThan(0);
    expect(within(sourceStatus).getByText("Case-derived rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Next Check")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Case fallback active")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Rows came from active CDL identifiers")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Web Build")).toBeInTheDocument();
    expect(screen.getByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText(/the patient record endpoint is still loading/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open patient SYNTHETIC, S0000" })).toBeInTheDocument();
    expect(screen.queryByText("Loading patient records...")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Open patient SYNTHETIC, S0000" }));
    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, S0000" });
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, S0000" })).toBeInTheDocument();
    expect(within(detail).getByText("Linked CDL Cases (1)")).toBeInTheDocument();
    expect(within(detail).getByText("Synced CDL case fallback")).toBeInTheDocument();
  });

  it("opens dashboard patients when task sync is temporarily unavailable", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
      listTaskItems: vi.fn().mockRejectedValue(new Error("task sync unavailable"))
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    const placeholder = screen.getByRole("complementary", { name: "Patient detail placeholder" });
    expect(within(placeholder).getByRole("heading", { name: "Select a patient" })).toBeInTheDocument();
    expect(within(placeholder).getByText(/linked CDL cases, and tasks/i)).toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    expect(api.listTaskItems).toHaveBeenCalledTimes(1);
  });

  it("opens dashboard patients even before an iPhone snapshot is available", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
      listCases: vi.fn().mockResolvedValue([]),
      listPatients: vi.fn().mockResolvedValue(null),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("--")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Patient sync is not enabled/i)).toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
  });

  it("shows the case-derived patient count before opening the fallback directory", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
      listPatients: vi.fn().mockResolvedValue(null),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("2")).toBeInTheDocument();
    expect(within(patientButton).getByText("From synced CDL cases")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, S0000" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, S0001" })).toBeInTheDocument();
  });

  it("uses canonical patient rows on the no-snapshot dashboard after the endpoint loads", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
      listPatients: vi.fn().mockResolvedValue([syntheticPatientsForTests[0]]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const initialPatientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(initialPatientButton).getByText("2")).toBeInTheDocument();
    expect(within(initialPatientButton).getByText("From synced CDL cases")).toBeInTheDocument();
    await userEvent.click(initialPatientButton);
    expect(await screen.findByRole("row", { name: "Patient row SYNTHETIC, P5001" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    const refreshedPatientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(refreshedPatientButton).getByText("1")).toBeInTheDocument();
    expect(within(refreshedPatientButton).getByText("Patient endpoint rows")).toBeInTheDocument();
    expect(within(refreshedPatientButton).queryByText("From synced CDL cases")).not.toBeInTheDocument();
  });

  it("shows case-derived patients when the patient endpoint is unavailable but synced cases are loaded", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue(null),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Patient Endpoint")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Unavailable")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Showing case-derived rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Web Build")).toBeInTheDocument();
    const overview = screen.getByRole("region", { name: "Patients overview" });
    expect(within(overview).getByText("Derived from synced CDL cases")).toBeInTheDocument();
    expect(within(overview).getByText("Linked CDL Cases")).toBeInTheDocument();
    expect(within(overview).getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Patient sync is not enabled/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
  });

  it("manual web refresh reloads patients while the Patients page is open", async () => {
    const listPatients = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(syntheticPatientsForTests);
    const listCases = vi.fn().mockResolvedValue(cases);
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases,
      listPatients,
      listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, P5001")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Refresh web data/i }));

    expect(await screen.findByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    expect(screen.queryByText(/Showing patient rows derived from synced CDL cases/i)).not.toBeInTheDocument();
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(2));
    expect(api.createPatient).not.toHaveBeenCalled();
    expect(api.updatePatient).not.toHaveBeenCalled();
    expect(api.deletePatient).not.toHaveBeenCalled();
  });

  it("keeps the newest patient load when overlapping requests resolve out of order", async () => {
    let resolveFirst!: (value: PatientEnvelope[] | null) => void;
    let resolveSecond!: (value: PatientEnvelope[] | null) => void;
    const firstLoad = new Promise<PatientEnvelope[] | null>((resolve) => {
      resolveFirst = resolve;
    });
    const secondLoad = new Promise<PatientEnvelope[] | null>((resolve) => {
      resolveSecond = resolve;
    });
    const listPatients = vi
      .fn()
      .mockImplementationOnce(() => firstLoad)
      .mockImplementationOnce(() => secondLoad);
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
      listPatients,
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    await userEvent.click(await screen.findByRole("button", { name: "Open synced patients" }));
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(2));

    await act(async () => {
      resolveSecond([syntheticPatientsForTests[1]]);
      await secondLoad;
    });
    expect(await screen.findByRole("row", { name: "Patient row SYNTHETIC, P5002" })).toBeInTheDocument();

    await act(async () => {
      resolveFirst([syntheticPatientsForTests[0]]);
      await firstLoad;
    });
    await waitFor(() => {
      expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, P5002" })).toBeInTheDocument();
      expect(screen.queryByRole("row", { name: "Patient row SYNTHETIC, P5001" })).not.toBeInTheDocument();
    });
  });

  it("shows case-derived patients when patient list returns no rows", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue([]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("453")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
  });

  it("explains the count-only dashboard snapshot when no patient rows or case identifiers are available", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases: vi.fn().mockResolvedValue([]),
      listPatients: vi.fn().mockResolvedValue([]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("iPhone snapshot records")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Dashboard Snapshot")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("453")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("No rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint Rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("0 active; 0 archived")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("No rendered rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Next Check")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint has no rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("No patient endpoint rows or CDL identifiers")).toBeInTheDocument();
    const mismatchNotice = screen.getByText(/Patient list mismatch:/i).closest(".conflict-panel");
    expect(mismatchNotice?.textContent).toContain("The dashboard count is snapshot-only");
    expect(mismatchNotice?.textContent).toMatch(/endpoint rows: 0 active \/ 0 archived \/ 0 total/i);
    expect(mismatchNotice?.textContent).toMatch(/last refresh: (?!Not refreshed yet).+/i);
    expect(screen.getByText(/visible rows can come only from active patient endpoint rows or active CDL cases/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Endpoint Rows, Case Fallback, Web Build, and last refresh in Patient source status/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/No active synced CDL cases with patient identifiers/i)).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCases).toHaveBeenCalledTimes(2));
  });

  it("points the generic empty Patients state back to source status evidence", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
      listCases: vi.fn().mockResolvedValue([]),
      listPatients: vi.fn().mockResolvedValue([]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Dashboard Snapshot")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint Rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Next Check")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Web Build")).toBeInTheDocument();
    expect(within(sourceStatus).getByText(/Refreshed /i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /No patient rows are visible yet\. Patient source status shows Endpoint Rows, Case Fallback, Web Build, and last refresh evidence before assuming records are missing\./i
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCases).toHaveBeenCalledTimes(2));
  });

  it("loads cases for derived patients when the patient endpoint is empty", async () => {
    const listCases = vi.fn().mockResolvedValueOnce([]).mockResolvedValue(cases);
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases,
      listPatients: vi.fn().mockResolvedValue([]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(await screen.findByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listCases).toHaveBeenCalledTimes(2));
  });

  it("loads cases for derived patients when the patient endpoint is unavailable before cases are loaded", async () => {
    const listCases = vi.fn().mockResolvedValueOnce([]).mockResolvedValue(cases);
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases,
      listPatients: vi.fn().mockResolvedValue(null),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(await screen.findByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Unavailable")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Showing case-derived rows")).toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listCases).toHaveBeenCalledTimes(2));
  });

  it("derives patient rows from case envelopes that omit deletedAt", async () => {
    const casesMissingDeletedAt = cases.map((item) => {
      const copy = { ...item, sync: { ...item.sync } } as CDLCaseSyncEnvelope;
      delete (copy.sync as unknown as Record<string, unknown>).deletedAt;
      return copy;
    });
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases: vi.fn().mockResolvedValue(casesMissingDeletedAt),
      listPatients: vi.fn().mockResolvedValue([]),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(await screen.findByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
  });

  it("falls back to case-derived patients when patient endpoint rows are all archived", async () => {
    const archivedPatients = syntheticPatientsForTests.map((item) => ({
      ...item,
      sync: { ...item.sync, deletedAt: "2026-06-04T12:00:00.000Z" }
    }));
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue(archivedPatients),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
  });

  it("shows dashboard-count empty-state copy when only archived patient rows are available", async () => {
    const archivedPatients = syntheticPatientsForTests.map((item) => ({
      ...item,
      sync: { ...item.sync, deletedAt: "2026-06-04T12:00:00.000Z" }
    }));
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listCases: vi.fn().mockResolvedValue([]),
      listPatients: vi.fn().mockResolvedValue(archivedPatients),
      listTaskItems: vi.fn().mockResolvedValue(null)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Endpoint Rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("2")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("0 active; 2 archived")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Next Check")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Archived only")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint has no active patient rows")).toBeInTheDocument();
    const mismatchNotice = screen.getByText(/Patient list mismatch:/i).closest(".conflict-panel");
    expect(mismatchNotice?.textContent).toMatch(/Dashboard reports 453 patient records, but this view\s+has 0 visible rows/i);
    expect(mismatchNotice?.textContent).toMatch(
      /Endpoint: No rows; endpoint rows: 0 active \/ 2 archived \/ 2 total; case fallback candidates: 0; web build: \S+; last refresh: (?!Not refreshed yet).+/i
    );
    expect(screen.getByText(/Dashboard snapshot reports 453 patient records/i)).toBeInTheDocument();
    expect(screen.getByText(/Endpoint evidence shows 2 total patient rows, but 2 are archived and 0 are active/i)).toBeInTheDocument();
    expect(screen.getByText(/visible rows can come only from active patient endpoint rows or active CDL cases/i)).toBeInTheDocument();
    expect(screen.getByText(/No active synced CDL cases with patient identifiers/i)).toBeInTheDocument();
    expect(screen.queryByText(/No patients match this filter/i)).not.toBeInTheDocument();
  });

  it("renders a read-only executive report with source labels and copyable brief", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot)
    });
    render(
      <App
        apiClient={api}
        initialSession={operatorSession}
      />
    );

    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: "Open executive report" }));
    expect(await screen.findByRole("heading", { name: "Executive Report" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Period"), "month");
    fireEvent.change(screen.getByLabelText("Ending date"), { target: { value: "2026-05-25" } });

    const metrics = screen.getByRole("region", { name: "Executive leadership metrics" });
    const metricCard = (title: string) => {
      const card = within(metrics).getByText(title).closest(".metric-card");
      if (!card) {
        throw new Error(`Missing executive metric: ${title}`);
      }
      return card as HTMLElement;
    };
    expect(within(metricCard("Created")).getByText("2")).toBeInTheDocument();
    expect(within(metricCard("Completion Rate")).getByText("50%")).toBeInTheDocument();
    expect(within(metricCard("On-Time Returns")).getByText("100%")).toBeInTheDocument();
    expect(within(metricCard("Digital Mix")).getByText("50%")).toBeInTheDocument();
    expect(within(metricCard("In-House Lab")).getByText("1")).toBeInTheDocument();
    expect(screen.getAllByText("Synced CDL rows").length).toBeGreaterThan(0);
    expect(screen.getAllByText("iPhone snapshot").length).toBeGreaterThan(0);
    expect(screen.getByText(/No backend report history, automatic email send, or row-level lab write/i)).toBeInTheDocument();
    const executiveSurface = screen.getByRole("main");
    expect(within(executiveSurface).queryByText(/CaseProof/i)).not.toBeInTheDocument();
    expect(within(executiveSurface).queryByRole("region", { name: /Executive CaseProof/i })).not.toBeInTheDocument();
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();
    expect(api.exportBackendData).not.toHaveBeenCalled();
    expect(api.extractCaseFields).not.toHaveBeenCalled();
    expect(api.aiExtractAvailable).not.toHaveBeenCalled();
    expect(screen.getByText("Recommended Actions")).toBeInTheDocument();
    expect(screen.getByText("In-House Lab Snapshot")).toBeInTheDocument();
    expect(screen.getByText("Provider Workload")).toBeInTheDocument();

    const preview = screen.getByLabelText("Executive report preview") as HTMLTextAreaElement;
    expect(preview.value).toContain("CCM Executive Report - Month ending");
    expect(preview.value).toContain("Lab metrics: latest iPhone dashboard snapshot");
    expect(preview.value).not.toContain("CaseProof platform status");
    expect(preview.value).not.toContain("Practice submission-quality scorecard");
    expect(preview.value).not.toContain("Synthetic missing-item trend");
    expect(preview.value).not.toContain("Synthetic lab-owner readiness scorecard");
    expect(preview.value).not.toContain("Synthetic remake/rework readiness");
    expect(preview.value).not.toContain("Synthetic office readiness");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary");
    expect(preview.value).not.toContain("handoff route summary overview");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Cells");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Fields");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Values");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Metrics");
    expect(preview.value).not.toContain("Synthetic next setup actions");
    expect(preview.value).not.toContain("Synthetic handoff boundary");
    expect(preview.value).not.toContain("Synthetic handoff guardrails");
    expect(preview.value).not.toContain("Synthetic handoff blockers");
    expect(preview.value).not.toContain("Synthetic handoff dependencies");
    expect(preview.value).not.toContain("Synthetic handoff review-state");
    expect(preview.value).not.toContain("Synthetic handoff exceptions");
    expect(preview.value).not.toContain("Synthetic handoff completion");
    expect(preview.value).not.toContain("Synthetic handoff outcome");
    expect(preview.value).not.toContain("Synthetic handoff readiness-to-route");
    expect(preview.value).not.toContain("Synthetic handoff route blockers");
    expect(preview.value).not.toContain("Synthetic handoff route choices");
    expect(preview.value).not.toContain("Synthetic handoff route reviews");
    expect(preview.value).not.toContain("Synthetic handoff route confirmations");
    expect(preview.value).not.toContain("Synthetic handoff route-readiness reviews");
    expect(preview.value).not.toContain("Synthetic handoff route preflights");
    expect(preview.value).not.toContain("Synthetic handoff route final checks");
    expect(preview.value).not.toContain("Synthetic handoff route summary cards");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-details");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-notes");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-statuses");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-verdicts");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-decisions");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-staff-reviews");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-follow-ups");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-watchlists");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-attentions");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-escalations");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-resolutions");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-closures");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-recaps");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-readouts");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-briefs");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-digests");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-snapshots");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-overviews");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-states");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-queues");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-boards");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-grids");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-panels");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-layouts");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-stacks");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-lists");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-tables");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-columns");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Columns");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-fields");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Fields");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-values");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Values");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-metrics");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Metrics");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-indicators");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Indicators");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-signals");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Signals");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-markers");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Markers");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-badges");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Badges");
    expect(preview.value).not.toContain("Synthetic handoff route-summary-chips");
    expect(preview.value).not.toContain("CaseProof Handoff Route Summary Chips");
    await user.click(screen.getByRole("button", { name: "Copy report" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("CCM Executive Report - Month ending")));
    const copiedReport = writeText.mock.calls[0]?.[0] as string;
    expect(copiedReport).not.toContain("Synthetic handoff exceptions");
    expect(copiedReport).not.toContain("Synthetic handoff completion");
    expect(copiedReport).not.toContain("Synthetic handoff outcome");
    expect(copiedReport).not.toContain("Synthetic handoff readiness-to-route");
    expect(copiedReport).not.toContain("Synthetic handoff route blockers");
    expect(copiedReport).not.toContain("Synthetic handoff route choices");
    expect(copiedReport).not.toContain("Synthetic handoff route reviews");
    expect(copiedReport).not.toContain("Synthetic handoff route confirmations");
    expect(copiedReport).not.toContain("Synthetic handoff route-readiness reviews");
    expect(copiedReport).not.toContain("Synthetic handoff route preflights");
    expect(copiedReport).not.toContain("Synthetic handoff route final checks");
    expect(copiedReport).not.toContain("Synthetic handoff route summary cards");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-details");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-notes");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-statuses");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-verdicts");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-decisions");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-staff-reviews");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-follow-ups");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-watchlists");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-attentions");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-escalations");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-resolutions");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-closures");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-recaps");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-readouts");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-metrics");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Metrics");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-indicators");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Indicators");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-signals");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Signals");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-markers");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Markers");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-badges");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Badges");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-chips");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Chips");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-briefs");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-digests");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-snapshots");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-overviews");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-states");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-queues");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-boards");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-grids");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-panels");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-layouts");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-stacks");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-lists");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-tables");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-columns");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Columns");
    expect(copiedReport).not.toContain("Synthetic handoff route-summary-fields");
    expect(copiedReport).not.toContain("CaseProof Handoff Route Summary Fields");
    expect(await screen.findByText("Executive report copied.")).toBeInTheDocument();
  });

  it("opens operational case queues from dashboard cards", async () => {
    render(
      <App
        apiClient={makeApi({
          getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot)
        })}
        initialSession={operatorSession}
      />
    );

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open active queue" }));

    expect(await screen.findByRole("heading", { name: "CDL Cases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveClass("active");
    expect(screen.getAllByText(/SYNTHETIC, S0000/).length).toBeGreaterThan(0);
    expect(screen.queryByText("SYNTHETIC, S0001")).not.toBeInTheDocument();
  });

  it("opens dashboard reports card to the report builder", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open reports" }));

    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();
    expect((screen.getByLabelText("Report preview") as HTMLTextAreaElement).value).toContain("CCM Daily Case Status Report");
    expect(screen.queryByRole("heading", { name: "CDL Cases" })).not.toBeInTheDocument();
  });

  it("opens the read-only In-House Lab operations view from dashboard counts", async () => {
    render(
      <App
        apiClient={makeApi({
          getIphoneDashboardSnapshot: vi.fn().mockResolvedValue({
            ...iphoneDashboardSnapshot,
            counts: {
              ...iphoneDashboardSnapshot.counts,
              inHouseLab: 4,
              overdueLab: 2
            }
          })
        })}
        initialSession={operatorSession}
      />
    );

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open In-House Lab operations" }));

    expect(await screen.findByRole("heading", { name: "In-House Lab" })).toBeInTheDocument();
    const labSnapshot = screen.getByRole("region", { name: "In-House Lab snapshot" });
    expect(within(labSnapshot).getByText("Open Lab Work")).toBeInTheDocument();
    expect(within(labSnapshot).getByText("4")).toBeInTheDocument();
    expect(within(labSnapshot).getByText("2")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "In-House Lab workboard" })).toBeInTheDocument();
    expect(screen.getByText("Overdue lab work needs same-day review.")).toBeInTheDocument();
    expect(screen.getByText("Row-level lab sync pending")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
  });

  it("shows pending lab snapshot state without row-level lab details", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "In-House Lab" }));

    expect(await screen.findByRole("heading", { name: "In-House Lab" })).toBeInTheDocument();
    expect(screen.getByText("Snapshot pending")).toBeInTheDocument();
    expect(screen.getAllByText("Waiting for phone snapshot").length).toBeGreaterThan(0);
    expect(screen.getByText("Waiting for the next phone operations snapshot.")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
  });

  it("previews dashboard queue shortcuts before opening the full case list", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Focus active queue" }));

    expect(screen.getByRole("heading", { name: "Priority queue" })).toBeInTheDocument();
    expect(screen.getByText("Active Cases")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open full queue" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getAllByText(/SYNTHETIC, S0000/).length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole("button", { name: "Open full queue" }));
    expect(await screen.findByRole("heading", { name: "CDL Cases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveClass("active");
  });

  it("polls for live CDL case updates while the tab is visible", async () => {
    vi.useFakeTimers();
    const updatedCase = withCaseUpdate(cases[0], { providerName: "Synthetic Provider Live" });
    const listCases = vi.fn().mockResolvedValueOnce(cases).mockResolvedValueOnce([updatedCase, cases[1]]);
    render(<App apiClient={makeApi({ listCases })} initialSession={operatorSession} />);
    await flushReact();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getAllByText("Synthetic Provider Alpha").length).toBeGreaterThan(0);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushReact();

    expect(listCases).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Synthetic Provider Live").length).toBeGreaterThan(0);
  });

  it("pauses live refresh while hidden and refreshes once when visible again", async () => {
    vi.useFakeTimers();
    setDocumentVisibility("hidden");
    const updatedCase = withCaseUpdate(cases[0], { providerName: "Synthetic Provider Visible" });
    const listCases = vi.fn().mockResolvedValueOnce(cases).mockResolvedValueOnce([updatedCase, cases[1]]);
    render(<App apiClient={makeApi({ listCases })} initialSession={operatorSession} />);
    await flushReact();
    expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushReact();
    expect(listCases).toHaveBeenCalledTimes(1);

    setDocumentVisibility("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flushReact();

    expect(listCases).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Synthetic Provider Visible").length).toBeGreaterThan(0);
  });

  it("does not overlap slow live refresh requests", async () => {
    vi.useFakeTimers();
    let releaseRefresh: (() => void) | null = null;
    const slowCases = new Promise<CDLCaseSyncEnvelope[]>((resolve) => {
      releaseRefresh = () => resolve(cases);
    });
    const listCases = vi.fn().mockResolvedValueOnce(cases).mockImplementationOnce(() => slowCases).mockResolvedValue(cases);
    render(<App apiClient={makeApi({ listCases })} initialSession={operatorSession} />);
    await flushReact();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushReact();
    expect(listCases).toHaveBeenCalledTimes(2);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushReact();
    expect(listCases).toHaveBeenCalledTimes(2);

    await act(async () => {
      releaseRefresh?.();
      await slowCases;
    });
    await flushReact();
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushReact();
    expect(listCases).toHaveBeenCalledTimes(3);
  });

  it("allows manual live refresh without calling write endpoints", async () => {
    const updatedCase = withCaseUpdate(cases[0], { providerName: "Synthetic Provider Manual" });
    const api = makeApi({
      listCases: vi.fn().mockResolvedValueOnce(cases).mockResolvedValueOnce([updatedCase, cases[1]])
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Refresh web data/i }));

    await waitFor(() => expect(screen.getAllByText("Synthetic Provider Manual").length).toBeGreaterThan(0));
    expect(api.createCase).not.toHaveBeenCalled();
    expect(api.updateCase).not.toHaveBeenCalled();
    expect(api.deleteCase).not.toHaveBeenCalled();
  });

  it("renders case list, filters cases, and searches cases", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    const attentionFilter = screen.getByRole("button", { name: "Attention" });
    const allFilter = screen.getByRole("button", { name: "All" });
    const activeSummary = screen.getByRole("button", { name: "Show active cases" });
    const overdueSummary = screen.getByRole("button", { name: "Show overdue cases" });
    const dueTodaySummary = screen.getByRole("button", { name: "Show cases due today" });
    expect(attentionFilter).toHaveClass("active");
    expect(within(attentionFilter).getByText("1")).toHaveClass("segment-count");
    expect(within(allFilter).getByText("2")).toHaveClass("segment-count");
    expect(within(activeSummary).getByText("1")).toBeInTheDocument();
    expect(within(activeSummary).getByText("1 at CDL")).toBeInTheDocument();
    expect(within(dueTodaySummary).getByText("Requested return today")).toBeInTheDocument();
    expect(screen.getByText("Attention queue - 1 cases in view")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 synced rows")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0001")).not.toBeInTheDocument();

    await userEvent.click(overdueSummary);
    expect(screen.getByRole("button", { name: "Overdue" })).toHaveClass("active");
    expect(screen.getByText("Overdue queue - 1 cases in view")).toBeInTheDocument();

    await userEvent.click(allFilter);
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Search cases"), "Bridge");
    expect(within(screen.getByRole("button", { name: "Attention" })).getByText("0")).toHaveClass("segment-count");
    expect(within(screen.getByRole("button", { name: "All" })).getByText("1")).toHaveClass("segment-count");
    expect(screen.getByText("Showing 1 of 1 matching rows")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
  });

  it("finds a synced CN case from the default attention view", async () => {
    const cnCase: CDLCaseSyncEnvelope = {
      ...cases[1],
      record: {
        ...cases[1].record,
        id: "00000000-0000-0000-0000-000000000911",
        patientIdentifier: "SYNTHETIC, S0911",
        doctorCaseId: "CN911468-1"
      },
      sync: {
        ...cases[1].sync,
        stableId: "00000000-0000-0000-0000-000000000911"
      }
    };
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue([cases[0], cnCase]) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    expect(screen.getByText("Attention queue - 1 cases in view")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0911")).not.toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText("Search cases"), "CN 911468 1");

    expect(screen.getByText("Search results - 1 cases in view")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 1 matching rows")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0911")).toBeInTheDocument();
  });

  it("renders doctor queues and opens a doctor's cases", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Doctors/i }));

    expect(await screen.findByRole("heading", { name: "Doctors" })).toBeInTheDocument();
    expect(screen.getAllByText("Synthetic Provider Alpha").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Synthetic Provider Beta").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 open").length).toBeGreaterThan(0);
    expect(screen.getByText("Web overdue estimates")).toBeInTheDocument();
    expect(screen.getByText("Adaptive product-aware calculation")).toBeInTheDocument();
    expect(screen.getAllByText(/web estimates/i).length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole("button", { name: /Synthetic Provider Beta/i }));
    const selectedDoctor = screen.getByRole("heading", { name: "Synthetic Provider Beta" }).closest("section");
    expect(selectedDoctor).not.toBeNull();
    expect(within(selectedDoctor as HTMLElement).getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(within(selectedDoctor as HTMLElement).queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
  });

  it("transfers active doctor cases sequentially, preserves completed history, and reports partial conflicts", async () => {
    const transferCases = [...doctorCaseTransferCases(), cases[1]];
    const updateCase = vi
      .fn()
      .mockImplementationOnce((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve(payload))
      .mockRejectedValueOnce(new ApiError(409, { code: "sync_conflict" }));
    const api = makeApi({
      listCases: vi.fn().mockResolvedValue(transferCases),
      listDoctorContacts: vi.fn().mockResolvedValue(doctorCaseTransferContacts()),
      updateCase
    });
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Doctors/i }));
    await screen.findByRole("heading", { name: "Doctors" });

    expect(screen.getByText(/3 provider-name aliases grouped/)).toBeInTheDocument();
    expect(screen.getByText("Departing, DDS")).toBeInTheDocument();
    expect(screen.getByText("Doctor Departing, DMD")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Transfer active cases" }));
    expect(screen.getByRole("dialog", { name: /Transfer active cases from Dr Departing/i })).toBeInTheDocument();
    expect(screen.getByText(/1 completed case stays with Dr Departing/i)).toBeInTheDocument();

    const targetInput = screen.getByLabelText("New doctor for all active cases");
    const targetList = document.getElementById(targetInput.getAttribute("list") ?? "");
    const targetOptions = [...(targetList?.querySelectorAll("option") ?? [])].map((option) => option.value);
    expect(targetOptions).toEqual(expect.arrayContaining(["Dr Rodriguez", "Dr Incoming", "Synthetic Provider Beta"]));

    await user.type(targetInput, "Dr Rodriguez");
    expect(screen.getByText(/Daily report recipient: rodriguez.synthetic@example.invalid/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));

    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(2));
    const updates = updateCase.mock.calls.map(([id, payload]) => ({ id, payload: payload as CDLCaseSyncEnvelope }));
    const activeIds = new Set(doctorCaseTransferCases().slice(0, 2).map((item) => item.record.id));
    expect(new Set(updates.map((call) => call.id))).toEqual(activeIds);
    expect(updates.every((call) => call.payload.record.providerName === "Dr Rodriguez")).toBe(true);
    expect(updates.every((call) => call.payload.sync.updateSource === "web")).toBe(true);
    expect(updates.every((call) => call.payload.sync.sourceDeviceId === "chrome-web-app")).toBe(true);
    expect(updates.every((call) => call.payload.sync.updatedByUserId === operatorSession.userId)).toBe(true);
    expect(new Set(updates.map((call) => call.payload.sync.updatedAt)).size).toBe(1);
    for (const call of updates) {
      const original = transferCases.find((item) => item.record.id === call.id);
      expect(call.payload.sync.baseSyncVersion).toBe(original?.sync.syncVersion);
    }
    expect(updates.some((call) => call.id === "00000000-0000-0000-0000-000000000403")).toBe(false);
    expect(await screen.findByText("1 case moved.")).toBeInTheDocument();
    expect(screen.getByText(/1 case changed elsewhere and did not move/i)).toBeInTheDocument();
    expect(api.listCases).toHaveBeenCalledTimes(2);
  });

  it("supports distinct doctors per active case and hides the transfer action from viewers", async () => {
    const transferCases = doctorCaseTransferCases();
    const updateCase = vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve(payload));
    const api = makeApi({
      listCases: vi.fn().mockResolvedValue(transferCases),
      listDoctorContacts: vi.fn().mockResolvedValue(doctorCaseTransferContacts()),
      updateCase
    });
    const user = userEvent.setup();
    const { unmount } = render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Doctors/i }));
    await user.click(screen.getByRole("button", { name: "Transfer active cases" }));
    await user.click(screen.getByRole("radio", { name: /Choose per case/i }));

    await user.type(screen.getByLabelText("New doctor for SYN-TRANSITION-401"), "Dr Rodriguez");
    await user.type(screen.getByLabelText("New doctor for SYN-TRANSITION-402"), "Dr Incoming");
    await user.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));

    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(2));
    const targetByCaseNumber = new Map(
      updateCase.mock.calls.map(([, payload]) => [
        (payload as CDLCaseSyncEnvelope).record.doctorCaseId,
        (payload as CDLCaseSyncEnvelope).record.providerName
      ])
    );
    expect(targetByCaseNumber).toEqual(new Map([
      ["SYN-TRANSITION-401", "Dr Rodriguez"],
      ["SYN-TRANSITION-402", "Dr Incoming"]
    ]));

    unmount();
    window.history.replaceState({}, "", "/");
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue(transferCases) })} initialSession={viewerSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Doctors/i }));
    expect(await screen.findByRole("heading", { name: "Doctors" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Transfer active cases" })).not.toBeInTheDocument();
  });

  it("updates an open doctor case transfer from the live grouped source queue", async () => {
    const transferCases = doctorCaseTransferCases();
    const listCases = vi
      .fn()
      .mockResolvedValueOnce([transferCases[0]])
      .mockResolvedValue([transferCases[0], transferCases[1]]);
    const api = makeApi({
      listCases,
      listDoctorContacts: vi.fn().mockResolvedValue(doctorCaseTransferContacts())
    });
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Doctors/i }));
    await user.click(screen.getByRole("button", { name: "Transfer active cases" }));
    await user.click(screen.getByRole("radio", { name: /Choose per case/i }));

    await user.type(screen.getByLabelText("New doctor for SYN-TRANSITION-401"), "Dr Rodriguez");
    expect(screen.getByRole("button", { name: "Transfer 1 active case" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /Refresh web data/i }));

    expect(await screen.findByLabelText("New doctor for SYN-TRANSITION-402")).toHaveValue("");
    expect(screen.getByText(/Assigned as Departing, DDS/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Transfer 2 active cases" })).toBeDisabled();
  });

  it("keeps a newer case refresh when an older doctor case transfer refresh finishes last", async () => {
    const transferCases = doctorCaseTransferCases().slice(0, 2);
    const refreshedCases = transferCases.map((item) => ({
      ...item,
      record: { ...item.record, providerName: "Dr Rodriguez" },
      sync: {
        ...item.sync,
        syncVersion: item.sync.syncVersion + 1,
        updatedAt: "2026-07-14T16:00:00.000Z"
      }
    }));
    let resolveOlderRefresh!: (value: CDLCaseSyncEnvelope[]) => void;
    const olderRefresh = new Promise<CDLCaseSyncEnvelope[]>((resolve) => {
      resolveOlderRefresh = resolve;
    });
    const listCases = vi
      .fn()
      .mockResolvedValueOnce(transferCases)
      .mockImplementationOnce(() => olderRefresh)
      .mockResolvedValue(refreshedCases);
    const api = makeApi({
      listCases,
      listDoctorContacts: vi.fn().mockResolvedValue(doctorCaseTransferContacts()),
      updateCase: vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve(payload))
    });
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Doctors/i }));
    await user.click(screen.getByRole("button", { name: "Transfer active cases" }));
    await user.type(screen.getByLabelText("New doctor for all active cases"), "Dr Rodriguez");
    await user.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));

    await waitFor(() => expect(api.updateCase).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(listCases).toHaveBeenCalledTimes(2));
    setDocumentVisibility("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(listCases).toHaveBeenCalledTimes(3));

    await act(async () => {
      resolveOlderRefresh(transferCases);
      await olderRefresh;
    });

    expect(await screen.findByText("Transfer processed")).toBeInTheDocument();
    expect(screen.getByText(/newer case-list refresh is still finishing/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("heading", { name: "Dr Rodriguez" })).toBeInTheDocument();
  });

  it("renders daily doctor report preview and filters by doctor", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));

    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();
    const previewValue = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(previewValue).toContain("CCM Daily Case Status Report");
    expect(previewValue).toContain("Doctor: Synthetic Provider Alpha");
    expect(previewValue).toContain("Currently at CDL");
    expect(previewValue).toContain("SYNTHETIC, S0000");

    await userEvent.selectOptions(screen.getByLabelText("Doctor"), "Synthetic Provider Beta");
    const filteredPreviewValue = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(filteredPreviewValue).toContain("Doctor: Synthetic Provider Beta");
    expect(filteredPreviewValue).toContain("No CDL cases to report");
  });

  it("lets operators adjust the global CDL turnaround rule", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));

    const input = await screen.findByLabelText("Global overdue rule");
    expect(input).toHaveValue(11);

    fireEvent.change(input, { target: { value: "13" } });

    expect(input).toHaveValue(13);
    expect(JSON.parse(localStorage.getItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY) ?? "{}")).toMatchObject({
      defaultWorkdays: 13
    });
  });

  it("holds documented late cases out of the CDL late request until recheck eligibility", async () => {
    const heldLateCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        requestedReturnDate: "2026-06-01T20:00:00.000Z",
        sentToCdlAt: "2026-05-14T15:30:00.000Z",
        cdlFollowUpResponseSummary: "CDL reported remake in progress.",
        cdlPromisedReturnDate: "2026-06-05T20:00:00.000Z",
        cdlFollowUpRecordedAt: "2026-06-03T14:00:00.000Z",
        needsReview: false
      }
    };
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue([heldLateCase, cases[1]]) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-06-04" } });

    const heldPreview = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(heldPreview).toContain("- Follow-up holds: 1");
    expect(heldPreview).toContain("- Late cases: 0");
    expect(heldPreview).toContain("Follow-Up Holds");
    expect(heldPreview).toContain("follow-up held until Jun 8, 2026");
    expect(heldPreview).not.toContain("\nLate Cases\n");
    expect(screen.getByText("1 held")).toBeInTheDocument();
    expect(screen.getByText("0 late")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-06-08" } });

    const recheckPreview = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(recheckPreview).toContain("- Follow-up holds: 0");
    expect(recheckPreview).toContain("- Late cases: 1");
    expect(recheckPreview).toContain("\nLate Cases\n- SYNTHETIC, S0000");
    expect(recheckPreview).toContain("ready to recheck since Jun 8, 2026");
  });

  it("builds a CDL late request that excludes held cases from the outbound copy", async () => {
    const eligibleLateCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        id: "00000000-0000-0000-0000-000000000104",
        patientIdentifier: "SYNTHETIC, S0104",
        doctorCaseId: "SYN-ASK-104",
        requestedReturnDate: "2026-06-01T20:00:00.000Z",
        sentToCdlAt: "2026-05-14T15:30:00.000Z",
        cdlFollowUpResponseSummary: null,
        cdlPromisedReturnDate: null,
        cdlFollowUpAfterDate: null,
        cdlFollowUpRecordedAt: null,
        needsReview: false
      },
      sync: {
        ...cases[0].sync,
        stableId: "00000000-0000-0000-0000-000000000104",
        syncVersion: 4,
        updatedAt: "2026-06-03T12:00:00.000Z"
      }
    };
    const heldLateCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        id: "00000000-0000-0000-0000-000000000105",
        patientIdentifier: "SYNTHETIC, S0105",
        doctorCaseId: "SYN-HOLD-105",
        requestedReturnDate: "2026-06-01T20:00:00.000Z",
        sentToCdlAt: "2026-05-14T15:30:00.000Z",
        cdlFollowUpResponseSummary: "CDL reported remake in progress.",
        cdlPromisedReturnDate: "2026-06-12T20:00:00.000Z",
        cdlFollowUpAfterDate: null,
        cdlFollowUpRecordedAt: "2026-06-03T14:00:00.000Z",
        needsReview: false
      },
      sync: {
        ...cases[0].sync,
        stableId: "00000000-0000-0000-0000-000000000105",
        syncVersion: 5,
        updatedAt: "2026-06-03T14:00:00.000Z"
      }
    };

    render(
      <App
        apiClient={makeApi({ listCases: vi.fn().mockResolvedValue([eligibleLateCase, heldLateCase]) })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-06-04" } });

    const cdlPreview = screen.getByLabelText("CDL late request preview") as HTMLTextAreaElement;
    expect(cdlPreview.value).toContain("CDL Late Cases Status Request");
    expect(cdlPreview.value).toContain("- Late cases to research: 1");
    expect(cdlPreview.value).toContain("- Follow-up holds not included in CDL request: 1");
    expect(cdlPreview.value).toContain("SYN-ASK-104");
    expect(cdlPreview.value).not.toContain("SYN-HOLD-105");
    expect(screen.getByText("1 request now, 1 held internally")).toBeInTheDocument();

    const holdSection = screen.getByRole("heading", { name: "Follow-up holds" }).closest("section");
    expect(holdSection).not.toBeNull();
    expect(within(holdSection as HTMLElement).getByText("SYNTHETIC, S0105")).toBeInTheDocument();

    const cdlEmailLink = screen.getByRole("link", { name: "Email CDL request draft" }) as HTMLAnchorElement;
    expect(cdlEmailLink.href).toContain("mailto:?subject=CDL%20Late%20Cases%20Status%20Request");
    expect(cdlEmailLink.href).toContain("SYN-ASK-104");
    expect(cdlEmailLink.href).not.toContain("SYN-HOLD-105");

    const reportEmailLink = screen.getByRole("link", { name: "Email report draft" }) as HTMLAnchorElement;
    expect(reportEmailLink.href).toContain("mailto:?subject=CCM%20Daily%20Case%20Status%20Report");
  });

  it("separates completed receipts from rework receipts in the daily report", async () => {
    const reworkReceipt: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        id: "00000000-0000-0000-0000-000000000103",
        direction: "Incoming",
        status: "rework",
        providerName: "Synthetic Provider Beta",
        patientIdentifier: "SYNTHETIC, S0002",
        doctorCaseId: "SYN-CASE-103",
        receivedFromCdlAt: "2026-05-22T16:30:00.000Z",
        completedAt: null
      },
      sync: {
        ...cases[0].sync,
        stableId: "00000000-0000-0000-0000-000000000103",
        syncVersion: 4,
        updatedAt: "2026-05-22T16:35:00.000Z"
      }
    };
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue([...cases, reworkReceipt]) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    await userEvent.selectOptions(screen.getByLabelText("Doctor"), "Synthetic Provider Beta");
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-05-22" } });

    const previewValue = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(previewValue).toContain("- Received from CDL today: 2");
    expect(previewValue).toContain("- Completed today: 1");
    expect(previewValue).toContain("- Rework returned today: 1");
    expect(previewValue).toContain("- Open at CDL: 0");
    expect(previewValue).toContain("- Follow-up holds: 0");
    expect(previewValue).toContain("- Late cases: 0");
    expect(previewValue).not.toContain("- Completed today: 2");
    expect(screen.getByText("2 received today, 1 completed, 1 rework, 0 open at CDL, 0 held, 0 late")).toBeInTheDocument();
  });

  it("keeps date-only report due dates on the selected local day", async () => {
    const dateOnlyCases = [
      {
        ...cases[0],
        record: {
          ...cases[0].record,
          requestedReturnDate: "2026-06-05"
        }
      }
    ];
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue(dateOnlyCases) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2026-06-05" } });

    const previewValue = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(previewValue).toContain("due Jun 5, 2026");
    expect(previewValue).not.toContain("due Jun 4");
    expect(screen.getByText("0 late")).toBeInTheDocument();
  });

  it("opens detail and displays sync activity metadata", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    expect(await screen.findByText("Sync / Activity")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "SYNTHETIC, S0000" })).toBeInTheDocument();
    expect(screen.getByText("Synthetic Provider Alpha")).toBeInTheDocument();
    expect(screen.getByText("Next action")).toBeInTheDocument();
    expect(screen.getByText("Case Overview")).toBeInTheDocument();
    expect(screen.getByText("Work Order")).toBeInTheDocument();
    expect(screen.getByText("CDL Timeline")).toBeInTheDocument();
    expect(screen.getByText("CDL Follow-Up")).toBeInTheDocument();
    expect(screen.getByText("No hold recorded")).toBeInTheDocument();
    expect(screen.getByText("Physical")).toBeInTheDocument();
    expect(screen.getByText("walk-over")).toBeInTheDocument();
    expect(screen.getByText("Ship date")).toBeInTheDocument();
    expect(screen.getByText("Estimated arrival at CDL")).toBeInTheDocument();
    expect(screen.getByText("Next walkover")).toBeInTheDocument();
    expect(screen.getByText("Web sync")).toBeInTheDocument();
    expect(screen.getByText("Sync version")).toBeInTheDocument();
    expect(screen.getAllByText("Last source").length).toBeGreaterThan(0);
    expect(screen.getByText("Web user updated case")).toBeInTheDocument();
    expect(screen.getByText("Web app - operator")).toBeInTheDocument();
    expect(screen.getByText("status")).toBeInTheDocument();
  });

  it("shows documented CDL follow-up holds on case detail", async () => {
    const heldCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        requestedReturnDate: "2026-06-01T20:00:00.000Z",
        cdlLastStatusRequestSentAt: "2026-06-03T13:00:00.000Z",
        cdlFollowUpResponseSummary: "CDL reported remake in progress.",
        cdlPromisedReturnDate: "2099-06-05T20:00:00.000Z",
        cdlFollowUpRecordedAt: "2026-06-03T14:00:00.000Z",
        needsReview: false
      }
    };
    render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue([heldCase]), getCase: vi.fn().mockResolvedValue(heldCase) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));

    expect(await screen.findByText("CDL Follow-Up")).toBeInTheDocument();
    expect(screen.getAllByText("Follow-up hold").length).toBeGreaterThan(0);
    expect(screen.getByText("CDL reported remake in progress.")).toBeInTheDocument();
    expect(screen.getAllByText(/Recheck CDL on/).length).toBeGreaterThan(0);
  });

  it("lists recorded sync conflicts on the Sync Review page", async () => {
    const listSyncConflictAudit = vi.fn().mockResolvedValue([
      {
        id: "00000000-0000-0000-0000-000000000801",
        actorId: "synthetic-iphone",
        role: "operator",
        action: "iphone_sync_conflict",
        recordId: cases[0].record.id,
        sourceClient: "synthetic-iphone-device",
        timestamp: "2026-06-10T09:00:00.000Z",
        changedFields: ["operation:upsert", "reason:stale_base", "status"]
      },
      {
        id: "00000000-0000-0000-0000-000000000802",
        actorId: "synthetic-iphone",
        role: "operator",
        action: "iphone_sync_conflict",
        recordId: "00000000-0000-0000-0000-00000000dead",
        sourceClient: "synthetic-iphone-device",
        timestamp: "2026-06-09T15:00:00.000Z",
        changedFields: ["operation:archive", "reason:backend_deleted"]
      }
    ]);
    render(<App apiClient={makeApi({ listSyncConflictAudit })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Sync Review/i }));

    expect(await screen.findByText("2 recorded conflicts")).toBeInTheDocument();
    expect(screen.getByText("Changed on both iPhone and web")).toBeInTheDocument();
    expect(screen.getByText("Archived on web while the iPhone still had edits")).toBeInTheDocument();
    expect(screen.getByText("Operation: upsert")).toBeInTheDocument();
    expect(screen.getByText("Fields: status")).toBeInTheDocument();
    expect(screen.getByText("Case not in current sync view")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open case" })).toBeInTheDocument();
  });

  it("shows an empty Sync Review state when no conflicts are recorded", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Sync Review/i }));

    expect(await screen.findByText("No sync conflicts have been recorded by the backend.")).toBeInTheDocument();
    expect(screen.getByText("0 recorded conflicts")).toBeInTheDocument();
  });

  it("keeps case detail available when activity lookup fails", async () => {
    const auditForCase = vi.fn().mockRejectedValue(new Error("audit unavailable"));
    render(<App apiClient={makeApi({ auditForCase })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));

    expect(await screen.findByText("Sync / Activity")).toBeInTheDocument();
    expect(screen.getByText("Synthetic Provider Alpha")).toBeInTheDocument();
    expect(screen.getByText("Could not load activity. Case data is still available.")).toBeInTheDocument();
    expect(screen.getByText("No sync activity recorded yet.")).toBeInTheDocument();
  });

  it("edits expanded operational sync fields", async () => {
    const user = userEvent.setup();
    const updateCase = vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) =>
      Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } })
    );
    render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await user.click(screen.getByRole("button", { name: "All" }));
    await user.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    await screen.findByText("Sync / Activity");
    await user.click(screen.getByRole("button", { name: /Edit/i }));

    await user.selectOptions(screen.getByLabelText("Digital case"), "true");
    await user.clear(screen.getByLabelText("Delivery mode"));
    await user.type(screen.getByLabelText("Delivery mode"), "courier");
    await user.clear(screen.getByLabelText("Ship date"));
    await user.type(screen.getByLabelText("Ship date"), "2026-05-23T09:30");
    await user.clear(screen.getByLabelText("Estimated arrival at CDL"));
    await user.type(screen.getByLabelText("Estimated arrival at CDL"), "2026-05-24T11:00");
    await user.clear(screen.getByLabelText("Next walkover"));
    await user.type(screen.getByLabelText("Next walkover"), "2026-05-25T08:15");
    await user.clear(screen.getByLabelText("Last CDL status request"));
    await user.type(screen.getByLabelText("Last CDL status request"), "2026-05-26T09:00");
    await user.type(screen.getByLabelText("CDL response summary"), "CDL says remake is in progress.");
    await user.type(screen.getByLabelText("CDL promised return"), "2026-05-30T15:00");
    await user.type(screen.getByLabelText("Recheck after"), "2026-06-01T08:00");
    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(1));
    const payload = updateCase.mock.calls[0][1] as CDLCaseSyncEnvelope;
    expect(payload.record.digitalCase).toBe(true);
    expect(payload.record.deliveryMode).toBe("courier");
    expect(payload.record.shipDate).toBe(new Date("2026-05-23T09:30").toISOString());
    expect(payload.record.estimatedArrivalAtCdl).toBe(new Date("2026-05-24T11:00").toISOString());
    expect(payload.record.nextWalkoverDate).toBe(new Date("2026-05-25T08:15").toISOString());
    expect(payload.record.cdlLastStatusRequestSentAt).toBe(new Date("2026-05-26T09:00").toISOString());
    expect(payload.record.cdlFollowUpResponseSummary).toBe("CDL says remake is in progress.");
    expect(payload.record.cdlPromisedReturnDate).toBe(new Date("2026-05-30T15:00").toISOString());
    expect(payload.record.cdlFollowUpAfterDate).toBe(new Date("2026-06-01T08:00").toISOString());
    expect(payload.record.cdlFollowUpRecordedAt).toEqual(expect.any(String));
  });

  it("does not overwrite a dirty edit form when live updates arrive", async () => {
    const user = userEvent.setup();
    const updatedCase = withCaseUpdate(cases[0], { providerName: "Synthetic Provider Server" });
    const api = makeApi({
      listCases: vi.fn().mockResolvedValueOnce(cases).mockResolvedValueOnce([updatedCase, cases[1]]),
      getCase: vi.fn().mockResolvedValue(cases[0])
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await user.click(screen.getByRole("button", { name: "All" }));
    await user.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    await screen.findByText("Sync / Activity");
    await user.click(screen.getByRole("button", { name: /Edit/i }));

    const providerInput = screen.getByLabelText("Provider");
    await user.clear(providerInput);
    await user.type(providerInput, "Synthetic Provider Draft");
    await user.click(screen.getByRole("button", { name: /Refresh web data/i }));

    expect((await screen.findAllByText("New web updates available")).length).toBeGreaterThan(0);
    expect(screen.getByText("Finish or discard your changes before refreshing this form.")).toBeInTheDocument();
    expect(providerInput).toHaveValue("Synthetic Provider Draft");
    expect(api.updateCase).not.toHaveBeenCalled();
    expect(api.deleteCase).not.toHaveBeenCalled();
  });

  it("marks an at-CDL case received and closed from detail", async () => {
    const updateCase = vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) =>
      Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } })
    );
    render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));

    await screen.findByText("Sync / Activity");
    await userEvent.click(screen.getByRole("button", { name: /Receive \+ close/i }));

    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(1));
    const payload = updateCase.mock.calls[0][1] as CDLCaseSyncEnvelope;
    expect(payload.record.direction).toBe("Incoming");
    expect(payload.record.status).toBe("completed");
    expect(payload.record.receivedFromCdlAt).toEqual(expect.any(String));
    expect(payload.record.completedAt).toEqual(payload.record.receivedFromCdlAt);
    expect(payload.sync.baseSyncVersion).toBe(1);
    expect(payload.sync.updateSource).toBe("web");
  });

  it("validates create form input", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    expect(screen.getByRole("button", { name: /New Case/i })).toHaveClass("active");
    expect(screen.getByText("Enter CDL case details.")).toBeInTheDocument();
    expect(screen.getByLabelText("Patient identifier")).toHaveValue("");
    expect(screen.queryByDisplayValue("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(screen.queryByText("Provider is required.")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Draft");
    expect(screen.getByText("Patient identifier must match LAST, I####.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save/i })).toBeDisabled();
  });

  it("shows conflict errors from stale update responses", async () => {
    const api = makeApi({
      updateCase: vi.fn().mockRejectedValue(
        new ApiError(409, {
          code: "sync_conflict",
          stableId: cases[0].record.id,
          serverSyncVersion: 2,
          clientBaseSyncVersion: 1,
          conflictingFields: ["status"],
          serverRecord: { ...cases[0], sync: { ...cases[0].sync, syncVersion: 2 } },
          attemptedRecord: cases[0],
          resolutionRequired: true
        })
      )
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    await screen.findByText("Sync / Activity");
    await userEvent.click(screen.getByRole("button", { name: /Edit/i }));
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));
    expect(await screen.findByText("Sync conflict")).toBeInTheDocument();
    expect(screen.getByText(/Server version 2/)).toBeInTheDocument();
  });

  it("hides edit and archive controls by role", async () => {
    render(<App apiClient={makeApi()} initialSession={viewerSession} />);
    await screen.findByText("CDL Dashboard");
    expect(screen.queryByRole("button", { name: /New Case/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    expect(await screen.findByText("Sync / Activity")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archive/i })).not.toBeInTheDocument();
  });

  it("shows admin archive control", async () => {
    render(<App apiClient={makeApi()} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    const detail = await screen.findByText("Sync / Activity");
    expect(detail).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archive/i })).toBeInTheDocument();
  });

  it("shows admin-only iPhone backup import flow with safe summaries", async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    expect(screen.getByText("Import iPhone Backup")).toBeInTheDocument();
    expect(screen.getByText(/It does not change data on the iPhone/i)).toBeInTheDocument();

    const file = new File(
      [
        JSON.stringify({
          schemaVersion: 5,
          exportedAt: "2026-05-28T12:00:00Z",
          cdlCases: [{ patientId: "SYNTHETIC, S9999" }]
        })
      ],
      "metadata.json",
      { type: "application/json" }
    );
    await user.upload(screen.getByLabelText(/iPhone metadata JSON file/i), file);
    const previewButton = screen.getByRole("button", { name: /Preview import/i });
    await waitFor(() => expect(previewButton).toBeEnabled());
    await user.click(previewButton);
    expect(await screen.findByText("Dry-run summary")).toBeInTheDocument();
    expect(screen.getByText("Attachment/photo references were present and were not imported.")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S9999")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Import cases/i }));
    expect(await screen.findByText("Import result")).toBeInTheDocument();
    expect(api.dryRunIphoneBackup).toHaveBeenCalledTimes(1);
    expect(api.commitIphoneBackup).toHaveBeenCalledTimes(1);
    expect(api.listCases).toHaveBeenCalledTimes(2);
  });

  it("guides admins to choose metadata.json from an iPhone backup folder", async () => {
    render(<App apiClient={makeApi()} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await userEvent.click(screen.getByRole("button", { name: /Import Backup/i }));

    expect(screen.getByText(/open that folder and choose/i)).toBeInTheDocument();
    expect(screen.getByText(/images/i)).toBeInTheDocument();
    expect(screen.getByText(/is not uploaded or imported/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/iPhone metadata JSON file/i)).toBeInTheDocument();
  });

  it("lets admins choose a .ccmbackup package folder and sends only root metadata", async () => {
    const api = makeApi({
      dryRunIphoneBackup: vi.fn().mockResolvedValue({
        source: "iphone_backup",
        sourceType: "ccmbackup_package",
        schemaVersion: 5,
        recordsFound: 1,
        newCases: 1,
        updates: 0,
        unchanged: 0,
        conflicts: 0,
        skipped: 0,
        warnings: [],
        committed: false
      })
    });
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    const metadata = fileWithRelativePath(
      new File([JSON.stringify({ schemaVersion: 5, cdlCases: [{ patientId: "SYNTHETIC, S9998" }] })], "metadata.json", {
        type: "application/json"
      }),
      "ClinicCaseManager-backup-20260528.ccmbackup/metadata.json"
    );
    const image = fileWithRelativePath(
      new File(["synthetic-image"], "synthetic-photo.jpg", { type: "image/jpeg" }),
      "ClinicCaseManager-backup-20260528.ccmbackup/images/synthetic-photo.jpg"
    );

    await user.upload(screen.getByLabelText(/Full backup folder/i), [metadata, image]);
    const previewButton = screen.getByRole("button", { name: /Preview import/i });
    await waitFor(() => expect(previewButton).toBeEnabled());
    await user.click(previewButton);

    expect(await screen.findByText("Dry-run summary")).toBeInTheDocument();
    expect(screen.getByText(/Source: iPhone \.ccmbackup/)).toBeInTheDocument();
    const submitted = vi.mocked(api.dryRunIphoneBackup).mock.calls[0][0];
    expect(submitted).toBeInstanceOf(FormData);
    const submittedFiles = Array.from((submitted as FormData).getAll("backup")) as File[];
    expect(submittedFiles).toHaveLength(1);
    expect(submittedFiles[0]?.name).toContain("metadata.json");
    expect(submittedFiles[0]?.name).not.toContain("images/");
    expect(screen.queryByText("SYNTHETIC, S9998")).not.toBeInTheDocument();
  });

  it("lets admins create, refresh, and cancel a one-time iPhone upload session", async () => {
    const api = makeApi();
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    expect(screen.getByText("iPhone Upload Session")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Create session/i }));

    expect(await screen.findByText("ABCD-1234")).toBeInTheDocument();
    expect(screen.getAllByText("Session ID").length).toBeGreaterThan(0);
    expect(screen.getAllByText("00000000-0000-0000-0000-00000000abcd").length).toBeGreaterThan(0);
    expect(screen.getByText("Backend API URL")).toBeInTheDocument();
    expect(screen.getByText("http://localhost:8788")).toBeInTheDocument();
    expect(screen.getByText(/shown only after session creation/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Copy iPhone Setup/i }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Clinic Case Manager iPhone Upload Session"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Backend API URL: http://localhost:8788"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Session ID: 00000000-0000-0000-0000-00000000abcd"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("One-time upload code: ABCD-1234"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Expires at: 2026-05-28T23:10:00.000Z"));
    expect(await screen.findByText(/Copied\. Paste these details on the iPhone/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Refresh status/i }));
    expect(await screen.findByText("Session dry-run summary")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S9998")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Cancel session/i }));
    expect(await screen.findByText("cancelled")).toBeInTheDocument();
    expect(screen.queryByText("ABCD-1234")).not.toBeInTheDocument();
    expect(api.createIphoneImportSession).toHaveBeenCalledTimes(1);
    expect(api.getIphoneImportSession).toHaveBeenCalledTimes(1);
    expect(api.cancelIphoneImportSession).toHaveBeenCalledTimes(1);
  });

  it("shows a safe message when iPhone setup copy is blocked", async () => {
    const api = makeApi();
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) }
    });
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    await user.click(screen.getByRole("button", { name: /Create session/i }));
    expect(await screen.findByText("ABCD-1234")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Copy iPhone Setup/i }));

    expect(await screen.findByText(/Clipboard access was blocked/i)).toBeInTheDocument();
  });

  it("explains that iCloud Photos ZIP files are not sync backups", async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");

    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    const photoZip = new File(["synthetic-photo-bytes"], "iCloud Photos.zip", { type: "application/zip" });
    await user.upload(screen.getByLabelText(/iPhone metadata JSON file/i), photoZip);

    expect(await screen.findByText(/iCloud Photos or photo-only ZIP/i)).toBeInTheDocument();
    expect(screen.getByText(/Web Sync connection for ongoing sync/i)).toBeInTheDocument();
    expect(api.dryRunIphoneBackup).not.toHaveBeenCalled();
  });

  it("hides iPhone backup import from non-admin users", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    expect(screen.queryByRole("button", { name: /Import Backup/i })).not.toBeInTheDocument();
  });

  it("handles bad import files before contacting the backend", async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    const file = new File(["not-json"], "metadata.json", { type: "application/json" });

    await user.upload(screen.getByLabelText(/iPhone metadata JSON file/i), file);

    expect(await screen.findByText("The selected backup file is not valid JSON.")).toBeInTheDocument();
    expect(api.dryRunIphoneBackup).not.toHaveBeenCalled();
  });

  it("shows disabled import errors from the backend", async () => {
    const api = makeApi({
      dryRunIphoneBackup: vi.fn().mockRejectedValue(new ApiError(404, { error: "not_found" }))
    });
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    const file = new File([JSON.stringify({ schemaVersion: 5, cdlCases: [] })], "metadata.json", {
      type: "application/json"
    });

    await user.upload(screen.getByLabelText(/iPhone metadata JSON file/i), file);
    const previewButton = screen.getByRole("button", { name: /Preview import/i });
    await waitFor(() => expect(previewButton).toBeEnabled());
    await user.click(previewButton);

    expect(await screen.findByText("iPhone backup import is not enabled for this environment or your role.")).toBeInTheDocument();
  });

  it("handles backend unavailable state", async () => {
    render(<App apiClient={makeApi({ listCases: vi.fn().mockRejectedValue(new Error("offline")) })} initialSession={operatorSession} />);
    expect((await screen.findAllByText(/Backend unavailable/)).length).toBeGreaterThan(0);
    expect(screen.getByText("Could not refresh web data. Showing last loaded data.")).toBeInTheDocument();
    expect(screen.getByText("Stale view")).toBeInTheDocument();
  });

  it("uses synthetic fixtures only", () => {
    const json = JSON.stringify(cases);
    expect(json).toContain("SYNTHETIC, S0000");
    for (const fragment of ["Bearer ", "OPENAI_API_KEY", "DATABASE_URL", "postgres://", "sk-", "REAL_PATIENT_NAME", "REAL_DOCTOR_NAME"]) {
      expect(json).not.toContain(fragment);
    }
  });

  it("groups doctor aliases in reports and prefills mailto from an identity-matched contact", async () => {
    const aliasCase = withCaseUpdate(cases[0], {
      providerName: "Dr. Synthetic Alpha, DDS",
      patientIdentifier: "SYNTHETIC, S1099",
      doctorCaseId: "SYN-ALIAS-1099"
    });
    aliasCase.record.id = "00000000-0000-0000-0000-000000001099";
    aliasCase.sync.stableId = aliasCase.record.id;
    const doctorContacts: DoctorContactEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "doctorContact",
        record: {
          id: "00000000-0000-0000-0000-000000001001",
          doctorDisplayName: "Doctor Synthetic Alpha, DMD",
          emailTo: "dr.alpha.synthetic@example.invalid",
          emailCC: "front.alpha.synthetic@example.invalid",
          sendDailyReport: true,
          preferredTimezone: "America/New_York",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000001001",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    const { unmount } = render(
      <App
        apiClient={makeApi({
          listCases: vi.fn().mockResolvedValue([cases[0], aliasCase, cases[1]]),
          listDoctorContacts: vi.fn().mockResolvedValue(doctorContacts)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();

    const emailLink = screen.getByRole("link", { name: "Email report draft" }) as HTMLAnchorElement;
    expect(emailLink.href).toContain("mailto:dr.alpha.synthetic%40example.invalid");
    expect(emailLink.href).toContain("cc=front.alpha.synthetic%40example.invalid");
    expect(screen.getByText(/To: dr\.alpha\.synthetic@example\.invalid \(from iPhone sync\)/)).toBeInTheDocument();
    const reportPreview = (screen.getByLabelText("Report preview") as HTMLTextAreaElement).value;
    expect(reportPreview).toContain("SYNTHETIC, S0000");
    expect(reportPreview).toContain("SYNTHETIC, S1099");
    expect(within(screen.getByLabelText("Doctor")).getAllByRole("option")).toHaveLength(2);

    unmount();
    window.history.replaceState({}, "", "/");
    const conflictingContact: DoctorContactEnvelope = {
      ...doctorContacts[0],
      record: {
        ...doctorContacts[0].record,
        id: "00000000-0000-0000-0000-000000001002",
        doctorDisplayName: "Dr Synthetic Alpha",
        emailTo: "different.alpha.synthetic@example.invalid",
        emailCC: "",
        updatedAt: "2026-01-02T00:00:00.000Z"
      },
      sync: {
        ...doctorContacts[0].sync,
        stableId: "00000000-0000-0000-0000-000000001002",
        syncVersion: 2,
        updatedAt: "2026-01-02T00:00:00.000Z"
      }
    };
    render(
      <App
        apiClient={makeApi({
          listCases: vi.fn().mockResolvedValue([cases[0], aliasCase, cases[1]]),
          listDoctorContacts: vi.fn().mockResolvedValue([...doctorContacts, conflictingContact])
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();

    const ambiguousEmailLink = screen.getByRole("link", { name: "Email report draft" }) as HTMLAnchorElement;
    expect(ambiguousEmailLink.href).toMatch(/^mailto:\?subject=CCM/);
    expect(screen.getByText(/Multiple enabled doctor contacts have different recipients/i)).toBeInTheDocument();
  });

  it("leaves mailto To: empty when doctor contacts are null (feature off)", async () => {
    render(<App apiClient={makeApi({ listDoctorContacts: vi.fn().mockResolvedValue(null) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();

    const emailLink = screen.getByRole("link", { name: "Email report draft" }) as HTMLAnchorElement;
    expect(emailLink.href).toMatch(/^mailto:\?subject=CCM/);
    expect(screen.queryByText(/from iPhone sync/)).not.toBeInTheDocument();
  });

  it("renders live pending iPhone section when pending reviews are available", async () => {
    const pendingReviews: PendingReviewProjection[] = [
      {
        deviceId: "iphone-synthetic-device-01",
        batch: {
          deviceId: "iphone-synthetic-device-01",
          items: [
            {
              stableId: cases[0].record.id,
              conflictingFields: ["status", "providerName"],
              serverSyncVersion: 2,
              clientBaseSyncVersion: 1,
              reason: "stale_base",
              detectedAt: "2026-06-09T10:00:00.000Z"
            }
          ]
        },
        storedAt: "2026-06-09T10:01:00.000Z"
      }
    ];

    render(
      <App
        apiClient={makeApi({ listPendingReviews: vi.fn().mockResolvedValue(pendingReviews) })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Sync Review/i }));

    expect(await screen.findByRole("heading", { name: "Sync Review" })).toBeInTheDocument();
    const liveSection = screen.getByRole("region", { name: "Live pending on iPhone" });
    expect(liveSection).toBeInTheDocument();
    expect(within(liveSection).getByText(/1 device with pending reviews/)).toBeInTheDocument();
    expect(within(liveSection).getByText("Changed on both iPhone and web")).toBeInTheDocument();
    expect(within(liveSection).getByText("Fields: status, providerName")).toBeInTheDocument();
    expect(within(liveSection).getByText("SYN-CASE-101")).toBeInTheDocument();
    expect(within(liveSection).getByRole("button", { name: "Open case" })).toBeInTheDocument();
  });

  it("omits live pending section when pending reviews are null (feature off)", async () => {
    render(<App apiClient={makeApi({ listPendingReviews: vi.fn().mockResolvedValue(null) })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Sync Review/i }));

    expect(await screen.findByRole("heading", { name: "Sync Review" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Live pending on iPhone" })).not.toBeInTheDocument();
    expect(screen.queryByText(/from iPhone sync/)).not.toBeInTheDocument();
  });

  // ── Walkover batch panel ─────────────────────────────────────────────────

  const queuedWalkoverCase: CDLCaseSyncEnvelope = {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000201",
      caseDate: "2026-06-05T14:00:00.000Z",
      direction: "Outgoing",
      status: "intake",
      providerName: "Synthetic Provider Walkover",
      patientIdentifier: "SYNTHETIC, SW001",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-WO-201",
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Synthetic Crown",
      tooth: "14",
      shade: "A2",
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-06-12T20:00:00.000Z",
      nextWalkoverDate: "2026-06-09T09:00:00.000Z",
      sentToCdlAt: null,
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000201",
      syncVersion: 2,
      createdAt: "2026-06-05T14:00:00.000Z",
      updatedAt: "2026-06-05T14:05:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 1,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-iphone",
      updatedByUserId: null,
      conflict: null
    }
  };

  it("shows walkover batch panel with correct count when queued-walkover cases exist", async () => {
    const api = makeApi({ listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, cases[1]]) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    expect(await screen.findByRole("button", { name: /Walkover queue \(1\)/i })).toBeInTheDocument();
  });

  it("does not show walkover batch panel when no queued-walkover cases exist", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    await screen.findByRole("heading", { name: "CDL Cases" });
    expect(screen.queryByText(/Walkover queue/i)).not.toBeInTheDocument();
  });

  it("does not show walkover batch panel for viewer role", async () => {
    const api = makeApi({ listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, cases[1]]) });
    render(<App apiClient={api} initialSession={viewerSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    await screen.findByRole("heading", { name: "CDL Cases" });
    expect(screen.queryByText(/Walkover queue/i)).not.toBeInTheDocument();
  });

  it("expanding the walkover panel lists queued cases with case numbers and providers", async () => {
    const api = makeApi({ listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, cases[1]]) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    const toggle = await screen.findByRole("button", { name: /Walkover queue \(1\)/i });
    await userEvent.click(toggle);

    expect(screen.getByText("SYN-WO-201")).toBeInTheDocument();
    expect(screen.getAllByText("SYNTHETIC, SW001").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Synthetic Provider Walkover").length).toBeGreaterThan(0);
  });

  it("marking queued-walkover cases sent calls updateCase once per case with correct fields", async () => {
    const updateCase = vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) =>
      Promise.resolve({ ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } })
    );
    const api = makeApi({
      listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, cases[1]]),
      updateCase
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    const toggle = await screen.findByRole("button", { name: /Walkover queue \(1\)/i });
    await userEvent.click(toggle);

    const confirmButton = screen.getByRole("button", { name: /Mark 1 sent to CDL/i });
    await userEvent.click(confirmButton);

    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(1));
    const payload = updateCase.mock.calls[0][1] as CDLCaseSyncEnvelope;
    expect(payload.record.sentToCdlAt).toEqual(expect.any(String));
    expect(payload.record.status).toBe("at-CDL");
    expect(payload.record.direction).toBe("Outgoing");
    expect(payload.record.nextWalkoverDate).toBeNull();
    expect(payload.record.deliveryMode).toBe("walk-over");
    expect(payload.sync.baseSyncVersion).toBe(queuedWalkoverCase.sync.syncVersion);
    expect(payload.sync.updateSource).toBe("web");
    expect(payload.sync.updatedByUserId).toBe(operatorSession.userId);
  });

  it("a conflicting updateCase during walkover batch shows count-only failure summary", async () => {
    const conflictError = new ApiError(409, {
      code: "sync_conflict",
      stableId: queuedWalkoverCase.record.id,
      serverSyncVersion: 3,
      clientBaseSyncVersion: 2,
      conflictingFields: ["status"],
      serverRecord: { ...queuedWalkoverCase, sync: { ...queuedWalkoverCase.sync, syncVersion: 3 } },
      attemptedRecord: queuedWalkoverCase,
      resolutionRequired: true
    });
    const updateCase = vi.fn().mockRejectedValue(conflictError);
    const api = makeApi({
      listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, cases[1]]),
      updateCase
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));

    const toggle = await screen.findByRole("button", { name: /Walkover queue \(1\)/i });
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole("button", { name: /Mark 1 sent to CDL/i }));

    expect(await screen.findByText(/1 conflict.*refresh and retry/i)).toBeInTheDocument();
    expect(updateCase).toHaveBeenCalledTimes(1);
  });

  // ── Device Records ────────────────────────────────────────────────────────

  it("shows iPhone Records nav item and navigates to device-records route", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "iPhone Records" }));

    expect(await screen.findByRole("heading", { name: "iPhone Records" })).toBeInTheDocument();
  });

  it("shows all three 'Not synced yet' hints when device record endpoints return null", async () => {
    render(
      <App
        apiClient={makeApi({
          listCases: vi.fn().mockResolvedValue([]),
          listPatients: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(null),
          listOperationalAssets: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "iPhone Records" }));

    expect(await screen.findByRole("heading", { name: "iPhone Records" })).toBeInTheDocument();
    const hints = screen.getAllByText(/Not synced yet/i);
    expect(hints).toHaveLength(3);
    expect(screen.getByText(/SYNC_PATIENTS/)).toBeInTheDocument();
    expect(screen.getByText(/SYNC_TASK_ITEMS/)).toBeInTheDocument();
    expect(screen.getByText(/SYNC_OPERATIONAL_ASSETS/)).toBeInTheDocument();
  });

  it("renders patient, task, and equipment tables with synthetic data", async () => {
    const syntheticPatients: PatientEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "patient",
        record: {
          id: "00000000-0000-0000-0000-000000002001",
          displayKey: "SYNTHETIC, P2001",
          last4: "2001",
          riskLevel: "low",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000002001",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    const syntheticTaskItems: TaskItemEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "taskItem",
        record: {
          id: "00000000-0000-0000-0000-000000003001",
          patientId: "00000000-0000-0000-0000-000000002001",
          dueDate: "2026-06-15T09:00:00.000Z",
          status: "open",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000003001",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    const syntheticAssets: OperationalAssetEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "operationalAsset",
        record: {
          id: "00000000-0000-0000-0000-000000004001",
          templateKey: null,
          name: "Synthetic Scanner X100",
          categoryKey: "scanner",
          statusKey: "active",
          manufacturer: "Synthetic Mfg",
          modelName: "X100",
          serialNumber: "SN-SYNTH-001",
          assetTag: null,
          location: "Operatory 1",
          systemURL: null,
          vendorName: null,
          installedAt: null,
          calibrationDueAt: "2026-09-01T00:00:00.000Z",
          preventiveMaintenanceDueAt: null,
          serviceFollowUpAt: null,
          warrantyExpiresAt: null,
          licenseRenewsAt: null,
          recordReviewDueAt: null,
          serviceTicketReference: null,
          repeatedIssueCount: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000004001",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatients),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTaskItems),
          listOperationalAssets: vi.fn().mockResolvedValue(syntheticAssets)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "iPhone Records" }));

    expect(await screen.findByRole("heading", { name: "iPhone Records" })).toBeInTheDocument();

    // Patients table
    expect(screen.getAllByText("SYNTHETIC, P2001").length).toBeGreaterThan(0);
    expect(screen.getByText("2001")).toBeInTheDocument();
    expect(screen.getByText("low")).toBeInTheDocument();

    // Tasks table — task joined to patient displayKey
    expect(screen.getByText("open")).toBeInTheDocument();
    // Patient displayKey appears in both patients section and tasks join column
    expect(screen.getAllByText("SYNTHETIC, P2001").length).toBeGreaterThanOrEqual(2);

    // Equipment table
    expect(screen.getByText("Synthetic Scanner X100")).toBeInTheDocument();
    expect(screen.getByText("Scanner")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("shows id suffix for task patient when patients list is null", async () => {
    const syntheticTaskItems: TaskItemEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "taskItem",
        record: {
          id: "00000000-0000-0000-0000-000000003002",
          patientId: "00000000-0000-0000-0000-000000002099",
          dueDate: "2026-07-01T09:00:00.000Z",
          status: "pending",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000003002",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTaskItems),
          listOperationalAssets: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "iPhone Records" }));

    expect(await screen.findByRole("heading", { name: "iPhone Records" })).toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
    // Should show id suffix (last 8 chars of patientId)
    expect(screen.getByText(/…00002099/)).toBeInTheDocument();
  });

  it("navigates to Settings and displays sync surface status with default null mocks", async () => {
    const api = makeApi({
      listDoctorContacts: vi.fn().mockResolvedValue(null),
      listPendingReviews: vi.fn().mockResolvedValue(null),
      listPatients: vi.fn().mockResolvedValue(null),
      listTaskItems: vi.fn().mockResolvedValue(null),
      listOperationalAssets: vi.fn().mockResolvedValue(null),
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null)
    });
    render(
      <App
        apiClient={api}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    const settingsButton = within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Settings/ });
    await userEvent.click(settingsButton);

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByText(/Configuration and system status/)).toBeInTheDocument();

    // CDL Turnaround Rules section
    expect(screen.getByText(/CDL Turnaround Rules/)).toBeInTheDocument();
    expect(screen.getByText(/workdays global/)).toBeInTheDocument();
    expect(screen.getAllByText(/case-type overrides/)[0]).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit in Reports" })).toBeInTheDocument();

    // Connection section
    expect(screen.getByText(/API base:/)).toBeInTheDocument();
    expect(screen.getByText("Auth mode:")).toBeInTheDocument();
    expect(screen.getByText("Token")).toBeInTheDocument();

    // Sync surfaces - all should show "Dark (owner gate)" with default null mocks
    expect(screen.getAllByText("Dark (owner gate)")).toHaveLength(5);
    expect(screen.getByText("Doctor Contacts")).toBeInTheDocument();
    expect(screen.getByText("Pending Reviews")).toBeInTheDocument();
    expect(screen.getAllByText("Patients").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Tasks").length).toBeGreaterThan(0);
    expect(screen.getByText("Equipment & Systems")).toBeInTheDocument();

    // About section
    expect(screen.getAllByText("Clinic Case Manager").length).toBeGreaterThanOrEqual(2); // In sidebar and About
    expect(screen.getByText(/Photo and OCR retention settings are iPhone-only/)).toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    const readinessRegion = screen.getByRole("region", { name: "CaseProof readiness" });
    expect(within(readinessRegion).getByRole("heading", { name: "CaseProof readiness" })).toBeInTheDocument();
    expect(within(readinessRegion).getByText("Always visible, read-only, synthetic-safe")).toBeInTheDocument();
    expect(
      within(readinessRegion).getByText(
        "This Settings setup/status panel always renders with backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag/gate status, and the next setup action. It exposes no writes, PHI behavior, sending, uploads, AI, or production enablement."
      )
    ).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Backend availability").length).toBeGreaterThan(0);
    expect(within(readinessRegion).getAllByText("Account-scope status").length).toBeGreaterThan(0);
    expect(within(readinessRegion).getAllByText("Lab-directory status").length).toBeGreaterThan(0);
    expect(within(readinessRegion).getAllByText("External-exchange draft status").length).toBeGreaterThan(0);
    expect(within(readinessRegion).getAllByText("Feature flag/gate status").length).toBeGreaterThan(0);
    expect(within(readinessRegion).getByText("Next setup action:")).toBeInTheDocument();
    expect(
      within(readinessRegion).getByText(
        "Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off."
      )
    ).toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
    expect(screen.queryByRole("region", { name: "CaseProof account scopes" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "CaseProof lab directory" })).toBeInTheDocument();
    expect(screen.getByText("CaseProof lab directory is not enabled in this environment.")).toBeInTheDocument();
  });

  it("renders CaseProof readiness status from account scopes and lab-directory props", async () => {
    const scopes: CaseProofAccountScope[] = [
      {
        accountId: "acct-synthetic-clinic",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "operator"
      }
    ];
    const labEntries: CaseProofLabDirectoryEntry[] = [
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
    ];
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    expect(within(readinessRegion).getByRole("heading", { name: "CaseProof readiness" })).toBeInTheDocument();
    expect(within(readinessRegion).getByText("Always visible, read-only, synthetic-safe")).toBeInTheDocument();
    expect(
      within(readinessRegion).getByText(
        "This Settings setup/status panel always renders with backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag/gate status, and the next setup action. It exposes no writes, PHI behavior, sending, uploads, AI, or production enablement."
      )
    ).toBeInTheDocument();
    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("Local development").length).toBeGreaterThan(0);
    expect(
      within(readinessOverview).getByText(
        "Settings can show account scope, lab directory, external-exchange gates, and synthetic workflow status within the reported runtime posture."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Backend availability")).toBeInTheDocument();
    expect(document.getElementById("caseproof-backend-availability")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Connected")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("Available")).toHaveLength(2);
    expect(within(readinessOverview).getByText("External-exchange draft status")).toBeInTheDocument();
    expect(document.getElementById("caseproof-external-exchange-draft-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Gated off")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "Draft preparation and exchange routes remain disabled here; this panel does not call draft APIs or create drafts."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Feature flag/gate status")).toBeInTheDocument();
    expect(document.getElementById("caseproof-feature-gate-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Routes responding")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Ready")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Enabled in this view")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Settings display, read-only probes, and the synthetic demo workflow.")
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Setup overview")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Settings detail")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "Account scope, lab directory, draft gates, synthetic workflow, and human review proof stay available in this Settings setup detail."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Module home")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("CaseProof tab").length).toBeGreaterThan(0);
    expect(document.getElementById("caseproof-current-home")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "CaseProof now has its own primary navigation module; detailed setup proof remains available in Settings."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Visible surface")).toBeInTheDocument();
    expect(within(readinessOverview).getAllByText("CaseProof tab").length).toBeGreaterThan(0);
    expect(
      within(readinessOverview).getByText(
        "CaseProof readiness is visible in its own read-only module; Dashboard keeps only the compact module shortcut."
      )
    ).toBeInTheDocument();
    const placementDetails = within(readinessOverview).getByLabelText("Visible surface details");
    expect(within(placementDetails).getByText("CaseProof module")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Primary navigation tab for overview and readiness.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Setup proof")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Settings retains deeper read-only setup/proof detail.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Operational screens")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Synced clinical operations stay separate from setup proof.")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Reports")).toBeInTheDocument();
    expect(within(placementDetails).getByText("Operations reporting stays separate from CaseProof setup proof.")).toBeInTheDocument();
    expect(document.getElementById("caseproof-placement-status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(document.getElementById("caseproof-disabled-safeguards")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Off")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off."
      )
    ).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Next setup action")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Next")).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Connected")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("clinic-case-manager-sync-backend health check has responded.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("1 active scope returned from the read-only route.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("1 directory entry returned from the read-only route.")).toBeInTheDocument();
    expect(within(readinessDetails).getAllByText("Available")).toHaveLength(2);
    expect(within(readinessDetails).getByText("External-exchange draft status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Gated off")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Feature flag/gate status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Routes responding")).toBeInTheDocument();
    expect(
      within(readinessDetails).getByText(
        "accounts route responding; lab directory route responding; external-exchange drafts gated off; production and PHI behavior disabled"
      )
    ).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Ready")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("1 synthetic lab entry available for local/dev display.")).toBeInTheDocument();
    expect(within(readinessRegion).getByText("Next setup action:")).toBeInTheDocument();
    expect(
      within(readinessRegion).getAllByText(
        "Review the synthetic workflow below; exchange drafts, sending, and production flags remain disabled."
      )
    ).toHaveLength(2);
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const sectionMapRegion = screen.getByRole("region", { name: "CaseProof section map" });
    const sectionMap = within(sectionMapRegion).getByRole("group", { name: "CaseProof setup sections" });
    expect(within(sectionMap).getByRole("button", { name: /Module home\s+CaseProof tab/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Backend\s+Connected/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Surface\s+CaseProof tab/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Freshness\s+(Captured|Waiting)/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Draft gate\s+Gated off/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Gates\s+Routes responding/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Safeguards\s+Off/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Next action\s+Next/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Checklist\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Readiness checkpoints\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Release\s+Visible/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Account scopes\s+1 active/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Lab directory\s+1 entry/i })).toBeEnabled();
    expect(within(sectionMap).getByRole("button", { name: /Human review\s+1 needs review/i })).toBeEnabled();
    expect(within(sectionMapRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
  });

  it("keeps CaseProof readiness conservative when display sources are disabled or empty", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue([])
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Setup needed")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("One or more read-only display inputs is still unavailable.")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Connected")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Disabled")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("No entries")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("External-exchange draft status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Gated off")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Feature flag/gate status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Partly off")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Missing")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText(
        "Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off."
      )
    ).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Disabled")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The account-scope probe returned no display data.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("No entries")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The read-only route responded, but no lab rows are visible for this account.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Partly off")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Missing")).toBeInTheDocument();
    expect(
      within(readinessDetails).getByText("No synthetic lab entries are visible yet; add demo rows before previewing a workflow.")
    ).toBeInTheDocument();
    expect(
      within(readinessRegion).getAllByText("Enable the local/dev account-scope route with synthetic memberships.")
    ).toHaveLength(2);
    expect(within(readinessRegion).queryByText("Ready")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByText("Routes responding")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const sectionMapRegion = screen.getByRole("region", { name: "CaseProof section map" });
    const sectionMap = within(sectionMapRegion).getByRole("group", { name: "CaseProof setup sections" });
    expect(within(sectionMap).getByRole("button", { name: /Account scopes\s+Unavailable/i })).toBeDisabled();
    expect(within(sectionMap).getByRole("button", { name: /Lab directory\s+Empty/i })).toBeEnabled();
    expect(within(sectionMapRegion).queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the CaseProof readiness panel visible when backend health is unavailable", async () => {
    const api = makeApi({
      health: vi.fn().mockResolvedValue({
        ok: false,
        service: "clinic-case-manager-sync-backend",
        time: "2026-05-26T00:00:00.000Z"
      }),
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Backend offline")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Settings is waiting for the sync backend before checking CaseProof readiness.")
    ).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Unavailable")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The sync backend health check has not completed successfully.")).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Start the sync backend and reload Settings.")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("External-exchange draft status")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("Feature flag/gate status")).toHaveLength(2);
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
    const sectionMapRegion = screen.getByRole("region", { name: "CaseProof section map" });
    const sectionMap = within(sectionMapRegion).getByRole("group", { name: "CaseProof setup sections" });
    expect(within(sectionMap).getByRole("button", { name: /Account scopes\s+Unavailable/i })).toBeDisabled();
    expect(within(sectionMap).getByRole("button", { name: /Lab directory\s+Disabled/i })).toBeEnabled();
    expect(within(sectionMapRegion).queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the CaseProof readiness panel visible when backend health rejects", async () => {
    const api = makeApi({
      health: vi.fn().mockRejectedValue(new Error("synthetic backend offline")),
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("Backend offline")).toBeInTheDocument();
    expect(
      within(readinessOverview).getByText("Settings is waiting for the sync backend before checking CaseProof readiness.")
    ).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Unavailable")).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Start the sync backend and reload Settings.")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("Account-scope status")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("Lab-directory status")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("External-exchange draft status")).toHaveLength(2);
    expect(within(readinessRegion).getAllByText("Feature flag/gate status")).toHaveLength(2);
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
  });

  it("shows an empty CaseProof account-scope state without crashing", async () => {
    render(
      <App
        apiClient={makeApi({
          listCaseProofAccountScopes: vi.fn().mockResolvedValue([])
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByText("No CaseProof account scopes returned.")).toBeInTheDocument();
  });

  it("shows an empty CaseProof lab-directory state without account-boundary inputs", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue([])
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const labDirectoryRegion = await screen.findByRole("region", { name: "CaseProof lab directory" });
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(within(labDirectoryRegion).getByText("No CaseProof lab directory entries are available for this account.")).toBeInTheDocument();
  });

  it("renders read-only minimized CaseProof lab-directory entries without exchange actions or raw fields", async () => {
    const labEntries = [
      {
        id: "lab.synthetic-verified",
        entryKind: "caseproof_lab",
        displayName: "Synthetic Verified CaseProof Lab",
        connectionStatus: "connected",
        caseProofVerificationStatus: "verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: true,
        synthetic: true,
        owningAccountId: "acct-do-not-render",
        linkedCaseProofAccountId: "linked-account-do-not-render",
        accountId: "account-do-not-render",
        rawDbRow: "raw-row-do-not-render",
        patientData: "SYNTHETIC, S1234",
        caseData: "SYN-CASE-DO-NOT-RENDER",
        attachmentData: "attachment-do-not-render",
        ocrText: "ocr-do-not-render",
        aiResult: "ai-do-not-render",
        phi: "phi-do-not-render"
      },
      {
        id: "lab.synthetic-manual",
        entryKind: "unmanaged_lab",
        displayName: "Synthetic Manual Packet Lab",
        connectionStatus: "manual_packet",
        caseProofVerificationStatus: "not_verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: false,
        synthetic: false
      }
    ] as unknown as CaseProofLabDirectoryEntry[];
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const labDirectoryRegion = await screen.findByRole("region", { name: "CaseProof lab directory" });
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();

    expect(within(labDirectoryRegion).getByText("Synthetic Verified CaseProof Lab")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Synthetic Manual Packet Lab")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Caseproof Lab")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Unmanaged Lab")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Connected")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Manual Packet")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Verified")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Not Verified")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getAllByText("Allowed candidate")).toHaveLength(2);
    expect(within(labDirectoryRegion).getByText("Candidate only")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("Not eligible")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getAllByText("Synthetic").length).toBeGreaterThanOrEqual(1);
    expect(within(labDirectoryRegion).getByText("No")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("lab.synthetic-verified")).toBeInTheDocument();
    expect(within(labDirectoryRegion).getByText("lab.synthetic-manual")).toBeInTheDocument();
    expect(
      within(labDirectoryRegion).getByText(
        "Display names are recognition only. Seamless candidate status does not send cases or approve lab exchange."
      )
    ).toBeInTheDocument();

    for (const deniedText of [
      "acct-do-not-render",
      "linked-account-do-not-render",
      "account-do-not-render",
      "raw-row-do-not-render",
      "SYNTHETIC, S1234",
      "SYN-CASE-DO-NOT-RENDER",
      "attachment-do-not-render",
      "ocr-do-not-render",
      "ai-do-not-render",
      "phi-do-not-render"
    ]) {
      expect(screen.queryByText(deniedText), deniedText).not.toBeInTheDocument();
    }

    expect(within(labDirectoryRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(labDirectoryRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send|create|update|delete|invite|verify/i })).not.toBeInTheDocument();
  });

  it("shows a generic CaseProof lab-directory error without raw payload text", async () => {
    render(
      <App
        apiClient={makeApi({
          listCaseProofAccountScopes: vi.fn().mockResolvedValue([
            {
              accountId: "acct-synthetic-clinic",
              accountKind: "doctor_office",
              userId: "synthetic-operator",
              membershipRole: "operator"
            }
          ]),
          listCaseProofLabDirectoryEntries: vi.fn().mockRejectedValue(new ApiError(503, { error: "raw-payload-do-not-render" }))
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const labDirectoryRegion = await screen.findByRole("region", { name: "CaseProof lab directory" });
    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    const readinessOverview = within(readinessRegion).getByRole("group", { name: "CaseProof readiness overview" });
    expect(within(readinessOverview).getByText("Needs backend check")).toBeInTheDocument();
    expect(within(readinessOverview).getByText("A read-only display check failed; raw backend details stay hidden.")).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Error")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The route failed to load; raw backend payloads are not displayed here.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("Route error")).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Check the read-only lab directory route and store wiring.")).toHaveLength(2);
    expect(within(readinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(readinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(readinessRegion.querySelector("a,button,input,select,textarea,form")).toBeNull();
    expect(within(labDirectoryRegion).getByText("CaseProof lab directory could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("raw-payload-do-not-render")).not.toBeInTheDocument();
  });

  it("renders the synthetic CaseProof demo workflow without actions, persistence, or extra APIs", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const settingsLocation = window.location.href;

    const proofLadderSummary = await screen.findByText("CaseProof synthetic proof ladder");
    const proofLadder = proofLadderSummary.closest("details") as HTMLDetailsElement | null;
    expect(proofLadder).not.toBeNull();
    expect(proofLadder?.open).toBe(false);
    expect(
      within(proofLadder as HTMLElement).getByText(
        "Collapsed by default; workflow, checklist, packet, handoff, and route-summary proof"
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof account scopes" })).not.toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "CaseProof lab directory" })).toBeInTheDocument();

    await userEvent.click(proofLadderSummary);
    expect(proofLadder?.open).toBe(true);
    const workflowRegion = await screen.findByRole("region", { name: "CaseProof demo workflow" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    expect(within(workflowRegion).getByRole("heading", { name: "CaseProof demo workflow" })).toBeInTheDocument();
    expect(within(workflowRegion).getByText("2 ready, 2 needs review")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Demo readiness only")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("SYN-WORKFLOW-001")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Synthetic Doctor Office")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Synthetic Ready Lab")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Universal packet preview")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Clinic capture")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Draft packet")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Completeness review")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Needs staff review")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Lab route")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Manual packet candidate")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Lab readiness")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Blocked before send")).toBeInTheDocument();
    const checklistRegion = await screen.findByRole("region", { name: "CaseProof readiness checklist" });
    expect(within(checklistRegion).getByRole("heading", { name: "CaseProof readiness checklist" })).toBeInTheDocument();
    expect(within(checklistRegion).getByText("2 ready, 2 needs review, 1 locked")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Synthetic only")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Packet foundation")).toBeInTheDocument();
    expect(within(checklistRegion).getAllByText("Ready")).toHaveLength(2);
    expect(within(checklistRegion).getByText("Required items")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("One synthetic requirement still needs human review.")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Exchange controls")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Sending and lab exchange stay blocked in this demo.")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Release safety")).toBeInTheDocument();
    expect(within(checklistRegion).getByText("Release flags and sensitive-data handling remain disabled.")).toBeInTheDocument();
    const packetDetailRegion = await screen.findByRole("region", { name: "CaseProof packet detail preview" });
    expect(within(packetDetailRegion).getByRole("heading", { name: "CaseProof packet detail preview" })).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("4 synthetic details")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Packet stage:")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Draft review")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Requirement set:")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Demo requirements")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Lab path:")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Manual packet preview")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Open item:")).toBeInTheDocument();
    expect(within(packetDetailRegion).getByText("Staff review needed")).toBeInTheDocument();
    const packetRequirementsRegion = await screen.findByRole("region", { name: "CaseProof packet requirements" });
    expect(within(packetRequirementsRegion).getByRole("heading", { name: "CaseProof packet requirements" })).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("2 ready, 1 needs review, 1 locked")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Preview only")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Material choice")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getAllByText("Ready")).toHaveLength(2);
    expect(within(packetRequirementsRegion).getByText("Demo material preference is present for review.")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Return window")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Demo return timing preference is present for review.")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Review note")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("One synthetic note remains queued for staff review.")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Release check")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Locked")).toBeInTheDocument();
    expect(within(packetRequirementsRegion).getByText("Demo release remains locked until review is complete.")).toBeInTheDocument();
    const packetNextStepsRegion = await screen.findByRole("region", { name: "CaseProof packet next steps" });
    expect(within(packetNextStepsRegion).getByRole("heading", { name: "CaseProof packet next steps" })).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("1 clear, 1 needs review, 2 parked")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Basics captured")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Keep demo basics visible.")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Staff note")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Resolve the synthetic review note.")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Lab preview")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getAllByText("Parked")).toHaveLength(2);
    expect(within(packetNextStepsRegion).getByText("Keep the route in preview mode.")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Release lock")).toBeInTheDocument();
    expect(within(packetNextStepsRegion).getByText("Wait for the review row to clear.")).toBeInTheDocument();
    const packetTimelineRegion = await screen.findByRole("region", { name: "CaseProof packet progress timeline" });
    expect(within(packetTimelineRegion).getByRole("heading", { name: "CaseProof packet progress timeline" })).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("1 complete, 1 needs review, 2 waiting")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Capture")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Complete")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Demo basics are gathered into the packet preview.")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Review")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Synthetic staff note is still open.")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Route preview")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getAllByText("Waiting")).toHaveLength(2);
    expect(within(packetTimelineRegion).getByText("Demo lab route stays in preview mode.")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Ready check")).toBeInTheDocument();
    expect(within(packetTimelineRegion).getByText("Readiness waits for the review row to clear.")).toBeInTheDocument();
    const packetOverviewRegion = await screen.findByRole("region", { name: "CaseProof packet overview summary" });
    expect(within(packetOverviewRegion).getByRole("heading", { name: "CaseProof packet overview summary" })).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("1 clear, 1 needs review, 2 waiting")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Packet mode")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Demo packet is visible as a local preview.")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Review state")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Synthetic staff note remains open.")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Route mode")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getAllByText("Waiting")).toHaveLength(2);
    expect(within(packetOverviewRegion).getByText("Demo route remains informational.")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Readiness")).toBeInTheDocument();
    expect(within(packetOverviewRegion).getByText("Readiness remains parked until review clears.")).toBeInTheDocument();
    const packetReadinessRollupRegion = await screen.findByRole("region", { name: "CaseProof packet readiness rollup" });
    expect(within(packetReadinessRollupRegion).getByRole("heading", { name: "CaseProof packet readiness rollup" })).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("1 ready, 1 needs review, 2 parked")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Packet basics")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Ready")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Synthetic packet basics are present for the demo.")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Staff review")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Synthetic staff note must clear before readiness advances.")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Lab route")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getAllByText("Parked")).toHaveLength(2);
    expect(within(packetReadinessRollupRegion).getByText("Demo route remains preview-only.")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Release gate")).toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).getByText("Release remains locked for this demo.")).toBeInTheDocument();
    const packetReleaseReadinessRegion = await screen.findByRole("region", {
      name: "CaseProof packet release-readiness summary"
    });
    expect(
      within(packetReleaseReadinessRegion).getByRole("heading", {
        name: "CaseProof packet release-readiness summary"
      })
    ).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("1 clear, 1 needs review, 2 locked")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Packet review")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Synthetic packet basics are visible for release review.")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Staff note")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Synthetic staff note must clear before release can advance.")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Lab exchange")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getAllByText("Locked")).toHaveLength(2);
    expect(within(packetReleaseReadinessRegion).getByText("Demo lab exchange remains disabled.")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Production release")).toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).getByText("Production release remains disabled for this demo.")).toBeInTheDocument();
    const packetHandoffBoundaryRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff boundary summary"
    });
    expect(
      within(packetHandoffBoundaryRegion).getByRole("heading", {
        name: "CaseProof packet handoff boundary summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("1 clear, 1 needs review, 2 blocked")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Packet snapshot")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Synthetic packet can be reviewed locally without exposing case details.")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Review note")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Synthetic staff note must clear before handoff can be considered.")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Delivery channel")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getAllByText("Blocked")).toHaveLength(2);
    expect(within(packetHandoffBoundaryRegion).getByText("No send path, public link, or lab exchange is enabled.")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Operational handoff")).toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).getByText("Production handoff remains outside this demo.")).toBeInTheDocument();
    const packetHandoffGuardrailRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff guardrail checklist"
    });
    expect(
      within(packetHandoffGuardrailRegion).getByRole("heading", {
        name: "CaseProof packet handoff guardrail checklist"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("2 clear, 0 needs review, 4 blocked")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getAllByText("Read-only")).toHaveLength(2);
    expect(within(packetHandoffGuardrailRegion).getByText("Synthetic/demo-safe only")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getAllByText("Clear")).toHaveLength(2);
    expect(within(packetHandoffGuardrailRegion).getByText("Uses synthetic handoff checks only.")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("Displays guardrail status without controls.")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("Route creation")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getAllByText("Blocked")).toHaveLength(4);
    expect(within(packetHandoffGuardrailRegion).getByText("No backend route or API method is added.")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("Write path")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("No persistence or storage path is available.")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("External transfer")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("No send path, public link, lab exchange, or external transfer is available.")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("Runtime expansion")).toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).getByText("No file intake, model review, production enablement, or account switching is available.")).toBeInTheDocument();
    const packetHandoffBlockerRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff blocker summary"
    });
    expect(
      within(packetHandoffBlockerRegion).getByRole("heading", {
        name: "CaseProof packet handoff blocker summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Packet visible")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Synthetic packet preview remains available for local review.")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Staff note open")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Synthetic staff note must clear before handoff can advance.")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Delivery disabled")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffBlockerRegion).getByText("No delivery action is available from this demo.")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Exchange disabled")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Lab exchange remains disabled for this demo.")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Production locked")).toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).getByText("Production release remains outside this demo.")).toBeInTheDocument();
    const packetHandoffDependencyRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff dependency summary"
    });
    expect(
      within(packetHandoffDependencyRegion).getByRole("heading", {
        name: "CaseProof packet handoff dependency summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Packet preview")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Synthetic packet remains visible for handoff review.")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Staff review")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Synthetic staff note remains the open dependency.")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Delivery control")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffDependencyRegion).getByText("Delivery remains unavailable in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Exchange path")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Exchange remains unavailable in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Production release")).toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).getByText("Production remains outside this demo.")).toBeInTheDocument();
    const packetHandoffReviewStateRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff review-state summary"
    });
    expect(
      within(packetHandoffReviewStateRegion).getByRole("heading", {
        name: "CaseProof packet handoff review-state summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Packet review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Synthetic packet can be reviewed locally.")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Staff note review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Synthetic staff note remains open.")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Delivery review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffReviewStateRegion).getByText("Delivery remains unavailable for this review.")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Exchange review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Exchange remains unavailable for this review.")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Production review")).toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).getByText("Production remains outside this review.")).toBeInTheDocument();
    const packetHandoffExceptionRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff exception summary"
    });
    expect(
      within(packetHandoffExceptionRegion).getByRole("heading", {
        name: "CaseProof packet handoff exception summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Packet exception check")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Synthetic packet has no open exception in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Staff note exception")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Synthetic staff note remains the open exception.")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Delivery exception")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffExceptionRegion).getByText("Delivery exception stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Exchange exception")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Exchange exception stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Production exception")).toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).getByText("Production exception remains outside this demo.")).toBeInTheDocument();
    const packetHandoffCompletionRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff completion summary"
    });
    expect(
      within(packetHandoffCompletionRegion).getByRole("heading", {
        name: "CaseProof packet handoff completion summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Packet completion check")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffCompletionRegion).getByText("Synthetic packet has the visible completion check in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Staff note completion")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Synthetic staff note remains the open completion item.")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Delivery completion")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffCompletionRegion).getByText("Delivery completion stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Exchange completion")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Exchange completion stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Production completion")).toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).getByText("Production completion remains outside this demo.")).toBeInTheDocument();
    const packetHandoffOutcomeRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff outcome summary"
    });
    expect(
      within(packetHandoffOutcomeRegion).getByRole("heading", {
        name: "CaseProof packet handoff outcome summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Packet outcome check")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffOutcomeRegion).getByText("Synthetic packet has an outcome summary available for review.")
    ).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Staff note outcome")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Synthetic staff note remains the open outcome item.")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Delivery outcome")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffOutcomeRegion).getByText("Delivery outcome stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Exchange outcome")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Exchange outcome stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Production outcome")).toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).getByText("Production outcome remains outside this demo.")).toBeInTheDocument();
    const packetHandoffReadinessToRouteRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff readiness-to-route summary"
    });
    expect(
      within(packetHandoffReadinessToRouteRegion).getByRole("heading", {
        name: "CaseProof packet handoff readiness-to-route summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Packet route readiness")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffReadinessToRouteRegion).getByText(
        "Synthetic packet can be reviewed for route readiness in this demo."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Staff note route readiness")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Needs review")).toBeInTheDocument();
    expect(
      within(packetHandoffReadinessToRouteRegion).getByText(
        "Synthetic staff note remains the open readiness-to-route item."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Delivery route readiness")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Delivery route remains parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Exchange route readiness")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Exchange route remains parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Production route readiness")).toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).getByText("Production route remains outside this demo.")).toBeInTheDocument();
    const packetHandoffRouteBlockerRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-blocker summary"
    });
    expect(
      within(packetHandoffRouteBlockerRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-blocker summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Packet route blocker check")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Clear")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Synthetic packet has no route blocker in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Staff note route blocker")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Synthetic staff note remains the open route blocker.")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Delivery route blocker")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffRouteBlockerRegion).getByText("Delivery route blocker stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Exchange route blocker")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Exchange route blocker stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Production route blocker")).toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).getByText("Production route blocker remains outside this demo.")).toBeInTheDocument();
    const packetHandoffRouteChoiceRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-choice summary"
    });
    expect(
      within(packetHandoffRouteChoiceRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-choice summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Packet route choice")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteChoiceRegion).getByText("Synthetic packet has a route-choice summary available for review.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Staff note route choice")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Synthetic staff note remains the open route-choice item.")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Delivery route choice")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffRouteChoiceRegion).getByText("Delivery route choice stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Exchange route choice")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Exchange route choice stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Production route choice")).toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).getByText("Production route choice remains outside this demo.")).toBeInTheDocument();
    const packetHandoffRouteReviewRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-review summary"
    });
    expect(
      within(packetHandoffRouteReviewRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-review summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Packet route review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReviewRegion).getByText("Synthetic packet has a route-review summary ready for staff review.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Staff note route review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Synthetic staff note remains the open route-review item.")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Delivery route review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(within(packetHandoffRouteReviewRegion).getByText("Delivery route review stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Exchange route review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Exchange route review stays parked in this demo.")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Production route review")).toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).getByText("Production route review remains outside this demo.")).toBeInTheDocument();
    const packetHandoffRouteConfirmationRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-confirmation summary"
    });
    expect(
      within(packetHandoffRouteConfirmationRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-confirmation summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Packet route confirmation")).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Clear")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteConfirmationRegion).getByText(
        "Synthetic packet has a route-confirmation summary ready for staff review."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Staff note route confirmation")).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Needs review")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteConfirmationRegion).getByText("Synthetic staff note remains the open route-confirmation item.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Delivery route confirmation")).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getAllByText("Blocked")).toHaveLength(3);
    expect(
      within(packetHandoffRouteConfirmationRegion).getByText("Delivery route confirmation stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Exchange route confirmation")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteConfirmationRegion).getByText("Exchange route confirmation stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).getByText("Production route confirmation")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteConfirmationRegion).getByText("Production route confirmation remains outside this demo.")
    ).toBeInTheDocument();
    const packetHandoffRouteReadinessReviewRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-readiness review preview summary"
    });
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-readiness review preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("1 ready, 1 needs review, 3 parked")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("Packet route-readiness review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).getByText("Ready")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText(
        "Synthetic packet is ready for staff route-readiness review."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("Staff note route-readiness review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).getByText("Review needed")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText(
        "Synthetic staff note remains the open route-readiness review item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("Delivery route-readiness review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).getAllByText("Parked")).toHaveLength(3);
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText(
        "Delivery route-readiness review stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("Exchange route-readiness review preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText(
        "Exchange route-readiness review stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText("Production route-readiness review preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteReadinessReviewRegion).getByText(
        "Production route-readiness review remains outside this demo."
      )
    ).toBeInTheDocument();
    const packetHandoffRoutePreflightRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-preflight preview summary"
    });
    expect(
      within(packetHandoffRoutePreflightRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-preflight preview summary"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("1 ready, 1 needs review, 3 parked")).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Packet route-preflight preview")).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Ready")).toBeInTheDocument();
    expect(
      within(packetHandoffRoutePreflightRegion).getByText(
        "Synthetic packet preflight is available for staff review; no handoff starts from Settings."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Staff note route-preflight preview")).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Review needed")).toBeInTheDocument();
    expect(
      within(packetHandoffRoutePreflightRegion).getByText(
        "Synthetic staff note remains the open route-preflight item."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Delivery route-preflight preview")).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getAllByText("Parked")).toHaveLength(3);
    expect(
      within(packetHandoffRoutePreflightRegion).getByText("Delivery route-preflight stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Exchange route-preflight preview")).toBeInTheDocument();
    expect(
      within(packetHandoffRoutePreflightRegion).getByText("Exchange route-preflight stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).getByText("Production route-preflight preview")).toBeInTheDocument();
    expect(
      within(packetHandoffRoutePreflightRegion).getByText("Production route-preflight remains outside this demo.")
    ).toBeInTheDocument();
    const packetHandoffRouteFinalCheckRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-final-check preview summary"
    });
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-final-check preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Read-only")).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Packet route-final-check preview")).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText(
        "Synthetic packet final-check context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText("Staff note route-final-check preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText(
        "Synthetic staff note remains the open final-check preview item."
      )
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Delivery route-final-check preview")).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText("Delivery final-check context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Exchange route-final-check preview")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText("Exchange final-check context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Production route-final-check preview")).toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteFinalCheckRegion).getByText(
        "Production final-check context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryCardRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-card preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-card preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Packet route-summary-card preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText(
        "Synthetic packet summary-card context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Staff note route-summary-card preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText(
        "Synthetic staff note remains the open summary-card preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Delivery route-summary-card preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Delivery summary-card context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Exchange route-summary-card preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Exchange summary-card context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText("Production route-summary-card preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCardRegion).getByText(
        "Production summary-card context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryDetailRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-detail preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-detail preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Packet route-summary-detail preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText(
        "Synthetic packet summary-detail context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Staff note route-summary-detail preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText(
        "Synthetic staff note remains the open summary-detail preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Delivery route-summary-detail preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Delivery summary-detail context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Exchange route-summary-detail preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Exchange summary-detail context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText("Production route-summary-detail preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDetailRegion).getByText(
        "Production summary-detail context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryNoteRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-note preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-note preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Packet route-summary-note preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText(
        "Synthetic packet summary-note context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Staff note route-summary-note preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Synthetic staff note remains the open summary-note preview item.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Delivery route-summary-note preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Delivery summary-note context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Exchange route-summary-note preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Exchange summary-note context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText("Production route-summary-note preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryNoteRegion).getByText(
        "Production summary-note context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryStatusRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-status preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-status preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Packet route-summary-status preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText(
        "Synthetic packet summary-status context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Staff note route-summary-status preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText(
        "Synthetic staff note remains the open summary-status preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Delivery route-summary-status preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Delivery summary-status context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Exchange route-summary-status preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Exchange summary-status context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText("Production route-summary-status preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStatusRegion).getByText(
        "Production summary-status context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryVerdictRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-verdict preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-verdict preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Packet route-summary-verdict preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText(
        "Synthetic packet summary-verdict context is visible for staff review; Settings does not start routing or handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Staff note route-summary-verdict preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText(
        "Synthetic staff note remains the open summary-verdict preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Delivery route-summary-verdict preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Delivery summary-verdict context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Exchange route-summary-verdict preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Exchange summary-verdict context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText("Production route-summary-verdict preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryVerdictRegion).getByText(
        "Production summary-verdict context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryDecisionRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-decision preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-decision preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Packet route-summary-decision preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText(
        "Synthetic packet summary-decision context is visible for staff review; Settings does not make routing decisions or start handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Staff note route-summary-decision preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText(
        "Synthetic staff note remains the open summary-decision preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Delivery route-summary-decision preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Delivery summary-decision context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Exchange route-summary-decision preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Exchange summary-decision context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText("Production route-summary-decision preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDecisionRegion).getByText(
        "Production summary-decision context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryStaffReviewRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-staff-review preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-staff-review preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByRole("columnheader", {
        name: "Route-summary-staff-review preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByRole("columnheader", {
        name: "Route-summary-staff-review preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Packet route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText(
        "Synthetic packet route-summary-staff-review context is visible for staff review; Settings does not approve routing or start handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Staff note route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText(
        "Synthetic staff note remains the open route-summary-staff-review preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Delivery route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText(
        "Delivery route-summary-staff-review context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Exchange route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText(
        "Exchange route-summary-staff-review context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Production route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStaffReviewRegion).getByText(
        "Production route-summary-staff-review context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryFollowUpRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-follow-up preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-follow-up preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByRole("columnheader", {
        name: "Route-summary-follow-up preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByRole("columnheader", {
        name: "Route-summary-follow-up preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("Packet route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText(
        "Synthetic packet route-summary-follow-up context is visible for staff review; Settings does not schedule follow-up or start handoff work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("Staff note route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText(
        "Synthetic staff note remains the open route-summary-follow-up preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("Delivery route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText(
        "Delivery route-summary-follow-up context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("Exchange route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText(
        "Exchange route-summary-follow-up context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText("Production route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFollowUpRegion).getByText(
        "Production route-summary-follow-up context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryWatchlistRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-watchlist preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-watchlist preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByRole("columnheader", {
        name: "Route-summary-watchlist preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByRole("columnheader", {
        name: "Route-summary-watchlist preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("Packet route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText(
        "Synthetic packet route-summary-watchlist context is visible for staff review; Settings does not create reminders or schedule follow-up work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("Staff note route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText(
        "Synthetic staff note remains the open route-summary-watchlist preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("Delivery route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText(
        "Delivery route-summary-watchlist context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("Exchange route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText(
        "Exchange route-summary-watchlist context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText("Production route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryWatchlistRegion).getByText(
        "Production route-summary-watchlist context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryAttentionRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-attention preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-attention preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByRole("columnheader", {
        name: "Route-summary-attention preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByRole("columnheader", {
        name: "Route-summary-attention preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("Packet route-summary-attention preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText(
        "Synthetic packet route-summary-attention context is visible for staff review; Settings does not create alerts or assign work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("Staff note route-summary-attention preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText(
        "Synthetic staff note remains the open route-summary-attention preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("Delivery route-summary-attention preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText(
        "Delivery route-summary-attention context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("Exchange route-summary-attention preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText(
        "Exchange route-summary-attention context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText("Production route-summary-attention preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryAttentionRegion).getByText(
        "Production route-summary-attention context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryEscalationRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-escalation preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-escalation preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByRole("columnheader", {
        name: "Route-summary-escalation preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByRole("columnheader", {
        name: "Route-summary-escalation preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("Packet route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText(
        "Synthetic packet route-summary-escalation context is visible for staff review; Settings does not notify, escalate, or assign work."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("Staff note route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText(
        "Synthetic staff note remains the open route-summary-escalation preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("Delivery route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText(
        "Delivery route-summary-escalation context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("Exchange route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText(
        "Exchange route-summary-escalation context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText("Production route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryEscalationRegion).getByText(
        "Production route-summary-escalation context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryResolutionRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-resolution preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-resolution preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByRole("columnheader", {
        name: "Route-summary-resolution preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByRole("columnheader", {
        name: "Route-summary-resolution preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("Packet route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText(
        "Synthetic packet route-summary-resolution context is visible for staff review; Settings does not resolve, close, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("Staff note route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText(
        "Synthetic staff note remains the open route-summary-resolution preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("Delivery route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText(
        "Delivery route-summary-resolution context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("Exchange route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText(
        "Exchange route-summary-resolution context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText("Production route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryResolutionRegion).getByText(
        "Production route-summary-resolution context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryClosureRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-closure preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-closure preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByRole("columnheader", {
        name: "Route-summary-closure preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByRole("columnheader", {
        name: "Route-summary-closure preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("Packet route-summary-closure preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText(
        "Synthetic packet route-summary-closure context is visible for staff review; Settings does not close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("Staff note route-summary-closure preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText(
        "Synthetic staff note remains the open route-summary-closure preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("Delivery route-summary-closure preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText(
        "Delivery route-summary-closure context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("Exchange route-summary-closure preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText(
        "Exchange route-summary-closure context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText("Production route-summary-closure preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryClosureRegion).getByText(
        "Production route-summary-closure context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryRecapRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-recap preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-recap preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByRole("columnheader", {
        name: "Route-summary-recap preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByRole("columnheader", {
        name: "Route-summary-recap preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("Packet route-summary-recap preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText(
        "Synthetic packet route-summary-recap context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("Staff note route-summary-recap preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText(
        "Synthetic staff note remains the open route-summary-recap preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("Delivery route-summary-recap preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText(
        "Delivery route-summary-recap context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("Exchange route-summary-recap preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText(
        "Exchange route-summary-recap context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText("Production route-summary-recap preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRecapRegion).getByText(
        "Production route-summary-recap context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryReadoutRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-readout preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-readout preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByRole("columnheader", {
        name: "Route-summary-readout preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByRole("columnheader", {
        name: "Route-summary-readout preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("Packet route-summary-readout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText(
        "Synthetic packet route-summary-readout context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("Staff note route-summary-readout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText(
        "Synthetic staff note remains the open route-summary-readout preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("Delivery route-summary-readout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText(
        "Delivery route-summary-readout context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("Exchange route-summary-readout preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText(
        "Exchange route-summary-readout context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText("Production route-summary-readout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryReadoutRegion).getByText(
        "Production route-summary-readout context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryBriefRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-brief preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-brief preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByRole("columnheader", {
        name: "Route-summary-brief preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByRole("columnheader", {
        name: "Route-summary-brief preview status"
      })
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getByText("Packet route-summary-brief preview")).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText(
        "Synthetic packet route-summary-brief context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText("Staff note route-summary-brief preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText(
        "Synthetic staff note remains the open route-summary-brief preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText("Delivery route-summary-brief preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText(
        "Delivery route-summary-brief context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText("Exchange route-summary-brief preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText(
        "Exchange route-summary-brief context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText("Production route-summary-brief preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBriefRegion).getByText(
        "Production route-summary-brief context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryDigestRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-digest preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-digest preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByRole("columnheader", {
        name: "Route-summary-digest preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByRole("columnheader", {
        name: "Route-summary-digest preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("Packet route-summary-digest preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText(
        "Synthetic packet route-summary-digest context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("Staff note route-summary-digest preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText(
        "Synthetic staff note remains the open route-summary-digest preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("Delivery route-summary-digest preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText(
        "Delivery route-summary-digest context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("Exchange route-summary-digest preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText(
        "Exchange route-summary-digest context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText("Production route-summary-digest preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryDigestRegion).getByText(
        "Production route-summary-digest context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummarySnapshotRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-snapshot preview summary"
    });
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-snapshot preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByRole("columnheader", {
        name: "Route-summary-snapshot preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByRole("columnheader", {
        name: "Route-summary-snapshot preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("Packet route-summary-snapshot preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText(
        "Synthetic packet route-summary-snapshot context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("Staff note route-summary-snapshot preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText(
        "Synthetic staff note remains the open route-summary-snapshot preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("Delivery route-summary-snapshot preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText(
        "Delivery route-summary-snapshot context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("Exchange route-summary-snapshot preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText(
        "Exchange route-summary-snapshot context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText("Production route-summary-snapshot preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySnapshotRegion).getByText(
        "Production route-summary-snapshot context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryOverviewRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-overview preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-overview preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByRole("columnheader", {
        name: "Route-summary-overview preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByRole("columnheader", {
        name: "Route-summary-overview preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("Packet route-summary-overview preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText(
        "Synthetic packet route-summary-overview context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("Staff note route-summary-overview preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText(
        "Synthetic staff note remains the open route-summary-overview preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("Delivery route-summary-overview preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText(
        "Delivery route-summary-overview context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("Exchange route-summary-overview preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText(
        "Exchange route-summary-overview context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText("Production route-summary-overview preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryOverviewRegion).getByText(
        "Production route-summary-overview context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryStateRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-state preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-state preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByRole("columnheader", {
        name: "Route-summary-state preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByRole("columnheader", {
        name: "Route-summary-state preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("Packet route-summary-state preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText(
        "Synthetic packet route-summary-state context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("Staff note route-summary-state preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText(
        "Synthetic staff note remains the open route-summary-state preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("Delivery route-summary-state preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText(
        "Delivery route-summary-state context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("Exchange route-summary-state preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText(
        "Exchange route-summary-state context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText("Production route-summary-state preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStateRegion).getByText(
        "Production route-summary-state context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryQueueRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-queue preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-queue preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByRole("columnheader", {
        name: "Route-summary-queue preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByRole("columnheader", {
        name: "Route-summary-queue preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("Packet route-summary-queue preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText(
        "Synthetic packet route-summary-queue context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("Staff note route-summary-queue preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText(
        "Synthetic staff note remains the open route-summary-queue preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("Delivery route-summary-queue preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText(
        "Delivery route-summary-queue context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("Exchange route-summary-queue preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText(
        "Exchange route-summary-queue context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText("Production route-summary-queue preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryQueueRegion).getByText(
        "Production route-summary-queue context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryBoardRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-board preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-board preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByRole("columnheader", {
        name: "Route-summary-board preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByRole("columnheader", {
        name: "Route-summary-board preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("Packet route-summary-board preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText(
        "Synthetic packet route-summary-board context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("Staff note route-summary-board preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText(
        "Synthetic staff note remains the open route-summary-board preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("Delivery route-summary-board preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText(
        "Delivery route-summary-board context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("Exchange route-summary-board preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText(
        "Exchange route-summary-board context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText("Production route-summary-board preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBoardRegion).getByText(
        "Production route-summary-board context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryGridRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-grid preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-grid preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByRole("columnheader", {
        name: "Route-summary-grid preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByRole("columnheader", {
        name: "Route-summary-grid preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("Packet route-summary-grid preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText(
        "Synthetic packet route-summary-grid context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("Staff note route-summary-grid preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText(
        "Synthetic staff note remains the open route-summary-grid preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("Delivery route-summary-grid preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText(
        "Delivery route-summary-grid context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("Exchange route-summary-grid preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText(
        "Exchange route-summary-grid context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText("Production route-summary-grid preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryGridRegion).getByText(
        "Production route-summary-grid context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryPanelRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-panel preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-panel preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByRole("columnheader", {
        name: "Route-summary-panel preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByRole("columnheader", {
        name: "Route-summary-panel preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("Packet route-summary-panel preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText(
        "Synthetic packet route-summary-panel context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("Staff note route-summary-panel preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText(
        "Synthetic staff note remains the open route-summary-panel preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("Delivery route-summary-panel preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText(
        "Delivery route-summary-panel context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("Exchange route-summary-panel preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText(
        "Exchange route-summary-panel context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText("Production route-summary-panel preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPanelRegion).getByText(
        "Production route-summary-panel context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryLayoutRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-layout preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-layout preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByRole("columnheader", {
        name: "Route-summary-layout preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByRole("columnheader", {
        name: "Route-summary-layout preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("Packet route-summary-layout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText(
        "Synthetic packet route-summary-layout context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("Staff note route-summary-layout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText(
        "Synthetic staff note remains the open route-summary-layout preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("Delivery route-summary-layout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText(
        "Delivery route-summary-layout context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("Exchange route-summary-layout preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText(
        "Exchange route-summary-layout context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText("Production route-summary-layout preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLayoutRegion).getByText(
        "Production route-summary-layout context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryStackRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-stack preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-stack preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByRole("columnheader", {
        name: "Route-summary-stack preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByRole("columnheader", {
        name: "Route-summary-stack preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("Packet route-summary-stack preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText(
        "Synthetic packet route-summary-stack context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("Staff note route-summary-stack preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText(
        "Synthetic staff note remains the open route-summary-stack preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("Delivery route-summary-stack preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText(
        "Delivery route-summary-stack context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("Exchange route-summary-stack preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText(
        "Exchange route-summary-stack context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText("Production route-summary-stack preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryStackRegion).getByText(
        "Production route-summary-stack context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryListRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-list preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryListRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-list preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByRole("columnheader", {
        name: "Route-summary-list preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByRole("columnheader", {
        name: "Route-summary-list preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("Packet route-summary-list preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText(
        "Synthetic packet route-summary-list context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("Staff note route-summary-list preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText(
        "Synthetic staff note remains the open route-summary-list preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("Delivery route-summary-list preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText(
        "Delivery route-summary-list context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("Exchange route-summary-list preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText(
        "Exchange route-summary-list context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText("Production route-summary-list preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryListRegion).getByText(
        "Production route-summary-list context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryTableRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-table preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-table preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByRole("columnheader", {
        name: "Route-summary-table preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByRole("columnheader", {
        name: "Route-summary-table preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("Packet route-summary-table preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText(
        "Synthetic packet route-summary-table context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("Staff note route-summary-table preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText(
        "Synthetic staff note remains the open route-summary-table preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("Delivery route-summary-table preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText(
        "Delivery route-summary-table context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("Exchange route-summary-table preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText(
        "Exchange route-summary-table context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText("Production route-summary-table preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTableRegion).getByText(
        "Production route-summary-table context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryRowRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-row preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-row preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByRole("columnheader", {
        name: "Route-summary-row preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByRole("columnheader", {
        name: "Route-summary-row preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("Packet route-summary-row preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText(
        "Synthetic packet route-summary-row context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("Staff note route-summary-row preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText(
        "Synthetic staff note remains the open route-summary-row preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("Delivery route-summary-row preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText(
        "Delivery route-summary-row context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("Exchange route-summary-row preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText(
        "Exchange route-summary-row context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText("Production route-summary-row preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryRowRegion).getByText(
        "Production route-summary-row context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryColumnRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-column preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-column preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByRole("columnheader", {
        name: "Route-summary-column preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByRole("columnheader", {
        name: "Route-summary-column preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("Packet route-summary-column preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText(
        "Synthetic packet route-summary-column context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("Staff note route-summary-column preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText(
        "Synthetic staff note remains the open route-summary-column preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("Delivery route-summary-column preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText(
        "Delivery route-summary-column context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("Exchange route-summary-column preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText(
        "Exchange route-summary-column context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText("Production route-summary-column preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryColumnRegion).getByText(
        "Production route-summary-column context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryCellRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-cell preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-cell preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByRole("columnheader", {
        name: "Route-summary-cell preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByRole("columnheader", {
        name: "Route-summary-cell preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("Packet route-summary-cell preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText(
        "Synthetic packet route-summary-cell context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("Staff note route-summary-cell preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText(
        "Synthetic staff note remains the open route-summary-cell preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("Delivery route-summary-cell preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText(
        "Delivery route-summary-cell context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("Exchange route-summary-cell preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText(
        "Exchange route-summary-cell context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText("Production route-summary-cell preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryCellRegion).getByText(
        "Production route-summary-cell context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryFieldRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-field preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-field preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByRole("columnheader", {
        name: "Route-summary-field preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByRole("columnheader", {
        name: "Route-summary-field preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("Packet route-summary-field preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText(
        "Synthetic packet route-summary-field context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("Staff note route-summary-field preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText(
        "Synthetic staff note remains the open route-summary-field preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("Delivery route-summary-field preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText(
        "Delivery route-summary-field context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("Exchange route-summary-field preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText(
        "Exchange route-summary-field context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText("Production route-summary-field preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryFieldRegion).getByText(
        "Production route-summary-field context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryValueRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-value preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-value preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByRole("columnheader", {
        name: "Route-summary-value preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByRole("columnheader", {
        name: "Route-summary-value preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("Packet route-summary-value preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText(
        "Synthetic packet route-summary-value context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("Staff note route-summary-value preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText(
        "Synthetic staff note remains the open route-summary-value preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("Delivery route-summary-value preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText(
        "Delivery route-summary-value context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("Exchange route-summary-value preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText(
        "Exchange route-summary-value context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText("Production route-summary-value preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryValueRegion).getByText(
        "Production route-summary-value context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryMetricRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-metric preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-metric preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByRole("columnheader", {
        name: "Route-summary-metric preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByRole("columnheader", {
        name: "Route-summary-metric preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("Packet route-summary-metric preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText(
        "Synthetic packet route-summary-metric context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("Staff note route-summary-metric preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText(
        "Synthetic staff note remains the open route-summary-metric preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("Delivery route-summary-metric preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText(
        "Delivery route-summary-metric context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("Exchange route-summary-metric preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText(
        "Exchange route-summary-metric context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText("Production route-summary-metric preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMetricRegion).getByText(
        "Production route-summary-metric context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryIndicatorRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-indicator preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-indicator preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByRole("columnheader", {
        name: "Route-summary-indicator preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByRole("columnheader", {
        name: "Route-summary-indicator preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("Packet route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText(
        "Synthetic packet route-summary-indicator context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("Staff note route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText(
        "Synthetic staff note remains the open route-summary-indicator preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("Delivery route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText(
        "Delivery route-summary-indicator context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("Exchange route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText(
        "Exchange route-summary-indicator context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText("Production route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryIndicatorRegion).getByText(
        "Production route-summary-indicator context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummarySignalRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-signal preview summary"
    });
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-signal preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByRole("columnheader", {
        name: "Route-summary-signal preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByRole("columnheader", {
        name: "Route-summary-signal preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("Packet route-summary-signal preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText(
        "Synthetic packet route-summary-signal context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("Staff note route-summary-signal preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText(
        "Synthetic staff note remains the open route-summary-signal preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("Delivery route-summary-signal preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText(
        "Delivery route-summary-signal context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("Exchange route-summary-signal preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText(
        "Exchange route-summary-signal context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText("Production route-summary-signal preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummarySignalRegion).getByText(
        "Production route-summary-signal context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryMarkerRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-marker preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-marker preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByRole("columnheader", {
        name: "Route-summary-marker preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByRole("columnheader", {
        name: "Route-summary-marker preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("Packet route-summary-marker preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText(
        "Synthetic packet route-summary-marker context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("Staff note route-summary-marker preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText(
        "Synthetic staff note remains the open route-summary-marker preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("Delivery route-summary-marker preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText(
        "Delivery route-summary-marker context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("Exchange route-summary-marker preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText(
        "Exchange route-summary-marker context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText("Production route-summary-marker preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryMarkerRegion).getByText(
        "Production route-summary-marker context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryBadgeRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-badge preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-badge preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByRole("columnheader", {
        name: "Route-summary-badge preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByRole("columnheader", {
        name: "Route-summary-badge preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("Packet route-summary-badge preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText(
        "Synthetic packet route-summary-badge context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("Staff note route-summary-badge preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText(
        "Synthetic staff note remains the open route-summary-badge preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("Delivery route-summary-badge preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText(
        "Delivery route-summary-badge context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("Exchange route-summary-badge preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText(
        "Exchange route-summary-badge context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText("Production route-summary-badge preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryBadgeRegion).getByText(
        "Production route-summary-badge context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryChipRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-chip preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-chip preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByRole("columnheader", {
        name: "Route-summary-chip preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByRole("columnheader", {
        name: "Route-summary-chip preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("Packet route-summary-chip preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText(
        "Synthetic packet route-summary-chip context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("Staff note route-summary-chip preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText(
        "Synthetic staff note remains the open route-summary-chip preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("Delivery route-summary-chip preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText(
        "Delivery route-summary-chip context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("Exchange route-summary-chip preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText(
        "Exchange route-summary-chip context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText("Production route-summary-chip preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryChipRegion).getByText(
        "Production route-summary-chip context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryTokenRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-token preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-token preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByRole("columnheader", {
        name: "Route-summary-token preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByRole("columnheader", {
        name: "Route-summary-token preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("Packet route-summary-token preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText(
        "Synthetic packet route-summary-token context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("Staff note route-summary-token preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText(
        "Synthetic staff note remains the open route-summary-token preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("Delivery route-summary-token preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText(
        "Delivery route-summary-token context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("Exchange route-summary-token preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText(
        "Exchange route-summary-token context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText("Production route-summary-token preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTokenRegion).getByText(
        "Production route-summary-token context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryTagRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-tag preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-tag preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByRole("columnheader", {
        name: "Route-summary-tag preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByRole("columnheader", {
        name: "Route-summary-tag preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("Packet route-summary-tag preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText(
        "Synthetic packet route-summary-tag context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("Staff note route-summary-tag preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText(
        "Synthetic staff note remains the open route-summary-tag preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("Delivery route-summary-tag preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText(
        "Delivery route-summary-tag context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("Exchange route-summary-tag preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText(
        "Exchange route-summary-tag context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText("Production route-summary-tag preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryTagRegion).getByText(
        "Production route-summary-tag context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryLabelRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-label preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-label preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByRole("columnheader", {
        name: "Route-summary-label preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByRole("columnheader", {
        name: "Route-summary-label preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("Packet route-summary-label preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText(
        "Synthetic packet route-summary-label context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("Staff note route-summary-label preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText(
        "Synthetic staff note remains the open route-summary-label preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("Delivery route-summary-label preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText(
        "Delivery route-summary-label context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("Exchange route-summary-label preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText(
        "Exchange route-summary-label context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText("Production route-summary-label preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryLabelRegion).getByText(
        "Production route-summary-label context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    const packetHandoffRouteSummaryPillRegion = await screen.findByRole("region", {
      name: "CaseProof packet handoff route-summary-pill preview summary"
    });
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByRole("heading", {
        name: "CaseProof packet handoff route-summary-pill preview summary"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByRole("columnheader", {
        name: "Route-summary-pill preview area"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByRole("columnheader", {
        name: "Route-summary-pill preview status"
      })
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("Packet route-summary-pill preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).getByText("Visible")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText(
        "Synthetic packet route-summary-pill context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("Staff note route-summary-pill preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).getByText("Open item")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText(
        "Synthetic staff note remains the open route-summary-pill preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("Delivery route-summary-pill preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).getAllByText("Parked")).toHaveLength(2);
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText(
        "Delivery route-summary-pill context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("Exchange route-summary-pill preview")
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText(
        "Exchange route-summary-pill context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText("Production route-summary-pill preview")
    ).toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).getByText("Outside demo")).toBeInTheDocument();
    expect(
      within(packetHandoffRouteSummaryPillRegion).getByText(
        "Production route-summary-pill context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();

    expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(apiCallCountsFor(api)).toEqual({
      listCaseProofAccountScopes: 1,
      listCaseProofLabDirectoryEntries: 1,
      getCaseProofSyntheticTrialLabRoute: 1,
      listCases: 1,
      getCase: 0,
      createCase: 0,
      updateCase: 0,
      deleteCase: 0,
      syncSince: 0,
      auditForCase: 0,
      listSyncConflictAudit: 0,
      listDoctorContacts: 1,
      listPendingReviews: 0,
      listPatients: 0,
      createPatient: 0,
      updatePatient: 0,
      deletePatient: 0,
      listTaskItems: 0,
      createTaskItem: 0,
      updateTaskItem: 0,
      deleteTaskItem: 0,
      listOperationalAssets: 0,
      exportBackendData: 0,
      extractCaseFields: 0,
      aiExtractAvailable: 0
    });
    expect(window.location.href).toBe(settingsLocation);
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|workflow|packet|checklist|requirement|next|timeline|overview|rollup|release|handoff|boundary|guardrail|blocker|dependency|review-state|exception|completion|outcome|readiness-to-route|route-readiness|route-readiness-review|route-blocker|route-choice|route-review|route-confirmation|route-preflight|route-final-check|route-summary-card|route-summary-detail|route-summary-note|route-summary-status|route-summary-verdict|route-summary-decision|route-summary-staff-review|route-summary-follow-up|route-summary-watchlist|route-summary-attention|route-summary-escalation|route-summary-resolution|route-summary-closure|route-summary-recap|route-summary-readout|route-summary-brief|route-summary-digest|route-summary-snapshot|route-summary-overview|route-summary-state|route-summary-queue|route-summary-board|route-summary-grid|route-summary-panel|route-summary-layout|route-summary-stack|route-summary-list|route-summary-table|route-summary-row|route-summary-column|route-summary-cell|route-summary-field|route-summary-value|route-summary-metric|route-summary-indicator|route-summary-signal|route-summary-marker|route-summary-badge|route-summary-chip|route-summary-token|route-summary-tag|route-summary-label|route-summary-pill/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|workflow|packet|checklist|requirement|next|timeline|overview|rollup|release|handoff|boundary|guardrail|blocker|dependency|review-state|exception|completion|outcome|readiness-to-route|route-readiness|route-readiness-review|route-blocker|route-choice|route-review|route-confirmation|route-preflight|route-final-check|route-summary-card|route-summary-detail|route-summary-note|route-summary-status|route-summary-verdict|route-summary-decision|route-summary-staff-review|route-summary-follow-up|route-summary-watchlist|route-summary-attention|route-summary-escalation|route-summary-resolution|route-summary-closure|route-summary-recap|route-summary-readout|route-summary-brief|route-summary-digest|route-summary-snapshot|route-summary-overview|route-summary-state|route-summary-queue|route-summary-board|route-summary-grid|route-summary-panel|route-summary-layout|route-summary-stack|route-summary-list|route-summary-table|route-summary-row|route-summary-column|route-summary-cell|route-summary-field|route-summary-value|route-summary-metric|route-summary-indicator|route-summary-signal|route-summary-marker|route-summary-badge|route-summary-chip|route-summary-token|route-summary-tag|route-summary-label|route-summary-pill/i.test(String(key)))).toBe(false);
    expect(within(workflowRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(checklistRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(checklistRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(checklistRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(checklistRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(checklistRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetDetailRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetDetailRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetDetailRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetDetailRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetDetailRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetRequirementsRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetRequirementsRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetRequirementsRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetRequirementsRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetRequirementsRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetNextStepsRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetNextStepsRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetNextStepsRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetNextStepsRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetNextStepsRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetTimelineRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetTimelineRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetTimelineRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetTimelineRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetTimelineRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetOverviewRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetOverviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetOverviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetOverviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetOverviewRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetReadinessRollupRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetReleaseReadinessRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffBoundaryRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffGuardrailRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffBlockerRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffDependencyRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffReviewStateRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffExceptionRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffCompletionRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffOutcomeRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffReadinessToRouteRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteBlockerRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteChoiceRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReviewRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteConfirmationRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteReadinessReviewRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRoutePreflightRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteFinalCheckRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCardRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDetailRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryNoteRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStatusRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryVerdictRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDecisionRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStaffReviewRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFollowUpRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryWatchlistRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryAttentionRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryEscalationRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryResolutionRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryClosureRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRecapRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryReadoutRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBriefRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryDigestRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySnapshotRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryOverviewRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStateRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryQueueRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBoardRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryGridRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPanelRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLayoutRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryStackRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryListRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTableRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryRowRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryColumnRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryCellRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryFieldRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryValueRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMetricRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryIndicatorRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummarySignalRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryMarkerRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryBadgeRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryChipRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTokenRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryTagRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryLabelRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("listbox")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("menuitem")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("slider")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(packetHandoffRouteSummaryPillRegion).queryByRole("switch")).not.toBeInTheDocument();
    expect(workflowRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(checklistRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetDetailRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetRequirementsRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetNextStepsRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetTimelineRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetOverviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetReadinessRollupRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetReleaseReadinessRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetHandoffBoundaryRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical/iu
    );
    expect(packetHandoffGuardrailRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffBlockerRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffDependencyRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffReviewStateRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffExceptionRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffCompletionRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffOutcomeRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffReadinessToRouteRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteBlockerRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteChoiceRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteReviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteConfirmationRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteReadinessReviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRoutePreflightRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteFinalCheckRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryCardRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryDetailRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryNoteRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryStatusRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryVerdictRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryDecisionRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryStaffReviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryFollowUpRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryWatchlistRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryAttentionRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryEscalationRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryResolutionRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryClosureRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryRecapRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryReadoutRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryBriefRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryDigestRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummarySnapshotRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryOverviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryStateRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryQueueRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryBoardRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryGridRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryPanelRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryLayoutRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryStackRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryListRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryTableRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryRowRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryColumnRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryCellRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryFieldRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryValueRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryMetricRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryIndicatorRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummarySignalRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryMarkerRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryBadgeRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryChipRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryTokenRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryTagRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryLabelRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
    expect(packetHandoffRouteSummaryPillRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );

    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("renders synthetic CaseProof human-review proof without actions, persistence, or extra APIs", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const settingsLocation = window.location.href;

    const reviewRegion = await screen.findByRole("region", { name: "CaseProof human review proof" });
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();

    expect(within(reviewRegion).getByRole("heading", { name: "CaseProof human review" })).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Pre-send completeness")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Staff review required")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("SYN-REVIEW-001")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Single Crown")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Missing-info draft only")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Blocked until review")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("No exchange action")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Human review choices stay local to this Settings preview. They do not persist, transmit, publish, or change packet state.")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("7 clear, 1 needs review")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Needs review:")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Shade - Scalar field")).toBeInTheDocument();
    const humanReviewSummaryGroup = within(reviewRegion).getByRole("group", { name: "CaseProof human review summary" });
    const humanReviewSummaryText = humanReviewSummaryGroup.textContent ?? "";
    expect(humanReviewSummaryText.indexOf("Needs review:")).toBeGreaterThanOrEqual(0);
    expect(humanReviewSummaryText.indexOf("Needs review:")).toBeLessThan(humanReviewSummaryText.indexOf("Packet:"));
    expect(humanReviewSummaryText.indexOf("Shade - Scalar field")).toBeLessThan(
      humanReviewSummaryText.indexOf("Local decisions:")
    );
    expect(within(reviewRegion).getByText("6 confirmed, 0 corrected, 1 waived, 1 held")).toBeInTheDocument();
    const humanReviewChoicesSummary = within(reviewRegion).getByText("CaseProof human review choices");
    const humanReviewChoices = humanReviewChoicesSummary.closest("details") as HTMLDetailsElement | null;
    expect(humanReviewChoices).not.toBeNull();
    expect(humanReviewChoices?.open).toBe(false);
    expect(
      within(reviewRegion).getByText("Collapsed by default; requirement evidence and local-only decisions")
    ).toBeInTheDocument();

    await userEvent.click(humanReviewChoicesSummary);
    expect(humanReviewChoices?.open).toBe(true);
    expect(within(reviewRegion).getByText("Shade")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Scan or impression")).toBeInTheDocument();

    const countsAfterSettingsLoad = apiCallCountsFor(api);
    const shadeChoice = within(reviewRegion).getByRole("radiogroup", { name: "Human review choice for Shade" });
    await userEvent.click(within(shadeChoice).getByRole("radio", { name: "Corrected" }));
    expect(within(reviewRegion).getByText("6 confirmed, 1 corrected, 1 waived, 0 held")).toBeInTheDocument();
    await flushReact();
    expect(apiCallCountsFor(api)).toEqual(countsAfterSettingsLoad);
    expect(window.location.href).toBe(settingsLocation);
    expect(window.history.state).toEqual({});
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|review|packet/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|review|packet/i.test(String(key)))).toBe(false);

    expect(reviewRegion.querySelector("button")).toBeNull();
    expect(within(reviewRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(reviewRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(reviewRegion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(reviewRegion).getAllByRole("radio")).toHaveLength(32);
    expect(reviewRegion.textContent).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );

    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("renders read-only minimized CaseProof account scopes without account selection persistence", async () => {
    const scopes = [
      {
        accountId: "acct-va",
        accountKind: "va_clinic",
        userId: "synthetic-operator",
        membershipRole: "operator",
        displayName: "Synthetic VA Display Name",
        patientData: "SYNTHETIC, S1234",
        caseData: "SYN-CASE-DO-NOT-RENDER",
        labData: "Synthetic Lab Payload",
        packetData: "packet-do-not-render",
        attachmentData: "attachment-do-not-render",
        ocrText: "ocr-do-not-render",
        aiResult: "ai-do-not-render",
        rawDbRow: "raw-row-do-not-render",
        phi: "phi-do-not-render"
      },
      {
        accountId: "acct-doctor",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "admin"
      },
      {
        accountId: "acct-lab",
        accountKind: "dental_lab",
        userId: "synthetic-operator",
        membershipRole: "viewer"
      }
    ] as CaseProofAccountScope[];
    const localStorageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const scopeRegion = await screen.findByRole("region", { name: "CaseProof account scopes" });
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();

    const table = within(scopeRegion).getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Preview",
      "Account ID",
      "Kind",
      "User ID",
      "Role"
    ]);
    const dataRows = within(table).getAllByRole("row").slice(1);
    expect(dataRows).toHaveLength(3);
    expect(dataRows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["", "acct-va", "va_clinic", "synthetic-operator", "operator"],
      ["", "acct-doctor", "doctor_office", "synthetic-operator", "admin"],
      ["", "acct-lab", "dental_lab", "synthetic-operator", "viewer"]
    ]);
    expect(within(scopeRegion).getByText("Preview only - this does not switch accounts or change case access.")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("No CaseProof account scope preview selected.")).toBeInTheDocument();
    expect(within(scopeRegion).getAllByRole("radio")).toHaveLength(3);
    expect(within(scopeRegion).getAllByRole("radio").some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    await userEvent.click(within(scopeRegion).getByRole("radio", { name: "Preview CaseProof account scope acct-va" }));
    expect(within(scopeRegion).getByText("No CaseProof account scope preview selected.")).toBeInTheDocument();
    expect(within(scopeRegion).queryByRole("region", { name: "Selected CaseProof account scope preview" })).not.toBeInTheDocument();
    expect(within(scopeRegion).getAllByRole("radio").some((radio) => (radio as HTMLInputElement).checked)).toBe(false);

    expect(within(scopeRegion).getByText("acct-va")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("va_clinic")).toBeInTheDocument();
    expect(within(scopeRegion).getAllByText("synthetic-operator").length).toBe(3);
    expect(within(scopeRegion).getByText("operator")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("acct-doctor")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("doctor_office")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("admin")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("acct-lab")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("dental_lab")).toBeInTheDocument();
    expect(within(scopeRegion).getByText("viewer")).toBeInTheDocument();

    for (const deniedText of [
      "Synthetic VA Display Name",
      "SYNTHETIC, S1234",
      "SYN-CASE-DO-NOT-RENDER",
      "Synthetic Lab Payload",
      "packet-do-not-render",
      "attachment-do-not-render",
      "ocr-do-not-render",
      "ai-do-not-render",
      "raw-row-do-not-render",
      "phi-do-not-render"
    ]) {
      expect(screen.queryByText(deniedText), deniedText).not.toBeInTheDocument();
    }

    expect(within(scopeRegion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(scopeRegion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(scopeRegion).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(scopeRegion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /switch|select|activate|set active/i })).not.toBeInTheDocument();
    expect(
      localStorageSet.mock.calls.some(([key, value]) => /caseproof|account/i.test(`${String(key)} ${String(value)}`))
    ).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|account/i.test(String(key)))).toBe(false);
    localStorageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("keeps CaseProof account and lab probe detail out of Dashboard after returning from Settings", async () => {
    const scopes: CaseProofAccountScope[] = [
      {
        accountId: "acct-va",
        accountKind: "va_clinic",
        userId: "synthetic-operator",
        membershipRole: "operator"
      },
      {
        accountId: "acct-doctor",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "admin"
      },
      {
        accountId: "acct-lab",
        accountKind: "dental_lab",
        userId: "synthetic-operator",
        membershipRole: "viewer"
      }
    ];
    const labEntries = [
      {
        id: "lab.synthetic-verified",
        entryKind: "caseproof_lab",
        displayName: "Synthetic Verified CaseProof Lab",
        connectionStatus: "connected",
        caseProofVerificationStatus: "verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: true,
        synthetic: true,
        owningAccountId: "acct-do-not-render",
        linkedCaseProofAccountId: "linked-account-do-not-render",
        accountId: "account-do-not-render",
        rawDbRow: "raw-row-do-not-render",
        patientData: "SYNTHETIC, S1234",
        caseData: "SYN-CASE-DO-NOT-RENDER",
        attachmentData: "attachment-do-not-render",
        ocrText: "ocr-do-not-render",
        aiResult: "ai-do-not-render",
        phi: "phi-do-not-render"
      },
      {
        id: "lab.synthetic-manual",
        entryKind: "unmanaged_lab",
        displayName: "Synthetic Manual Packet Lab",
        connectionStatus: "manual_packet",
        caseProofVerificationStatus: "not_verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: false,
        synthetic: false
      }
    ] as unknown as CaseProofLabDirectoryEntry[];
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    expect(screen.queryByRole("region", { name: "CaseProof dashboard summary" })).not.toBeInTheDocument();
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    await screen.findByRole("region", { name: "CaseProof section map" });
    await screen.findByRole("region", { name: "CaseProof account scopes" });
    await screen.findByRole("region", { name: "CaseProof lab directory" });
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));

    await screen.findByText("CDL Dashboard");
    expect(screen.getByRole("button", { name: "Open CaseProof module" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CaseProof readiness" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof section map" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard account-scope snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CaseProof dashboard lab-directory snapshot" })).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof section map")).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof setup sections")).not.toBeInTheDocument();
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
    expect(screen.queryByText("Controlled Staging Demo Readiness")).not.toBeInTheDocument();
    expect(screen.queryByText("Demo Boundaries")).not.toBeInTheDocument();
    expect(screen.queryByText("Controlled Staging Demo Review")).not.toBeInTheDocument();
    expect(screen.queryByText("Review Boundaries")).not.toBeInTheDocument();
    expect(screen.queryByText("Plain path from synthetic demo review to owner-held staging and pilot gates.")).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        "Readiness, current home, backend, placement, freshness, draft gate, gates, safeguards, next action, checklist, proof, workflow, packet, packet overview, rollup, release, requirements, next steps, timeline, accounts, labs, review"
      )
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Disabled safeguards")).not.toBeInTheDocument();
    expect(screen.queryByText(/Settings setup only/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Settings read-only table of contents/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no navigation shortcuts/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Setup overview")).not.toBeInTheDocument();
    expect(screen.queryByText("Module home")).not.toBeInTheDocument();
    expect(
      screen.queryByText("CaseProof now has its own primary navigation module; detailed setup proof remains available in Settings.")
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Freshness evidence")).not.toBeInTheDocument();
    expect(screen.queryByText("Last web refresh")).not.toBeInTheDocument();
    expect(screen.queryByText("Patients source status")).not.toBeInTheDocument();
    expect(screen.queryByText(/Compare Patient source status, Endpoint Rows, Next Check, and Patient list mismatch/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Visible surface")).not.toBeInTheDocument();
    expect(screen.queryByText("CaseProof tab")).not.toBeInTheDocument();
    expect(screen.queryByText("Primary navigation tab for overview and readiness.")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings retains deeper read-only setup/proof detail.")).not.toBeInTheDocument();
    expect(screen.queryByText("Synced clinical operations stay separate from setup proof.")).not.toBeInTheDocument();
    expect(screen.queryByText("Operations reporting stays separate from CaseProof setup proof.")).not.toBeInTheDocument();
    expect(screen.queryByText("Main Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByText("Dashboard remains outside CaseProof")).not.toBeInTheDocument();
    expect(screen.queryByText("3 active scopes visible: VA clinic, Doctor office, Dental lab.")).not.toBeInTheDocument();
    expect(screen.queryByText("2 directory entries visible: CaseProof lab, Unmanaged lab.")).not.toBeInTheDocument();
    for (const deniedText of [
      "acct-va",
      "acct-doctor",
      "acct-lab",
      "Synthetic Verified CaseProof Lab",
      "Synthetic Manual Packet Lab",
      "lab.synthetic-verified",
      "lab.synthetic-manual",
      "acct-do-not-render",
      "linked-account-do-not-render",
      "account-do-not-render",
      "raw-row-do-not-render",
      "SYNTHETIC, S1234",
      "SYN-CASE-DO-NOT-RENDER",
      "attachment-do-not-render",
      "ocr-do-not-render",
      "ai-do-not-render",
      "phi-do-not-render"
    ]) {
      expect(screen.queryByText(deniedText), deniedText).not.toBeInTheDocument();
    }
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|lab|directory/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|lab|directory/i.test(String(key)))).toBe(false);
    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("previews one CaseProof account scope in Settings without switching accounts or persisting selection", async () => {
    const scopes: CaseProofAccountScope[] = [
      {
        accountId: "acct-va",
        accountKind: "va_clinic",
        userId: "synthetic-operator",
        membershipRole: "operator"
      },
      {
        accountId: "acct-doctor",
        accountKind: "doctor_office",
        userId: "synthetic-operator",
        membershipRole: "admin"
      },
      {
        accountId: "acct-lab",
        accountKind: "dental_lab",
        userId: "synthetic-operator",
        membershipRole: "viewer"
      }
    ];
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const initialListCasesCalls = vi.mocked(api.listCases).mock.calls.length;
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const scopeRegion = await screen.findByRole("region", { name: "CaseProof account scopes" });
    expect(within(scopeRegion).queryByRole("region", { name: "Selected CaseProof account scope preview" })).not.toBeInTheDocument();
    const apiCountsBeforePreview = apiCallCountsFor(api);
    const settingsLocation = window.location.href;
    const settingsHistoryState = window.history.state;
    await userEvent.click(within(scopeRegion).getByRole("radio", { name: "Preview CaseProof account scope acct-doctor" }));

    const selectedPreview = within(scopeRegion).getByRole("region", { name: "Selected CaseProof account scope preview" });
    expect(within(selectedPreview).getByText("Account ID:")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("acct-doctor")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("Kind:")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("doctor_office")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("User ID:")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("synthetic-operator")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("Role:")).toBeInTheDocument();
    expect(within(selectedPreview).getByText("admin")).toBeInTheDocument();
    expect(selectedPreview.textContent).not.toMatch(
      /displayName|patientData|caseData|labData|casePacket|missingInfo|routingDecision|packetData|attachmentData|ocrText|aiResult|rawDbRow|phi/iu
    );
    expect(Object.keys(scopes[1]).sort()).toEqual(["accountId", "accountKind", "membershipRole", "userId"]);

    expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.listCases).mock.calls.length).toBe(initialListCasesCalls);
    expect(apiCallCountsFor(api)).toEqual(apiCountsBeforePreview);
    expect(window.location.href).toBe(settingsLocation);
    expect(window.history.state).toBe(settingsHistoryState);
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|account/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|account/i.test(String(key)))).toBe(false);

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const resetScopeRegion = await screen.findByRole("region", { name: "CaseProof account scopes" });
    expect(within(resetScopeRegion).getByText("No CaseProof account scope preview selected.")).toBeInTheDocument();
    expect(within(resetScopeRegion).getAllByRole("radio").some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("keeps duplicate CaseProof account-scope preview choices visually fail-closed", async () => {
    render(
      <App
        apiClient={makeApi({
          listCaseProofAccountScopes: vi.fn().mockResolvedValue([
            {
              accountId: "acct-duplicate",
              accountKind: "va_clinic",
              userId: "synthetic-operator",
              membershipRole: "operator"
            },
            {
              accountId: "acct-duplicate",
              accountKind: "va_clinic",
              userId: "synthetic-operator",
              membershipRole: "viewer"
            }
          ] as CaseProofAccountScope[])
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const scopeRegion = await screen.findByRole("region", { name: "CaseProof account scopes" });
    const previewRadios = within(scopeRegion).getAllByRole("radio");
    expect(previewRadios).toHaveLength(2);
    await userEvent.click(previewRadios[0]);

    expect(within(scopeRegion).getByText("No CaseProof account scope preview selected.")).toBeInTheDocument();
    expect(previewRadios.some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
  });

  it("shows Synced status for Patients after visiting device-records then Settings", async () => {
    const patientData: PatientEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "patient",
        record: {
          id: "00000000-0000-0000-0000-000000003001",
          displayKey: "SYNTHETIC, P3001",
          last4: "1234",
          riskLevel: "low",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        sync: {
          stableId: "00000000-0000-0000-0000-000000003001",
          syncVersion: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null
        }
      }
    ];

    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(patientData),
          listDoctorContacts: vi.fn().mockResolvedValue(null),
          listPendingReviews: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(null),
          listOperationalAssets: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    // First navigate to device-records to load the sync data
    const deviceRecordsButton = within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /iPhone Records/ });
    await userEvent.click(deviceRecordsButton);
    await screen.findByRole("heading", { name: "iPhone Records" });

    // Then navigate to Settings
    const settingsButton = within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Settings/ });
    await userEvent.click(settingsButton);

    await screen.findByRole("heading", { name: "Settings" });
    // Patients should show "Synced" since listPatients returned data
    const patientsTexts = screen.getAllByText("Patients");
    const patientsItem = patientsTexts.map((el) => el.closest(".settings-sync-item")).find((el) => el !== null);
    expect(patientsItem?.textContent).toContain("Synced");
  });

  it("clicking Edit in Reports button navigates to Reports page", async () => {
    render(
      <App
        apiClient={makeApi({
          listDoctorContacts: vi.fn().mockResolvedValue(null),
          listPendingReviews: vi.fn().mockResolvedValue(null),
          listPatients: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(null),
          listOperationalAssets: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    await screen.findByRole("heading", { name: "Settings" });
    await userEvent.click(screen.getByRole("button", { name: "Edit in Reports" }));

    expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();
  });

  // ── Patients page ─────────────────────────────────────────────────────────

  const syntheticPatientsForTests: PatientEnvelope[] = [
    {
      contractVersion: 1,
      recordType: "patient",
      record: {
        id: "00000000-0000-0000-0000-000000005001",
        displayKey: "SYNTHETIC, P5001",
        last4: "5001",
        riskLevel: "low",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000005001",
        syncVersion: 2,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null
      }
    },
    {
      contractVersion: 1,
      recordType: "patient",
      record: {
        id: "00000000-0000-0000-0000-000000005002",
        displayKey: "SYNTHETIC, P5002",
        last4: "5002",
        riskLevel: "high",
        createdAt: "2026-01-02T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000005002",
        syncVersion: 1,
        createdAt: "2026-01-02T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
        deletedAt: null
      }
    }
  ];

  const syntheticTasksForTests: TaskItemEnvelope[] = [
    {
      contractVersion: 1,
      recordType: "taskItem",
      record: {
        id: "00000000-0000-0000-0000-000000006001",
        patientId: "00000000-0000-0000-0000-000000005001",
        dueDate: "2026-06-20T10:00:00.000Z",
        status: "pending",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sync: {
        stableId: "00000000-0000-0000-0000-000000006001",
        syncVersion: 3,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null
      }
    }
  ];

  it("shows Patients nav button and renders Patients page with patient list", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    const overview = screen.getByRole("region", { name: "Patients overview" });
    expect(within(overview).getByText("Active Patients")).toBeInTheDocument();
    expect(within(overview).getByText("2")).toBeInTheDocument();
    expect(within(overview).getByText("Patient sync rows")).toBeInTheDocument();
    expect(within(overview).getByText("Linked Tasks")).toBeInTheDocument();
    expect(within(overview).getByText("1")).toBeInTheDocument();
  });

  it("renders Patients page rows when task sync list fails", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockRejectedValue(new Error("task sync unavailable"))
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    expect(screen.queryByText(/Patient sync is not enabled/i)).not.toBeInTheDocument();
  });

  it("opens patient detail from the display-key drill-in", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={viewerSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    await userEvent.click(screen.getByRole("button", { name: "Open patient SYNTHETIC, P5001" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5001" });
    expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, P5001" })).toHaveAttribute("aria-selected", "true");
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, P5001" })).toBeInTheDocument();
    expect(within(detail).getByText("Patient sync record")).toBeInTheDocument();
    expect(within(detail).getByText("Linked CDL Cases (0)")).toBeInTheDocument();
    expect(within(detail).getByText("Linked Tasks (1)")).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Open details for SYNTHETIC, P5002"));

    const secondDetail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5002" });
    expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, P5002" })).toHaveAttribute("aria-selected", "true");
    expect(within(secondDetail).getByRole("heading", { name: "SYNTHETIC, P5002" })).toBeInTheDocument();
    expect(within(secondDetail).getByText("Linked Tasks (0)")).toBeInTheDocument();

    await userEvent.click(within(secondDetail).getByRole("button", { name: "Back to patient list" }));
    expect(screen.queryByRole("region", { name: "Patient detail: SYNTHETIC, P5002" })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Patient detail placeholder" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("row", { name: "Patient row SYNTHETIC, P5002" })).toHaveFocus());
  });

  it("keeps an opened patient detail visible when the patient source falls back", async () => {
    const listPatients = vi
      .fn()
      .mockResolvedValueOnce(syntheticPatientsForTests)
      .mockResolvedValueOnce([]);

    render(
      <App
        apiClient={makeApi({
          listCases: vi.fn().mockResolvedValue(cases),
          listPatients,
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={viewerSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    await userEvent.click(screen.getByRole("button", { name: "Open patient SYNTHETIC, P5001" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5001" });
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, P5001" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Refresh web data/i }));

    expect(await screen.findByText(/Showing patient rows derived from synced CDL cases/i)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Patient detail: SYNTHETIC, P5001" })).toBeInTheDocument();
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(2));
  });

  it("keeps an opened patient detail visible when a refreshed endpoint page omits it", async () => {
    const listPatients = vi
      .fn()
      .mockResolvedValueOnce(syntheticPatientsForTests)
      .mockResolvedValueOnce([syntheticPatientsForTests[1]]);

    render(
      <App
        apiClient={makeApi({
          listPatients,
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={viewerSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    await userEvent.click(screen.getByRole("button", { name: "Open patient SYNTHETIC, P5001" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5001" });
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, P5001" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Refresh web data/i }));

    expect(await screen.findByText("SYNTHETIC, P5002")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Patient detail: SYNTHETIC, P5001" })).toBeInTheDocument();
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(2));
  });

  it("opens patient detail from the dashboard Patients tile without reloading the list", async () => {
    const listPatients = vi
      .fn()
      .mockResolvedValueOnce(syntheticPatientsForTests)
      .mockImplementation(() => new Promise<PatientEnvelope[] | null>(() => {}));

    render(
      <App
        apiClient={makeApi({
          listPatients,
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={viewerSession}
      />
    );
    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });

    await userEvent.click(patientButton);

    await screen.findByRole("heading", { name: "Patients" });
    await screen.findByRole("button", { name: "Open patient SYNTHETIC, P5001" });
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "Open patient SYNTHETIC, P5001" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5001" });
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, P5001" })).toBeInTheDocument();
    expect(screen.queryByText("Loading patient records...")).not.toBeInTheDocument();
    await waitFor(() => expect(listPatients).toHaveBeenCalledTimes(1));
  });

  it("links patient detail to matching CDL cases by display key", async () => {
    const matchingPatient: PatientEnvelope = {
      ...syntheticPatientsForTests[0],
      record: {
        ...syntheticPatientsForTests[0].record,
        id: "00000000-0000-0000-0000-000000005101",
        displayKey: "SYNTHETIC, S0000",
        last4: "0000"
      },
      sync: {
        ...syntheticPatientsForTests[0].sync,
        stableId: "00000000-0000-0000-0000-000000005101"
      }
    };
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue([matchingPatient]),
          listTaskItems: vi.fn().mockResolvedValue([])
        })}
        initialSession={viewerSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    await userEvent.click(screen.getByRole("button", { name: "Open details for SYNTHETIC, S0000" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, S0000" });
    expect(within(detail).getByText("Linked CDL Cases (1)")).toBeInTheDocument();
    expect(within(detail).getByRole("button", { name: "Open case SYN-CASE-101" })).toBeInTheDocument();
    expect(within(detail).getByText("At CDL")).toBeInTheDocument();
    expect(within(detail).getByText("Synthetic Provider Alpha")).toBeInTheDocument();

    await userEvent.click(within(detail).getByRole("button", { name: "Open case SYN-CASE-101" }));

    expect(await screen.findByText("Crown - Synthetic Provider Alpha - CDL - SYN-CASE-101")).toBeInTheDocument();
  });

  it("shows not-enabled hint when patients list is null on Patients page", async () => {
    render(
      <App
        apiClient={makeApi({
          getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
          listCases: vi.fn().mockResolvedValue([]),
          listPatients: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText(/Patient sync is not enabled/i)).toBeInTheDocument();
    expect(screen.getByText(/No active synced CDL cases with patient identifiers/i)).toBeInTheDocument();
  });

  it("shows patient endpoint error hint when the dashboard reports patients but list load fails", async () => {
    render(
      <App
        apiClient={makeApi({
          getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
          listCases: vi.fn().mockResolvedValue([]),
          listPatients: vi.fn().mockRejectedValue(new Error("patient endpoint unavailable")),
          listTaskItems: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    const sourceStatus = screen.getByRole("region", { name: "Patient source status" });
    expect(within(sourceStatus).getByText("Dashboard Snapshot")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("453")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Load error")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint Rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Endpoint rows unavailable")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("No rendered rows")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Next Check")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Retry refresh")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Patient endpoint load failed")).toBeInTheDocument();
    expect(within(sourceStatus).getByText("Web Build")).toBeInTheDocument();
    expect(within(sourceStatus).getByText(/Refreshed /i)).toBeInTheDocument();
    const mismatchNotice = screen.getByText(/Patient list mismatch:/i).closest(".conflict-panel");
    expect(mismatchNotice?.textContent).toMatch(
      /Endpoint: Load error; endpoint rows: unavailable; case fallback candidates: 0; web build: \S+; last refresh: (?!Not refreshed yet).+/i
    );
    expect(screen.getByText(/Patient records could not be loaded from the backend/i)).toBeInTheDocument();
    expect(screen.getByText(/compare Patient source status/i)).toBeInTheDocument();
    expect(screen.getByText(/not proof that no patients exist/i)).toBeInTheDocument();
    expect(screen.queryByText(/Patient sync is not enabled/i)).not.toBeInTheDocument();
  });

  it("filters patients by risk level on Patients page", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });

    // Both show by default (all filter)
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();

    // Filter to high risk
    await userEvent.click(screen.getByRole("button", { name: "high risk" }));

    expect(screen.queryByText("SYNTHETIC, P5001")).not.toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
  });

  it("creates a patient with correct web updateSource envelope", async () => {
    const createPatient = vi.fn().mockImplementation((payload: PatientEnvelope) => Promise.resolve(payload));
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
          createPatient
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });

    await userEvent.click(screen.getByRole("button", { name: /New Patient/i }));
    await userEvent.type(screen.getByPlaceholderText("LAST, I0000"), "SYNTHETIC, P9999");
    await userEvent.type(screen.getByPlaceholderText("0000"), "9999");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => expect(createPatient).toHaveBeenCalledTimes(1));
    const payload = createPatient.mock.calls[0][0] as PatientEnvelope;
    expect(payload.sync.updateSource).toBe("web");
    expect(payload.recordType).toBe("patient");
    expect(payload.record.displayKey).toBe("SYNTHETIC, P9999");
    expect(payload.record.last4).toBe("9999");
  });

  it("shows conflict message when createPatient returns 409 on Patients page", async () => {
    const createPatient = vi.fn().mockRejectedValue(new ApiError(409, { code: "conflict" }));
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
          createPatient
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });

    await userEvent.click(screen.getByRole("button", { name: /New Patient/i }));
    await userEvent.type(screen.getByPlaceholderText("LAST, I0000"), "SYNTHETIC, P8888");
    await userEvent.type(screen.getByPlaceholderText("0000"), "8888");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    expect(await screen.findByText(/Conflict/i)).toBeInTheDocument();
  });

  it("shows not-enabled hint when createPatient returns null", async () => {
    const createPatient = vi.fn().mockResolvedValue(null);
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
          createPatient
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });

    await userEvent.click(screen.getByRole("button", { name: /New Patient/i }));
    await userEvent.type(screen.getByPlaceholderText("LAST, I0000"), "SYNTHETIC, P7777");
    await userEvent.type(screen.getByPlaceholderText("0000"), "7777");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    expect(await screen.findByText(/not enabled/i)).toBeInTheDocument();
  });

  it("shows Tasks nav button and renders Tasks page with task list", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Tasks" }));

    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
  });

  it("shows not-enabled hint when taskItems list is null on Tasks page", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(null),
          listTaskItems: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Tasks" }));

    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    expect(screen.getByText(/Task sync is not enabled/i)).toBeInTheDocument();
  });

  it("filters tasks by status on Tasks page", async () => {
    const completedTask: TaskItemEnvelope = {
      ...syntheticTasksForTests[0],
      record: {
        ...syntheticTasksForTests[0].record,
        id: "00000000-0000-0000-0000-000000006002",
        status: "completed"
      },
      sync: {
        ...syntheticTasksForTests[0].sync,
        stableId: "00000000-0000-0000-0000-000000006002"
      }
    };
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue([...syntheticTasksForTests, completedTask])
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Tasks" }));
    await screen.findByRole("heading", { name: "Tasks" });

    // Show all filter
    const allBtn = screen.getByRole("button", { name: "All statuses" });
    expect(allBtn).toHaveClass("active");

    // Filter to pending only
    await userEvent.click(screen.getByRole("button", { name: "Pending" }));
    // Both patients appear but only pending tasks shown
    const rows = screen.getAllByText("Pending");
    expect(rows.length).toBeGreaterThan(0);
    // Completed should not be in status column (only in filter buttons possibly)
    const statusCells = screen.queryAllByRole("cell");
    const completedCells = statusCells.filter((c) => c.textContent === "Completed");
    expect(completedCells).toHaveLength(0);
  });

  it("status menu sends correct baseSyncVersion and shows conflict toast on 409", async () => {
    const updateTaskItem = vi.fn().mockRejectedValue(new ApiError(409, { code: "conflict" }));
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
          updateTaskItem
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Tasks" }));
    await screen.findByRole("heading", { name: "Tasks" });

    // Change task status via the dropdown
    const statusSelect = screen.getByLabelText(/Status for SYNTHETIC, P5001 task/i);
    await userEvent.selectOptions(statusSelect, "completed");

    await waitFor(() => expect(updateTaskItem).toHaveBeenCalledTimes(1));
    const payload = updateTaskItem.mock.calls[0][1] as TaskItemEnvelope;
    // baseSyncVersion should be the original syncVersion (3)
    expect(payload.sync.baseSyncVersion).toBe(3);
    expect(payload.sync.updateSource).toBe("web");
    expect(payload.record.status).toBe("completed");

    // 409 conflict toast
    expect(await screen.findByText(/Sync conflict/i)).toBeInTheDocument();
  });

  it("iPhone Records page shows Manage buttons linking to Patients and Tasks pages", async () => {
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
          listOperationalAssets: vi.fn().mockResolvedValue(null)
        })}
        initialSession={operatorSession}
      />
    );
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "iPhone Records" }));
    await screen.findByRole("heading", { name: "iPhone Records" });

    // Click Manage in Patients section
    const patientSection = screen.getByRole("region", { name: "Patients" });
    await userEvent.click(within(patientSection).getByRole("button", { name: "Manage" }));
    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
  });
});
