import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SigninState, User, UserManager, WebStorageStateStore } from "oidc-client-ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError, createApiClient, type ApiClient, type AuditPage, type StaffLink } from "../api/client";
import * as apiModule from "../api/client";
import { defaultOidcHandlers, type OidcHandlers } from "../auth/oidc";
import { AUTH_RETURN_PATH_KEY } from "../auth/AuthContext";
import { pendingReauthentication } from "../auth/reauthentication";
import { webConfig } from "../config";
import { openOutbox } from "../offline/caseOutbox";
import { caseDraftKey, openCaseDraftStore } from "../offline/caseDraftStore";
import { outboxScopeKey } from "../offline/outboxScope";
import { makeFakeIndexedDB } from "./fakeIndexedDB";
import { CDL_TURNAROUND_SETTINGS_STORAGE_KEY } from "../domain/cdlTurnaroundPolicy";
import type {
  AuditEvent,
  AuthenticatedActor,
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
import type { ImprovementBatchReceipt, ImprovementEventBatchV1 } from "../improvement/contracts";
import { SessionImprovementOutbox } from "../improvement/sessionImprovementOutbox";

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

const caseProofTesterSession: Session = {
  userId: "synthetic-caseproof-tester",
  role: "caseproof_tester",
  authMode: "oidc",
  email: "tester.synthetic@example.invalid",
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
    syntheticTrialMissingInformationResolutionEnabled: true,
    syntheticTrialProductionHoldChoiceEnabled: false,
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
    unarchiveCase: vi.fn().mockImplementation((id: string) => Promise.resolve(cases.find((item) => item.record.id === id) ?? cases[0])),
    listArchivedCases: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    getArchivedCase: vi.fn().mockRejectedValue(new ApiError(404, { error: "archived_case_not_found" })),
    syncSince: vi.fn().mockResolvedValue(cases),
    auditForCase: vi.fn().mockResolvedValue({ data: [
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
    ] }),
    listSyncConflictAudit: vi.fn().mockResolvedValue({ data: [] }),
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
      previewToken: "synthetic-preview-token",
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

async function openOidcCallback(requestType: "si:r" | "si:s") {
  const state = await SigninState.create({
    authority: "https://synthetic.example.invalid",
    client_id: "synthetic-web",
    redirect_uri: `${window.location.origin}/auth/callback`,
    scope: "openid",
    request_type: requestType
  });
  await new WebStorageStateStore().set(state.id, state.toStorageString());
  window.history.replaceState({}, "", `/auth/callback?code=synthetic-code&state=${state.id}`);
  return window.location.href;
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
    vi.stubGlobal("indexedDB", makeFakeIndexedDB());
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

  it("hides and holds a draft and the queue after ten idle minutes despite health polling", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("indexedDB", makeFakeIndexedDB());
    vi.stubGlobal("navigator", Object.create(navigator, { onLine: { value: false } }));
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    const outbox = openOutbox(scope);
    await outbox.enqueue(cases[0]);
    const health = vi.fn().mockResolvedValue({ ok: true, writesPaused: true });
    const me = vi.fn().mockResolvedValue({ id: operatorSession.userId, role: "operator", authMode: "dev" });
    window.history.replaceState({}, "", "/cases/new");
    render(<App apiClient={makeApi({ health, me })} initialSession={operatorSession} />);
    await flushReact();
    fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(599_999); });
    expect(health.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTION, F1234");
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getByText("Locked after 10 minutes without activity. Sign in again to continue.")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("FICTION, F1234")).not.toBeInTheDocument();
    expect(await outbox.count()).toBe(1);
    expect((await openCaseDraftStore(scope).load(caseDraftKey()))?.record.patientIdentifier).toBe("FICTION, F1234");

    fireEvent.change(screen.getByLabelText("User"), { target: { value: operatorSession.userId } });
    fireEvent.click(screen.getByRole("button", { name: "Enter dashboard" }));
    await flushReact();
    fireEvent.click(screen.getByRole("button", { name: "Resume your unsaved edit" }));
    await flushReact();
    expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTION, F1234");
  });

  it("uses a fresh OIDC login after idle and hands off to a different verified account", async () => {
    vi.useFakeTimers();
    const subject = "fictional-other-subject";
    const identity = { issuer: "https://synthetic.example.invalid", subject };
    const oidcHandlers = {
      signIn: vi.fn(),
      signOut: vi.fn(),
      completeSignIn: vi.fn(),
      reauthenticate: vi.fn().mockResolvedValue({
        identity, userId: subject, accessToken: "synthetic-other-token",
        expiresAt: Math.floor(Date.now() / 1000) + 1800, matchesPreviousIdentity: false
      })
    };
    const active: Session = {
      ...operatorSession, authMode: "oidc", accessToken: "synthetic-current-token",
      expiresAt: Math.floor(Date.now() / 1000) + 1800,
      oidcIdentity: { ...identity, subject: "fictional-old-subject" }
    };
    window.history.replaceState({}, "", "/cases/new");
    render(<App initialSession={active} authOptions={{ authMode: "oidc", oidcHandlers }}
      apiClient={makeApi({ me: vi.fn().mockResolvedValue({ id: "fictional-other-user", role: "operator", authMode: "oidc" }) })} />);
    await flushReact();
    fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F6789" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    expect(screen.getByText("Locked after 10 minutes without activity. Sign in again to continue.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    await flushReact();
    expect(oidcHandlers.reauthenticate).toHaveBeenCalledWith(active, true);
    expect(oidcHandlers.signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Resume your unsaved edit" })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("FICTION, F6789")).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("passes prompt=login to the OIDC redirect when popup reauthentication is unavailable", async () => {
    vi.useFakeTimers();
    const redirect = vi.spyOn(UserManager.prototype, "signinRedirect").mockResolvedValue();
    const oidcHandlers = { ...defaultOidcHandlers, reauthenticate: undefined };
    try {
      render(<App apiClient={makeApi()} initialSession={{ ...operatorSession, authMode: "oidc" }}
        authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      expect(redirect).toHaveBeenCalledWith(expect.objectContaining({ prompt: "login" }));
    } finally {
      redirect.mockRestore();
    }
  });

  it("clears the leftover OIDC user when a locked tab reloads outside the callback", async () => {
    vi.useFakeTimers();
    const clearUser = vi.spyOn(UserManager.prototype, "removeUser");
    const userKey = `oidc.user:${webConfig.oidc.authority}:${webConfig.oidc.clientId}`;
    sessionStorage.setItem(userKey, "synthetic-orphan");
    const active: Session = { ...operatorSession, authMode: "oidc" };
    try {
      const first = render(<App apiClient={makeApi()} initialSession={active} authOptions={{ authMode: "oidc" }} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
      expect(sessionStorage.getItem("clinic-case-manager-web-oidc-session")).toBeNull();
      expect(clearUser).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(userKey)).toBe("synthetic-orphan");
      first.unmount();
      render(<App apiClient={makeApi()} authOptions={{ authMode: "oidc" }} />);
      await flushReact();
      expect(clearUser).toHaveBeenCalledOnce();
      expect(sessionStorage.getItem(userKey)).toBeNull();
    } finally {
      clearUser.mockRestore();
    }
  });

  it.each(["tab", "scope"])("requires interactive OIDC login after reload with the %s marker", async (marker) => {
    vi.useFakeTimers();
    const active: Session = { ...operatorSession, authMode: "oidc", accessToken: "fictional-old-token" };
    const props = {
      apiClient: makeApi({ me: vi.fn().mockResolvedValue({ id: active.userId, role: "operator", authMode: "oidc" }) }),
      authOptions: { authMode: "oidc" as const }
    };
    const redirect = vi.spyOn(UserManager.prototype, "signinRedirect").mockResolvedValue();
    const callback = vi.spyOn(UserManager.prototype, "signinRedirectCallback");
    try {
      window.history.replaceState({}, "", "/cases/new");
      sessionStorage.setItem(AUTH_RETURN_PATH_KEY, "/cases/new");
      const first = render(<App {...props} initialSession={active} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
      expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
      expect(pendingReauthentication()).toMatchObject({ tab: expect.any(String), scopes: expect.any(Object) });
      first.unmount();
      if (marker === "tab") localStorage.clear();
      else sessionStorage.clear();

      window.history.replaceState({}, "", "/cases/new");
      const reloaded = render(<App {...props} />);
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      const request = redirect.mock.calls[0]?.[0];
      expect(request).toMatchObject({ prompt: "login", state: { reauthentication: pendingReauthentication() } });
      expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
      reloaded.unmount();

      const expiresAt = Math.floor(Date.now() / 1000) + 1800;
      const user = new User({ access_token: "fictional-new-token", token_type: "Bearer", expires_at: expiresAt,
        profile: { sub: active.userId, iss: "https://synthetic.example.invalid", aud: "synthetic-web", exp: expiresAt, iat: expiresAt - 1800 }
      });
      callback.mockResolvedValue(user);
      await openOidcCallback("si:r");
      const unprompted = render(<App {...props} />);
      await flushReact();
      expect(screen.getByText("Sign-in callback could not be verified.")).toBeInTheDocument();
      expect(pendingReauthentication()).toBeDefined();
      unprompted.unmount();

      callback.mockResolvedValue(new User({ ...user, userState: request?.state }));
      sessionStorage.setItem(AUTH_RETURN_PATH_KEY, "/cases/new");
      await openOidcCallback("si:r");
      render(<App {...props} />);
      await flushReact();
      expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/");
      expect(pendingReauthentication()).toBeUndefined();
    } finally {
      redirect.mockRestore();
      callback.mockRestore();
    }
  });

  it.each(["expired activity", "prior lock", "no idle record"])("starts a legacy restored session locked with %s", async (reason) => {
    const now = Date.now();
    const active: Session = { ...operatorSession, authMode: "oidc", accessToken: "fictional-old-token" };
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "oidc", active.userId);
    const activityAt = reason === "no idle record" ? 0 : reason === "prior lock" ? now - 1_000 : now - 610_000;
    const lockedAt = reason === "prior lock" ? now - 2_000 : 0;
    const key = `ccm.auth.idle:${scope}`;
    if (activityAt) localStorage.setItem(key, JSON.stringify({ activityAt, lockedAt }));
    sessionStorage.setItem("clinic-case-manager-web-oidc-session", JSON.stringify(active));
    const me = vi.fn();
    render(<App apiClient={makeApi({ me })} authOptions={{ authMode: "oidc" }} />);
    expect(screen.getByText("Locked after 10 minutes without activity. Sign in again to continue.")).toBeInTheDocument();
    expect(me).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ activityAt });
  });

  describe("server clinic settings", () => {
    const clinicPath = "/v1/settings/clinic";
    const sections = [
      { section: "turnaround_rules", value: { defaultWorkdays: 90, caseTypeOverrides: { "night guard": 75 } }, version: 3 },
      { section: "labs", value: ["Fictional Lab"], version: 0 },
      { section: "pan_colors", value: { "00000000-0000-4000-8000-000000000111": "Fictional Blue" }, version: 1 }
    ];
    const setLocalRule = () => localStorage.setItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY,
      JSON.stringify({ defaultWorkdays: 8, caseTypeOverrides: {}, caseTypeLabels: {} }));
    const settingsApi = (session: Session, overrides: Partial<ApiClient> = {}) => {
      const { listClinicSettings, getClinicSetting, saveClinicSetting } = createApiClient({
        baseUrl: webConfig.apiBaseUrl, getSession: () => session, devAuthEnabled: true, authMode: "token"
      });
      return makeApi({ listClinicSettings, getClinicSetting, saveClinicSetting, ...overrides });
    };
    const routeSettingsFetch = (onRequest: (path: string, init?: RequestInit) => Response | Promise<Response>) => {
      vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) => Promise.resolve(
        input.startsWith(webConfig.apiBaseUrl)
          ? onRequest(new URL(input).pathname, init)
          : new Response(null, { status: 404 })
      )));
    };

    it("uses server turnaround over local settings and gives non-admins read-only sections", async () => {
      setLocalRule();
      routeSettingsFetch(() => Response.json({ sections }));
      window.history.replaceState({}, "", "/settings");
      render(<App apiClient={settingsApi(viewerSession)} initialSession={viewerSession} />);
      // The settings form renders after the server settings load; CI runners can take over 1 s.
      expect(await screen.findByLabelText("Default workdays", {}, { timeout: 5000 })).toHaveValue(90);
      expect(screen.getByLabelText("Default workdays")).toHaveAttribute("readonly");
      expect(screen.getByLabelText("Lab names")).toHaveValue("Fictional Lab");
      expect(screen.getByLabelText("Lab names")).toHaveAttribute("readonly");
      expect(screen.getByLabelText("Doctor contact pan colors")).toHaveAttribute("readonly");
      expect(screen.queryByRole("button", { name: "Save Labs" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reports" }));
      expect(screen.getByLabelText("Global overdue rule")).toHaveValue(90);
      expect(screen.getByLabelText("Global overdue rule")).toHaveAttribute("readonly");
    });

    it("uses the legacy local rule and free-text lab when the endpoint returns 404", async () => {
      setLocalRule();
      routeSettingsFetch(() => new Response(null, { status: 404 }));
      window.history.replaceState({}, "", "/settings");
      render(<App apiClient={settingsApi(operatorSession)} initialSession={operatorSession} />);
      expect(await screen.findByText("8 workdays global, 0 case-type overrides")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Edit in Reports" }));
      expect(screen.getByLabelText("Global overdue rule")).not.toHaveAttribute("readonly");
      fireEvent.click(screen.getByRole("button", { name: "New Case" }));
      expect(screen.getByRole("textbox", { name: "Lab" })).toHaveValue("CDL");
    });

    it("offers server labs and CDL, cached offline, and preserves an existing unlisted lab", async () => {
      routeSettingsFetch(() => Response.json({ sections }));
      window.history.replaceState({}, "", "/cases/new");
      const first = render(<App apiClient={settingsApi(operatorSession)} initialSession={operatorSession} />);
      const lab = await screen.findByRole("combobox", { name: "Lab" });
      await waitFor(() => expect(lab).toBeEnabled());
      expect(within(lab).getAllByRole("option").map((option) => option.textContent)).toEqual(["CDL", "Fictional Lab"]);
      first.unmount();

      const existing = { ...cases[0], record: { ...cases[0].record, labName: "Fictional Legacy Lab" } };
      const updateCase = vi.fn().mockResolvedValue(existing);
      routeSettingsFetch(() => Promise.reject(new TypeError("Fictional network outage")));
      window.history.replaceState({}, "", "/cases/" + existing.record.id + "/edit");
      render(<App apiClient={settingsApi(operatorSession, {
        listCases: vi.fn().mockResolvedValue([existing]), getCase: vi.fn().mockResolvedValue(existing), updateCase
      })} initialSession={operatorSession} />);
      const cachedLab = await screen.findByRole("combobox", { name: "Lab" });
      await waitFor(() => expect(cachedLab).toBeEnabled());
      expect(within(cachedLab).getAllByRole("option").map((option) => option.textContent))
        .toEqual(["CDL", "Fictional Lab", "Fictional Legacy Lab"]);
      expect(cachedLab).toHaveValue("Fictional Legacy Lab");
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
      expect(updateCase).toHaveBeenCalledWith(existing.record.id, expect.objectContaining({
        record: expect.objectContaining({ labName: "Fictional Legacy Lab" })
      }));
    });

    it("always offers CDL when the server's list is empty", async () => {
      routeSettingsFetch(() => Response.json({ sections: sections.map((entry) =>
        entry.section === "labs" ? { ...entry, value: [] } : entry) }));
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={settingsApi(operatorSession)} initialSession={operatorSession} />);
      const lab = await screen.findByRole("combobox", { name: "Lab" });
      await waitFor(() => expect(lab).toBeEnabled());
      expect(within(lab).getAllByRole("option").map((option) => option.textContent)).toEqual(["CDL"]);
    });

    it.each(["available", "unavailable"])("lets a draft choose CDL when settings become %s", async (outcome) => {
      vi.stubGlobal("indexedDB", makeFakeIndexedDB());
      const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
      await openCaseDraftStore(scope).save(caseDraftKey(), {
        record: { ...cases[0].record, labName: "Fictional Draft Lab" }, baseVersion: 0
      });
      let resolveSettings!: (response: Response) => void;
      const pending = new Promise<Response>((resolve) => { resolveSettings = resolve; });
      routeSettingsFetch(() => pending);
      const createCase = vi.fn().mockResolvedValue(cases[0]);
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={settingsApi(operatorSession, { createCase })} initialSession={operatorSession} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      const lab = screen.getByRole("combobox", { name: "Lab" });
      expect(lab).toBeDisabled();
      expect(screen.queryByRole("textbox", { name: "Lab" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

      resolveSettings(outcome === "available" ? Response.json({ sections }) : new Response(null, { status: 503 }));
      await waitFor(() => expect(lab).toBeEnabled());
      expect(within(lab).getAllByRole("option").map((option) => option.textContent))
        .toEqual(outcome === "available" ? ["Choose a lab", "CDL", "Fictional Lab"] : ["Choose a lab", "CDL"]);
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(createCase).not.toHaveBeenCalled();
      fireEvent.change(lab, { target: { value: "CDL" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(createCase).toHaveBeenCalledWith(expect.objectContaining({
        record: expect.objectContaining({ labName: "CDL" })
      })));
    });

    it("sends If-Match and retains an admin's edit across conflict, reload and write pause", async () => {
      const writes: { version: string | null; body: unknown }[] = [];
      routeSettingsFetch((path, init) => {
        if (path === clinicPath) {
          return Response.json({ sections: writes.length ? sections.map((entry) =>
            entry.section === "labs" ? { ...entry, value: ["Fictional Updated Lab"], version: 1 } : entry) : sections });
        }
        if (path !== clinicPath + "/labs" || init?.method !== "PUT") return new Response(null, { status: 404 });
        writes.push({ version: new Headers(init.headers).get("If-Match"), body: JSON.parse(String(init.body)) });
        if (writes.length === 1) return Response.json({ error: "sync_conflict", currentVersion: 1 }, { status: 409 });
        return Response.json({ error: "writes_paused" }, { status: 503 });
      });
      window.history.replaceState({}, "", "/settings");
      render(<App apiClient={settingsApi(adminSession)} initialSession={adminSession} />);
      const lab = await screen.findByLabelText("Lab names");
      fireEvent.change(lab, { target: { value: "Fictional Attempt" } });
      fireEvent.click(screen.getByRole("button", { name: "Save Labs" }));
      expect(await screen.findByText(/Another admin changed this section/)).toBeInTheDocument();
      expect(writes).toEqual([{ version: '"0"', body: { value: ["Fictional Attempt"] } }]);
      expect(lab).toHaveValue("Fictional Attempt");

      fireEvent.click(screen.getByRole("button", { name: "Reload latest values" }));
      expect(await screen.findByText(/Latest saved values loaded/)).toBeInTheDocument();
      expect(lab).toHaveValue("Fictional Attempt");
      fireEvent.click(screen.getByRole("button", { name: "Save Labs" }));
      expect(await screen.findByText("Saving is paused by the clinic admin.")).toBeInTheDocument();
      expect(writes[1]).toEqual({ version: '"1"', body: { value: ["Fictional Attempt"] } });
      expect(lab).toHaveValue("Fictional Attempt");
    });
  });

  it("sends the next OIDC account to the dashboard after signing out from a deep link", async () => {
    const oldAccount: Session = {
      ...operatorSession, authMode: "oidc", accessToken: "synthetic-old-token"
    };
    const newUser = "synthetic-next-staff";
    const oidcHandlers = {
      signIn: vi.fn().mockResolvedValue(undefined),
      completeSignIn: vi.fn().mockResolvedValue({ userId: newUser, accessToken: "synthetic-next-token" }),
      signOut: vi.fn().mockResolvedValue(undefined)
    };
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: newUser, role: "operator", authMode: "oidc" })
    });
    window.history.replaceState({}, "", "/cases?filter=overdue");
    sessionStorage.setItem("ccm.auth.return-path", "/cases?filter=overdue");
    render(<App apiClient={api} initialSession={oldAccount} authOptions={{ authMode: "oidc", oidcHandlers }} />);

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(sessionStorage.getItem("ccm.auth.return-path")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe("/");

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(oidcHandlers.signIn).toHaveBeenCalledOnce();
    act(() => {
      window.history.replaceState({}, "", "/auth/callback");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe("/");
  });

  it("shows and copies only validated support details for a failed desk refresh", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const requestId = "abcdef12-3456-4789-abcd-ef1234567890";
    const fictionalPatient = "Fictional Patient, F1234";
    const client = createApiClient({ baseUrl: "https://synthetic.example", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      requestId: "11111111-2222-4333-8444-555555555555",
      failureCode: "unexpected_error",
      error: fictionalPatient,
      patient: fictionalPatient
    }), { status: 500, headers: { "X-Request-Id": requestId } })));

    render(<App apiClient={makeApi({ health: client.health })} initialSession={operatorSession} />);

    const reference = await screen.findByText("Support reference: abcdef12");
    expect(reference.parentElement?.textContent).not.toContain(fictionalPatient);
    expect(screen.queryByText(fictionalPatient)).not.toBeInTheDocument();
    expect(screen.getByText("Backend unavailable. Showing the last loaded view if one exists.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy support details" }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith("Request ID: " + requestId + "\nFailure code: unexpected_error");
    expect(await screen.findByText("Support details copied.")).toBeInTheDocument();
  });

  it("shows the full bounded support details when the clipboard is unavailable", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("clipboard denied"));
    const requestId = "abcdef12-3456-4789-abcd-ef1234567890";
    const fictionalPatient = "Fictional Patient, F1234";
    const client = createApiClient({ baseUrl: "https://synthetic.example", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      failureCode: "unexpected_error",
      error: fictionalPatient
    }), { status: 500, headers: { "X-Request-Id": requestId } })));

    render(<App apiClient={makeApi({ health: client.health })} initialSession={operatorSession} />);

    await screen.findByText("Support reference: abcdef12");
    await user.click(screen.getByRole("button", { name: "Copy support details" }));
    expect(await screen.findByText("Could not copy support details. Read them out instead:")).toBeInTheDocument();
    const details = document.querySelector(".support-reference-details");
    expect(details?.textContent).toBe("Request ID: " + requestId + "\nFailure code: unexpected_error");
    expect(document.body.textContent).not.toContain(fictionalPatient);
  });

  it("keeps the desk refresh failure wording without a reference when no response arrives", async () => {
    const client = createApiClient({ baseUrl: "https://synthetic.example", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    render(<App apiClient={makeApi({ health: client.health })} initialSession={operatorSession} />);

    expect(await screen.findByText("Backend unavailable. Showing the last loaded view if one exists.")).toBeInTheDocument();
    expect(screen.queryByText(/Support reference:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy support details" })).not.toBeInTheDocument();
  });

  it("updates the support reference from a failed save to a failed Receive", async () => {
    const user = userEvent.setup();
    const updateCase = vi.fn()
      .mockRejectedValueOnce(new ApiError(500, { requestId: "11111111-2222-4333-8444-555555555555" }))
      .mockRejectedValueOnce(new ApiError(500, { requestId: "abcdef12-3456-4789-abcd-ef1234567890" }));
    const id = cases[0].record.id;
    window.history.replaceState({}, "", "/cases/" + id + "/edit");

    render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
    await screen.findByLabelText("Delivery mode");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Save failed. The backend did not accept the case.")).toBeInTheDocument();
    expect(screen.getByText("Support reference: 11111111")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Receive + close" }));
    expect(await screen.findByText("Receive failed. Check your role and backend connection.")).toBeInTheDocument();
    expect(screen.getByText("Support reference: abcdef12")).toBeInTheDocument();
    expect(screen.queryByText("Support reference: 11111111")).not.toBeInTheDocument();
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

  it("uses a CaseProof-only sign-in surface on the isolated tester host", async () => {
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
        caseProofSyntheticVisionDemoEnabled
        caseProofSyntheticTesterHostEnabled
      />
    );

    expect(screen.getByRole("heading", { name: "CaseProof evidence test" })).toBeInTheDocument();
    expect(screen.getByText(/No clinic, patient, or real case data/i)).toBeInTheDocument();
    expect(screen.queryByText("Clinic Case Manager")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to the test" }));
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
    const callbackUrl = await openOidcCallback("si:r");
    const api = makeApi({
      me: vi.fn().mockResolvedValue({
        id: "staff-synthetic-operator",
        role: "operator",
        email: "operator.synthetic@example.invalid",
        authMode: "oidc"
      })
    });
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    const redirect = vi.spyOn(UserManager.prototype, "signinRedirectCallback").mockResolvedValue(new User({
      access_token: "synthetic-oidc-access-token",
      token_type: "Bearer",
      expires_at: expiresAt,
      profile: {
        sub: "staff-synthetic-operator",
        preferred_username: "synthetic.clinic.operator",
        iss: "https://synthetic.example.invalid",
        aud: "synthetic-web",
        exp: expiresAt,
        iat: expiresAt - 600
      }
    }));

    try {
      render(<App apiClient={api} initialSession={null} authOptions={{ authMode: "oidc", devAuthEnabled: false }} />);

      expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/");
      expect(redirect).toHaveBeenCalledExactlyOnceWith(callbackUrl);
      const stored = sessionStorage.getItem("clinic-case-manager-web-oidc-session");
      expect(stored).toContain("synthetic-oidc-access-token");
      expect(JSON.parse(stored!).oidcLoginHint).toBe("synthetic.clinic.operator");
      expect(screen.getByText("operator.synthetic@example.invalid")).toBeInTheDocument();
      expect(screen.getByText("operator")).toBeInTheDocument();
      expect(localStorage.getItem("clinic-case-manager-web-oidc-session")).toBeNull();
    } finally {
      redirect.mockRestore();
    }
  });

  it("uses the previous IdP token's issuer and subject to bind popup reauthentication across retries", async () => {
    const issuer = "https://synthetic.example.invalid";
    const subject = "synthetic-oidc-subject";
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    function user(accessToken: string, iss = issuer, sub = subject) {
      return new User({
        access_token: accessToken, token_type: "Bearer", expires_at: expiresAt,
        profile: { iss, sub, aud: "synthetic-web", exp: expiresAt, iat: expiresAt - 600 }
      });
    }
    const previous: Session = {
      ...operatorSession, authMode: "oidc", accessToken: "synthetic-previous-token", email: "operator@example.invalid"
    };
    const removeUser = vi.spyOn(UserManager.prototype, "removeUser").mockResolvedValue();
    const getUser = vi.spyOn(UserManager.prototype, "getUser").mockResolvedValue(user("synthetic-previous-token"));
    const popup = vi.spyOn(UserManager.prototype, "signinPopup")
      .mockResolvedValue(user("synthetic-other-account-token", issuer, "synthetic-other-subject"));
    try {
      await expect(defaultOidcHandlers.reauthenticate!(previous)).resolves.toBeNull();
      getUser.mockResolvedValue(user("synthetic-other-account-token"));
      popup.mockResolvedValue(user("synthetic-other-issuer-token", "https://other.example.invalid"));
      await expect(defaultOidcHandlers.reauthenticate!(previous)).resolves.toBeNull();
      popup.mockResolvedValue(user("synthetic-recovered-token"));
      await expect(defaultOidcHandlers.reauthenticate!(previous)).resolves.toMatchObject({
        accessToken: "synthetic-recovered-token", identity: { issuer, subject }
      });
      expect(popup.mock.lastCall?.[0]?.login_hint).toBe(previous.email);
      const withUsername = { ...previous, oidcLoginHint: "synthetic.clinic.operator", oidcIdentity: { issuer, subject } };
      await defaultOidcHandlers.reauthenticate!(withUsername);
      expect(popup.mock.lastCall?.[0]?.login_hint).toBe(withUsername.oidcLoginHint);
      popup.mockResolvedValue(user("synthetic-other-account-token", issuer, "synthetic-other-subject"));
      await expect(defaultOidcHandlers.reauthenticate!(withUsername, true)).resolves.toMatchObject({
        accessToken: "synthetic-other-account-token", matchesPreviousIdentity: false
      });
      expect(popup.mock.lastCall?.[0]).not.toHaveProperty("login_hint");
      expect(popup).toHaveBeenLastCalledWith({ prompt: "login select_account" });
      expect(removeUser).toHaveBeenCalledTimes(2);
    } finally {
      getUser.mockRestore();
      popup.mockRestore();
      removeUser.mockRestore();
    }
  });

  it("forwards a silent OIDC callback to the parent without starting a clinic session", async () => {
    const callbackUrl = await openOidcCallback("si:s");
    const api = makeApi();
    const redirect = vi.spyOn(UserManager.prototype, "signinRedirectCallback")
      .mockRejectedValue(new Error("Unexpected interactive callback"));
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    sessionStorage.setItem("ccm.auth.return-path", "/cases/new");

    try {
      const { container } = render(<App apiClient={api} authOptions={{ authMode: "oidc" }} />);
      await flushReact();

      expect(postMessage).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ url: callbackUrl }),
        window.location.origin
      );
      expect(redirect).not.toHaveBeenCalled();
      expect(api.me).not.toHaveBeenCalled();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(container).toBeEmptyDOMElement();
      expect(window.location.href).toBe(callbackUrl);
      expect(sessionStorage.getItem("clinic-case-manager-web-oidc-session")).toBeNull();
      expect(sessionStorage.getItem("ccm.auth.return-path")).toBe("/cases/new");
    } finally {
      postMessage.mockRestore();
      redirect.mockRestore();
    }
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

  it("clears the previous session when returning to sign in after a failed OIDC callback", async () => {
    const session: Session = {
      ...operatorSession,
      authMode: "oidc",
      accessToken: "synthetic-previous-token",
      expiresAt: Math.floor(Date.now() / 1000) + 600
    };
    const sessionKey = "clinic-case-manager-web-oidc-session";
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...session, signedInAt: Date.now() }));
    sessionStorage.setItem("ccm.auth.return-path", "/cases/new");
    const oidcHandlers = {
      signIn: vi.fn(),
      completeSignIn: vi.fn().mockRejectedValue(new Error("synthetic callback failure")),
      signOut: vi.fn().mockResolvedValue(undefined)
    };
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" })
    });
    render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
    expect(await screen.findByRole("navigation", { name: "Primary" })).toBeInTheDocument();

    act(() => {
      window.history.pushState({}, "", "/auth/callback");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await userEvent.click(await screen.findByRole("button", { name: "Return to sign in" }));

    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByText("Sign-in callback could not be verified. Try again.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Primary" })).not.toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    expect(sessionStorage.getItem("ccm.auth.return-path")).toBeNull();
    expect(oidcHandlers.signOut).toHaveBeenCalledOnce();
  });

  it("guards a dirty new-case form against reload", async () => {
    window.history.replaceState({}, "", "/cases/new");
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    const provider = await screen.findByLabelText("Provider");
    const cleanUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);
    await userEvent.type(provider, "Synthetic New Provider");
    const dirtyUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyUnload);
    expect(dirtyUnload.defaultPrevented).toBe(true);
    expect(provider).toHaveValue("Synthetic New Provider");
  });

  describe("reload on the case edit route", () => {
    const editPath = `/cases/${cases[0].record.id}/edit`;
    const sessionKey = "clinic-case-manager-web-oidc-session";
    const actor: AuthenticatedActor = { id: operatorSession.userId, role: "operator", authMode: "oidc" };
    const oidcHandlers = {
      signIn: vi.fn(),
      completeSignIn: vi.fn(),
      signOut: vi.fn().mockResolvedValue(undefined)
    };

    function reload(api: ApiClient, expiresAt = Math.floor(Date.now() / 1000) + 600) {
      sessionStorage.setItem(sessionKey, JSON.stringify({
        ...operatorSession,
        authMode: "oidc",
        accessToken: "synthetic-reload-token",
        expiresAt,
        signedInAt: Date.now()
      } satisfies Session & { signedInAt: number }));
      window.history.replaceState({}, "", editPath);
      return render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
    }

    it("waits for backend verification, then saves an edit as the confirmed actor", async () => {
      const user = userEvent.setup();
      let confirmActor!: (actor: AuthenticatedActor) => void;
      const me = vi.fn(() => new Promise<AuthenticatedActor>((resolve) => { confirmActor = resolve; }));
      const api = makeApi({ me });
      reload(api);

      expect(screen.getByText("Verifying staff session...")).toBeInTheDocument();
      expect(screen.queryByLabelText("Delivery mode")).toBeNull();
      expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
      await flushReact();
      expect(me).toHaveBeenCalledOnce();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(api.getCase).not.toHaveBeenCalled();
      expect(api.updateCase).not.toHaveBeenCalled();

      await act(async () => confirmActor(actor));
      const deliveryMode = await screen.findByLabelText("Delivery mode");
      await user.clear(deliveryMode);
      await user.type(deliveryMode, "synthetic courier");

      // Cancelling a browser reload keeps the dirty edit in this form.
      const beforeUnload = new Event("beforeunload", { cancelable: true });
      act(() => { window.dispatchEvent(beforeUnload); });
      expect(beforeUnload.defaultPrevented).toBe(true);
      expect(deliveryMode).toHaveValue("synthetic courier");

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Sync / Activity")).toBeInTheDocument();
      expect(api.updateCase).toHaveBeenCalledExactlyOnceWith(cases[0].record.id, expect.objectContaining({
        record: expect.objectContaining({ deliveryMode: "synthetic courier" }),
        sync: expect.objectContaining({ updatedByUserId: actor.id })
      }));
    });

    it.each(["expired", "revoked", "different account", "different auth mode"] as const)(
      "prompts for sign-in before reading or editing a case with a %s stored session",
      async (reason) => {
        const me = vi.fn().mockResolvedValue({
          ...actor,
          id: reason === "different account" ? "synthetic-other-operator" : actor.id,
          authMode: reason === "different auth mode" ? "token" : actor.authMode
        });
        if (reason === "revoked") me.mockRejectedValue(new ApiError(401, { error: "unauthorized" }));
        const api = makeApi({ me });
        reload(api, reason === "expired" ? Math.floor(Date.now() / 1000) - 1 : undefined);

        expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
        expect(screen.getByText(reason === "expired"
          ? "Session expired. Sign in again."
          : "Access could not be verified by the backend.")).toBeInTheDocument();
        expect(screen.getByText("Session locked")).toBeInTheDocument();
        expect(sessionStorage.getItem(sessionKey)).toBeNull();
        expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
        expect(screen.queryByLabelText("Delivery mode")).toBeNull();
        expect(me).toHaveBeenCalledTimes(reason === "expired" ? 0 : 1);
        expect(api.listCases).not.toHaveBeenCalled();
        expect(api.getCase).not.toHaveBeenCalled();
        expect(api.updateCase).not.toHaveBeenCalled();
      }
    );
  });

  describe("staff session expiry", () => {
    const startTime = Date.parse("2026-06-01T10:00:00.000Z");
    const session: Session = {
      ...operatorSession,
      authMode: "oidc",
      accessToken: "synthetic-expiring-token",
      expiresAt: startTime / 1000 + 5
    };
    const sessionKey = "clinic-case-manager-web-oidc-session";

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(startTime);
    });

    function oidcUser({
      subject = session.userId,
      issuer = "https://synthetic.example.invalid",
      accessToken = session.accessToken!,
      expiresAt = session.expiresAt!
    } = {}) {
      return new User({
        access_token: accessToken,
        token_type: "Bearer",
        expires_at: expiresAt,
        profile: { sub: subject, iss: issuer, aud: "synthetic-web", exp: expiresAt, iat: startTime / 1000 }
      });
    }

    async function installManager(user = oidcUser()) {
      let manager: UserManager | undefined;
      const redirect = vi.spyOn(UserManager.prototype, "signinRedirect").mockImplementation(
        async function (this: UserManager) { manager = this; }
      );
      try {
        await defaultOidcHandlers.signIn();
      } finally {
        redirect.mockRestore();
      }
      if (!manager) throw new Error("Expected the app's OIDC manager");
      await manager.storeUser(user);
      return manager;
    }

    function renderManagedSession(api = makeApi({
      me: vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" })
    })) {
      sessionStorage.setItem(sessionKey, JSON.stringify({ ...session, signedInAt: startTime }));
      return render(<App apiClient={api} authOptions={{ authMode: "oidc" }} />);
    }

    async function emitUserLoaded(manager: UserManager, user: User) {
      await act(async () => {
        await manager.storeUser(user);
        await manager.getUser(true);
      });
    }

    function renderStaffSession(nextSession = session) {
      sessionStorage.setItem(sessionKey, JSON.stringify({ ...nextSession, signedInAt: startTime }));
      const oidcHandlers = {
        signIn: vi.fn(),
        completeSignIn: vi.fn(),
        signOut: vi.fn().mockResolvedValue(undefined)
      };
      const api = makeApi({
        me: vi.fn().mockResolvedValue({ id: nextSession.userId, role: nextSession.role, authMode: "oidc" })
      });
      render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      return oidcHandlers;
    }

    function expectLocked() {
      expect(screen.getByText("Session locked")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Sign in( again)?$/ })).toBeInTheDocument();
      expect(screen.getByText("Session expired. Sign in again.")).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Primary" })).not.toBeInTheDocument();
      expect(sessionStorage.getItem(sessionKey)).toBeNull();
    }

    it("clears a populated edit at expiry and restores it only after same-account verification and Resume", async () => {
      const sentinel = "SYNTHETIC draft sentinel F8912";
      const editPath = "/cases/" + cases[0].record.id + "/edit";
      const identity = { issuer: "https://synthetic.example.invalid", subject: session.userId };
      const me = vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" });
      const oidcHandlers = {
        signIn: vi.fn(),
        signOut: vi.fn(),
        completeSignIn: vi.fn(),
        reauthenticate: vi.fn().mockResolvedValue({
          userId: session.userId,
          identity,
          accessToken: "synthetic-popup-token",
          expiresAt: startTime / 1000 + 120
        })
      };
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi({ me })} initialSession={{ ...session, oidcIdentity: identity }}
        authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      const delivery = screen.getByLabelText("Delivery mode");
      fireEvent.change(delivery, { target: { value: sentinel } });
      await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
      expect(delivery).toHaveValue(sentinel);

      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expectLocked();
      expect(oidcHandlers.signOut).not.toHaveBeenCalled();
      expect(document.body.textContent).not.toContain(sentinel);
      for (const element of document.querySelectorAll("*")) {
        for (const attribute of element.attributes) expect(attribute.value).not.toContain(sentinel);
      }
      for (const field of document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")) {
        expect(field.value).not.toContain(sentinel);
      }
      expect(document.title).not.toContain(sentinel);
      expect(document.querySelector("img[src]")).toBeNull();

      function navigateAsBrowser() {
        window.history.replaceState({}, "", "/cases");
        window.dispatchEvent(new PopStateEvent("popstate"));
      }

      act(navigateAsBrowser);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in again" })); });
      expect(me).toHaveBeenCalledOnce();
      expect(window.location.pathname).toBe("/cases");
      expect(screen.queryByDisplayValue(sentinel)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Resume your unsaved edit" }));
      await flushReact();
      expect(window.location.pathname).toBe(editPath);
      expect(screen.getByLabelText("Delivery mode")).toHaveValue(sentinel);

      act(navigateAsBrowser);
      expect(screen.getByRole("button", { name: "Resume your unsaved edit" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
      await flushReact();
      expect(window.location.pathname).toBe("/cases");
      expect(screen.queryByDisplayValue(sentinel)).not.toBeInTheDocument();
    });

    it("keeps refresh and replay stable when a resumed edit returns to its original values", async () => {
      vi.stubGlobal("indexedDB", makeFakeIndexedDB());
      const requestLock = vi.fn(async (_name: string, process: () => Promise<void>) => process());
      vi.stubGlobal("navigator", Object.create(navigator, { onLine: { value: false }, locks: { value: { request: requestLock } } }));
      const identity = { issuer: "https://synthetic.example.invalid", subject: session.userId };
      const oidcHandlers = {
        signIn: vi.fn(),
        signOut: vi.fn(),
        completeSignIn: vi.fn(),
        reauthenticate: vi.fn().mockResolvedValue({
          userId: session.userId,
          identity,
          accessToken: "synthetic-popup-token",
          expiresAt: startTime / 1000 + 120
        })
      };
      const api = makeApi({
        me: vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" })
      });
      window.history.replaceState({}, "", "/cases/" + cases[0].record.id + "/edit");
      render(<App apiClient={api} initialSession={{ ...session, oidcIdentity: identity }}
        authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      fireEvent.change(screen.getByLabelText("Delivery mode"), { target: { value: "Synthetic courier" } });
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
      await flushReact();
      fireEvent.click(screen.getByRole("button", { name: "Resume your unsaved edit" }));
      await flushReact();
      const delivery = screen.getByLabelText("Delivery mode");
      expect(delivery).toHaveValue("Synthetic courier");
      expect(api.listCases).toHaveBeenCalled();
      expect(requestLock).toHaveBeenCalled();
      vi.mocked(api.listCases).mockClear();
      requestLock.mockClear();

      fireEvent.change(delivery, { target: { value: cases[0].record.deliveryMode } });
      await flushReact();

      expect(api.listCases).not.toHaveBeenCalled();
      expect(requestLock).not.toHaveBeenCalled();
    });

    it("does not offer a save that committed during a lock as an unsaved edit", async () => {
      const sentinel = "SYNTHETIC committed sentinel F8913";
      const editPath = "/cases/" + cases[0].record.id + "/edit";
      const identity = { issuer: "https://synthetic.example.invalid", subject: session.userId };
      const me = vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" });
      let finishSave!: () => void;
      const updateCase = vi.fn((_id: string, payload: CDLCaseSyncEnvelope) => new Promise<CDLCaseSyncEnvelope>((resolve) => {
        finishSave = () => resolve({ ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } });
      }));
      const oidcHandlers = {
        signIn: vi.fn(),
        signOut: vi.fn(),
        completeSignIn: vi.fn(),
        reauthenticate: vi.fn().mockResolvedValue({
          userId: session.userId,
          identity,
          accessToken: "synthetic-popup-token",
          expiresAt: startTime / 1000 + 120
        })
      };
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi({ me, updateCase })} initialSession={{ ...session, oidcIdentity: identity }}
        authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      fireEvent.change(screen.getByLabelText("Delivery mode"), { target: { value: sentinel } });
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
      expect(updateCase).toHaveBeenCalledOnce();

      // The deadline locks the desk while the save is still in flight; the server then commits it.
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expectLocked();
      await act(async () => { finishSave(); });
      await flushReact();

      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in again" })); });
      expect(me).toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Resume your unsaved edit" })).not.toBeInTheDocument();
    });

    it("requires a successful backend check after unavailable, 401, and then deadline expiry", async () => {
      const identity = { issuer: "https://synthetic.example.invalid", subject: session.userId };
      const me = vi.fn()
        .mockRejectedValueOnce(new ApiError(503, { error: "identity_provider_unavailable" }))
        .mockRejectedValueOnce(new ApiError(401, { error: "authentication_required" }))
        .mockRejectedValueOnce(new ApiError(503, { error: "identity_provider_unavailable" }))
        .mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" });
      const oidcHandlers = {
        signIn: vi.fn(),
        signOut: vi.fn(),
        completeSignIn: vi.fn(),
        reauthenticate: vi.fn().mockResolvedValue({
          userId: session.userId,
          identity,
          accessToken: "synthetic-popup-token",
          expiresAt: startTime / 1000 + 120
        })
      };
      const api = makeApi({ me });
      sessionStorage.setItem(sessionKey, JSON.stringify({ ...session, oidcIdentity: identity, signedInAt: startTime }));
      render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      fireEvent.click(screen.getByRole("button", { name: `I am ${session.userId}` }));
      fireEvent.click(screen.getByRole("button", { name: "New Case" }));
      fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic offline provider" } });
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(screen.getByText("Session locked")).toBeInTheDocument();

      await act(async () => { await vi.advanceTimersByTimeAsync(5001); });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in again" })); });
      expect(me).toHaveBeenCalledTimes(3);
      expect(screen.getByText("Session locked")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Resume draft" })).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("Synthetic offline provider")).not.toBeInTheDocument();
      expect(api.listCases).not.toHaveBeenCalled();

      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in again" })); });
      expect(me.mock.calls.length).toBeGreaterThanOrEqual(4);
      expect(screen.getByText("Finish offline capture")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: `I am ${session.userId}` }));
      fireEvent.click(screen.getByRole("button", { name: "Resume draft" }));
      expect(screen.getByLabelText("Provider")).toHaveValue("Synthetic offline provider");
    });

    it.each(["focus", "visibilitychange"])("locks immediately on %s after sleep", async (event) => {
      renderStaffSession();
      await flushReact();
      expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

      // Move the wall clock beyond expiry without running the pending timeout.
      vi.setSystemTime(startTime + 61_000);
      if (event === "visibilitychange") setDocumentVisibility("visible");
      const target = event === "focus" ? window : document;
      await act(async () => { target.dispatchEvent(new Event(event)); });

      expectLocked();
    });

    it("re-arms a capped timer and locks if the final timer runs late", async () => {
      const maxDelay = 2_147_483_647;
      const expiresAt = startTime / 1000 + 2_147_484;
      const browserWindow: Window = window;
      const fakeSetTimeout = browserWindow.setTimeout;
      const timeouts = vi.fn(fakeSetTimeout);
      browserWindow.setTimeout = timeouts;
      try {
        renderStaffSession({ ...session, expiresAt });
        await flushReact();
        expect(timeouts).toHaveBeenCalledWith(expect.any(Function), maxDelay);
        const [runCappedTimer] = timeouts.mock.calls.filter(([, delay]) => delay === maxDelay).at(-1)!;
        if (typeof runCappedTimer !== "function") throw new Error("Expected an expiry timer callback");

        vi.setSystemTime(startTime + maxDelay);
        act(() => { runCappedTimer(); });
        const remaining = expiresAt * 1000 - Date.now();
        expect(timeouts).toHaveBeenCalledWith(runCappedTimer, remaining);
        expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

        vi.setSystemTime(expiresAt * 1000 + 61_000);
        await act(async () => { await vi.advanceTimersByTimeAsync(remaining); });
        expectLocked();
      } finally {
        browserWindow.setTimeout = fakeSetTimeout;
      }
    });

    it("keeps the same clinic form and draft until the renewed deadline", async () => {
      const silent = vi.spyOn(UserManager.prototype, "signinSilent").mockResolvedValue(null);
      try {
        const manager = await installManager();
        window.history.replaceState({}, "", "/cases/new");
        renderManagedSession();
        await flushReact();
        const navigation = screen.getByRole("navigation", { name: "Primary" });
        const patient = screen.getByLabelText("Patient identifier");
        fireEvent.change(patient, { target: { value: "FICTION, F1234" } });
        await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
        const renewed = oidcUser({ accessToken: "synthetic-renewed-token", expiresAt: startTime / 1000 + 120 });
        await emitUserLoaded(manager, renewed);

        await act(async () => { await vi.advanceTimersByTimeAsync(115_999); });
        expect(screen.getByRole("navigation", { name: "Primary" })).toBe(navigation);
        expect(screen.getByLabelText("Patient identifier")).toBe(patient);
        expect(patient).toHaveValue("FICTION, F1234");
        expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({
          accessToken: renewed.access_token,
          expiresAt: renewed.expires_at
        });

        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expectLocked();
        expect(await manager.getUser()).not.toBeNull();
      } finally {
        silent.mockRestore();
      }
    });

    it("keeps a dirty edit on its original base version through renewal and a late server refresh", async () => {
      const manager = await installManager();
      const original = cases[0];
      const newer: CDLCaseSyncEnvelope = {
        ...original,
        record: { ...original.record, deliveryMode: "Synthetic server update" },
        sync: { ...original.sync, syncVersion: original.sync.syncVersion + 1 }
      };
      let resolveEditLoad!: (item: CDLCaseSyncEnvelope) => void;
      const editLoad = new Promise<CDLCaseSyncEnvelope>((resolve) => { resolveEditLoad = resolve; });
      const getCase = vi.fn().mockResolvedValue(original);
      const updateCase = vi.fn(async (_id: string, payload: CDLCaseSyncEnvelope) => {
        if (payload.sync.baseSyncVersion === newer.sync.syncVersion) return payload;
        throw new ApiError(409, {
          code: "sync_conflict",
          stableId: original.record.id,
          serverSyncVersion: newer.sync.syncVersion,
          clientBaseSyncVersion: payload.sync.baseSyncVersion,
          conflictingFields: ["deliveryMode"],
          serverRecord: newer,
          attemptedRecord: payload,
          resolutionRequired: true
        });
      });
      window.history.replaceState({}, "", `/cases/${original.record.id}`);
      renderManagedSession(makeApi({
        me: vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc" }),
        getCase,
        updateCase
      }));
      await flushReact();

      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Edit" })); });
      const delivery = screen.getByLabelText("Delivery mode");
      getCase.mockClear().mockImplementationOnce(() => editLoad).mockResolvedValue(newer);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh web data" })); });
      expect(getCase).toHaveBeenCalledOnce();
      fireEvent.change(delivery, { target: { value: "Synthetic local draft" } });

      const renewed = oidcUser({ accessToken: "synthetic-renewed-token", expiresAt: startTime / 1000 + 120 });
      await emitUserLoaded(manager, renewed);
      expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({ accessToken: renewed.access_token });
      expect(getCase).toHaveBeenCalledOnce();

      await act(async () => { resolveEditLoad(newer); });
      expect(delivery).toHaveValue("Synthetic local draft");
      expect(screen.getByText(`Base version ${original.sync.syncVersion}`)).toBeInTheDocument();
      expect(screen.getByText("Finish or discard your changes before refreshing this form.")).toBeInTheDocument();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });

      expect(updateCase).toHaveBeenCalledOnce();
      expect(updateCase.mock.calls[0][1].sync.baseSyncVersion).toBe(original.sync.syncVersion);
      expect(screen.getByText("Sync conflict")).toBeInTheDocument();
    });

    it.each(["detail", "archived-detail", "sync-review"] as const)(
      "keeps expanded history and its cursor on %s through same-account renewal",
      async (surface) => {
        const manager = await installManager();
        const original = cases[0];
        const isArchive = surface === "archived-detail";
        const isReview = surface === "sync-review";
        const role = isArchive ? "admin" : session.role;
        const path = isReview ? "/sync-review" : `${isArchive ? "/cases/archived" : "/cases"}/${original.record.id}`;
        const getCase = vi.fn().mockResolvedValue(original);
        const getArchivedCase = vi.fn().mockResolvedValue({
          ...original, sync: { ...original.sync, deletedAt: "2026-05-25T12:00:00.000Z" }
        });
        const listPendingReviews = vi.fn().mockResolvedValue([]);
        const event: AuditEvent = {
          id: "synthetic-first-event",
          actorId: "synthetic-audit-actor",
          role: "operator",
          action: "update",
          recordId: original.record.id,
          sourceClient: "web",
          timestamp: "2026-05-25T12:00:00.000Z",
          changedFields: ["operation:upsert", "reason:stale_base", "status"]
        };
        const page = (cursor?: string): AuditPage => {
          if (cursor === "oldest-page") return { data: [], nextCursor: null };
          if (cursor === "older-page") {
            return {
              data: [{ ...event, id: "synthetic-older-event", timestamp: "2026-05-24T12:00:00.000Z" }],
              nextCursor: "oldest-page"
            };
          }
          return { data: [event], nextCursor: "older-page" };
        };
        const auditForCase = vi.fn(async (_id: string, paging?: { cursor?: string }) => page(paging?.cursor));
        const listSyncConflictAudit = vi.fn(async (cursor?: string) => page(cursor));
        window.history.replaceState({}, "", path);
        renderManagedSession(makeApi({
          me: vi.fn().mockResolvedValue({ id: session.userId, role, authMode: "oidc" }),
          getCase,
          getArchivedCase,
          listPendingReviews,
          auditForCase,
          listSyncConflictAudit
        }));
        await flushReact();
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Show older" })); });

        const expandedCount = isReview ? "2 recorded conflicts" : "2 shown, more available";
        const count = screen.getByText(expandedCount);
        const pending = isReview ? screen.getByRole("region", { name: "Live pending on iPhone" }) : null;
        const reads = [getCase, getArchivedCase, listPendingReviews, auditForCase, listSyncConflictAudit];
        const beforeRenewal = reads.map((read) => read.mock.calls.length);
        const renewed = oidcUser({ accessToken: "synthetic-renewed-token", expiresAt: startTime / 1000 + 120 });
        await emitUserLoaded(manager, renewed);

        expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({ accessToken: renewed.access_token });
        expect(reads.map((read) => read.mock.calls.length)).toEqual(beforeRenewal);
        expect(screen.getByText(expandedCount)).toBe(count);
        if (pending) expect(screen.getByRole("region", { name: "Live pending on iPhone" })).toBe(pending);
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Show older" })); });
        if (isReview) {
          expect(listSyncConflictAudit).toHaveBeenLastCalledWith("oldest-page");
        } else {
          expect(auditForCase).toHaveBeenLastCalledWith(original.record.id, { cursor: "oldest-page" });
          expect(screen.getByText("2 events")).toBeInTheDocument();
        }
        expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
      }
    );

    it("keeps the archive list and its cursor through same-admin OIDC renewal", async () => {
      const manager = await installManager();
      const row = {
        ...cases[0], sync: { ...cases[0].sync, deletedAt: "2026-05-25T12:00:00.000Z" }
      };
      const listArchivedCases = vi.fn()
        .mockResolvedValueOnce({ data: [row], nextCursor: "older-archive-page" })
        .mockResolvedValueOnce({ data: [], nextCursor: null });
      window.history.replaceState({}, "", "/cases/archived");
      renderManagedSession(makeApi({
        me: vi.fn().mockResolvedValue({ id: session.userId, role: "admin", authMode: "oidc" }),
        listArchivedCases
      }));
      await flushReact();
      const rowButton = screen.getByRole("button", { name: row.record.patientIdentifier });
      const renewed = oidcUser({ accessToken: "synthetic-renewed-token", expiresAt: startTime / 1000 + 120 });
      await emitUserLoaded(manager, renewed);

      expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({ accessToken: renewed.access_token });
      expect(listArchivedCases).toHaveBeenCalledOnce();
      expect(screen.getByRole("button", { name: row.record.patientIdentifier })).toBe(rowButton);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Show older" })); });
      expect(listArchivedCases.mock.calls).toEqual([[undefined], ["older-archive-page"]]);
    });

    it("keeps the chosen case ownership filter through same-account OIDC renewal", async () => {
      const manager = await installManager();
      const linkedDoctor = { doctorContactId: "00000000-0000-0000-0001-000000000401", name: "Dr Synthetic Alpha, DMD" };
      const listCases = vi.fn().mockResolvedValue(cases);
      const me = vi.fn().mockResolvedValue({ id: session.userId, role: session.role, authMode: "oidc", linkedDoctor });
      window.history.replaceState({}, "", "/cases");
      renderManagedSession(makeApi({ me, listCases }));
      await flushReact();
      const filter = screen.getByRole("combobox", { name: "Case ownership" });
      expect(filter).toHaveValue("my");
      fireEvent.change(filter, { target: { value: "all" } });
      listCases.mockClear();
      await emitUserLoaded(manager, oidcUser({ accessToken: "synthetic-renewed-token", expiresAt: startTime / 1000 + 120 }));

      expect(me).toHaveBeenCalledTimes(2);
      expect(listCases).not.toHaveBeenCalled();
      expect(filter).toHaveValue("all");
      expect(screen.getByText(cases[1].record.patientIdentifier)).toBeInTheDocument();
      expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).not.toHaveProperty("linkedDoctor");
    });

    it("keeps CaseProof Packet 1 on Capture after a verified same-account OIDC renewal", async () => {
      // Resolve the lazy workbench module before rendering with fake timers.
      await import("../pages/caseproof/CaseProofSyntheticVisionDemo");
      const testerSession = {
        ...caseProofTesterSession,
        accessToken: session.accessToken!,
        expiresAt: session.expiresAt!
      };
      const manager = await installManager(oidcUser({ subject: testerSession.userId }));
      const visionPath = "/v1/internal/caseproof/synthetic-vision";
      const readinessPath = `${visionPath}/readiness`;
      const fixturesPath = `${visionPath}/fixtures`;
      const renewedToken = "synthetic-renewed-tester-token";
      const renewedExpiry = startTime / 1000 + 120;
      const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
        const path = new URL(url, window.location.origin).pathname;
        if (path === "/v1/me" && new Headers(init.headers).get("Authorization") === `Bearer ${renewedToken}`) {
          return Response.json({
            id: testerSession.userId,
            role: testerSession.role,
            authMode: testerSession.authMode,
            email: testerSession.email
          });
        }
        if (path === readinessPath) {
          return Response.json({
            schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
            status: "ready",
            syntheticOnly: true,
            providerCallMade: false
          });
        }
        if (path === fixturesPath) {
          return Response.json({
            schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
            fixtures: ["01", "02", "03", "04"].map((suffix, packetIndex) => ({
              fixtureId: `synthetic-evidence-case-${suffix}-v2`,
              packetLabel: `Packet ${packetIndex + 1}`,
              assetVersion: `synthetic-evidence-assets-${suffix}-v2`,
              evidenceAssets: ["01", "02", "03", "04", "05"].map((source) => ({
                sourceId: `source-${source}`,
                sourceLabel: `Source image ${source}`,
                evidenceId: `evidence:source-${source}`,
                mediaType: "image/png"
              }))
            }))
          });
        }
        if (path.startsWith(`${fixturesPath}/synthetic-evidence-case-01-v2/assets/`)) {
          const png = atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr1sAAAAASUVORK5CYII=");
          const bytes = Uint8Array.from(png, (byte) => byte.charCodeAt(0));
          return new Response(bytes, { headers: { "Content-Type": "image/png" } });
        }
        return new Response(null, { status: 404 });
      });
      const fixtureRequests = () => fetchMock.mock.calls
        .map(([url]) => new URL(url, window.location.origin).pathname)
        .filter((path) => path === readinessPath || path === fixturesPath);
      vi.stubGlobal("fetch", fetchMock);

      render(
        <App
          initialSession={testerSession}
          authOptions={{ authMode: "oidc" }}
          caseProofSyntheticVisionDemoEnabled
        />
      );
      await flushReact();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start Packet 1" })); });
      expect(screen.getByText("1. Capture")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Packet 1" })).toBeInTheDocument();
      expect(fixtureRequests()).toEqual([readinessPath, fixturesPath]);

      await emitUserLoaded(manager, oidcUser({
        subject: testerSession.userId,
        accessToken: renewedToken,
        expiresAt: renewedExpiry
      }));
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });

      expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({
        accessToken: renewedToken,
        expiresAt: renewedExpiry
      });
      expect(screen.queryByRole("button", { name: "Start Packet 1" })).not.toBeInTheDocument();
      expect(screen.getByText("1. Capture")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Packet 1" })).toBeInTheDocument();
      expect(fixtureRequests()).toEqual([readinessPath, fixturesPath]);
    });

    it("keeps the verified desk and retries when renewal verification fails transiently", async () => {
      const longSession: Session = { ...session, expiresAt: startTime / 1000 + 60 };
      const manager = await installManager(oidcUser({ expiresAt: longSession.expiresAt! }));
      const renewedToken = "synthetic-renewed-token";
      const actor = { id: session.userId, role: session.role, authMode: "oidc" };
      let renewedAttempts = 0;
      const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
        const path = new URL(url, window.location.origin).pathname;
        const token = new Headers(init.headers).get("Authorization");
        if (path === "/v1/me" && token === `Bearer ${renewedToken}`) {
          renewedAttempts += 1;
          if (renewedAttempts === 1) throw new TypeError("Failed to fetch");
          return Response.json(actor);
        }
        if (path === "/v1/me") return Response.json(actor);
        if (path === "/health") return Response.json({ status: "ok", service: "synthetic-backend" });
        if (path === "/v1/sync/iphone-dashboard") return Response.json({ snapshot: null });
        return Response.json({ data: [] });
      });
      vi.stubGlobal("fetch", fetchMock);
      window.history.replaceState({}, "", "/cases/new");
      render(<App initialSession={longSession} authOptions={{ authMode: "oidc" }} />);
      await flushReact();
      const patient = screen.getByLabelText("Patient identifier");
      fireEvent.change(patient, { target: { value: "FICTION, F1234" } });

      const renewedExpiry = startTime / 1000 + 120;
      await emitUserLoaded(manager, oidcUser({ accessToken: renewedToken, expiresAt: renewedExpiry }));
      await flushReact();
      expect(renewedAttempts).toBe(1);
      // A transient failure is not a rejection: the open form and session stay.
      expect(screen.getByLabelText("Patient identifier")).toBe(patient);
      expect(patient).toHaveValue("FICTION, F1234");

      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(renewedAttempts).toBe(2);
      expect(screen.getByLabelText("Patient identifier")).toBe(patient);
      expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({
        accessToken: renewedToken,
        expiresAt: renewedExpiry
      });
    });

    it("sends only verified renewable credentials and blocks refresh past the active deadline", async () => {
      const manager = await installManager();
      const renewedToken = "synthetic-renewed-token";
      const pendingToken = "synthetic-pending-token";
      const actor = { id: session.userId, role: session.role, authMode: "oidc" };
      let finishVerification!: (response: Response) => void;
      const pendingVerification = new Promise<Response>((resolve) => { finishVerification = resolve; });
      const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
        const path = new URL(url, window.location.origin).pathname;
        const token = new Headers(init.headers).get("Authorization");
        if (path === "/v1/me") {
          return token === `Bearer ${pendingToken}` ? pendingVerification : Response.json(actor);
        }
        if (path === "/health") return Response.json({ status: "ok", service: "synthetic-backend" });
        if (path === "/v1/sync/iphone-dashboard") return Response.json({ snapshot: null });
        return Response.json({ data: [] });
      });
      const requests = () => fetchMock.mock.calls.map(([url, init]) => [
        new URL(url, window.location.origin).pathname,
        new Headers(init.headers).get("Authorization")
      ] as const);
      const refreshPaths = ["/v1/cdl-cases", "/v1/sync/iphone-dashboard", "/v1/sync/doctor-contacts"];
      vi.stubGlobal("fetch", fetchMock);

      render(<App initialSession={session} authOptions={{ authMode: "oidc" }} />);
      await flushReact();

      const renewedExpiry = startTime / 1000 + 120;
      await emitUserLoaded(manager, oidcUser({ accessToken: renewedToken, expiresAt: renewedExpiry }));
      expect(requests()).toContainEqual(["/v1/me", `Bearer ${renewedToken}`]);
      fetchMock.mockClear();
      vi.setSystemTime(session.expiresAt! * 1000 + 1);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh web data" })); });
      expect(requests().filter(([path]) => refreshPaths.includes(path))).toEqual(
        refreshPaths.map((path) => [path, `Bearer ${renewedToken}`])
      );

      fetchMock.mockClear();
      await emitUserLoaded(manager, oidcUser({ accessToken: pendingToken, expiresAt: renewedExpiry + 120 }));
      expect(requests()).toEqual([["/v1/me", `Bearer ${pendingToken}`]]);

      // The wall clock has passed the active token's deadline while its timer is still pending.
      fetchMock.mockClear();
      vi.setSystemTime(renewedExpiry * 1000 + 1);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh web data" })); });
      expect(requests()).toEqual([]);
      expectLocked();

      await act(async () => { finishVerification(Response.json(actor)); });
      expectLocked();
      expect(await manager.getUser()).not.toBeNull();
    });

    async function startClinicWrite(
      path: string,
      method: "POST" | "PUT",
      listedCases: CDLCaseSyncEnvelope[] = [],
      { activeSession = session, rejectedOptionalPath, verificationStatus = 200 }: {
        activeSession?: Session;
        rejectedOptionalPath?: string;
        verificationStatus?: number;
      } = {}
    ) {
      const manager = await installManager(oidcUser({ expiresAt: activeSession.expiresAt }));
      const renewedToken = "synthetic-renewed-token";
      const actor = { id: session.userId, role: session.role, authMode: "oidc" };
      let finishWrite!: (response: Response) => void;
      const pendingWrite = new Promise<Response>((resolve) => { finishWrite = resolve; });
      const requests: { path: string; method: string; auth: string | null }[] = [];
      let firstWrite: CDLCaseSyncEnvelope | undefined;
      const isCaseWrite = (pathname: string, requestMethod: string) =>
        requestMethod === method && (pathname === "/v1/cdl-cases" || pathname.startsWith("/v1/cdl-cases/"));
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        const pathname = new URL(url, window.location.origin).pathname;
        requests.push({
          path: pathname,
          method: init.method ?? "GET",
          auth: new Headers(init.headers).get("Authorization")
        });
        if (isCaseWrite(pathname, init.method ?? "GET")) {
          const payload = JSON.parse(init.body as string) as CDLCaseSyncEnvelope;
          if (firstWrite) return Response.json(payload);
          firstWrite = payload;
          return pendingWrite;
        }
        if (pathname === "/v1/me") return Response.json(actor, { status: verificationStatus });
        if (pathname === rejectedOptionalPath) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        if (pathname === "/health") return Response.json({ status: "ok", service: "synthetic-backend" });
        if (pathname === "/v1/sync/iphone-dashboard") return Response.json({ snapshot: null });
        if (pathname === "/v1/cdl-cases") return Response.json({ data: listedCases });
        if (firstWrite && pathname === "/v1/cdl-cases/" + firstWrite.record.id) return Response.json(firstWrite);
        const item = listedCases.find(({ record }) => pathname === "/v1/cdl-cases/" + record.id);
        if (item) return Response.json(item);
        return Response.json({ data: [] });
      }));

      window.history.replaceState({}, "", path);
      render(<App initialSession={activeSession} authOptions={{ authMode: "oidc" }} />);
      await flushReact();

      return {
        requests,
        writes: () => requests.filter((request) => isCaseWrite(request.path, request.method)),
        renewedAuth: `Bearer ${renewedToken}`,
        async renew() {
          requests.length = 0;
          await emitUserLoaded(manager, oidcUser({ accessToken: renewedToken, expiresAt: startTime / 1000 + 120 }));
          expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({
            accessToken: renewedToken,
            backendVerified: true
          });
        },
        async finish(response?: Response) {
          if (!firstWrite) throw new Error("Expected a pending clinic write");
          await act(async () => { finishWrite(response ?? Response.json(firstWrite)); });
          return firstWrite.record.id;
        }
      };
    }

    it.each([
      [401, "authentication_required"],
      [503, "identity_provider_unavailable"],
      [503, "writes_paused"]
    ])("handles HTTP %i %s from a clinic write", async (status, error) => {
      const silent = vi.spyOn(UserManager.prototype, "signinSilent").mockResolvedValue(null);
      const startRenewal = vi.spyOn(UserManager.prototype, "startSilentRenew");
      const clinic = await startClinicWrite("/cases/new", "POST", [], {
        activeSession: { ...session, expiresAt: startTime / 1000 + 120 }
      });
      try {
        expect(startRenewal).toHaveBeenCalledOnce();
        fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic Provider" } });
        fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
        fireEvent.change(screen.getByLabelText("Case type"), { target: { value: "Crown" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await clinic.finish(Response.json({ error }, { status }));
        if (status === 503) {
          expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTION, F1234");
          expect(screen.queryByText("Session locked")).not.toBeInTheDocument();
          const banner = screen.queryByText("Saving is paused by the clinic admin.");
          if (error === "writes_paused") {
            expect(banner).toBeInTheDocument();
            expect(screen.getByText(/paper downtime slip.*Keep this page open/)).toBeInTheDocument();
          } else {
            expect(banner).not.toBeInTheDocument();
          }
          return;
        }
        expect(screen.getByText("Session locked")).toBeInTheDocument();
        expect(screen.queryByDisplayValue("FICTION, F1234")).not.toBeInTheDocument();
        expect(document.querySelector("img[src]")).toBeNull();
        expect(clinic.requests).toContainEqual({ path: "/version.json", method: "GET", auth: null });
        clinic.requests.length = 0;
        await act(async () => {
          window.dispatchEvent(new Event("online"));
          window.dispatchEvent(new Event("focus"));
          document.dispatchEvent(new Event("visibilitychange"));
          await vi.advanceTimersByTimeAsync(301_000);
        });
        expect(clinic.requests).toEqual([]);
        expect(silent).not.toHaveBeenCalled();

        const refreshed = oidcUser({
          accessToken: "synthetic-popup-token",
          expiresAt: Date.now() / 1000 + 120
        });
        const popup = vi.spyOn(UserManager.prototype, "signinPopup").mockImplementation(async function (this: UserManager) {
          await this.storeUser(refreshed);
          return refreshed;
        });
        try {
          await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in again" })); });
          expect(screen.getByRole("button", { name: "Resume your unsaved edit" })).toBeInTheDocument();
          expect(startRenewal).toHaveBeenCalledTimes(2);
          await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
          expect(silent).toHaveBeenCalledOnce();
        } finally {
          popup.mockRestore();
        }
      } finally {
        silent.mockRestore();
        startRenewal.mockRestore();
      }
    });

    it("uses no external image in the locked token sign-in screen", async () => {
      const api = makeApi({ listCases: vi.fn().mockRejectedValue(new ApiError(401, null)) });
      render(<App apiClient={api} initialSession={operatorSession} authOptions={{ authMode: "token", devAuthEnabled: true }} />);
      await flushReact();
      expect(screen.getByText("Your session is no longer authorized. Sign in again.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Enter dashboard" })).toBeInTheDocument();
      expect(document.querySelector("img[src]")).toBeNull();
    });

    it.each([200, 401])("confirms a telemetry 401 with /v1/me returning %i", async (verificationStatus) => {
      const id = cases[0].record.id;
      const clinic = await startClinicWrite("/cases/" + id, "PUT", [cases[0]], {
        rejectedOptionalPath: "/v1/improvement/events/batch",
        verificationStatus
      });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Receive \+ close/i })); });
      await clinic.finish();
      expect(clinic.writes()).toHaveLength(1);
      expect(clinic.requests).toContainEqual({
        path: "/v1/improvement/events/batch", method: "POST", auth: `Bearer ${session.accessToken}`
      });
      expect(clinic.requests).toContainEqual({
        path: "/v1/me", method: "GET", auth: `Bearer ${session.accessToken}`
      });

      if (verificationStatus === 401) {
        expect(screen.getByText("Session locked")).toBeInTheDocument();
      } else {
        expect(screen.queryByText("Session locked")).not.toBeInTheDocument();
        expect(document.querySelector(".page-header .status-cluster .status-pill")).toHaveTextContent("Completed");
        expect(screen.queryByRole("button", { name: /Receive \+ close/i })).not.toBeInTheDocument();
      }
    });

    it("confirms a CaseProof readiness probe 401 without locking the desk", async () => {
      const path = "/v1/internal/caseproof/runtime-posture";
      const clinic = await startClinicWrite("/cases", "PUT", cases, { rejectedOptionalPath: path });
      expect(clinic.requests).toContainEqual({ path, method: "GET", auth: `Bearer ${session.accessToken}` });
      expect(clinic.requests).toContainEqual({
        path: "/v1/me", method: "GET", auth: `Bearer ${session.accessToken}`
      });
      expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    });

    async function startWalkoverBatch() {
      const secondId = cases[1].record.id;
      const clinic = await startClinicWrite("/cases", "PUT", [
        queuedWalkoverCase,
        {
          ...queuedWalkoverCase,
          record: { ...queuedWalkoverCase.record, id: secondId, doctorCaseId: "SYN-WO-202" },
          sync: { ...queuedWalkoverCase.sync, stableId: secondId }
        }
      ]);
      fireEvent.click(screen.getByRole("button", { name: "Walkover queue (2)" }));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mark 2 sent to CDL" })); });
      return { clinic, secondId };
    }

    it.each([-1, 1])("finishes a walkover batch released %i ms from the old deadline with renewed credentials", async (offset) => {
      const { clinic, secondId } = await startWalkoverBatch();
      expect(clinic.writes()).toEqual([{
        path: "/v1/cdl-cases/" + queuedWalkoverCase.record.id,
        method: "PUT",
        auth: `Bearer ${session.accessToken}`
      }]);

      await clinic.renew();
      vi.setSystemTime(session.expiresAt! * 1000 + offset);
      await clinic.finish();

      expect.soft(clinic.writes()).toEqual([{
        path: "/v1/cdl-cases/" + secondId,
        method: "PUT",
        auth: clinic.renewedAuth
      }]);
      expect(screen.queryByText("2 sent")).toBeInTheDocument();
    });

    it("refreshes with renewed credentials after a case create finishes past the old deadline", async () => {
      const clinic = await startClinicWrite("/cases/new", "POST");
      fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic Provider" } });
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
      fireEvent.change(screen.getByLabelText("Case type"), { target: { value: "Crown" } });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
      expect(clinic.writes()).toEqual([{
        path: "/v1/cdl-cases",
        method: "POST",
        auth: `Bearer ${session.accessToken}`
      }]);

      await clinic.renew();
      clinic.requests.length = 0;
      vi.setSystemTime(session.expiresAt! * 1000 + 1);
      const id = await clinic.finish();

      expect.soft(clinic.requests).toContainEqual({ path: "/v1/cdl-cases", method: "GET", auth: clinic.renewedAuth });
      expect.soft(screen.queryByText(/Backend unavailable/)).not.toBeInTheDocument();
      expect(window.location.pathname).toBe("/cases/" + id);
    });

    it("keeps the clinic client stable on renewal and stops a pending batch at sign-out", async () => {
      const { clinic } = await startWalkoverBatch();
      expect(clinic.writes()).toHaveLength(1);

      await clinic.renew();
      expect.soft(clinic.requests).toEqual([{ path: "/v1/me", method: "GET", auth: clinic.renewedAuth }]);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign out" })); });
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
      clinic.requests.length = 0;
      await clinic.finish();

      expect(clinic.requests).toEqual([]);
    });

    it.each([
      ["subject", { subject: "synthetic-other-account" }],
      ["issuer", { issuer: "https://different.example.invalid" }]
    ])("locks immediately when renewal changes the OIDC %s", async (_claim, changes) => {
      const manager = await installManager();
      renderManagedSession();
      await flushReact();
      expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

      await emitUserLoaded(manager, oidcUser({
        ...changes,
        accessToken: "synthetic-other-account-token",
        expiresAt: startTime / 1000 + 120
      }));

      expectLocked();
      expect(await manager.getUser()).not.toBeNull();
    });

    it("locks if the backend verifies the renewed token for a different clinic account", async () => {
      const manager = await installManager();
      const me = vi.fn()
        .mockResolvedValueOnce({ id: session.userId, role: session.role, authMode: "oidc" })
        .mockResolvedValueOnce({ id: "synthetic-other-clinic-user", role: "operator", authMode: "oidc" });
      renderManagedSession(makeApi({ me }));
      await flushReact();
      expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

      await emitUserLoaded(manager, oidcUser({
        accessToken: "synthetic-other-clinic-token",
        expiresAt: startTime / 1000 + 120
      }));

      expect(me).toHaveBeenCalledTimes(2);
      expectLocked();
      expect(await manager.getUser()).not.toBeNull();
    });

    it.each(["silent renew error", "user unloaded", "access token expired"])(
      "locks immediately on the manager's %s event",
      async (event) => {
        const manager = await installManager();
        renderManagedSession();
        await flushReact();
        expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

        await act(async () => {
          if (event === "silent renew error") {
            await manager.events._raiseSilentRenewError(new Error("Synthetic renewal failure"));
          } else if (event === "user unloaded") {
            await manager.removeUser();
          } else {
            await manager.events.load(oidcUser({ expiresAt: startTime / 1000 }), false);
            await vi.advanceTimersByTimeAsync(1000);
          }
        });

        expectLocked();
      }
    );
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
        { name: "CaseProof reference" },
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    const reference = await within(mainSurface).findByRole("region", { name: "CaseProof reference" });
    expect(within(reference).getAllByRole("article")).toHaveLength(6);
    expect(within(reference).getByRole("heading", { name: "What CaseProof does" })).toBeInTheDocument();
    expect(within(mainSurface).queryByRole("region", { name: "CaseProof module sections" })).not.toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["viewer", viewerSession],
    ["operator", operatorSession]
  ] as const)(
    "replaces an unauthorized clinic %s Trial deep link with Reference",
    async (_label, session) => {
      const getWorkspace = vi.fn().mockResolvedValue({ available: true, workspace: null });
      const api = makeApi({
        listCaseProofAccountScopes: vi.fn().mockResolvedValue([
          {
            accountId: "clinic-account",
            accountKind: "doctor_office",
            userId: session.userId,
            membershipRole: session.role
          }
        ]),
        getCaseProofSyntheticTrialWorkspace: getWorkspace
      });
      window.history.replaceState({}, "", "/caseproof/trial");

      render(<App apiClient={api} initialSession={session} />);

      const mainSurface = screen.getByRole("main");
      expect(
        await within(mainSurface).findByRole("heading", { name: "CaseProof reference" })
      ).toBeInTheDocument();
      await waitFor(() => expect(window.location.pathname).toBe("/caseproof/reference"));
      expect(getWorkspace).toHaveBeenCalledTimes(1);
      expect(within(mainSurface).queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
      expect(within(mainSurface).queryByText(/workspace/iu)).not.toBeInTheDocument();
    }
  );

  it("keeps an owner Trial deep link while Retry refreshes account authorization", async () => {
    let retrying = false;
    let resolveOwnerScopes!: (value: CaseProofAccountScope[]) => void;
    const ownerScopesRequest = new Promise<CaseProofAccountScope[]>((resolve) => {
      resolveOwnerScopes = resolve;
    });
    const listCaseProofAccountScopes = vi.fn(() =>
      retrying ? ownerScopesRequest : Promise.reject(new Error("scope lookup unavailable"))
    );
    const getCaseProofRuntimePosture = vi.fn(() =>
      retrying
        ? Promise.resolve(productionClosedCaseProofRuntimePosture)
        : Promise.reject(new Error("posture lookup unavailable"))
    );
    const api = makeApi({
      listCaseProofAccountScopes,
      getCaseProofRuntimePosture,
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
        available: true,
        workspace: null
      })
    });
    window.history.replaceState({}, "", "/caseproof/trial");

    render(<App apiClient={api} initialSession={operatorSession} />);

    expect(
      await screen.findByRole("heading", { name: "CaseProof is temporarily unavailable" })
    ).toBeInTheDocument();
    retrying = true;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(getCaseProofRuntimePosture.mock.calls.length).toBeGreaterThan(1));
    expect(window.location.pathname).toBe("/caseproof/trial");

    await act(async () => {
      resolveOwnerScopes([
        {
          accountId: "clinic-account",
          accountKind: "doctor_office",
          userId: operatorSession.userId,
          membershipRole: "owner"
        }
      ]);
      await ownerScopesRequest;
    });

    expect(
      await screen.findByRole("heading", {
        name: "CaseProof is not turned on in this workspace yet"
      })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/caseproof/trial");
  });

  it("requests packet readiness only when the runtime gate is enabled", async () => {
    const readiness: CaseProofPacketReadiness = {
      contractVersion: 1,
      caseId: cases[0].record.id,
      templateKey: "single_crown",
      templateLabel: "Single Crown",
      status: "complete",
      ready: true,
      counts: { required: 1, present: 1, missing: 0, unverified: 0, recommendedMissing: 0 },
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
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

    const readiness = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(within(readiness).getAllByText(status).length).toBeGreaterThan(0));
    expect(
      within(readiness).getAllByText(
        `${prefix} Sending closed; uploads closed; AI closed; production closed. Workspace reset closed.`
      ).length
    ).toBeGreaterThan(0);
    expect(api.getCaseProofRuntimePosture).toHaveBeenCalled();
  });

  it("shows verified synthetic staging in Settings without leaking payload fields", async () => {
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
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    const settingsReadiness = await screen.findByRole("region", { name: "CaseProof readiness" });
    await waitFor(() => expect(within(settingsReadiness).getAllByText("Synthetic staging").length).toBeGreaterThan(0));
    await waitFor(() => expect(within(settingsReadiness).getAllByText(expectedDetail).length).toBeGreaterThan(0));
    expect(api.getCaseProofRuntimePosture).toHaveBeenCalled();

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

  it("mounts an isolated synthetic workbench for a verified CaseProof tester", async () => {
    window.history.replaceState({}, "", "/patients");
    const listCases = vi.fn().mockResolvedValue(cases);
    const health = vi.fn().mockResolvedValue({ ok: true, service: "unexpected" });
    const listPatients = vi.fn().mockResolvedValue([]);
    const listDoctorContacts = vi.fn().mockResolvedValue([]);
    const listCaseProofAccountScopes = vi.fn().mockResolvedValue([]);
    const listFixtures = vi.fn().mockResolvedValue({
      fixtures: ["01", "02", "03", "04"].map((suffix, packetIndex) => ({
        fixtureId: `synthetic-evidence-case-${suffix}-v2`,
        packetLabel: `Packet ${packetIndex + 1}`,
        assetVersion: `synthetic-evidence-assets-${suffix}-v2`,
        assets: Array.from({ length: 5 }, (_, assetIndex) => ({
          assetId: `source-${String(assetIndex + 1).padStart(2, "0")}`,
          sourceLabel: `Source image ${assetIndex + 1}`,
          evidenceId: `evidence:source-${String(assetIndex + 1).padStart(2, "0")}`,
          mediaType: "image/png" as const
        }))
      }))
    });
    const api = makeApi({
      health,
      listCases,
      listPatients,
      listDoctorContacts,
      listCaseProofAccountScopes,
      getCaseProofSyntheticVisionReadiness: vi.fn().mockResolvedValue({ schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1", status: "ready", syntheticOnly: true, providerCallMade: false }),
      listCaseProofSyntheticVisionFixtures: listFixtures,
      reviewCaseProofSyntheticVisionFixture: vi.fn(),
      loadCaseProofSyntheticVisionAsset: vi.fn()
    });

    render(
      <App
        apiClient={api}
        initialSession={caseProofTesterSession}
        authOptions={{ authMode: "oidc", devAuthEnabled: false }}
        caseProofSyntheticVisionDemoEnabled
      />
    );

    expect(await screen.findByRole("button", { name: "Start Packet 1" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/caseproof/internal-test");
    expect(screen.getByText("Synthetic evidence test")).toBeInTheDocument();
    expect(screen.getByText("No clinic, patient, or case records are available in this session.")).toBeInTheDocument();
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByText("Patients")).not.toBeInTheDocument();
    expect(screen.queryByText("CDL Cases")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run facilitated tester session" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Tina keeps control/i)).not.toBeInTheDocument();
    expect(listFixtures).toHaveBeenCalledTimes(1);
    expect(health).not.toHaveBeenCalled();
    expect(listCases).not.toHaveBeenCalled();
    expect(listPatients).not.toHaveBeenCalled();
    expect(listDoctorContacts).not.toHaveBeenCalled();
    expect(listCaseProofAccountScopes).not.toHaveBeenCalled();
  });

  it("wires facilitated scope preparation into the authenticated admin CaseProof trial", async () => {
    window.history.replaceState({}, "", "/caseproof/trial");
    const listFixtures = vi.fn().mockResolvedValue({
      fixtures: ["01", "02", "03", "04"].map((suffix, packetIndex) => ({
        fixtureId: `synthetic-evidence-case-${suffix}-v2`,
        packetLabel: `Packet ${packetIndex + 1}`,
        assetVersion: `synthetic-evidence-assets-${suffix}-v2`,
        assets: Array.from({ length: 5 }, (_, assetIndex) => ({
          assetId: `source-${String(assetIndex + 1).padStart(2, "0")}`,
          sourceLabel: `Source image ${assetIndex + 1}`,
          evidenceId: `evidence:source-${String(assetIndex + 1).padStart(2, "0")}`,
          mediaType: "image/png" as const
        }))
      }))
    });
    const getFacilitatedObservation = vi.fn()
      .mockResolvedValueOnce({ scopeStatus: "missing", receipt: null })
      .mockResolvedValueOnce({ scopeStatus: "ready", receipt: null });
    const prepareFacilitatedObservationScope = vi.fn().mockResolvedValue({
      scopeStatus: "ready",
      created: true,
      syntheticOnly: true,
      production: "closed",
      phi: "excluded"
    });
    const api = makeApi({
      getCaseProofSyntheticVisionReadiness: vi.fn().mockResolvedValue({ schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1", status: "ready", syntheticOnly: true, providerCallMade: false }),
      listCaseProofSyntheticVisionFixtures: listFixtures,
      reviewCaseProofSyntheticVisionFixture: vi.fn(),
      loadCaseProofSyntheticVisionAsset: vi.fn(),
      getCaseProofSyntheticVisionAssetAcceptance: vi.fn().mockResolvedValue(null),
      recordCaseProofSyntheticVisionAssetAcceptance: vi.fn(),
      getCaseProofSyntheticVisionFacilitatedObservation: getFacilitatedObservation,
      prepareCaseProofSyntheticVisionFacilitatedObservationScope: prepareFacilitatedObservationScope,
      recordCaseProofSyntheticVisionFacilitatedObservation: vi.fn(),
      closeCaseProofSyntheticVisionFacilitatedObservation: vi.fn()
    });

    render(
      <App
        apiClient={api}
        initialSession={adminSession}
        caseProofSyntheticVisionDemoEnabled
      />
    );

    await userEvent.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    await userEvent.click(within(handoff).getByRole("button", { name: "Prepare synthetic trial workspace" }));

    await waitFor(() => expect(prepareFacilitatedObservationScope).toHaveBeenCalledOnce());
    await waitFor(() => expect(getFacilitatedObservation).toHaveBeenCalledTimes(2));
    expect(within(handoff).queryByRole("button", { name: "Prepare synthetic trial workspace" })).not.toBeInTheDocument();
  });

  it("fails closed for a tester when the synthetic vision runtime is disabled", async () => {
    const api = makeApi();
    render(
      <App
        apiClient={api}
        initialSession={caseProofTesterSession}
        authOptions={{ authMode: "oidc", devAuthEnabled: false }}
        caseProofSyntheticVisionDemoEnabled={false}
      />
    );

    expect(await screen.findByRole("heading", { name: "CaseProof test unavailable" })).toBeInTheDocument();
    expect(screen.getByText("The fixture-only vision runtime is closed. No clinic data fallback is available.")).toBeInTheDocument();
    expect(api.listCases).not.toHaveBeenCalled();
  });

  it("shows sign-out progress and the provider fallback on the CaseProof-only entry", async () => {
    let rejectSignOut!: (error: Error) => void;
    const pendingSignOut = new Promise<void>((_, reject) => { rejectSignOut = reject; });
    const oidcHandlers = {
      signIn: vi.fn().mockResolvedValue(undefined),
      completeSignIn: vi.fn(),
      signOut: vi.fn().mockReturnValue(pendingSignOut)
    };
    render(
      <App
        apiClient={makeApi({
          getCaseProofSyntheticVisionReadiness: vi.fn().mockResolvedValue({ schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1", status: "ready", syntheticOnly: true, providerCallMade: false }),
          listCaseProofSyntheticVisionFixtures: vi.fn().mockResolvedValue({ fixtures: [] }),
          reviewCaseProofSyntheticVisionFixture: vi.fn(),
          loadCaseProofSyntheticVisionAsset: vi.fn()
        })}
        initialSession={caseProofTesterSession}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
        caseProofSyntheticVisionDemoEnabled
        caseProofSyntheticTesterHostEnabled
      />
    );

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "CaseProof evidence test" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in to the test" })).toBeDisabled();
    await act(async () => rejectSignOut(new Error("Fictional provider failure")));
    expect(screen.getByText("Your identity provider may still have you signed in.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in to the test" })).toBeEnabled();
    expect(screen.queryByText("Clinic Case Manager")).not.toBeInTheDocument();
    expect(oidcHandlers.signOut).toHaveBeenCalledTimes(1);
  });

  it("keeps the isolated tester entry visibly closed before runtime activation", async () => {
    const oidcHandlers = {
      signIn: vi.fn().mockResolvedValue(undefined),
      completeSignIn: vi.fn(),
      signOut: vi.fn().mockResolvedValue(undefined)
    };
    render(
      <App
        apiClient={makeApi()}
        initialSession={null}
        authOptions={{ authMode: "oidc", devAuthEnabled: false, oidcHandlers }}
        caseProofSyntheticVisionDemoEnabled={false}
        caseProofSyntheticTesterHostEnabled
      />
    );

    expect(await screen.findByRole("heading", { name: "CaseProof evidence test" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Evaluator access is closed");
    expect(screen.queryByRole("button", { name: "Sign in to the test" })).not.toBeInTheDocument();
    expect(oidcHandlers.signIn).not.toHaveBeenCalled();
  });

  it("keeps the explicit browser-only CaseProof demo reachable for a production admin", async () => {
    const getCaseProofSyntheticTrialWorkspace = vi.fn();
    const api = makeApi({
      getCaseProofRuntimePosture: vi.fn().mockRejectedValue(new Error("stale runtime contract")),
      getCaseProofSyntheticTrialWorkspace
    });

    render(
      <App
        apiClient={api}
        initialSession={adminSession}
        caseProofBrowserDemoEnabled
      />
    );

    const primaryNavigation = await screen.findByRole("navigation", { name: "Primary" });
    const caseProofButton = await within(primaryNavigation).findByRole("button", { name: "CaseProof" });
    await userEvent.click(caseProofButton);
    await userEvent.click(await screen.findByRole("button", { name: "Trial" }));

    const trialHome = await screen.findByRole(
      "region",
      { name: "CaseProof Trial Home" },
      { timeout: 5_000 }
    );
    expect(
      within(trialHome).getByRole("button", { name: "Start guided onboarding" })
    ).toBeEnabled();
    expect(getCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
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

  it("refreshes CaseProof account scope after workspace create and reset", async () => {
    const workspace = {
      workspaceId: "00000000-0000-4000-8000-00000000de00",
      accountKind: "demo" as const,
      environment: "demo" as const,
      synthetic: true as const,
      membershipRole: "owner" as const
    };
    let workspaceExists = false;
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
      getCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(() =>
        Promise.resolve({
          available: true,
          workspace: workspaceExists ? workspace : null
        })
      ),
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(async () => {
        workspaceExists = true;
        return { created: true, workspace };
      }),
      resetCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(async () => {
        workspaceExists = false;
      }),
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
    // CaseProof opens on its clinic-facing home; the sample trial is a
    // deliberate second step rather than an automatic redirect.
    await userEvent.click(
      within(screen.getByRole("group", { name: "CaseProof view" })).getByRole("button", { name: "Trial" })
    );

    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(api.getCaseProofSyntheticTrialWorkspace).toHaveBeenCalled()
    );
    const workbench = await screen.findByRole(
      "region",
      { name: "CaseProof synthetic trial workbench" },
      { timeout: 15000 }
    );

    await userEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(2));
    expect(workbench.isConnected).toBe(true);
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
    expect(workbench.isConnected).toBe(true);
    expect(within(caseSummaries).getByText("Workspace required")).toBeInTheDocument();
  }, 20000);

  it("keeps an operator Trial mounted until preserved authorization refreshes atomically", async () => {
    const workspace = {
      workspaceId: "00000000-0000-4000-8000-00000000de00",
      accountKind: "demo" as const,
      environment: "demo" as const,
      synthetic: true as const,
      membershipRole: "owner" as const
    };
    let workspaceExists = false;
    let resolveWorkspaceRefresh!: (value: {
      available: true;
      workspace: typeof workspace;
    }) => void;
    const workspaceRefresh = new Promise<{
      available: true;
      workspace: typeof workspace;
    }>((resolve) => {
      resolveWorkspaceRefresh = resolve;
    });
    const listAccountScopes = vi
      .fn<() => Promise<CaseProofAccountScope[] | null>>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          accountId: "acct-synthetic-workspace",
          accountKind: "demo",
          userId: operatorSession.userId,
          membershipRole: "operator"
        }
      ]);
    const getWorkspace = vi.fn().mockImplementation(() => {
      if (!workspaceExists) {
        return Promise.resolve({ available: true, workspace: null });
      }
      return workspaceRefresh;
    });
    const api = makeApi({
      listCaseProofAccountScopes: listAccountScopes,
      getCaseProofSyntheticTrialWorkspace: getWorkspace,
      createCaseProofSyntheticTrialWorkspace: vi.fn().mockImplementation(async () => {
        workspaceExists = true;
        return { created: true, workspace };
      })
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", {
        name: "CaseProof"
      })
    );
    await userEvent.click(
      within(screen.getByRole("group", { name: "CaseProof view" })).getByRole("button", { name: "Trial" })
    );
    const workbench = await screen.findByRole(
      "region",
      { name: "CaseProof synthetic trial workbench" },
      { timeout: 15000 }
    );

    await userEvent.click(
      within(screen.getByRole("region", { name: "CaseProof Trial Home" })).getByRole("button", {
        name: "Create synthetic workspace"
      })
    );
    await waitFor(() => expect(listAccountScopes).toHaveBeenCalledTimes(2));
    expect(workbench.isConnected).toBe(true);
    expect(window.location.pathname).toBe("/caseproof/trial");

    await act(async () => {
      resolveWorkspaceRefresh({ available: true, workspace });
      await workspaceRefresh;
    });

    expect(workbench.isConnected).toBe(true);
    expect(within(workbench).getByRole("button", { name: "Reset workspace" })).toBeInTheDocument();
  }, 20000);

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

    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByRole("heading", { name: "Dashboard" });
    const primaryNavigation = screen.getByRole("navigation", { name: "Primary" });
    const openTrialView = async () =>
      userEvent.click(
        within(screen.getByRole("group", { name: "CaseProof view" })).getByRole("button", { name: "Trial" })
      );
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "CaseProof" }));
    await openTrialView();
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(1));
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "Settings" }));
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(2));
    await userEvent.click(within(primaryNavigation).getByRole("button", { name: "CaseProof" }));
    await openTrialView();
    await waitFor(() => expect(getCaseProofSyntheticTrialLabRoute).toHaveBeenCalledTimes(3));

    await act(async () => {
      routeResolvers[2]!(syntheticTrialLabRoute);
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(api.getCaseProofSyntheticTrialWorkspace).toHaveBeenCalled()
    );
    const workbench = await screen.findByRole(
      "region",
      { name: "CaseProof synthetic trial workbench" },
      { timeout: 5000 }
    );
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
  }, 10000);

  it("opens CaseProof as a six-card clinic reference without mounting Trial", async () => {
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
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(scopes),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    await userEvent.click(within(primaryNav).getByRole("button", { name: "CaseProof" }));

    const mainSurface = screen.getByRole("main");
    expect(await within(mainSurface).findByRole("heading", { name: "CaseProof reference" })).toBeInTheDocument();
    expect(
      within(mainSurface).queryByRole("region", { name: "CaseProof synthetic trial workbench" })
    ).not.toBeInTheDocument();
    expect(within(mainSurface).queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
    expect(within(mainSurface).queryByText(/workspace/iu)).not.toBeInTheDocument();
    expect(
      within(mainSurface).queryByRole("region", { name: "CaseProof module sections" })
    ).not.toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1));

    const reference = await within(mainSurface).findByRole("region", { name: "CaseProof reference" });
    expect(within(reference).getAllByRole("article")).toHaveLength(6);
    for (const heading of [
      "What CaseProof does",
      "What makes a packet complete",
      "Route types",
      "Is CaseProof on here?",
      "FAQ",
      "Support"
    ]) {
      expect(within(reference).getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(
      within(mainSurface).queryByRole("region", { name: "CaseProof synthetic trial workbench" })
    ).not.toBeInTheDocument();
    expect(
      within(mainSurface).queryByRole("region", { name: "CaseProof module sections" })
    ).not.toBeInTheDocument();
    for (const deniedText of [
      "SYNTHETIC, S1234",
      "SYN-CASE-DO-NOT-RENDER",
      "raw-row-do-not-render",
      "phi-do-not-render",
      "SYNTHETIC, S5678",
      "attachment-do-not-render",
      "ocr-do-not-render",
      "ai-do-not-render"
    ]) {
      expect(screen.queryByText(deniedText), deniedText).not.toBeInTheDocument();
    }
  });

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

  it("updates the web overdue estimate when unchanged polling crosses the clinic day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-04T04:59:50.000Z"));
    const caseAtCdl: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: { ...cases[0].record, sentToCdlAt: "2026-05-18T15:30:00.000Z" }
    };
    const listCases = vi.fn().mockImplementation(async () => [structuredClone(caseAtCdl)]);
    const api = makeApi({ listCases, getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await flushReact();

    const overdue = within(screen.getByRole("button", { name: "Open overdue queue" }));
    expect(overdue.getByText("0")).toBeInTheDocument();
    const initialPollCount = listCases.mock.calls.length;

    await act(async () => { await vi.advanceTimersByTimeAsync(webConfig.cdlLiveRefreshIntervalMs); });

    expect(listCases.mock.calls.length).toBeGreaterThan(initialPollCount);
    expect(overdue.getByText("1")).toBeInTheDocument();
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

  it("uses the current Chicago day for the dashboard and case-list due-today queues", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T05:30:00Z"));
    try {
      const queue = [
        ["SYN-DUE-BARE", "2026-12-03"],
        ["SYN-DUE-NOON", "2026-12-03T18:00:00Z"],
        ["SYN-DUE-NEXT", "2026-12-04"]
      ].map(([doctorCaseId, requestedReturnDate], index) => {
        const id = `00000000-0000-0000-0000-00000000040${index}`;
        return {
          ...cases[0],
          record: { ...cases[0].record, id, doctorCaseId, requestedReturnDate },
          sync: { ...cases[0].sync, stableId: id }
        };
      });
      render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue(queue) })} initialSession={operatorSession} />);

      const dueToday = await screen.findByRole("button", { name: "Open due today queue" });
      await waitFor(() => expect(within(dueToday).getByText("2")).toBeInTheDocument());
      fireEvent.click(dueToday);

      const results = within(await screen.findByRole("region", { name: "Case results" }));
      expect(results.getByText(/SYN-DUE-BARE/)).toBeInTheDocument();
      expect(results.getByText(/SYN-DUE-NOON/)).toBeInTheDocument();
      expect(results.queryByText(/SYN-DUE-NEXT/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("groups late receipts and completions on the Chicago spring transition day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-09T04:45:00Z"));
    try {
      const receipts = [
        ["SYN-TRANSITION-DAY", "2026-03-09T04:30:00Z"],
        ["SYN-NEXT-DAY", "2026-03-09T05:00:00Z"]
      ].map(([doctorCaseId, receivedFromCdlAt], index) => {
        const id = `00000000-0000-0000-0000-00000000041${index}`;
        return {
          ...cases[1],
          record: { ...cases[1].record, id, doctorCaseId, receivedFromCdlAt, completedAt: receivedFromCdlAt },
          sync: { ...cases[1].sync, stableId: id }
        };
      });
      render(<App apiClient={makeApi({ listCases: vi.fn().mockResolvedValue(receipts) })} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      fireEvent.click(screen.getByRole("button", { name: "Reports" }));

      expect(await screen.findByLabelText("Report date")).toHaveValue("2026-03-08");
      const preview = await screen.findByLabelText<HTMLTextAreaElement>("Report preview");
      await waitFor(() => expect(preview.value).toContain("SYN-TRANSITION-DAY"));
      expect(preview.value).toContain("- Received from CDL today: 1");
      expect(preview.value).toContain("- Completed today: 1");
      expect(preview.value).not.toContain("SYN-NEXT-DAY");
    } finally {
      vi.useRealTimers();
    }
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
    const listSyncConflictAudit = vi.fn().mockResolvedValue({ data: [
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
    ] });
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
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });

  const newestAudit: AuditEvent = {
    id: "synthetic-audit-newest",
    actorId: "synthetic-operator",
    role: "operator",
    action: "update",
    recordId: cases[0].record.id,
    sourceClient: "web",
    timestamp: "2026-06-10T09:00:00.000Z",
    changedFields: ["operation:upsert", "reason:stale_base", "status"]
  };
  const olderAudit: AuditEvent = {
    ...newestAudit,
    id: "synthetic-audit-older",
    timestamp: "2026-06-09T09:00:00.000Z",
    changedFields: ["operation:archive", "reason:backend_deleted", "deletedAt"]
  };

  async function openAuditSurface(kind: "case" | "conflicts", overrides: Partial<ApiClient>) {
    render(<App apiClient={makeApi(overrides)} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: kind === "case" ? /CDL Cases/i : /Sync Review/i }));
    if (kind === "case") {
      await userEvent.click(screen.getByRole("button", { name: "All" }));
      await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    }
  }

  it.each(["case", "conflicts"] as const)("appends older %s audit rows and stops at the end", async (kind) => {
    const first = { data: [newestAudit], nextCursor: "older-page" };
    // A legacy response can omit nextCursor and repeat an already loaded event.
    const second = { data: kind === "case" ? [olderAudit] : [newestAudit, olderAudit] };
    const auditForCase = vi.fn((_id: string, paging?: { cursor?: string }) => Promise.resolve(paging?.cursor ? second : first));
    const listSyncConflictAudit = vi.fn((cursor?: string) => Promise.resolve(cursor ? second : first));
    await openAuditSurface(kind, { auditForCase, listSyncConflictAudit });
    if (kind === "case") expect(await screen.findByText("1 shown, more available")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText(kind === "case" ? "2 events" : "2 recorded conflicts")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
    if (kind === "case") {
      expect(auditForCase).toHaveBeenCalledWith(cases[0].record.id, {});
      expect(auditForCase).toHaveBeenLastCalledWith(cases[0].record.id, { cursor: "older-page" });
    } else {
      expect(listSyncConflictAudit).toHaveBeenLastCalledWith("older-page");
      const rows = within(screen.getByRole("list", { name: "Recorded sync conflicts" })).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("Operation: upsert");
      expect(rows[1]).toHaveTextContent("Operation: archive");
    }
  });

  it("restarts case history without query parameters when the first page is rejected", async () => {
    const auditForCase = vi.fn((_id: string, paging?: { cursor?: string }) => paging
      ? Promise.reject(new ApiError(400, { error: "validation_failed" }))
      : Promise.resolve({ data: [newestAudit, olderAudit] }));
    await openAuditSurface("case", { auditForCase });
    expect(await screen.findByText("2 events")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
    expect(auditForCase.mock.calls).toEqual([[cases[0].record.id, {}], [cases[0].record.id]]);
  });

  it("refreshes new case activity while retaining expanded history and its cursor", async () => {
    let newestRows = [newestAudit];
    const auditForCase = vi.fn((_id: string, paging?: { cursor?: string }) => {
      if (paging?.cursor === "older-page") return Promise.resolve({ data: [olderAudit], nextCursor: "oldest-page" });
      if (paging?.cursor === "oldest-page") return Promise.resolve({ data: [], nextCursor: null });
      return Promise.resolve({ data: newestRows, nextCursor: "older-page" });
    });
    await openAuditSurface("case", { auditForCase });
    await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText("2 shown, more available")).toBeInTheDocument();

    newestRows = [{ ...newestAudit, id: "synthetic-audit-new", timestamp: "2026-06-11T09:00:00.000Z" }, newestAudit];
    await userEvent.click(screen.getByRole("button", { name: "Refresh web data" }));
    expect(await screen.findByText("3 shown, more available")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(auditForCase).toHaveBeenLastCalledWith(cases[0].record.id, { cursor: "oldest-page" });
  });

  it("restarts the conflict list without the rejected cursor and replaces the old rows", async () => {
    const listSyncConflictAudit = vi.fn()
      .mockResolvedValueOnce({ data: [newestAudit], nextCursor: "older-page" })
      .mockRejectedValueOnce(new ApiError(400, { error: "validation_failed" }))
      .mockResolvedValueOnce({ data: [olderAudit] });
    await openAuditSurface("conflicts", { listSyncConflictAudit });
    await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Operation: archive")).toBeInTheDocument();
    expect(screen.queryByText("Operation: upsert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
    expect(listSyncConflictAudit.mock.calls).toEqual([[undefined], ["older-page"], []]);
  });

  it.each(["case", "conflicts"] as const)("keeps loaded %s audit rows and safe support details after an older page fails", async (kind) => {
    const requestId = "abcdef12-3456-4789-abcd-ef1234567890";
    const patientText = "FICTIONAL PATIENT TEST S0999";
    const error = new ApiError(500, { error: patientText, issues: [patientText], failureCode: patientText }, requestId);
    const first = { data: [newestAudit], nextCursor: "older-page" };
    const older = vi.fn().mockRejectedValueOnce(error).mockResolvedValue({ data: [olderAudit], nextCursor: null });
    const auditForCase = vi.fn((_id: string, paging?: { cursor?: string }) => paging?.cursor ? older() : Promise.resolve(first));
    const listSyncConflictAudit = vi.fn((cursor?: string) => cursor ? older() : Promise.resolve(first));
    await openAuditSurface(kind, { auditForCase, listSyncConflictAudit });
    await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText(kind === "case" ? "Could not load older activity." : "Could not load older sync conflicts.")).toBeInTheDocument();
    expect(screen.getByText("Support reference: abcdef12")).toBeInTheDocument();
    expect(screen.getByText(kind === "case" ? "1 shown, more available" : "1 recorded conflict")).toBeInTheDocument();
    expect(screen.queryByText(patientText, { exact: false })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(await screen.findByText(kind === "case" ? "2 events" : "2 recorded conflicts")).toBeInTheDocument();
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

  describe("clinic dates in the case edit PUT", () => {
    const dates = {
      caseDate: "2026-12-04T01:30:42.123Z",
      shipDate: "2026-12-04T05:30Z",
      estimatedArrivalAtCdl: "2026-12-05T23:59:59.000Z",
      requestedReturnDate: "2026-12-10",
      nextWalkoverDate: "2026-12-11T14:00:00.750Z",
      sentToCdlAt: "2026-12-04T01:30:42.123Z",
      receivedFromCdlAt: "2026-12-08T10:00:57.099Z",
      completedAt: "2026-12-08T11:15:00Z",
      cdlLastStatusRequestSentAt: "2026-12-07T10:00:00.111Z",
      cdlPromisedReturnDate: "2026-12-08T18:00:18.987Z",
      cdlFollowUpAfterDate: "2026-12-07T16:00:00Z",
      cdlFollowUpRecordedAt: null
    };

    async function openEdit(overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}) {
      const existing = withCaseUpdate(cases[0], { ...dates, ...overrides });
      const path = "/v1/cdl-cases/" + existing.record.id;
      const putBodies: CDLCaseSyncEnvelope[] = [];
      vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
        if (new URL(input).pathname !== path || init.method !== "PUT") {
          throw new Error("Unexpected request in synthetic case date test");
        }
        const body = JSON.parse(String(init.body)) as CDLCaseSyncEnvelope;
        putBodies.push(body);
        return Response.json({ ...body, sync: { ...body.sync, syncVersion: existing.sync.syncVersion + 1 } });
      }));
      const client = createApiClient({
        baseUrl: "http://localhost:8788", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token"
      });
      window.history.replaceState({}, "", "/cases/" + existing.record.id + "/edit");
      render(<App apiClient={makeApi({
        listCases: vi.fn().mockResolvedValue([existing]),
        getCase: vi.fn().mockResolvedValue(existing),
        updateCase: client.updateCase
      })} initialSession={operatorSession} />);
      await screen.findByRole("heading", { name: "Edit CDL Case" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());

      return {
        putBodies,
        async save() {
          fireEvent.click(screen.getByRole("button", { name: "Save" }));
          await waitFor(() => expect(putBodies).toHaveLength(1));
          return putBodies[0].record;
        }
      };
    }

    function changeDate(label: string, value: string) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      expect(screen.getByLabelText(label)).toHaveValue(value);
    }

    it("keeps every date byte-identical in a shade-only edit, including a legacy bare due date", async () => {
      const edit = await openEdit();
      expect(screen.getByLabelText("Requested return")).toHaveValue("2026-12-10");
      expect(screen.getByLabelText("Sent to CDL")).toHaveValue("2026-12-03T19:30");
      fireEvent.change(screen.getByLabelText("Shade"), { target: { value: "B2" } });
      expect(await edit.save()).toMatchObject({ ...dates, shade: "B2" });
    });

    it("restores both date classes and preserves the second occurrence of a fall-overlap instant", async () => {
      const original = {
        cdlPromisedReturnDate: "2026-11-01T07:30:42.123Z",
        cdlFollowUpRecordedAt: "2026-10-30T18:00:00.125Z"
      };
      const edit = await openEdit(original);
      expect(screen.getByLabelText("CDL promised return")).toHaveValue("2026-11-01T01:30");
      changeDate("CDL promised return", "2026-11-01T01:45");
      changeDate("CDL promised return", "2026-11-01T01:30");
      changeDate("Ship date", "2026-12-05");
      changeDate("Ship date", "2026-12-03");
      changeDate("Requested return", "2026-12-12");
      changeDate("Requested return", "2026-12-10");
      expect(await edit.save()).toMatchObject({ ...dates, ...original });
    });

    it("shows the clinic day near midnight and sends noon of the chosen clinic day", async () => {
      const edit = await openEdit();
      expect(screen.getByLabelText("Ship date")).toHaveValue("2026-12-03");
      changeDate("Ship date", "2026-12-05");
      expect(await edit.save()).toMatchObject({ ...dates, shipDate: "2026-12-05T18:00:00.000Z" });
    });

    it.each([
      ["spring", "2026-03-08", "2026-03-08T17:00:00.000Z", "2026-03-08T07:30:00.000Z"],
      ["fall", "2026-11-01", "2026-11-01T18:00:00.000Z", "2026-11-01T06:30:00.000Z"]
    ])("uses the correct clinic offsets across the %s DST transition", async (_season, day, noon, instant) => {
      const edit = await openEdit();
      changeDate("Requested return", day);
      changeDate("Sent to CDL", `${day}T01:30`);
      expect(await edit.save()).toMatchObject({ ...dates, requestedReturnDate: noon, sentToCdlAt: instant });
    });

    it("blocks saving a time in the spring gap until corrected", async () => {
      const edit = await openEdit();
      changeDate("Sent to CDL", "2026-03-08T02:30");
      expect(screen.getByText(/This time does not occur in Chicago/)).toBeInTheDocument();
      const saveButton = screen.getByRole("button", { name: "Save" });
      expect(saveButton).toBeDisabled();
      fireEvent.click(saveButton);
      expect(edit.putBodies).toHaveLength(0);

      changeDate("Sent to CDL", "2026-03-08T03:30");
      expect(await edit.save()).toMatchObject({ ...dates, sentToCdlAt: "2026-03-08T08:30:00.000Z" });
    });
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
    await user.type(screen.getByLabelText("Ship date"), "2026-05-23");
    await user.clear(screen.getByLabelText("Estimated arrival at CDL"));
    await user.type(screen.getByLabelText("Estimated arrival at CDL"), "2026-05-24");
    await user.clear(screen.getByLabelText("Next walkover"));
    await user.type(screen.getByLabelText("Next walkover"), "2026-05-25");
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
    expect(payload.record.shipDate).toBe("2026-05-23T17:00:00.000Z");
    expect(payload.record.estimatedArrivalAtCdl).toBe("2026-05-24T17:00:00.000Z");
    expect(payload.record.nextWalkoverDate).toBe("2026-05-25T17:00:00.000Z");
    expect(payload.record.cdlLastStatusRequestSentAt).toBe("2026-05-26T14:00:00.000Z");
    expect(payload.record.cdlFollowUpResponseSummary).toBe("CDL says remake is in progress.");
    expect(payload.record.cdlPromisedReturnDate).toBe("2026-05-30T20:00:00.000Z");
    expect(payload.record.cdlFollowUpAfterDate).toBe("2026-06-01T13:00:00.000Z");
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

  it("keeps a dirty edit guarded through a same-path popstate such as the skip link", async () => {
    const user = userEvent.setup();
    const updatedCase = withCaseUpdate(cases[0], { providerName: "Synthetic Provider Server" });
    const getCase = vi.fn().mockResolvedValueOnce(cases[0]).mockResolvedValue(updatedCase);
    const api = makeApi({
      listCases: vi.fn().mockResolvedValueOnce(cases).mockResolvedValue([updatedCase, cases[1]]),
      getCase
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
    const getCaseCalls = getCase.mock.calls.length;

    // A fragment navigation keeps the same path and fires popstate.
    await act(async () => {
      window.history.pushState({}, "", window.location.pathname + window.location.search + "#main-content");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(getCase.mock.calls.length).toBe(getCaseCalls);

    await user.click(screen.getByRole("button", { name: /Refresh web data/i }));
    expect((await screen.findAllByText("New web updates available")).length).toBeGreaterThan(0);
    expect(screen.getByText("Finish or discard your changes before refreshing this form.")).toBeInTheDocument();
    expect(providerInput).toHaveValue("Synthetic Provider Draft");
    expect(api.updateCase).not.toHaveBeenCalled();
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

  /** Receive harness whose case list and detail reflect the committed PUT. */
  function makeReceiveApi(overrides: Partial<ApiClient> = {}) {
    let current = cases;
    const updateCase = vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => {
      const saved = { ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } };
      current = current.map((item) => (item.record.id === saved.record.id ? saved : item));
      return Promise.resolve(saved);
    });
    return makeApi({
      listCases: vi.fn().mockImplementation(() => Promise.resolve(current)),
      getCase: vi.fn().mockImplementation((id: string) => Promise.resolve(current.find((item) => item.record.id === id) ?? current[0])),
      updateCase,
      ...overrides
    });
  }

  async function openAtCdlCaseDetail() {
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    await screen.findByText("Sync / Activity");
  }

  const receiveButtonName = { completed: /Receive \+ close/i, rework: /Receive \+ rework/i } as const;
  const receiveStatusLabel = { completed: "Completed", rework: "Rework" } as const;

  /** The detail header's status pill (the timeline always has a "Completed" step label). */
  function detailStatusPill() {
    const pill = document.querySelector(".page-header .status-cluster .status-pill");
    if (!pill) throw new Error("detail status pill not rendered");
    return pill;
  }

  it.each([
    ["completed", "pending"],
    ["completed", "rejected late"],
    ["completed", "rejected"],
    ["rework", "pending"],
    ["rework", "rejected late"],
    ["rework", "rejected"]
  ] as const)("receives and displays %s status while tracking is %s", async (status, tracking) => {
    const pending: Array<{ batch: ImprovementEventBatchV1; resolve: (receipt: ImprovementBatchReceipt) => void; reject: (error: Error) => void }> = [];
    const postImprovementEvents = vi.fn().mockImplementation((batch: ImprovementEventBatchV1) => {
      if (tracking === "rejected") return Promise.reject(new Error("synthetic tracking failure"));
      return new Promise<ImprovementBatchReceipt>((resolve, reject) => { pending.push({ batch, resolve, reject }); });
    });
    const acknowledge = vi.spyOn(SessionImprovementOutbox.prototype, "acknowledge");
    try {
      const api = makeReceiveApi({ postImprovementEvents });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await openAtCdlCaseDetail();
      expect(detailStatusPill()).not.toHaveTextContent(receiveStatusLabel[status]);

      await userEvent.click(screen.getByRole("button", { name: receiveButtonName[status] }));

      const expectReceived = () => {
        expect(screen.queryByRole("button", { name: receiveButtonName[status] })).not.toBeInTheDocument();
        expect(detailStatusPill()).toHaveTextContent(receiveStatusLabel[status]);
        expect(screen.queryByText(/Receive failed/i)).not.toBeInTheDocument();
        expect(api.updateCase).toHaveBeenCalledTimes(1);
      };
      await waitFor(expectReceived);
      expect((api.updateCase as ReturnType<typeof vi.fn>).mock.calls[0][1].record.status).toBe(status);
      // Tracking was attempted with a bounded request and did not decide the outcome.
      expect(postImprovementEvents).toHaveBeenCalled();
      expect(postImprovementEvents.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
      expect(acknowledge).not.toHaveBeenCalled();

      // Tracking that settles after Receive has published leaves the result unchanged.
      await act(async () => {
        for (const call of pending) {
          if (tracking === "pending") {
            call.resolve({ schemaVersion: "ccm.improvementEventBatch.v1", accepted: call.batch.events.length, duplicates: 0, expiredPruned: 0 });
          } else {
            call.reject(new Error("synthetic late tracking failure"));
          }
        }
      });
      expectReceived();
      if (tracking === "pending") {
        expect(pending.length).toBeGreaterThan(0);
        for (const call of pending) expect(acknowledge).toHaveBeenCalledWith(call.batch.events.map((event) => event.eventId));
      } else {
        // Unacknowledged events stay in the session outbox for a later retry.
        expect(acknowledge).not.toHaveBeenCalled();
      }
    } finally {
      acknowledge.mockRestore();
    }
  });

  it("aborts a tracking POST that is still pending after its deadline", async () => {
    const postImprovementEvents = vi.fn().mockImplementation(() => new Promise(() => {}));
    render(<App apiClient={makeReceiveApi({ postImprovementEvents })} initialSession={operatorSession} />);
    await openAtCdlCaseDetail();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: receiveButtonName.completed }));
    await waitFor(() => expect(postImprovementEvents).toHaveBeenCalled());
    const signal = postImprovementEvents.mock.calls[0][1]?.signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(signal.aborted).toBe(true);
  });

  it.each(["tracking POST", "run id"] as const)("a synchronous tracking exception still permits Receive (%s)", async (source) => {
    const postImprovementEvents = vi.fn().mockImplementation(() => {
      throw new Error("synthetic synchronous tracking failure");
    });
    if (source === "run id") {
      vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => {
        throw new Error("synthetic run id failure");
      });
    }
    try {
      const api = makeReceiveApi({ postImprovementEvents });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await openAtCdlCaseDetail();

      await userEvent.click(screen.getByRole("button", { name: receiveButtonName.completed }));

      await waitFor(() => expect(api.updateCase).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByRole("button", { name: receiveButtonName.completed })).not.toBeInTheDocument());
      expect(detailStatusPill()).toHaveTextContent("Completed");
      expect(screen.queryByText(/Receive failed/i)).not.toBeInTheDocument();
      if (source === "tracking POST") expect(postImprovementEvents).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("tracking failure preserves the PUT conflict outcome", async () => {
    const postImprovementEvents = vi.fn().mockImplementation(() => {
      throw new Error("synthetic synchronous tracking failure");
    });
    const updateCase = vi.fn().mockRejectedValue(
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
    );
    render(<App apiClient={makeReceiveApi({ postImprovementEvents, updateCase })} initialSession={operatorSession} />);
    await openAtCdlCaseDetail();

    await userEvent.click(screen.getByRole("button", { name: receiveButtonName.rework }));

    expect(await screen.findByText("Sync conflict")).toBeInTheDocument();
    expect(screen.getByText(/Server version 2/)).toBeInTheDocument();
    expect(screen.queryByText(/Receive failed/i)).not.toBeInTheDocument();
    expect(updateCase).toHaveBeenCalledTimes(1);
    expect(postImprovementEvents).toHaveBeenCalled();
  });

  it.each(["succeeds", "conflicts"] as const)("a Receive that %s after another account signs in leaves that account on its dashboard", async (outcome) => {
    const secondOperatorId = "synthetic-operator-b";
    const api = makeReceiveApi({ me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }) });
    let settleUpdate!: () => void;
    vi.mocked(api.updateCase).mockImplementationOnce((_id: string, payload: CDLCaseSyncEnvelope) => new Promise<CDLCaseSyncEnvelope>((resolve, reject) => {
      const saved = { ...payload, sync: { ...payload.sync, syncVersion: payload.sync.syncVersion + 1 } };
      settleUpdate = () => {
        if (outcome === "succeeds") resolve(saved);
        else reject(new ApiError(409, { code: "sync_conflict", stableId: payload.record.id, serverSyncVersion: 2, clientBaseSyncVersion: 1, conflictingFields: ["status"], serverRecord: saved, attemptedRecord: payload, resolutionRequired: true }));
      };
    }));
    render(<App apiClient={api} initialSession={operatorSession} />);
    await openAtCdlCaseDetail();
    await userEvent.click(screen.getByRole("button", { name: receiveButtonName.completed }));
    await waitFor(() => expect(api.updateCase).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const user = await screen.findByLabelText("User");
    await userEvent.clear(user);
    await userEvent.type(user, secondOperatorId);
    await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    await userEvent.click(within(await screen.findByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));
    await screen.findByText("CDL Dashboard");
    const pathOnDashboard = window.location.pathname;
    vi.mocked(api.auditForCase).mockClear();
    vi.mocked(api.getCase).mockClear();

    await act(async () => { settleUpdate(); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });

    expect(window.location.pathname).toBe(pathOnDashboard);
    expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Sync / Activity")).not.toBeInTheDocument();
    expect(screen.queryByText("Sync conflict")).not.toBeInTheDocument();
    expect(screen.queryByText(/Receive failed/i)).not.toBeInTheDocument();
    expect(api.auditForCase).not.toHaveBeenCalled();
    expect(api.getCase).not.toHaveBeenCalled();
  });

  /** Signs the current account out, signs `userId` in and opens the Dashboard. */
  async function signInAnotherAccountOnDashboard(userId: string) {
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const user = await screen.findByLabelText("User");
    await userEvent.clear(user);
    await userEvent.type(user, userId);
    await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    await userEvent.click(within(await screen.findByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));
    await screen.findByText("CDL Dashboard");
  }

  async function flushLateWork(release: () => void) {
    await act(async () => { release(); });
    for (let step = 0; step < 4; step += 1) {
      await act(async () => { await Promise.resolve(); });
    }
  }

  it.each(["succeeds", "fails"] as const)("an Archive that %s after another account signs in leaves that account on its dashboard", async (outcome) => {
    const secondOperatorId = "synthetic-operator-b";
    let settleDelete!: () => void;
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }),
      deleteCase: vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((resolve, reject) => {
        settleDelete = () => (outcome === "succeeds" ? resolve(cases[0]) : reject(new ApiError(403, null)));
      }))
    });
    render(<App apiClient={api} initialSession={adminSession} />);
    await openAtCdlCaseDetail();
    await userEvent.click(screen.getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(api.deleteCase).toHaveBeenCalledTimes(1));

    await signInAnotherAccountOnDashboard(secondOperatorId);
    const pathOnDashboard = window.location.pathname;
    vi.mocked(api.listCases).mockClear();

    await flushLateWork(settleDelete);

    expect(window.location.pathname).toBe(pathOnDashboard);
    expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
    expect(screen.queryByText(/Archive failed/i)).not.toBeInTheDocument();
    expect(api.listCases).not.toHaveBeenCalled();
  });

  it("a doctor transfer stops sending and refreshes nothing once another account signs in", async () => {
    const secondOperatorId = "synthetic-operator-b";
    let settleFirstUpdate!: () => void;
    const updateCase = vi
      .fn()
      .mockImplementationOnce((_id: string, payload: CDLCaseSyncEnvelope) => new Promise<CDLCaseSyncEnvelope>((resolve) => {
        settleFirstUpdate = () => resolve(payload);
      }))
      .mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve(payload));
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }),
      listCases: vi.fn().mockResolvedValue(doctorCaseTransferCases()),
      listDoctorContacts: vi.fn().mockResolvedValue(doctorCaseTransferContacts()),
      updateCase
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /Doctors/i }));
    await screen.findByRole("heading", { name: "Doctors" });
    await userEvent.click(screen.getByRole("button", { name: "Transfer active cases" }));
    await userEvent.type(screen.getByLabelText("New doctor for all active cases"), "Dr Rodriguez");
    await userEvent.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));
    await waitFor(() => expect(updateCase).toHaveBeenCalledTimes(1));

    await signInAnotherAccountOnDashboard(secondOperatorId);
    vi.mocked(api.listCases).mockClear();

    await flushLateWork(settleFirstUpdate);

    expect(updateCase).toHaveBeenCalledTimes(1);
    expect(api.listCases).not.toHaveBeenCalled();
    expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
  });

  it("an iPhone import that commits after another account signs in runs no refresh for it", async () => {
    const secondOperatorId = "synthetic-operator-b";
    const api = makeApi({ me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }) });
    const committed = await api.commitIphoneBackup({} as never, "synthetic-preview-token");
    let settleCommit!: () => void;
    vi.mocked(api.commitIphoneBackup).mockClear();
    vi.mocked(api.commitIphoneBackup).mockImplementationOnce(() => new Promise((resolve) => {
      settleCommit = () => resolve(committed);
    }));
    const user = userEvent.setup();
    render(<App apiClient={api} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(screen.getByRole("button", { name: /Import Backup/i }));
    const file = new File(
      [JSON.stringify({ schemaVersion: 5, exportedAt: "2026-05-28T12:00:00Z", cdlCases: [{ patientId: "SYNTHETIC, S9999" }] })],
      "metadata.json",
      { type: "application/json" }
    );
    await user.upload(screen.getByLabelText(/iPhone metadata JSON file/i), file);
    const previewButton = screen.getByRole("button", { name: /Preview import/i });
    await waitFor(() => expect(previewButton).toBeEnabled());
    await user.click(previewButton);
    await screen.findByText("Dry-run summary");
    await user.click(screen.getByRole("button", { name: /Import cases/i }));
    await waitFor(() => expect(api.commitIphoneBackup).toHaveBeenCalledTimes(1));

    await signInAnotherAccountOnDashboard(secondOperatorId);
    vi.mocked(api.listCases).mockClear();
    vi.mocked(api.health).mockClear();

    await flushLateWork(settleCommit);

    expect(api.listCases).not.toHaveBeenCalled();
    expect(api.health).not.toHaveBeenCalled();
    expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();
  });

  describe("archived cases", () => {
    const archivedCaseId = "00000000-0000-0000-0000-000000000181";
    const archivedCase: CDLCaseSyncEnvelope = {
      ...cases[0],
      record: {
        ...cases[0].record,
        id: archivedCaseId,
        patientIdentifier: "SYNTHETIC, ARCHIVED A",
        doctorCaseId: "SYN-CASE-181"
      },
      sync: {
        ...cases[0].sync,
        stableId: archivedCaseId,
        syncVersion: 5,
        updatedAt: "2026-05-27T10:00:00.000Z",
        deletedAt: "2026-05-27T10:00:00.000Z",
        updateSource: "iphone",
        sourceDeviceId: "iphone-synthetic-1"
      }
    };
    const restoredCase: CDLCaseSyncEnvelope = {
      ...archivedCase,
      sync: { ...archivedCase.sync, syncVersion: 6, deletedAt: null, updateSource: "web", updatedAt: "2026-05-28T10:00:00.000Z" }
    };
    const phoneArchiveEvent = {
      id: "00000000-0000-0000-0000-000000000981",
      actorId: "synthetic-operator",
      role: "operator" as const,
      action: "iphone_sync_archive" as const,
      recordId: archivedCaseId,
      sourceClient: "iphone-sync",
      timestamp: "2026-05-27T10:00:00.000Z",
      changedFields: ["deletedAt", "baseSyncVersion:4", "syncVersion:5", "clientId:iphone-synthetic-1"]
    };
    const restoreEvent = {
      id: "00000000-0000-0000-0000-000000000982",
      actorId: "synthetic-admin",
      role: "admin" as const,
      action: "soft_restore" as const,
      recordId: archivedCaseId,
      sourceClient: "web",
      timestamp: "2026-05-28T10:00:00.000Z",
      changedFields: ["deletedAt"]
    };

    function staleConflict(serverRecord: CDLCaseSyncEnvelope) {
      return new ApiError(409, {
        code: "sync_conflict",
        stableId: archivedCaseId,
        serverSyncVersion: serverRecord.sync.syncVersion,
        clientBaseSyncVersion: 5,
        conflictingFields: ["deletedAt"],
        serverRecord,
        attemptedRecord: archivedCase,
        resolutionRequired: true
      });
    }

    function makeArchiveApi(overrides: Partial<ApiClient> = {}) {
      let restored = false;
      return makeApi({
        listArchivedCases: vi.fn().mockImplementation(() =>
          Promise.resolve({ data: restored ? [] : [archivedCase], nextCursor: null })
        ),
        getArchivedCase: vi.fn().mockResolvedValue(archivedCase),
        syncSince: vi.fn().mockResolvedValue([...cases, archivedCase]),
        listCases: vi.fn().mockImplementation(() => Promise.resolve(restored ? [...cases, restoredCase] : cases)),
        getCase: vi.fn().mockImplementation((id: string) =>
          Promise.resolve(id === archivedCaseId ? restoredCase : cases.find((item) => item.record.id === id) ?? cases[0])
        ),
        auditForCase: vi.fn().mockImplementation((id: string) =>
          Promise.resolve({ data: id === archivedCaseId ? (restored ? [phoneArchiveEvent, restoreEvent] : [phoneArchiveEvent]) : [] })
        ),
        unarchiveCase: vi.fn().mockImplementation(() => {
          restored = true;
          return Promise.resolve(restoredCase);
        }),
        ...overrides
      });
    }

    async function openArchivedCase() {
      await screen.findByText("CDL Dashboard");
      await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Archived Cases/ }));
      const list = await screen.findByRole("region", { name: "Archived cases" });
      await userEvent.click(await within(list).findByRole("button", { name: "SYNTHETIC, ARCHIVED A" }));
      await screen.findByText("Archived - read only");
    }

    const archivePath = "/cases/archived";
    const missingRoute = new ApiError(404, { error: "not_found" });
    const supportId = "92875e9e-4d13-4a65-8ad5-9a17fbcd2a56";
    const olderId = "00000000-0000-0000-0000-000000000180";
    const olderCase: CDLCaseSyncEnvelope = {
      ...archivedCase,
      record: { ...archivedCase.record, id: olderId, patientIdentifier: "SYNTHETIC, ARCHIVED B" },
      sync: { ...archivedCase.sync, stableId: olderId, deletedAt: "2026-05-24T00:00:00.000Z" }
    };

    it("appends older archived cases in server order without duplicating a row", async () => {
      const listArchivedCases = vi.fn()
        .mockResolvedValueOnce({ data: [archivedCase], nextCursor: "next-archive-page" })
        .mockResolvedValueOnce({ data: [archivedCase, olderCase], nextCursor: null });
      const api = makeArchiveApi({ listArchivedCases });
      window.history.replaceState({}, "", archivePath);
      render(<App apiClient={api} initialSession={adminSession} />);

      const list = await screen.findByRole("region", { name: "Archived cases" });
      await userEvent.click(await within(list).findByRole("button", { name: "Show older" }));
      await within(list).findByRole("button", { name: olderCase.record.patientIdentifier });
      expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual([
        archivedCase.record.patientIdentifier, olderCase.record.patientIdentifier
      ]);
      expect(listArchivedCases.mock.calls).toEqual([[undefined], ["next-archive-page"]]);
      expect(api.syncSince).not.toHaveBeenCalled();
    });

    it("falls back to the unpaged archived subset of the legacy sync feed on 404 not_found", async () => {
      const api = makeArchiveApi({ listArchivedCases: vi.fn().mockRejectedValue(missingRoute) });
      window.history.replaceState({}, "", archivePath);
      render(<App apiClient={api} initialSession={adminSession} />);

      const list = await screen.findByRole("region", { name: "Archived cases" });
      expect(await within(list).findByRole("button", { name: archivedCase.record.patientIdentifier })).toBeInTheDocument();
      expect(within(list).getAllByRole("button")).toHaveLength(1);
      expect(api.syncSince).toHaveBeenCalledOnce();
    });

    it.each(["new", "legacy"] as const)("loads direct detail through the %s route", async (mode) => {
      const api = makeArchiveApi(mode === "legacy" ? {
        getArchivedCase: vi.fn().mockRejectedValue(missingRoute)
      } : {});
      window.history.replaceState({}, "", `${archivePath}/${archivedCaseId}`);
      render(<App apiClient={api} initialSession={adminSession} />);

      expect(await screen.findByRole("heading", { name: archivedCase.record.patientIdentifier })).toBeInTheDocument();
      expect(api.getArchivedCase).toHaveBeenCalledExactlyOnceWith(archivedCaseId);
      expect(api.listArchivedCases).not.toHaveBeenCalled();
      expect(api.getCase).not.toHaveBeenCalledWith(archivedCaseId);
      expect(api.syncSince).toHaveBeenCalledTimes(mode === "legacy" ? 1 : 0);
    });

    it("treats archived_case_not_found as missing without reading the legacy feed", async () => {
      const api = makeArchiveApi({
        getArchivedCase: vi.fn().mockRejectedValue(new ApiError(404, { error: "archived_case_not_found" }))
      });
      window.history.replaceState({}, "", `${archivePath}/${archivedCaseId}`);
      render(<App apiClient={api} initialSession={adminSession} />);

      expect(await screen.findByText(/this case is not in the archive/i)).toBeInTheDocument();
      expect(api.syncSince).not.toHaveBeenCalled();
    });

    it.each([archivePath, `${archivePath}/${archivedCaseId}`])(
      "hides archive navigation when both read paths are absent on %s",
      async (path) => {
        const api = makeArchiveApi({
          listArchivedCases: vi.fn().mockRejectedValue(missingRoute),
          getArchivedCase: vi.fn().mockRejectedValue(missingRoute),
          syncSince: vi.fn().mockRejectedValue(missingRoute)
        });
        window.history.replaceState({}, "", path);
        render(<App apiClient={api} initialSession={adminSession} />);

        expect(await screen.findByText("Archived cases are unavailable on this backend.")).toBeInTheDocument();
        expect(within(screen.getByRole("navigation", { name: "Primary" })).queryByRole("button", { name: /Archived Cases/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Unarchive" })).not.toBeInTheDocument();
      }
    );

    it("probes the archive routes again on the next visit after an unavailable result", async () => {
      const listArchivedCases = vi.fn()
        .mockRejectedValueOnce(missingRoute)
        .mockResolvedValueOnce({ data: [archivedCase], nextCursor: null });
      const api = makeArchiveApi({
        listArchivedCases,
        syncSince: vi.fn().mockRejectedValueOnce(missingRoute)
      });
      window.history.replaceState({}, "", archivePath);
      render(<App apiClient={api} initialSession={adminSession} />);

      expect(await screen.findByText("Archived cases are unavailable on this backend.")).toBeInTheDocument();
      const nav = screen.getByRole("navigation", { name: "Primary" });
      expect(within(nav).queryByRole("button", { name: /Archived Cases/ })).not.toBeInTheDocument();
      await userEvent.click(within(nav).getByRole("button", { name: /Settings/ }));
      await userEvent.click(await within(nav).findByRole("button", { name: /Archived Cases/ }));

      const list = await screen.findByRole("region", { name: "Archived cases" });
      expect(await within(list).findByRole("button", { name: archivedCase.record.patientIdentifier })).toBeInTheDocument();
      expect(listArchivedCases).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("Archived cases are unavailable on this backend.")).not.toBeInTheDocument();
    });

    it("keeps loaded rows and retries the same cursor after an older page fails", async () => {
      const listArchivedCases = vi.fn()
        .mockResolvedValueOnce({ data: [archivedCase], nextCursor: "next-archive-page" })
        .mockRejectedValueOnce(new ApiError(503, { error: "not_found", message: "SYNTHETIC private detail" }, supportId))
        .mockResolvedValueOnce({ data: [olderCase], nextCursor: null });
      const api = makeArchiveApi({ listArchivedCases });
      window.history.replaceState({}, "", archivePath);
      render(<App apiClient={api} initialSession={adminSession} />);

      const list = await screen.findByRole("region", { name: "Archived cases" });
      await userEvent.click(await within(list).findByRole("button", { name: "Show older" }));
      const alert = await within(list).findByRole("alert");
      expect(alert).toHaveTextContent("Could not load older archived cases.");
      expect(alert).toHaveTextContent("92875e9e");
      expect(alert).not.toHaveTextContent("SYNTHETIC");
      expect(within(list).getByRole("button", { name: archivedCase.record.patientIdentifier })).toBeInTheDocument();
      expect(api.syncSince).not.toHaveBeenCalled();

      await userEvent.click(within(list).getByRole("button", { name: "Show older" }));
      expect(await within(list).findByRole("button", { name: olderCase.record.patientIdentifier })).toBeInTheDocument();
      expect(listArchivedCases.mock.calls).toEqual([[undefined], ["next-archive-page"], ["next-archive-page"]]);
    });

    it("keeps legacy authorization failures visible and omits response text", async () => {
      const api = makeArchiveApi({
        getArchivedCase: vi.fn().mockRejectedValue(missingRoute),
        syncSince: vi.fn().mockRejectedValue(new ApiError(403, { error: "insufficient_role", message: "SYNTHETIC private detail" }, supportId))
      });
      window.history.replaceState({}, "", `${archivePath}/${archivedCaseId}`);
      render(<App apiClient={api} initialSession={adminSession} />);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not load archived case.");
      expect(alert).toHaveTextContent("92875e9e");
      expect(alert).not.toHaveTextContent("SYNTHETIC");
      expect(api.syncSince).toHaveBeenCalledOnce();
    });

    it("drops pending archive rows and their cursor when another admin signs in", async () => {
      const secondAdminId = "synthetic-admin-b";
      let releasePage!: () => void;
      const listArchivedCases = vi.fn()
        .mockResolvedValueOnce({ data: [archivedCase], nextCursor: "next-archive-page" })
        .mockImplementationOnce(() => new Promise((resolve) => {
          releasePage = () => resolve({ data: [olderCase], nextCursor: "old-account-cursor" });
        }))
        .mockResolvedValue({ data: [], nextCursor: null });
      const api = makeArchiveApi({
        listArchivedCases,
        me: vi.fn().mockResolvedValue({ id: secondAdminId, role: "admin", authMode: "dev" })
      });
      window.history.replaceState({}, "", archivePath);
      render(<App apiClient={api} initialSession={adminSession} />);

      await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
      expect(releasePage).toBeTypeOf("function");
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      const user = await screen.findByLabelText("User");
      await userEvent.clear(user);
      await userEvent.type(user, secondAdminId);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      const navigation = await screen.findByRole("navigation", { name: "Primary" });
      if (window.location.pathname !== archivePath) {
        await userEvent.click(within(navigation).getByRole("button", { name: /Archived Cases/ }));
      }
      expect(await screen.findByText("No archived cases.")).toBeInTheDocument();
      await flushLateWork(releasePage);

      expect(listArchivedCases.mock.calls).toEqual([[undefined], ["next-archive-page"], [undefined]]);
      expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
      expect(screen.queryByText(olderCase.record.patientIdentifier)).not.toBeInTheDocument();
    });

    it("appends older activity on an archived case", async () => {
      const auditForCase = vi.fn((_id: string, paging?: { cursor?: string }) => Promise.resolve(paging?.cursor
        ? { data: [{ ...restoreEvent, timestamp: "2026-05-25T10:00:00.000Z" }], nextCursor: null }
        : { data: [phoneArchiveEvent], nextCursor: "archived-older-page" }));
      render(<App apiClient={makeArchiveApi({ auditForCase })} initialSession={adminSession} />);
      await openArchivedCase();
      expect(await screen.findByText("1 shown, more available")).toBeInTheDocument();
      await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
      expect(await screen.findByText("2 events")).toBeInTheDocument();
      expect(auditForCase.mock.calls).toEqual([[archivedCaseId, {}], [archivedCaseId, { cursor: "archived-older-page" }]]);
      expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
    });

    it("lists only archived cases and shows a read-only history with readable iPhone archive evidence", async () => {
      const api = makeArchiveApi();
      render(<App apiClient={api} initialSession={adminSession} />);
      await screen.findByText("CDL Dashboard");
      await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Archived Cases/ }));
      const list = await screen.findByRole("region", { name: "Archived cases" });
      expect(await within(list).findByRole("button", { name: "SYNTHETIC, ARCHIVED A" })).toBeInTheDocument();
      expect(within(list).queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
      expect(window.location.pathname).toBe("/cases/archived");

      await userEvent.click(within(list).getByRole("button", { name: "SYNTHETIC, ARCHIVED A" }));
      expect(await screen.findByText("Archived - read only")).toBeInTheDocument();
      expect(window.location.pathname).toBe(`/cases/archived/${archivedCaseId}`);
      expect(await screen.findByText("Archived from iPhone")).toBeInTheDocument();
      expect(screen.getByText("archive status, from version 4 to 5")).toBeInTheDocument();
      expect(screen.queryByText(/iphone-synthetic-1/)).not.toBeInTheDocument();
      expect(screen.queryByText(/client id/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Unarchive/ })).toBeInTheDocument();
      expect(api.getCase).not.toHaveBeenCalledWith(archivedCaseId);
      expect(api.auditForCase).toHaveBeenCalledWith(archivedCaseId, {});
    });

    it("unarchives at the current version, refreshes, and opens the active case", async () => {
      const api = makeArchiveApi();
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      vi.mocked(api.listCases).mockClear();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));

      await waitFor(() => expect(window.location.pathname).toBe(`/cases/${archivedCaseId}`));
      expect(api.unarchiveCase).toHaveBeenCalledTimes(1);
      expect(api.unarchiveCase).toHaveBeenCalledWith(archivedCaseId, 5);
      expect(api.listCases).toHaveBeenCalled();
      expect(await screen.findByRole("heading", { name: "SYNTHETIC, ARCHIVED A" })).toBeInTheDocument();
      expect(await screen.findByText("Case restored")).toBeInTheDocument();
      expect(screen.queryByText("Archived - read only")).not.toBeInTheDocument();
    });

    it("shows the committed restore when refreshing the list and loading the active detail both fail", async () => {
      const api = makeArchiveApi();
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      vi.mocked(api.listCases).mockRejectedValueOnce(new Error("Synthetic list read failure"));
      vi.mocked(api.getCase).mockRejectedValueOnce(new Error("Synthetic detail read failure"));

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));

      await waitFor(() => expect(api.getCase).toHaveBeenCalledWith(archivedCaseId));
      expect(api.unarchiveCase).toHaveBeenCalledOnce();
      expect(window.location.pathname).toBe(`/cases/${archivedCaseId}`);
      expect(await screen.findByRole("heading", { name: "SYNTHETIC, ARCHIVED A" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
      expect(screen.queryByText("Loading case...")).not.toBeInTheDocument();
    });

    it("keeps the case in its Unarchiving state until the refreshed list holds the restored case", async () => {
      const api = makeArchiveApi();
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      let releaseRefresh!: () => void;
      vi.mocked(api.listCases).mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope[]>((resolve) => {
        releaseRefresh = () => resolve([...cases, restoredCase]);
      }));

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));
      await waitFor(() => expect(releaseRefresh).toBeTypeOf("function"));

      expect(screen.getByText("Archived - read only")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Unarchiving/ })).toBeDisabled();
      expect(screen.queryByText(/not in the archive/)).not.toBeInTheDocument();

      await act(async () => { releaseRefresh(); });
      await waitFor(() => expect(window.location.pathname).toBe(`/cases/${archivedCaseId}`));
      expect(screen.queryByText(/not in the archive/)).not.toBeInTheDocument();
    });

    it("ignores a stale archive detail read after restore finishes on a revisited route", async () => {
      let finishRestore!: () => void;
      let finishOldRead!: () => void;
      const api = makeArchiveApi({
        listArchivedCases: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
        getArchivedCase: vi.fn().mockResolvedValueOnce(archivedCase)
          .mockImplementationOnce(() => new Promise((resolve) => {
            finishOldRead = () => resolve(archivedCase);
          })),
        unarchiveCase: vi.fn().mockImplementationOnce(() => new Promise((resolve) => {
          finishRestore = () => resolve(restoredCase);
        }))
      });
      const detailPath = `${archivePath}/${archivedCaseId}`;
      window.history.replaceState({}, "", detailPath);
      render(<App apiClient={api} initialSession={adminSession} />);
      await userEvent.click(await screen.findByRole("button", { name: "Unarchive" }));
      await userEvent.click(screen.getByRole("button", { name: "Archived cases" }));
      await screen.findByText("No archived cases.");
      await act(async () => {
        window.history.replaceState({}, "", detailPath);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(finishOldRead).toBeTypeOf("function");

      await flushLateWork(finishRestore);
      expect(await screen.findByText(/this case is not in the archive/i)).toBeInTheDocument();
      await flushLateWork(finishOldRead);
      expect(screen.queryByRole("button", { name: "Unarchive" })).not.toBeInTheDocument();
      expect(screen.getByText(/this case is not in the archive/i)).toBeInTheDocument();
    });

    it("loads the archived list once per visit and reuses its case rows", async () => {
      const api = makeArchiveApi();
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      expect(await screen.findByText("Archived from iPhone")).toBeInTheDocument();
      expect(api.listArchivedCases).toHaveBeenCalledTimes(1);

      await userEvent.click(screen.getByRole("button", { name: "Archived cases" }));
      const list = await screen.findByRole("region", { name: "Archived cases" });
      await userEvent.click(await within(list).findByRole("button", { name: "SYNTHETIC, ARCHIVED A" }));
      expect(await screen.findByText("Archived from iPhone")).toBeInTheDocument();
      expect(api.listArchivedCases).toHaveBeenCalledTimes(1);
      expect(vi.mocked(api.auditForCase).mock.calls.filter(([id]) => id === archivedCaseId)).toHaveLength(2);
      expect(api.getArchivedCase).not.toHaveBeenCalled();
      expect(api.syncSince).not.toHaveBeenCalled();

      // Leaving the archived pages and coming back loads a fresh list.
      await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));
      await screen.findByText("CDL Dashboard");
      await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Archived Cases/ }));
      await screen.findByRole("region", { name: "Archived cases" });
      await waitFor(() => expect(api.listArchivedCases).toHaveBeenCalledTimes(2));
    });

    it("shows a stale unarchive as a sync conflict and retries with the server version", async () => {
      const serverRecord: CDLCaseSyncEnvelope = { ...archivedCase, sync: { ...archivedCase.sync, syncVersion: 6 } };
      const api = makeArchiveApi();
      vi.mocked(api.unarchiveCase).mockRejectedValueOnce(staleConflict(serverRecord));
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));

      const alert = await screen.findByRole("alert");
      expect(within(alert).getByText("Sync conflict")).toBeInTheDocument();
      expect(within(alert).getByText(/Server version 6 no longer matches base version 5\. Review fields: archive status\./)).toBeInTheDocument();
      expect(within(alert).getByText(/still archived/)).toBeInTheDocument();
      expect(window.location.pathname).toBe(`/cases/archived/${archivedCaseId}`);
      expect(screen.queryByText(/Unarchive failed/)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));
      await waitFor(() => expect(window.location.pathname).toBe(`/cases/${archivedCaseId}`));
      expect(api.unarchiveCase).toHaveBeenNthCalledWith(1, archivedCaseId, 5);
      expect(api.unarchiveCase).toHaveBeenNthCalledWith(2, archivedCaseId, 6);
    });

    it("keeps conflict history when the initial archive history resolves later", async () => {
      const newerArchiveEvent = {
        ...phoneArchiveEvent,
        changedFields: ["deletedAt", "baseSyncVersion:5", "syncVersion:6"]
      };
      let releaseInitialHistory!: () => void;
      const api = makeArchiveApi({
        auditForCase: vi.fn()
          .mockImplementationOnce(() => new Promise<AuditPage>((resolve) => {
            releaseInitialHistory = () => resolve({ data: [phoneArchiveEvent] });
          }))
          .mockResolvedValueOnce({ data: [newerArchiveEvent] }),
        unarchiveCase: vi.fn().mockRejectedValueOnce(staleConflict({
          ...archivedCase,
          sync: { ...archivedCase.sync, syncVersion: 6 }
        }))
      });
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      expect(api.auditForCase).toHaveBeenCalledOnce();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));
      expect(await screen.findByText("archive status, from version 5 to 6")).toBeInTheDocument();
      expect(api.auditForCase).toHaveBeenCalledTimes(2);

      await flushLateWork(releaseInitialHistory);

      expect(screen.queryByText("archive status, from version 4 to 5")).not.toBeInTheDocument();
      expect(screen.getByText("archive status, from version 5 to 6")).toBeInTheDocument();
    });

    it("does not read archive history after a pending restore conflicts following OIDC renewal to viewer", async () => {
      const expiresAt = Math.floor(Date.now() / 1000) + 600;
      const session: Session = { ...adminSession, authMode: "oidc", accessToken: "synthetic-admin-token", expiresAt };
      let settleUnarchive!: () => void;
      const api = makeArchiveApi({
        me: vi.fn().mockResolvedValue({ id: session.userId, role: "viewer", authMode: "oidc" }),
        unarchiveCase: vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((_resolve, reject) => {
          settleUnarchive = () => reject(staleConflict({ ...archivedCase, sync: { ...archivedCase.sync, syncVersion: 6 } }));
        }))
      });
      const subscribeToRenewal = vi.fn<NonNullable<OidcHandlers["subscribeToRenewal"]>>(() => () => {});
      const oidcHandlers = { signIn: vi.fn(), completeSignIn: vi.fn(), signOut: vi.fn(), subscribeToRenewal };
      render(<App apiClient={api} initialSession={session} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await openArchivedCase();
      await screen.findByText("Archived from iPhone");
      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));
      expect(api.unarchiveCase).toHaveBeenCalledOnce();
      vi.mocked(api.auditForCase).mockClear();
      vi.mocked(api.listCases).mockClear();

      const renew = subscribeToRenewal.mock.calls[0][1];
      await flushLateWork(() => renew({ accessToken: "synthetic-viewer-token", userId: session.userId, expiresAt: expiresAt + 600 }));
      expect(await screen.findByText("Archived cases are available to admins only.")).toBeInTheDocument();
      await flushLateWork(settleUnarchive);

      expect(api.auditForCase).not.toHaveBeenCalled();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(window.location.pathname).toBe(`/cases/archived/${archivedCaseId}`);
    });

    it("offers the active case when the conflict shows it was already restored", async () => {
      const api = makeArchiveApi();
      vi.mocked(api.unarchiveCase).mockRejectedValueOnce(staleConflict(restoredCase));
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));

      expect(await screen.findByText(/no longer archived/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Unarchive/ })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Open active case" }));
      await waitFor(() => expect(window.location.pathname).toBe(`/cases/${archivedCaseId}`));
    });

    it("reports a rejected unarchive without leaving the archived view", async () => {
      const api = makeArchiveApi({ unarchiveCase: vi.fn().mockRejectedValue(new ApiError(403, { error: "insufficient_role" })) });
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();

      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));

      expect(await screen.findByText("Unarchive failed. Check your role and backend connection.")).toBeInTheDocument();
      expect(window.location.pathname).toBe(`/cases/archived/${archivedCaseId}`);
      expect(screen.getByRole("button", { name: /Unarchive/ })).toBeEnabled();
    });

    it.each([
      ["operator", operatorSession],
      ["viewer", viewerSession]
    ] as const)("hides archived cases and Unarchive from a %s", async (_role, session) => {
      const api = makeArchiveApi();
      window.history.replaceState({}, "", `/cases/archived/${archivedCaseId}`);
      render(<App apiClient={api} initialSession={session} />);

      expect(await screen.findByText("Archived cases are available to admins only.")).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: "Primary" })).queryByRole("button", { name: /Archived Cases/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Unarchive/ })).not.toBeInTheDocument();
      expect(screen.queryByText("SYNTHETIC, ARCHIVED A")).not.toBeInTheDocument();
      expect(api.listArchivedCases).not.toHaveBeenCalled();
      expect(api.getArchivedCase).not.toHaveBeenCalled();
      expect(api.syncSince).not.toHaveBeenCalled();
      expect(api.unarchiveCase).not.toHaveBeenCalled();
    });

    // Ownership here is mount-scoped (useMountedOwnership): it only turns false when sign-out
    // remounts the clinic tree, so no test can flip it while the old handler's tree stays live.
    // On an unmounted tree the handler's state setters are no-ops and refresh(), setRoute() and
    // stillOnRoute() each check ownership themselves, so removing the handler's own checks
    // after each await changes no observable behaviour. They are kept as defence in depth.
    it.each(["succeeds", "conflicts", "fails"] as const)("an Unarchive that %s after another account signs in leaves that account on its dashboard", async (outcome) => {
      const secondOperatorId = "synthetic-operator-b";
      let settleUnarchive!: () => void;
      const api = makeArchiveApi({
        me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }),
        unarchiveCase: vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((resolve, reject) => {
          settleUnarchive = () => {
            if (outcome === "succeeds") resolve(restoredCase);
            else if (outcome === "conflicts") reject(staleConflict({ ...archivedCase, sync: { ...archivedCase.sync, syncVersion: 6 } }));
            else reject(new ApiError(403, { error: "insufficient_role" }));
          };
        }))
      });
      render(<App apiClient={api} initialSession={adminSession} />);
      await openArchivedCase();
      await userEvent.click(screen.getByRole("button", { name: /Unarchive/ }));
      await waitFor(() => expect(api.unarchiveCase).toHaveBeenCalledTimes(1));

      await signInAnotherAccountOnDashboard(secondOperatorId);
      const pathOnDashboard = window.location.pathname;
      vi.mocked(api.listCases).mockClear();
      vi.mocked(api.auditForCase).mockClear();
      vi.mocked(api.getCase).mockClear();

      await flushLateWork(settleUnarchive);

      expect(window.location.pathname).toBe(pathOnDashboard);
      expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
      expect(screen.queryByText("Sync conflict")).not.toBeInTheDocument();
      expect(screen.queryByText(/Unarchive failed/)).not.toBeInTheDocument();
      expect(screen.queryByText("SYNTHETIC, ARCHIVED A")).not.toBeInTheDocument();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(api.auditForCase).not.toHaveBeenCalled();
      expect(api.getCase).not.toHaveBeenCalled();
    });
  });

  it("posts unarchive with only the base version through the guarded request path", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(JSON.stringify(cases[0]))
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => adminSession
    });

    await expect(client.unarchiveCase(cases[0].record.id, 4)).resolves.toEqual(cases[0]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://backend.synthetic.invalid/v1/cdl-cases/${cases[0].record.id}/unarchive`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(JSON.parse(String(init.body))).toEqual({ baseSyncVersion: 4 });
    expect((init.headers as Headers).get("Content-Type")).toBe("application/json");
  });

  it("surfaces a 409 unarchive conflict body and refuses an expired session before sending", async () => {
    const conflictBody = {
      code: "sync_conflict",
      stableId: cases[0].record.id,
      serverSyncVersion: 5,
      clientBaseSyncVersion: 4,
      conflictingFields: ["deletedAt"],
      serverRecord: cases[0],
      attemptedRecord: cases[0],
      resolutionRequired: true
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      text: () => Promise.resolve(JSON.stringify(conflictBody))
    });
    vi.stubGlobal("fetch", fetchMock);
    let session: Session = adminSession;
    const onSessionExpired = vi.fn();
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: true,
      authMode: "token",
      getSession: () => session,
      onSessionExpired
    });

    const conflict = await client.unarchiveCase(cases[0].record.id, 4).catch((error: unknown) => error);
    expect(conflict).toBeInstanceOf(ApiError);
    expect((conflict as ApiError).status).toBe(409);
    expect((conflict as ApiError).body).toEqual(conflictBody);

    session = { ...adminSession, expiresAt: Math.floor(Date.now() / 1000) - 60 };
    await expect(client.unarchiveCase(cases[0].record.id, 5)).rejects.toBeInstanceOf(apiModule.SessionExpiredError);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
    expect(api.commitIphoneBackup).toHaveBeenCalledWith(
      vi.mocked(api.dryRunIphoneBackup).mock.calls[0][0], "synthetic-preview-token"
    );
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

  it("shows a pending iPhone review failure alongside an empty recorded conflicts list", async () => {
    await openAuditSurface("conflicts", {
      listPendingReviews: vi.fn().mockRejectedValue(new ApiError(503, { error: "unavailable" }))
    });

    const liveSection = await screen.findByRole("region", { name: "Live pending on iPhone" });
    expect(within(liveSection).getByText("Could not load pending iPhone reviews.")).toBeInTheDocument();
    const recordedSection = screen.getByRole("heading", { name: "Recorded conflicts" }).closest("section")!;
    expect(within(recordedSection).getByText("No sync conflicts have been recorded by the backend.")).toBeInTheDocument();
    expect(within(recordedSection).queryByText("Could not load pending iPhone reviews.")).not.toBeInTheDocument();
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
  }, 20_000);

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

  describe("clinical account handoff", () => {
    const secondId = "synthetic-operator-b";
    const firstPatient = syntheticPatientsForTests[0];
    const firstTask = syntheticTasksForTests[0];
    const firstCase = cases[0];
    const secondCase = cases[1];

    function hold<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((done) => { resolve = done; });
      return { promise, resolve };
    }

    function start(first: Partial<ApiClient> = {}, second: Partial<ApiClient> = {}, initialSession = operatorSession) {
      const firstApi = makeApi({
        listCases: vi.fn().mockResolvedValue([firstCase]),
        listPatients: vi.fn().mockResolvedValue([firstPatient]),
        listTaskItems: vi.fn().mockResolvedValue([firstTask]),
        ...first
      });
      const secondApi = makeApi({
        me: vi.fn().mockResolvedValue({ id: secondId, role: "operator", authMode: "dev" }),
        listCases: vi.fn().mockResolvedValue([secondCase]),
        listPatients: vi.fn().mockResolvedValue([]),
        listTaskItems: vi.fn().mockResolvedValue([]),
        ...second
      });
      const signedOutApi = makeApi({
        listCases: vi.fn().mockReturnValue(hold<CDLCaseSyncEnvelope[]>().promise),
        listPatients: vi.fn().mockReturnValue(hold<PatientEnvelope[]>().promise),
        listTaskItems: vi.fn().mockReturnValue(hold<TaskItemEnvelope[]>().promise)
      });
      vi.spyOn(apiModule, "createApiClient").mockImplementation(({ getSession }) => {
        const session = getSession();
        if (session?.userId === initialSession.userId) return firstApi;
        return session?.userId === secondId ? secondApi : signedOutApi;
      });
      render(<App initialSession={initialSession} authOptions={{ authMode: "token", devAuthEnabled: true }} />);
      return { firstApi, secondApi };
    }

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    async function navigate(name: string) {
      const nav = await screen.findByRole("navigation", { name: "Primary" });
      await userEvent.click(within(nav).getByRole("button", { name }));
    }

    function openPath(path: string) {
      act(() => {
        window.history.pushState({}, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
    }

    it.each(["case", "account"] as const)("drops the old cursor and late paging response after changing the %s", async (kind) => {
      let rejectOlder!: (error: unknown) => void;
      const older = new Promise<AuditPage>((_, reject) => { rejectOlder = reject; });
      const auditForCase = vi.fn((id: string, paging?: { cursor?: string }) => {
        if (paging?.cursor) return older;
        return Promise.resolve(id === firstCase.record.id
          ? { data: [newestAudit], nextCursor: "first-case-cursor" }
          : { data: [] });
      });
      const secondAudit = vi.fn().mockResolvedValue({ data: [] });
      const { firstApi, secondApi } = start({ auditForCase }, { auditForCase: secondAudit });
      await screen.findByText("CDL Dashboard");
      openPath("/cases/" + firstCase.record.id);
      await userEvent.click(await screen.findByRole("button", { name: "Show older" }));
      expect(firstApi.auditForCase).toHaveBeenLastCalledWith(firstCase.record.id, { cursor: "first-case-cursor" });

      if (kind === "account") await signInAnotherAccountOnDashboard(secondId);
      openPath("/cases/" + secondCase.record.id);
      const currentApi = kind === "account" ? secondApi : firstApi;
      await waitFor(() => expect(currentApi.auditForCase).toHaveBeenLastCalledWith(secondCase.record.id, {}));
      await flushLateWork(() => rejectOlder(new ApiError(400, { error: "validation_failed" })));

      expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
      expect(screen.queryByText("Could not load older activity.")).not.toBeInTheDocument();
      expect(firstApi.auditForCase).not.toHaveBeenCalledWith(firstCase.record.id);
      if (kind === "account") {
        // Sign-in may briefly reopen the current URL before navigating to Dashboard.
        for (const [, paging] of secondAudit.mock.calls) expect(paging).toEqual({});
      }
    });

    it("discards a late case detail and does not request its audit", async () => {
      const pending = hold<CDLCaseSyncEnvelope>();
      const { firstApi, secondApi } = start({ getCase: vi.fn().mockReturnValue(pending.promise) });
      openPath("/cases/" + firstCase.record.id);
      await waitFor(() => expect(firstApi.getCase).toHaveBeenCalledWith(firstCase.record.id));
      await signInAnotherAccountOnDashboard(secondId);
      openPath("/cases/" + secondCase.record.id);
      await waitFor(() => expect(secondApi.auditForCase).toHaveBeenCalledWith(secondCase.record.id, {}));
      expect(screen.getByRole("heading", { name: secondCase.record.patientIdentifier })).toBeInTheDocument();
      await flushLateWork(() => pending.resolve(firstCase));

      expect.soft(screen.queryByRole("heading", { name: secondCase.record.patientIdentifier })).toBeInTheDocument();
      expect.soft(screen.queryByRole("heading", { name: firstCase.record.patientIdentifier })).toBeNull();
      expect.soft(firstApi.auditForCase).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      expect(window.location.pathname).toBe("/cases/" + secondCase.record.id + "/edit");
    });

    it("discards a late detail load after navigating to another case in the same account", async () => {
      const pending = hold<CDLCaseSyncEnvelope>();
      const { firstApi } = start({
        getCase: vi.fn((id: string) => id === firstCase.record.id ? pending.promise : Promise.resolve(secondCase))
      });
      openPath("/cases/" + firstCase.record.id);
      await waitFor(() => expect(firstApi.getCase).toHaveBeenCalledWith(firstCase.record.id));
      openPath("/cases/" + secondCase.record.id);
      await waitFor(() => expect(firstApi.auditForCase).toHaveBeenCalledWith(secondCase.record.id, {}));
      expect(screen.getByRole("heading", { name: secondCase.record.patientIdentifier })).toBeInTheDocument();
      await flushLateWork(() => pending.resolve(firstCase));

      expect.soft(screen.queryByRole("heading", { name: secondCase.record.patientIdentifier })).toBeInTheDocument();
      expect(firstApi.auditForCase).not.toHaveBeenCalledWith(firstCase.record.id, {});
    });

    it("does not reload the previous account's patients after a late create", async () => {
      const pending = hold<PatientEnvelope>();
      const { firstApi, secondApi } = start({ createPatient: vi.fn().mockReturnValue(pending.promise) });
      await navigate("Patients");
      await screen.findByRole("row", { name: "Patient row " + firstPatient.record.displayKey });
      await userEvent.click(screen.getByRole("button", { name: "New Patient" }));
      await userEvent.type(screen.getByPlaceholderText("LAST, I0000"), "SYNTHETIC, P9999");
      await userEvent.type(screen.getByPlaceholderText("0000"), "9999");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(firstApi.createPatient).toHaveBeenCalledTimes(1);

      await signInAnotherAccountOnDashboard(secondId);
      await navigate("Patients");
      await waitFor(() => expect(secondApi.listPatients).toHaveBeenCalled());
      vi.mocked(firstApi.listPatients).mockClear();
      await flushLateWork(() => pending.resolve(firstPatient));

      expect.soft(firstApi.listPatients).not.toHaveBeenCalled();
      expect(screen.queryByText(firstPatient.record.displayKey)).toBeNull();
    });

    it("stops an in-flight empty patient response from starting a case fallback after handoff", async () => {
      const pending = hold<PatientEnvelope[]>();
      const pendingCases = hold<CDLCaseSyncEnvelope[]>();
      const { firstApi } = start({
        listPatients: vi.fn().mockReturnValue(pending.promise),
        listCases: vi.fn().mockReturnValue(pendingCases.promise)
      }, { listCases: vi.fn().mockReturnValue(hold<CDLCaseSyncEnvelope[]>().promise) });
      await navigate("Patients");
      await waitFor(() => expect(firstApi.listPatients).toHaveBeenCalled());
      await signInAnotherAccountOnDashboard(secondId);
      vi.mocked(firstApi.listCases).mockClear();
      await flushLateWork(() => pending.resolve([]));

      expect(firstApi.listCases).not.toHaveBeenCalled();
      await flushLateWork(() => pendingCases.resolve([firstCase]));
      expect(screen.queryByText(firstCase.record.patientIdentifier)).toBeNull();
    });

    it("clears the loaded task and its patient identifier while the next account's task load is pending", async () => {
      const lateRefresh = hold<TaskItemEnvelope[]>();
      const pending = hold<TaskItemEnvelope[]>();
      const { firstApi, secondApi } = start({}, { listTaskItems: vi.fn().mockReturnValue(pending.promise) });
      await navigate("Tasks");
      await screen.findByRole("cell", { name: firstPatient.record.displayKey });
      const refreshTasks = vi.fn().mockReturnValue(lateRefresh.promise);
      vi.mocked(firstApi.listTaskItems).mockImplementation(refreshTasks);
      await userEvent.click(screen.getByRole("button", { name: "Refresh web data" }));
      await waitFor(() => expect(refreshTasks).toHaveBeenCalled());
      await signInAnotherAccountOnDashboard(secondId);
      await navigate("Tasks");
      await waitFor(() => expect(secondApi.listTaskItems).toHaveBeenCalled());
      await flushLateWork(() => lateRefresh.resolve([firstTask]));

      expect(screen.queryByRole("cell", { name: firstPatient.record.displayKey })).toBeNull();
      expect(screen.queryByRole("region", { name: "Task list" })).toBeNull();
    });

    it("renders no previous patient, task, or case rows before the next account's loads finish", async () => {
      const pendingCases = hold<CDLCaseSyncEnvelope[]>();
      const pendingPatients = hold<PatientEnvelope[]>();
      const pendingTasks = hold<TaskItemEnvelope[]>();
      const { secondApi } = start({}, {
        listCases: vi.fn().mockReturnValue(pendingCases.promise),
        listPatients: vi.fn().mockReturnValue(pendingPatients.promise),
        listTaskItems: vi.fn().mockReturnValue(pendingTasks.promise)
      });
      await navigate("CDL Cases");
      expect((await screen.findAllByText(firstCase.record.patientIdentifier)).length).toBeGreaterThan(0);
      await navigate("Tasks");
      await screen.findByRole("cell", { name: firstPatient.record.displayKey });
      await navigate("Patients");
      await screen.findByRole("row", { name: "Patient row " + firstPatient.record.displayKey });

      await signInAnotherAccountOnDashboard(secondId);
      await navigate("Patients");
      await waitFor(() => expect(secondApi.listPatients).toHaveBeenCalled());
      expect.soft(screen.queryByRole("row", { name: "Patient row " + firstPatient.record.displayKey })).toBeNull();
      await navigate("Tasks");
      await waitFor(() => expect(secondApi.listTaskItems).toHaveBeenCalled());
      expect.soft(screen.queryByRole("region", { name: "Task list" })).toBeNull();
      await navigate("CDL Cases");
      expect(secondApi.listCases).toHaveBeenCalled();
      expect.soft(screen.queryAllByText(firstCase.record.patientIdentifier)).toHaveLength(0);
    });

    it.each(["edit", "delete"] as const)("keeps the next account on Dashboard after a late patient %s", async (operation) => {
      const pending = hold<PatientEnvelope>();
      const method = operation === "edit" ? "updatePatient" : "deletePatient";
      const { firstApi } = start({ [method]: vi.fn().mockReturnValue(pending.promise) }, {}, adminSession);
      await navigate("Patients");
      await userEvent.click(await screen.findByRole("button", { name: "Open patient " + firstPatient.record.displayKey }));
      const action = (operation === "edit" ? "Edit " : "Delete ") + firstPatient.record.displayKey;
      await userEvent.click(screen.getByRole("button", { name: action }));
      await userEvent.click(screen.getByRole("button", { name: operation === "edit" ? "Save" : "Confirm Delete" }));
      expect(firstApi[method]).toHaveBeenCalledTimes(1);

      await signInAnotherAccountOnDashboard(secondId);
      await flushLateWork(() => pending.resolve(firstPatient));

      expect(window.location.pathname).toBe("/");
      expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
    });

    it("stops the walkover batch after its outstanding write settles", async () => {
      const secondWalkover = {
        ...queuedWalkoverCase,
        record: { ...queuedWalkoverCase.record, id: secondCase.record.id },
        sync: { ...queuedWalkoverCase.sync, stableId: secondCase.record.id }
      };
      const pending = hold<CDLCaseSyncEnvelope>();
      const { firstApi } = start({
        listCases: vi.fn().mockResolvedValue([queuedWalkoverCase, secondWalkover]),
        updateCase: vi.fn().mockReturnValue(pending.promise)
      });
      await navigate("CDL Cases");
      await userEvent.click(await screen.findByRole("button", { name: "Walkover queue (2)" }));
      await userEvent.click(screen.getByRole("button", { name: "Mark 2 sent to CDL" }));
      expect(firstApi.updateCase).toHaveBeenCalledTimes(1);

      await signInAnotherAccountOnDashboard(secondId);
      vi.mocked(firstApi.listCases).mockClear();
      await flushLateWork(() => pending.resolve(queuedWalkoverCase));

      expect(firstApi.updateCase).toHaveBeenCalledTimes(1);
      expect(firstApi.listCases).not.toHaveBeenCalled();
    });

    it("does not download a late backend export into the next account's session", async () => {
      const pending = hold<Awaited<ReturnType<ApiClient["exportBackendData"]>>>();
      const createObjectURL = vi.fn().mockReturnValue("blob:synthetic-export");
      vi.stubGlobal("URL", Object.assign(class extends URL {}, {
        createObjectURL,
        revokeObjectURL: vi.fn()
      }));
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const { firstApi } = start({ exportBackendData: vi.fn().mockReturnValue(pending.promise) }, {}, adminSession);
      await navigate("Import Backup");
      await userEvent.click(screen.getByRole("button", { name: "Export backend data (JSON)" }));
      expect(firstApi.exportBackendData).toHaveBeenCalledTimes(1);

      await signInAnotherAccountOnDashboard(secondId);
      await flushLateWork(() => pending.resolve({
        exportedAt: "2026-06-10T12:00:00.000Z",
        contractVersion: 1,
        counts: { cdlCases: 1, patients: 0, taskItems: 0, doctorContacts: 0, operationalAssets: 0, pendingReviews: 0 },
        cdlCases: [firstCase],
        dashboardSnapshot: null,
        doctorContacts: [], pendingReviews: [], patients: [], taskItems: [], operationalAssets: []
      }));

      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
    });

    it("probes AI availability for the next account and ignores the previous probe's result", async () => {
      const pending = hold<boolean>();
      const { firstApi, secondApi } = start({ aiExtractAvailable: vi.fn().mockReturnValue(pending.promise) });
      openPath("/cases/new");
      await waitFor(() => expect(firstApi.aiExtractAvailable).toHaveBeenCalledTimes(1));
      await signInAnotherAccountOnDashboard(secondId);
      openPath("/cases/new");
      await flushLateWork(() => pending.resolve(true));

      expect(secondApi.aiExtractAvailable).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/sends the photo and current form values through the clinic server/)).toBeNull();
    });

    it("does not refresh the previous account's tasks when its task mutation settles", async () => {
      const pending = hold<TaskItemEnvelope>();
      const { firstApi } = start({ updateTaskItem: vi.fn().mockReturnValue(pending.promise) });
      await navigate("Tasks");
      const status = await screen.findByLabelText("Status for " + firstPatient.record.displayKey + " task");
      await userEvent.selectOptions(status, "inProgress");
      expect(firstApi.updateTaskItem).toHaveBeenCalledTimes(1);
      await signInAnotherAccountOnDashboard(secondId);
      vi.mocked(firstApi.listTaskItems).mockClear();
      await flushLateWork(() => pending.resolve(firstTask));

      expect(firstApi.listTaskItems).not.toHaveBeenCalled();
    });

    it("drops a sign-in start error that settles after another account is verified", async () => {
      let rejectSignIn!: () => void;
      const oidcHandlers = {
        signIn: vi.fn().mockImplementation(() => new Promise<void>((_resolve, reject) => {
          rejectSignIn = () => reject(new Error("Synthetic sign-in failure"));
        })),
        completeSignIn: vi.fn().mockResolvedValue({ userId: secondId, accessToken: "synthetic-token" }),
        signOut: vi.fn().mockResolvedValue(undefined)
      };
      const api = makeApi({
        me: vi.fn().mockResolvedValue({ id: secondId, role: "operator", authMode: "oidc" })
      });
      render(<App apiClient={api} initialSession={null} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
      openPath("/auth/callback");
      await screen.findByText("CDL Dashboard");
      await flushLateWork(rejectSignIn);
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

      expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
      expect(screen.queryByText("Sign-in could not be started.")).toBeNull();
    });
  });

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

  it("a Patients refresh whose task list settles after another account signs in leaves that account's tasks", async () => {
    const secondOperatorId = "synthetic-operator-b";
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }),
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
      listTaskItems: vi.fn().mockResolvedValue([])
    });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    const linkedTasks = () => within(screen.getByRole("region", { name: "Patients overview" })).getByText("Linked Tasks").parentElement;
    await waitFor(() => expect(linkedTasks()).toHaveTextContent("Linked Tasks0"));
    let settleTaskItems!: () => void;
    vi.mocked(api.listTaskItems).mockImplementationOnce(() => new Promise((resolve) => {
      settleTaskItems = () => resolve(syntheticTasksForTests);
    }));
    vi.mocked(api.listTaskItems).mockClear();
    const patientsHeader = screen.getByRole("heading", { name: "Patients" }).closest("header") as HTMLElement;
    await userEvent.click(within(patientsHeader).getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(api.listTaskItems).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const user = await screen.findByLabelText("User");
    await userEvent.clear(user);
    await userEvent.type(user, secondOperatorId);
    await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    await userEvent.click(within(await screen.findByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await screen.findByRole("heading", { name: "Patients" });
    await waitFor(() => expect(vi.mocked(api.listTaskItems).mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(linkedTasks()).toHaveTextContent("Linked Tasks0"));

    await act(async () => { settleTaskItems(); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });

    expect(linkedTasks()).toHaveTextContent("Linked Tasks0");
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

  it("requires four digits to create a patient with the web updateSource envelope", async () => {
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
    const form = within(screen.getByRole("region", { name: "New patient form" }));
    const last4 = form.getByLabelText("Last 4");
    const save = form.getByRole("button", { name: "Save" });
    const user = userEvent.setup();
    await user.type(form.getByLabelText("Display Key"), "SYNTHETIC, P9999");
    expect(last4).toHaveAttribute("inputmode", "numeric");
    expect(last4).toHaveAttribute("maxlength", "4");
    expect(last4).toHaveAccessibleDescription("Enter exactly four digits.");
    expect(save).toBeDisabled();

    for (const invalidLast4 of ["999", "TEST", "99 9"]) {
      await user.clear(last4);
      await user.type(last4, invalidLast4);
      expect(save).toBeDisabled();
      await user.click(save);
    }
    expect(createPatient).not.toHaveBeenCalled();
    await user.clear(last4);
    await user.type(last4, "9999");
    expect(save).toBeEnabled();
    expect(form.queryByText("Enter exactly four digits.")).not.toBeInTheDocument();
    await user.click(save);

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

  it("requires replacement of an invalid stored last4 before saving a patient edit", async () => {
    const original = syntheticPatientsForTests[0];
    const legacy = { ...original, record: { ...original.record, last4: "unknown" } };
    const listPatients = vi.fn().mockResolvedValue([legacy]);
    const updatePatient = vi.fn().mockImplementation((_id, payload: PatientEnvelope) => Promise.resolve(payload));
    const user = userEvent.setup();
    render(<App apiClient={makeApi({ listPatients, updatePatient })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await user.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await user.click(await screen.findByRole("button", { name: "Edit SYNTHETIC, P5001" }));

    const form = within(await screen.findByRole("region", { name: "Edit patient form" }));
    const last4 = form.getByLabelText("Last 4");
    const save = form.getByRole("button", { name: "Save" });
    expect(last4).toHaveValue("");
    expect(last4).toHaveAccessibleDescription("Enter exactly four digits.");
    expect(save).toBeDisabled();
    await user.type(last4, "000X");
    expect(save).toBeDisabled();
    await user.click(save);
    expect(updatePatient).not.toHaveBeenCalled();

    await user.clear(last4);
    await user.type(last4, "0007");
    expect(save).toBeEnabled();
    await user.click(save);
    expect(updatePatient).toHaveBeenCalledExactlyOnceWith(legacy.sync.stableId, expect.objectContaining({
      record: expect.objectContaining({ last4: "0007" }),
      sync: expect.objectContaining({ baseSyncVersion: legacy.sync.syncVersion, updateSource: "web" })
    }));
  });

  it("keeps a patient edit based on the version opened until Reload latest", async () => {
    const original = syntheticPatientsForTests[0];
    const newer = {
      ...original,
      record: { ...original.record, displayKey: "SYNTHETIC, P6001" },
      sync: { ...original.sync, syncVersion: 3 }
    };
    const listPatients = vi.fn().mockResolvedValue([original]);
    const updatePatient = vi.fn()
      .mockRejectedValueOnce(new ApiError(409, {
        code: "sync_conflict", serverSyncVersion: 3, serverRecord: newer
      }))
      .mockResolvedValue(newer);
    render(<App apiClient={makeApi({ listPatients, updatePatient })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit SYNTHETIC, P5001" }));
    const form = await screen.findByRole("region", { name: "Edit patient form" });
    const key = within(form).getByLabelText("Display Key");
    await userEvent.clear(key);
    await userEvent.type(key, "SYNTHETIC, P7001");
    listPatients.mockResolvedValue([newer]);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByRole("button", { name: "Edit SYNTHETIC, P6001" });

    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByText(/Sync conflict/)).toBeInTheDocument();
    expect(updatePatient.mock.calls[0][1]).toMatchObject({
      record: { displayKey: "SYNTHETIC, P7001" }, sync: { baseSyncVersion: 2 }
    });
    expect(key).toHaveValue("SYNTHETIC, P7001");
    await userEvent.click(within(form).getByRole("button", { name: "Keep editing" }));
    expect(key).toHaveFocus();
    expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(within(form).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => expect(key).toHaveValue("SYNTHETIC, P6001"));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(updatePatient.mock.calls[1][1].sync.baseSyncVersion).toBe(3);
  });

  it.each([409, 404, "not_found"] as const)("handles a deleted or unavailable patient write (%s)", async (outcome) => {
    const original = syntheticPatientsForTests[0];
    const deleted = { ...original, sync: { ...original.sync, syncVersion: 3, deletedAt: original.sync.updatedAt } };
    const listPatients = vi.fn().mockResolvedValue([original]);
    const client = createApiClient({
      baseUrl: "https://synthetic.example", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token"
    });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(outcome === 409 ? {
      code: "sync_conflict", serverSyncVersion: 3, serverRecord: deleted
    } : { error: outcome === 404 ? "record_deleted" : outcome }, { status: outcome === 409 ? 409 : 404 })));
    const { updatePatient } = client;
    render(<App apiClient={makeApi({ listPatients, updatePatient })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Patients" }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit SYNTHETIC, P5001" }));
    const form = await screen.findByRole("region", { name: "Edit patient form" });
    const risk = within(form).getByLabelText("Risk Level");
    await userEvent.selectOptions(risk, "high");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    if (outcome === "not_found") {
      expect(await screen.findByText("Patient sync is not enabled on this backend.")).toBeInTheDocument();
      expect(risk).toHaveValue("high");
      expect(within(form).queryByRole("button", { name: "Discard edit" })).toBeNull();
      return;
    }
    expect(await within(form).findByText(/patient was deleted/)).toBeInTheDocument();
    expect(risk).toHaveValue("high");
    expect(within(form).queryByRole("button", { name: /Restore/ })).toBeNull();
    listPatients.mockResolvedValue([]);
    await userEvent.click(within(form).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => expect(within(form).getByRole("button", { name: "Reload latest" })).toBeEnabled());
    expect(risk).toHaveValue("high");
    await userEvent.click(within(form).getByRole("button", { name: "Discard edit" }));
    expect(form).not.toBeInTheDocument();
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

  it("keeps a task status attempt on 409 and uses the latest version after reload", async () => {
    const original = syntheticTasksForTests[0];
    const newer = {
      ...original,
      record: { ...original.record, status: "inProgress" as const },
      sync: { ...original.sync, syncVersion: 4 }
    };
    const listTaskItems = vi.fn().mockResolvedValue([original]);
    const updateTaskItem = vi.fn().mockRejectedValueOnce(new ApiError(409, {
      code: "sync_conflict", serverSyncVersion: 4, serverRecord: newer
    })).mockResolvedValue(newer);
    render(
      <App
        apiClient={makeApi({
          listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
          listTaskItems,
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

    expect(await screen.findByText(/Sync conflict/i)).toBeInTheDocument();
    expect(statusSelect).toHaveValue("completed");
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(statusSelect).toHaveFocus();
    await userEvent.selectOptions(statusSelect, "canceled");
    expect(statusSelect).toHaveValue("canceled");
    expect(updateTaskItem).toHaveBeenCalledTimes(1);
    listTaskItems.mockResolvedValue([newer]);
    await userEvent.click(screen.getByRole("button", { name: "Reload latest" }));
    await waitFor(() => expect(statusSelect).toHaveValue("inProgress"));
    await userEvent.selectOptions(statusSelect, "completed");
    expect(updateTaskItem.mock.calls[1][1].sync.baseSyncVersion).toBe(4);
  });

  it.each([409, 404, "not_found"] as const)("handles a deleted or unavailable task write (%s)", async (outcome) => {
    const { updateTaskItem } = createApiClient({
      baseUrl: "https://synthetic.example", getSession: () => operatorSession, devAuthEnabled: true, authMode: "token"
    });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(outcome === 409
      ? { code: "backend_deleted", serverSyncVersion: 4 }
      : { error: outcome === 404 ? "record_deleted" : outcome }, { status: outcome === 409 ? 409 : 404 })));
    const listTaskItems = vi.fn().mockResolvedValue(syntheticTasksForTests);
    window.history.replaceState({}, "", "/tasks");
    render(<App apiClient={makeApi({
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests), listTaskItems, updateTaskItem
    })} initialSession={operatorSession} />);
    const status = await screen.findByLabelText(/Status for SYNTHETIC, P5001 task/i);
    await userEvent.selectOptions(status, "completed");
    if (outcome === "not_found") {
      expect(await screen.findByText("Task sync is not enabled on this backend.")).toBeInTheDocument();
      expect(status).toHaveValue(syntheticTasksForTests[0].record.status);
      expect(screen.queryByText(/task was deleted/)).toBeNull();
      return;
    }
    expect(await screen.findByText(/task was deleted/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Restore/ })).toBeNull();
    listTaskItems.mockResolvedValue([]);
    await userEvent.click(screen.getByRole("button", { name: "Reload latest" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reload latest" })).toBeEnabled());
    expect(status).toHaveValue("completed");
    await userEvent.click(screen.getByRole("button", { name: "Discard edit" }));
    expect(status).not.toBeInTheDocument();
  });

  it.each([
    ["patient", "Patients", "Delete SYNTHETIC, P5001"],
    ["task", "Tasks", "Delete task for SYNTHETIC, P5001"]
  ] as const)("recognizes a %s already deleted elsewhere when confirming a delete", async (record, page, button) => {
    const { deletePatient, deleteTaskItem } = createApiClient({
      baseUrl: "https://synthetic.example", getSession: () => adminSession, devAuthEnabled: true, authMode: "token"
    });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "record_deleted" }, { status: 404 })));
    render(<App apiClient={makeApi({
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
      listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests),
      deletePatient, deleteTaskItem
    })} initialSession={adminSession} />);
    await userEvent.click(within(await screen.findByRole("navigation", { name: "Primary" })).getByRole("button", { name: page }));
    await userEvent.click(await screen.findByRole("button", { name: button }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));
    expect(await screen.findByText(`This ${record} was already deleted elsewhere.`)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  describe("staff doctor links", () => {
    const contacts = doctorCaseTransferContacts();
    const linkedDoctor = { doctorContactId: contacts[0].record.id, name: "Dr Synthetic Alpha, DMD" };
    const loginKey = "synthetic/lab+staff";
    const link: StaffLink = {
      loginKey, doctorContactId: contacts[0].record.id, active: true, version: 2,
      updatedAt: "2026-07-14T14:00:00.000Z", updatedBy: adminSession.userId
    };

    function renderLinks(overrides: Partial<ApiClient>, session = adminSession) {
      window.history.replaceState({}, "", "/doctors");
      render(<App apiClient={makeApi({ listDoctorContacts: vi.fn().mockResolvedValue(contacts), ...overrides })}
        initialSession={session} />);
    }

    it("defaults a linked login to My cases and remembers the selection across navigation", async () => {
      window.history.replaceState({}, "", "/cases");
      const me = vi.fn().mockResolvedValue({ id: operatorSession.userId, role: "operator", authMode: "dev", linkedDoctor });
      render(<App apiClient={makeApi({ me })} initialSession={{ ...operatorSession, backendVerified: false }} />);
      const filter = await screen.findByRole("combobox", { name: "Case ownership" });
      const results = screen.getByRole("region", { name: "Case results" });
      expect(filter).toHaveDisplayValue("My cases");
      expect(await within(results).findByText(cases[0].record.patientIdentifier)).toBeInTheDocument();
      expect(within(results).queryByText(cases[1].record.patientIdentifier)).not.toBeInTheDocument();

      await userEvent.selectOptions(filter, "all");
      expect(within(results).getByText(cases[1].record.patientIdentifier)).toBeInTheDocument();
      await userEvent.selectOptions(filter, "my");
      expect(within(results).queryByText(cases[1].record.patientIdentifier)).not.toBeInTheDocument();
      await userEvent.selectOptions(filter, "all");
      const nav = within(screen.getByRole("navigation", { name: "Primary" }));
      await userEvent.click(nav.getByRole("button", { name: "Dashboard" }));
      await userEvent.click(nav.getByRole("button", { name: "CDL Cases" }));
      expect(screen.getByRole("combobox", { name: "Case ownership" })).toHaveDisplayValue("All cases");
    });

    it("keeps the default case queue across all doctors when the login has no link", async () => {
      window.history.replaceState({}, "", "/cases");
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      const results = screen.getByRole("region", { name: "Case results" });
      expect(await within(results).findByText(cases[0].record.patientIdentifier)).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Provider filter" })).toHaveValue("all");
      await userEvent.click(screen.getByRole("button", { name: "All" }));
      for (const item of cases) expect(await within(results).findByText(item.record.patientIdentifier)).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Case ownership" })).not.toBeInTheDocument();
    });

    it("lists, creates, changes, deactivates and reactivates a link using quoted versions", async () => {
      const writes: { path: string; version: string | null; edit: object }[] = [];
      const createdKey = "synthetic/new+staff";
      vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
        const path = new URL(url).pathname;
        if (path === "/v1/staff-links") return Response.json({ staffLinks: [link] });
        const version = new Headers(init.headers).get("If-Match");
        const edit = JSON.parse(init.body as string);
        writes.push({ path, version, edit });
        return Response.json({ ...link, ...edit, loginKey: createdKey, version: Number(JSON.parse(version!)) + 1 },
          { status: version === '"0"' ? 201 : 200 });
      }));
      const client = createApiClient({ baseUrl: "http://localhost:8788", getSession: () => adminSession, devAuthEnabled: true, authMode: "token" });
      renderLinks({ listStaffLinks: client.listStaffLinks, saveStaffLink: client.saveStaffLink });
      const section = await screen.findByRole("region", { name: "Staff links" });
      expect(within(section).getByText(loginKey)).toBeInTheDocument();
      await userEvent.click(within(section).getByRole("button", { name: "Add staff link" }));
      const form = () => within(screen.getByRole("form", { name: "Edit staff link" }));
      const save = () => userEvent.click(form().getByRole("button", { name: "Save staff link" }));
      const edit = () => userEvent.click(within(section).getByRole("button", { name: "Edit staff link " + createdKey }));
      await userEvent.type(form().getByLabelText("Login key"), createdKey);
      await userEvent.selectOptions(form().getByLabelText("Linked doctor"), contacts[0].record.id);
      await save();
      const created = await within(section).findByRole("row", { name: new RegExp(createdKey.replace("+", "\\+")) });
      expect(within(created).getByText(contacts[0].record.doctorDisplayName)).toBeInTheDocument();
      await edit();
      await userEvent.selectOptions(form().getByLabelText("Linked doctor"), contacts[1].record.id);
      await save();
      expect(within(created).getByText(contacts[1].record.doctorDisplayName)).toBeInTheDocument();
      await edit();
      await userEvent.click(form().getByLabelText("Active"));
      await save();
      expect(within(created).getByText("Inactive")).toBeInTheDocument();
      await edit();
      await userEvent.click(form().getByLabelText("Active"));
      await save();
      expect(within(created).getByText("Active")).toBeInTheDocument();
      expect(writes).toEqual([
        { path: "/v1/staff-links/synthetic%2Fnew%2Bstaff", version: '"0"', edit: { doctorContactId: contacts[0].record.id, active: true } },
        ...[true, false, true].map((active, index) => ({
          path: "/v1/staff-links/synthetic%2Fnew%2Bstaff", version: '"' + (index + 1) + '"',
          edit: { doctorContactId: contacts[1].record.id, active }
        }))
      ]);
    });

    it("keeps the conflicting attempt until Reload latest and saves against the reloaded version", async () => {
      const list = vi.fn().mockResolvedValueOnce([link]).mockResolvedValue([{ ...link, version: 3 }]);
      const save = vi.fn().mockRejectedValueOnce(new ApiError(409, { error: "version_conflict", currentVersion: 3 }))
        .mockResolvedValue({ ...link, active: false, version: 4 });
      renderLinks({ listStaffLinks: list, saveStaffLink: save });
      await userEvent.click(await screen.findByRole("button", { name: "Edit staff link " + loginKey }));
      const form = within(screen.getByRole("form", { name: "Edit staff link" }));
      await userEvent.click(form.getByLabelText("Active"));
      await userEvent.click(form.getByRole("button", { name: "Save staff link" }));
      expect(await form.findByRole("alert")).toHaveTextContent("Your attempted values are shown below");
      expect(form.getByLabelText("Active")).not.toBeChecked();
      expect(form.getByRole("button", { name: "Save staff link" })).toBeDisabled();
      await userEvent.click(form.getByRole("button", { name: "Reload latest" }));
      expect(form.getByLabelText("Active")).toBeChecked();
      await userEvent.click(form.getByLabelText("Active"));
      await userEvent.click(form.getByRole("button", { name: "Save staff link" }));
      expect(save).toHaveBeenLastCalledWith(loginKey, { doctorContactId: link.doctorContactId, active: false }, 3);
    });

    it.each([
      [409, "self_deactivation", "You can’t deactivate your own login."],
      [409, "last_active_admin", "The clinic must keep at least one active admin."],
      [503, "writes_paused", "Staff link changes are paused."]
    ])("shows the staff-link refusal %s %s in plain words", async (status, error, message) => {
      renderLinks({
        listStaffLinks: vi.fn().mockResolvedValue([link]),
        saveStaffLink: vi.fn().mockRejectedValue(new ApiError(status, { error }))
      });
      await userEvent.click(await screen.findByRole("button", { name: "Edit staff link " + loginKey }));
      const form = within(screen.getByRole("form", { name: "Edit staff link" }));
      await userEvent.click(form.getByLabelText("Active"));
      await userEvent.click(form.getByRole("button", { name: "Save staff link" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(form.getByLabelText("Active")).not.toBeChecked();
      if (status === 503) expect(await screen.findByText("Saving is paused by the clinic admin.")).toBeInTheDocument();
    });

    it("never requests staff links for an operator", async () => {
      const list = vi.fn().mockResolvedValue([link]);
      renderLinks({ listStaffLinks: list, saveStaffLink: vi.fn() }, operatorSession);
      await flushReact();
      expect(screen.queryByRole("region", { name: "Staff links" })).not.toBeInTheDocument();
      expect(list).not.toHaveBeenCalled();
    });

    it("hides the Staff links section when the endpoint returns 404", async () => {
      const fetch = vi.fn().mockResolvedValue(Response.json({ error: "not_found" }, { status: 404 }));
      vi.stubGlobal("fetch", fetch);
      const client = createApiClient({ baseUrl: "http://localhost:8788", getSession: () => adminSession, devAuthEnabled: true, authMode: "token" });
      renderLinks({ listStaffLinks: client.listStaffLinks, saveStaffLink: client.saveStaffLink });
      await flushReact();
      expect(fetch).toHaveBeenCalledWith("http://localhost:8788/v1/staff-links", expect.anything());
      expect(screen.queryByRole("region", { name: "Staff links" })).not.toBeInTheDocument();
    });

    it.each([".", ".."])("rejects the dot-segment login key %s before sending a request", async (key) => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      const client = createApiClient({ baseUrl: "http://localhost:8788", getSession: () => adminSession, devAuthEnabled: true, authMode: "token" });
      await expect(client.saveStaffLink?.(key, { doctorContactId: null, active: true }, 0))
        .rejects.toMatchObject({ status: 400, body: { error: "unsupported_login_key" } });
      expect(fetch).not.toHaveBeenCalled();
    });

    it.each([false, true])("shows the revoked-access screen and sign-out (verified=%s)", async (backendVerified) => {
      const inactive = new ApiError(403, { error: "staff_link_inactive" });
      render(<App apiClient={makeApi({
        me: vi.fn().mockRejectedValue(inactive),
        listCases: vi.fn().mockRejectedValue(inactive)
      })} initialSession={{ ...operatorSession, backendVerified }} />);
      expect(await screen.findByText("Your access has been turned off by the clinic admin")).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Primary" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      expect(await screen.findByRole("button", { name: "Enter dashboard" })).toBeInTheDocument();
    });

    it("offers provider sign-out when the OIDC callback login is inactive", async () => {
      window.history.replaceState({}, "", "/auth/callback");
      const signOut = vi.fn().mockResolvedValue(undefined);
      const oidcHandlers: OidcHandlers = {
        signIn: vi.fn(),
        completeSignIn: vi.fn().mockResolvedValue({
          userId: operatorSession.userId, accessToken: "synthetic-inactive-token",
          expiresAt: Math.floor(Date.now() / 1000) + 600
        }),
        signOut
      };
      const me = vi.fn().mockRejectedValue(new ApiError(403, { error: "staff_link_inactive" }));
      render(<App apiClient={makeApi({ me })} initialSession={null} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      expect(await screen.findByText("Your access has been turned off by the clinic admin")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      expect(signOut).toHaveBeenCalledWith({
        session: expect.objectContaining({ userId: operatorSession.userId, backendVerified: false }),
        endProviderSession: true
      });
      expect(window.location.pathname).toBe("/");
      expect(sessionStorage.getItem("clinic-case-manager-web-oidc-session")).toBeNull();
    });
  });

  describe("authoritative doctor contact editor", () => {
    const contact = {
      id: "00000000-0000-0000-0000-000000007001",
      name: "Fictional Provider", phone: "555-0100", email: null, practice: "Fictional Clinic",
      syncVersion: 2
    };

    function renderContacts(initialSession: Session, list: ApiClient["listAuthoritativeDoctorContacts"], save: ApiClient["saveDoctorContact"]) {
      window.history.replaceState({}, "", "/doctors");
      render(<App apiClient={makeApi({
        listAuthoritativeDoctorContacts: list, saveDoctorContact: save
      })} initialSession={initialSession} />);
    }

    it("keeps attempted contact values on 409 and reloads the authoritative fields and version", async () => {
      const newer = { ...contact, phone: "555-0102", syncVersion: 3 };
      const calls: RequestInit[] = [];
      let reloaded = false;
      vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
        const path = new URL(input, "http://localhost").pathname;
        if (path === "/v1/doctor-contacts") {
          return Response.json({ doctorContacts: [reloaded ? newer : contact], hasMore: false });
        }
        if (path === "/v1/doctor-contacts/" + contact.id) {
          calls.push(init);
          if (calls.length === 1) {
            return Response.json({ error: "version_conflict", currentVersion: 3, deleted: false }, { status: 409 });
          }
          return Response.json(newer);
        }
        return Response.json(null, { status: 404 });
      }));
      const client = createApiClient({ baseUrl: "http://localhost:8788", getSession: () => adminSession, devAuthEnabled: true, authMode: "token" });
      renderContacts(adminSession, client.listAuthoritativeDoctorContacts, client.saveDoctorContact);
      await userEvent.click(await screen.findByRole("button", { name: "Edit contact Fictional Provider" }));
      const form = screen.getByRole("form", { name: "Edit doctor contact" });
      const phone = within(form).getByLabelText("Phone");
      await userEvent.clear(phone);
      await userEvent.type(phone, "555-0101");
      await userEvent.click(within(form).getByRole("button", { name: "Save contact" }));
      expect(await within(form).findByText(/Sync conflict/)).toBeInTheDocument();
      expect(phone).toHaveValue("555-0101");
      expect(new Headers(calls[0].headers).get("If-Match")).toBe('"2"');
      await userEvent.click(within(form).getByRole("button", { name: "Keep editing" }));
      expect(phone).toHaveValue("555-0101");
      reloaded = true;
      await userEvent.click(within(form).getByRole("button", { name: "Reload latest" }));
      await waitFor(() => expect(phone).toHaveValue("555-0102"));
      await userEvent.click(within(form).getByRole("button", { name: "Save contact" }));
      expect(new Headers(calls[1].headers).get("If-Match")).toBe('"3"');
    });

    it("restores a deleted contact only after an explicit admin action with the tombstone version", async () => {
      const list = vi.fn().mockResolvedValue([contact]);
      const save = vi.fn()
        .mockRejectedValueOnce(new ApiError(409, { error: "version_conflict", currentVersion: 3, deleted: true }))
        .mockResolvedValue({ ...contact, name: "Fictional Updated Provider", syncVersion: 4 });
      renderContacts(adminSession, list, save);
      await userEvent.click(await screen.findByRole("button", { name: "Edit contact Fictional Provider" }));
      const form = screen.getByRole("form", { name: "Edit doctor contact" });
      const name = within(form).getByLabelText("Name");
      await userEvent.clear(name);
      await userEvent.type(name, "Fictional Updated Provider");
      await userEvent.click(within(form).getByRole("button", { name: "Save contact" }));
      expect(await within(form).findByText(/contact was deleted/)).toBeInTheDocument();
      expect(name).toHaveValue("Fictional Updated Provider");
      expect(save).toHaveBeenCalledTimes(1);
      await userEvent.click(within(form).getByRole("button", { name: "Restore contact" }));
      expect(save).toHaveBeenLastCalledWith(contact.id, expect.objectContaining({ name: "Fictional Updated Provider" }), 3);
    });

    it("never mounts contact editing or restore controls for an operator", async () => {
      const list = vi.fn().mockResolvedValue([contact]);
      renderContacts(operatorSession, list, vi.fn());
      await screen.findByRole("heading", { name: "Doctors" });
      expect(screen.queryByRole("button", { name: /Edit contact|Restore contact/ })).toBeNull();
      expect(list).not.toHaveBeenCalled();
    });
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
