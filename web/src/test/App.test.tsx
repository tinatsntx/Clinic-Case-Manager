import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError, createApiClient, type ApiClient } from "../api/client";
import { CDL_TURNAROUND_SETTINGS_STORAGE_KEY } from "../domain/cdlTurnaroundPolicy";
import type { CaseProofAccountScope, CaseProofLabDirectoryEntry, CDLCaseSyncEnvelope, DoctorContactEnvelope, IPhoneDashboardSnapshot, OperationalAssetEnvelope, PatientEnvelope, PendingReviewProjection, Session, TaskItemEnvelope } from "../types";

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

const caseProofPreviewBoundaryApiMethods = [
  "listCaseProofAccountScopes",
  "listCaseProofLabDirectoryEntries",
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

  it("renders the dashboard from backend data", async () => {
    const api = makeApi();

    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open active queue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open executive report" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open reports" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open CaseProof readiness" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open CaseProof demo workflow" })).toBeInTheDocument();
    expect(screen.getByText("CaseProof")).toBeInTheDocument();
    expect(screen.getByText("Readiness panel")).toBeInTheDocument();
    expect(screen.getByText("CaseProof Demo")).toBeInTheDocument();
    expect(screen.getByText("SYN-WORKFLOW-001 - Demo readiness only")).toBeInTheDocument();
    const caseProofDashboardSummary = screen.getByRole("region", { name: "CaseProof dashboard summary" });
    expect(within(caseProofDashboardSummary).getByRole("heading", { name: "CaseProof summary" })).toBeInTheDocument();
    expect(
      within(caseProofDashboardSummary).getByText("Compact local/dev status; detailed proof lives in Settings")
    ).toBeInTheDocument();
    expect(within(caseProofDashboardSummary).getAllByRole("listitem")).toHaveLength(4);
    expect(within(caseProofDashboardSummary).getByText("Workflow preview")).toBeInTheDocument();
    expect(within(caseProofDashboardSummary).getByText("Account scope")).toBeInTheDocument();
    expect(within(caseProofDashboardSummary).getByText("Lab directory")).toBeInTheDocument();
    expect(within(caseProofDashboardSummary).getByText("External exchange")).toBeInTheDocument();
    expect(
      within(caseProofDashboardSummary).getByText(
        "Dashboard now keeps CaseProof to this compact overview. Settings remains the detailed read-only home for readiness, account scopes, lab directory, human review proof, and synthetic workflow details."
      )
    ).toBeInTheDocument();
    expect(
      within(caseProofDashboardSummary).getByText(
        "No writes, sending, uploads, AI review, public links, production flags, account switching, routing changes, or PHI behavior are enabled here."
      )
    ).toBeInTheDocument();
    expect(within(caseProofDashboardSummary).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofDashboardSummary).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Archived CaseProof dashboard proof details")).toHaveClass(
      "dashboard-cp-detail-archive"
    );
    const dashboardAccountScope = screen.getByRole("region", { name: "CaseProof dashboard account-scope snapshot" });
    expect(within(dashboardAccountScope).getByRole("heading", { name: "CaseProof account scope" })).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("Minimized active-scope inventory for local/dev visibility")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("Not loaded")).toBeInTheDocument();
    expect(
      within(dashboardAccountScope).getAllByText("No account-scope probe data is loaded on the Dashboard yet.").length
    ).toBeGreaterThan(0);
    expect(within(dashboardAccountScope).getByText("Snapshot only")).toBeInTheDocument();
    expect(
      within(dashboardAccountScope).getByText(
        "Read-only snapshot - this does not switch accounts, authorize access, filter cases, store choices, or change routing."
      )
    ).toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("radio")).not.toBeInTheDocument();
    const dashboardAccountIsolation = screen.getByRole("region", { name: "CaseProof dashboard account-isolation snapshot" });
    expect(within(dashboardAccountIsolation).getByRole("heading", { name: "CaseProof account isolation" })).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Synthetic account-boundary proof for local/dev visibility")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Account isolation visible")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("1 allowed, 3 blocked before runtime.")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Read-only proof")).toBeInTheDocument();
    const accountIsolationRows = within(
      within(dashboardAccountIsolation).getByRole("list", { name: "CaseProof account-isolation dashboard rows" })
    ).getAllByRole("listitem");
    expect(accountIsolationRows).toHaveLength(4);
    expect(within(dashboardAccountIsolation).getByText("Same-account resource check")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Cross-account resource check")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("VA/commercial comparison")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Demo/production comparison")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getByText("Synthetic doctor-office scope matches the requested resource account.")).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).getAllByText("Blocked")).toHaveLength(3);
    expect(
      within(dashboardAccountIsolation).getByText(
        "Synthetic snapshot only - this does not switch accounts, authorize access, filter cases, store choices, route work, read sensitive data, or enable production behavior."
      )
    ).toBeInTheDocument();
    expect(within(dashboardAccountIsolation).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardAccountIsolation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardAccountIsolation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountIsolation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountIsolation).queryByRole("radio")).not.toBeInTheDocument();
    const dashboardExternalExchange = screen.getByRole("region", {
      name: "CaseProof dashboard external-exchange draft snapshot"
    });
    expect(within(dashboardExternalExchange).getByRole("heading", { name: "CaseProof external exchange" })).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("Draft gate status for local/dev visibility")).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("External-exchange drafts gated off")).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("3 safeguards visible before runtime.")).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("No draft calls")).toBeInTheDocument();
    const externalExchangeRows = within(
      within(dashboardExternalExchange).getByRole("list", { name: "CaseProof external-exchange draft dashboard rows" })
    ).getAllByRole("listitem");
    expect(externalExchangeRows).toHaveLength(3);
    expect(within(dashboardExternalExchange).getByText("Draft preparation")).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("Exchange runtime path")).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getByText("Production boundary")).toBeInTheDocument();
    expect(
      within(dashboardExternalExchange).getByText("Dashboard does not create, prepare, read, or store external-exchange drafts.")
    ).toBeInTheDocument();
    expect(within(dashboardExternalExchange).getAllByText("Gated off")).toHaveLength(2);
    expect(
      within(dashboardExternalExchange).getByText(
        "Dashboard snapshot only - this does not call draft APIs, create drafts, transfer cases, upload files, run AI, or enable production behavior."
      )
    ).toBeInTheDocument();
    expect(within(dashboardExternalExchange).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardExternalExchange).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardExternalExchange).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardExternalExchange).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardExternalExchange).queryByRole("radio")).not.toBeInTheDocument();
    const dashboardLabDirectory = screen.getByRole("region", { name: "CaseProof dashboard lab-directory snapshot" });
    expect(within(dashboardLabDirectory).getByRole("heading", { name: "CaseProof lab directory" })).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("Minimized lab-directory inventory for local/dev visibility")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("Not loaded")).toBeInTheDocument();
    expect(
      within(dashboardLabDirectory).getAllByText("No lab-directory probe data is loaded on the Dashboard yet.").length
    ).toBeGreaterThan(0);
    expect(within(dashboardLabDirectory).getByText("Snapshot only")).toBeInTheDocument();
    expect(
      within(dashboardLabDirectory).getByText(
        "Display names are recognition only. Candidate status does not send cases, approve lab exchange, create public links, or change routing."
      )
    ).toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("radio")).not.toBeInTheDocument();
    const demoDetail = screen.getByRole("region", { name: "CaseProof demo workflow detail" });
    expect(within(demoDetail).getByRole("heading", { name: "CaseProof demo workflow" })).toBeInTheDocument();
    expect(within(demoDetail).getByText("Synthetic Doctor Office")).toBeInTheDocument();
    expect(within(demoDetail).getByText("Synthetic Ready Lab")).toBeInTheDocument();
    expect(within(demoDetail).getByText("Universal packet preview")).toBeInTheDocument();
    expect(within(demoDetail).getByText("Clinic capture")).toBeInTheDocument();
    expect(within(demoDetail).getByText("Blocked before send")).toBeInTheDocument();
    const demoSafeguards = within(demoDetail).getByRole("group", { name: "CaseProof demo workflow safeguards" });
    expect(within(demoSafeguards).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(within(demoSafeguards).getByText("2 clear, 3 parked")).toBeInTheDocument();
    expect(within(demoSafeguards).getByText("Synthetic/demo-safe only")).toBeInTheDocument();
    expect(within(demoSafeguards).getByText("Route creation")).toBeInTheDocument();
    expect(within(demoSafeguards).getByText("Write path")).toBeInTheDocument();
    expect(within(demoSafeguards).getByText("External transfer")).toBeInTheDocument();
    expect(within(demoSafeguards).queryByText("Runtime expansion")).not.toBeInTheDocument();
    const demoNextSetup = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow next setup"
    });
    expect(within(demoNextSetup).getByText("Next setup cue")).toBeInTheDocument();
    expect(within(demoNextSetup).getByText("Review demo checklist in Settings before any send path exists.")).toBeInTheDocument();
    expect(within(demoNextSetup).getByText("Parked")).toBeInTheDocument();
    const setupChecklistStatus = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow setup checklist status"
    });
    expect(within(setupChecklistStatus).getByText("Setup checklist status")).toBeInTheDocument();
    expect(
      within(setupChecklistStatus).getByText("Synthetic checklist is visible in Settings; no action path is enabled.")
    ).toBeInTheDocument();
    expect(within(setupChecklistStatus).getByText("Visible")).toBeInTheDocument();
    const workflowReadinessChecklist = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow readiness mini-checklist"
    });
    expect(within(workflowReadinessChecklist).getByText("Workflow readiness checklist")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("2 ready, 2 needs review, 1 locked")).toBeInTheDocument();
    expect(
      within(workflowReadinessChecklist).getByRole("list", { name: "CaseProof workflow readiness checklist items" })
    ).toBeInTheDocument();
    expect(
      within(within(workflowReadinessChecklist).getByRole("list", { name: "CaseProof workflow readiness checklist items" })).getAllByRole(
        "listitem"
      )
    ).toHaveLength(5);
    expect(within(workflowReadinessChecklist).getByText("Packet foundation")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("Required items")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("Lab route")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("Exchange controls")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("Release safety")).toBeInTheDocument();
    expect(within(workflowReadinessChecklist).getByText("Review needed")).toBeInTheDocument();
    const workflowHumanReview = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow human-review checkpoint summary"
    });
    expect(within(workflowHumanReview).getByText("Human-review checkpoint")).toBeInTheDocument();
    expect(
      within(workflowHumanReview).getByText("7 clear, 1 needs review; 6 confirmed, 0 corrected, 1 waived, 1 held")
    ).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Staff review required")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Packet")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("SYN-REVIEW-001")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Single Crown")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Draft boundary")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Missing-info draft only; Blocked until review")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Exchange state")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("No exchange action")).toBeInTheDocument();
    expect(within(workflowHumanReview).getByText("Local-only proof")).toBeInTheDocument();
    expect(
      within(workflowHumanReview).getByText("Dashboard readout is passive and changes no packet state.")
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowHumanReview).getByRole("list", {
          name: "CaseProof workflow human-review checkpoint items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(4);
    const workflowHumanReviewRequirements = within(workflowHumanReview).getByRole("group", {
      name: "CaseProof demo workflow human-review requirement snapshot"
    });
    expect(within(workflowHumanReviewRequirements).getByText("Requirement snapshot")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("8 items; 7 clear, 1 needs review")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Synthetic")).toBeInTheDocument();
    expect(
      within(
        within(workflowHumanReviewRequirements).getByRole("list", {
          name: "CaseProof human-review requirement rows"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(8);
    expect(within(workflowHumanReviewRequirements).getByText("Provider")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Doctor case ID")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Requested return")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Tooth number")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Shade")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Scan or impression")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Bite record")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getByText("Opposing model or scan")).toBeInTheDocument();
    expect(within(workflowHumanReviewRequirements).getAllByText("Present")).toHaveLength(4);
    expect(within(workflowHumanReviewRequirements).getAllByText("Received")).toHaveLength(2);
    expect(within(workflowHumanReviewRequirements).getByText("Waived with reason")).toBeInTheDocument();
    expect(within(workflowHumanReview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowHumanReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowHumanReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowHumanReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowHumanReview).queryByRole("radio")).not.toBeInTheDocument();
    const workflowReadinessBlockers = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow readiness blockers"
    });
    expect(within(workflowReadinessBlockers).getByText("Readiness blockers")).toBeInTheDocument();
    expect(within(workflowReadinessBlockers).getByText("2 needs review, 1 locked")).toBeInTheDocument();
    expect(
      within(workflowReadinessBlockers).getByRole("list", { name: "CaseProof workflow readiness blocker items" })
    ).toBeInTheDocument();
    expect(
      within(within(workflowReadinessBlockers).getByRole("list", { name: "CaseProof workflow readiness blocker items" })).getAllByRole(
        "listitem"
      )
    ).toHaveLength(3);
    expect(within(workflowReadinessBlockers).getByText("Required items")).toBeInTheDocument();
    expect(within(workflowReadinessBlockers).getByText("Exchange controls")).toBeInTheDocument();
    expect(within(workflowReadinessBlockers).getByText("Release safety")).toBeInTheDocument();
    expect(within(workflowReadinessBlockers).getByText("Review needed")).toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByText("Packet foundation")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByText("Lab route")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessBlockers).queryByRole("radio")).not.toBeInTheDocument();
    const workflowReadinessDependencies = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow readiness dependencies"
    });
    expect(within(workflowReadinessDependencies).getByText("Workflow dependencies")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(
      within(workflowReadinessDependencies).getByRole("list", { name: "CaseProof workflow readiness dependency items" })
    ).toBeInTheDocument();
    expect(
      within(within(workflowReadinessDependencies).getByRole("list", { name: "CaseProof workflow readiness dependency items" })).getAllByRole(
        "listitem"
      )
    ).toHaveLength(5);
    expect(within(workflowReadinessDependencies).getByText("Packet preview")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("Staff review")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("Delivery control")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("Exchange path")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("Production release")).toBeInTheDocument();
    expect(
      within(workflowReadinessDependencies).getByText("Synthetic staff note remains the open dependency.")
    ).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowReadinessDependencies).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowReadinessDependencies).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowReadinessDependencies).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessDependencies).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessDependencies).queryByRole("radio")).not.toBeInTheDocument();
    const workflowReviewStates = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow review-state summary"
    });
    expect(within(workflowReviewStates).getByText("Workflow review states")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByRole("list", { name: "CaseProof workflow review-state items" })).toBeInTheDocument();
    expect(
      within(within(workflowReviewStates).getByRole("list", { name: "CaseProof workflow review-state items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowReviewStates).getByText("Packet review")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Staff note review")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Delivery review")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Exchange review")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Production review")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Synthetic staff note remains open.")).toBeInTheDocument();
    expect(within(workflowReviewStates).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowReviewStates).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowReviewStates).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowReviewStates).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowReviewStates).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowReviewStates).queryByRole("radio")).not.toBeInTheDocument();
    const workflowExceptions = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow exception summary"
    });
    expect(within(workflowExceptions).getByText("Workflow exceptions")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowExceptions).getByRole("list", { name: "CaseProof workflow exception items" })).toBeInTheDocument();
    expect(
      within(within(workflowExceptions).getByRole("list", { name: "CaseProof workflow exception items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowExceptions).getByText("Packet exception check")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Staff note exception")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Delivery exception")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Exchange exception")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Production exception")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Synthetic staff note remains the open exception.")).toBeInTheDocument();
    expect(within(workflowExceptions).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowExceptions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowExceptions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowExceptions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowExceptions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowExceptions).queryByRole("radio")).not.toBeInTheDocument();
    const workflowCompletions = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow completion summary"
    });
    expect(within(workflowCompletions).getByText("Workflow completions")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowCompletions).getByRole("list", { name: "CaseProof workflow completion items" })).toBeInTheDocument();
    expect(
      within(within(workflowCompletions).getByRole("list", { name: "CaseProof workflow completion items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowCompletions).getByText("Packet completion check")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Staff note completion")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Delivery completion")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Exchange completion")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Production completion")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Synthetic staff note remains the open completion item.")).toBeInTheDocument();
    expect(within(workflowCompletions).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowCompletions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowCompletions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowCompletions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowCompletions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowCompletions).queryByRole("radio")).not.toBeInTheDocument();
    const workflowOutcomes = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow outcome summary"
    });
    expect(within(workflowOutcomes).getByText("Workflow outcomes")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByRole("list", { name: "CaseProof workflow outcome items" })).toBeInTheDocument();
    expect(
      within(within(workflowOutcomes).getByRole("list", { name: "CaseProof workflow outcome items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowOutcomes).getByText("Packet outcome check")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Staff note outcome")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Delivery outcome")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Exchange outcome")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Production outcome")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Synthetic staff note remains the open outcome item.")).toBeInTheDocument();
    expect(within(workflowOutcomes).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowOutcomes).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowOutcomes).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowOutcomes).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowOutcomes).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowOutcomes).queryByRole("radio")).not.toBeInTheDocument();
    const workflowReadinessToRoute = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow readiness-to-route summary"
    });
    expect(within(workflowReadinessToRoute).getByText("Workflow readiness to route")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(
      within(workflowReadinessToRoute).getByRole("list", { name: "CaseProof workflow readiness-to-route items" })
    ).toBeInTheDocument();
    expect(
      within(within(workflowReadinessToRoute).getByRole("list", { name: "CaseProof workflow readiness-to-route items" })).getAllByRole(
        "listitem"
      )
    ).toHaveLength(5);
    expect(within(workflowReadinessToRoute).getByText("Packet route readiness")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("Staff note route readiness")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("Delivery route readiness")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("Exchange route readiness")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("Production route readiness")).toBeInTheDocument();
    expect(
      within(workflowReadinessToRoute).getByText("Synthetic staff note remains the open readiness-to-route item.")
    ).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowReadinessToRoute).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowReadinessToRoute).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowReadinessToRoute).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessToRoute).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowReadinessToRoute).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteBlockers = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-blocker summary"
    });
    expect(within(workflowRouteBlockers).getByText("Workflow route blockers")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByRole("list", { name: "CaseProof workflow route-blocker items" })).toBeInTheDocument();
    expect(
      within(within(workflowRouteBlockers).getByRole("list", { name: "CaseProof workflow route-blocker items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteBlockers).getByText("Packet route blocker check")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Staff note route blocker")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Delivery route blocker")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Exchange route blocker")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Production route blocker")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Synthetic staff note remains the open route blocker.")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteBlockers).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteBlockers).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteBlockers).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteBlockers).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteBlockers).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteChoices = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-choice summary"
    });
    expect(within(workflowRouteChoices).getByText("Workflow route choices")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByRole("list", { name: "CaseProof workflow route-choice items" })).toBeInTheDocument();
    expect(
      within(within(workflowRouteChoices).getByRole("list", { name: "CaseProof workflow route-choice items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteChoices).getByText("Packet route choice")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Staff note route choice")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Delivery route choice")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Exchange route choice")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Production route choice")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Synthetic staff note remains the open route-choice item.")).toBeInTheDocument();
    expect(within(workflowRouteChoices).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteChoices).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteChoices).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteChoices).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteChoices).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteChoices).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteReviews = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-review summary"
    });
    expect(within(workflowRouteReviews).getByText("Workflow route reviews")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByRole("list", { name: "CaseProof workflow route-review items" })).toBeInTheDocument();
    expect(
      within(within(workflowRouteReviews).getByRole("list", { name: "CaseProof workflow route-review items" })).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteReviews).getByText("Packet route review")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Staff note route review")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Delivery route review")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Exchange route review")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Production route review")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Synthetic staff note remains the open route-review item.")).toBeInTheDocument();
    expect(within(workflowRouteReviews).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteReviews).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteReviews).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteReviews).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteReviews).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteReviews).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteConfirmations = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-confirmation summary"
    });
    expect(within(workflowRouteConfirmations).getByText("Workflow route confirmations")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("1 clear, 1 needs review, 3 blocked")).toBeInTheDocument();
    expect(
      within(workflowRouteConfirmations).getByRole("list", { name: "CaseProof workflow route-confirmation items" })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteConfirmations).getByRole("list", { name: "CaseProof workflow route-confirmation items" })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteConfirmations).getByText("Packet route confirmation")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Staff note route confirmation")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Delivery route confirmation")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Exchange route confirmation")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Production route confirmation")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Synthetic staff note remains the open route-confirmation item.")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteConfirmations).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteConfirmations).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteConfirmations).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteConfirmations).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteConfirmations).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteReadinessReviews = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-readiness review preview summary"
    });
    expect(
      within(workflowRouteReadinessReviews).getByText("Workflow route-readiness review preview")
    ).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("1 ready, 1 needs review, 3 parked")).toBeInTheDocument();
    expect(
      within(workflowRouteReadinessReviews).getByRole("list", {
        name: "CaseProof workflow route-readiness review preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteReadinessReviews).getByRole("list", {
          name: "CaseProof workflow route-readiness review preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteReadinessReviews).getByText("Packet route-readiness review preview")).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("Staff note route-readiness review preview")).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("Delivery route-readiness review preview")).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("Exchange route-readiness review preview")).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("Production route-readiness review preview")).toBeInTheDocument();
    expect(
      within(workflowRouteReadinessReviews).getByText("Synthetic staff note remains the open route-readiness review item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteReadinessReviews).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRoutePreflights = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-preflight preview summary"
    });
    expect(within(workflowRoutePreflights).getByText("Workflow route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("1 ready, 1 needs review, 3 parked")).toBeInTheDocument();
    expect(
      within(workflowRoutePreflights).getByRole("list", { name: "CaseProof workflow route-preflight preview items" })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRoutePreflights).getByRole("list", { name: "CaseProof workflow route-preflight preview items" })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRoutePreflights).getByText("Packet route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Staff note route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Delivery route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Exchange route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Production route-preflight preview")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Synthetic staff note remains the open route-preflight item.")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRoutePreflights).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRoutePreflights).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRoutePreflights).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRoutePreflights).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRoutePreflights).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteFinalChecks = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-final-check preview summary"
    });
    expect(within(workflowRouteFinalChecks).getByText("Workflow route-final-check preview")).toBeInTheDocument();
    expect(
      within(workflowRouteFinalChecks).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteFinalChecks).getByRole("list", {
        name: "CaseProof workflow route-final-check preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteFinalChecks).getByRole("list", {
          name: "CaseProof workflow route-final-check preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteFinalChecks).getByText("Packet route-final-check preview")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Staff note route-final-check preview")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Delivery route-final-check preview")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Exchange route-final-check preview")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Production route-final-check preview")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Synthetic staff note remains the open final-check preview item.")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteFinalChecks).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryCards = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-card preview summary"
    });
    expect(within(workflowRouteSummaryCards).getByText("Workflow route-summary-card preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCards).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCards).getByRole("list", {
        name: "CaseProof workflow route-summary-card preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryCards).getByRole("list", {
          name: "CaseProof workflow route-summary-card preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryCards).getByText("Packet route-summary-card preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).getByText("Staff note route-summary-card preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).getByText("Delivery route-summary-card preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).getByText("Exchange route-summary-card preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).getByText("Production route-summary-card preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCards).getByText("Synthetic staff note remains the open summary-card preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCards).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryDetails = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-detail preview summary"
    });
    expect(within(workflowRouteSummaryDetails).getByText("Workflow route-summary-detail preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDetails).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDetails).getByRole("list", {
        name: "CaseProof workflow route-summary-detail preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryDetails).getByRole("list", {
          name: "CaseProof workflow route-summary-detail preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryDetails).getByText("Packet route-summary-detail preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).getByText("Staff note route-summary-detail preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).getByText("Delivery route-summary-detail preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).getByText("Exchange route-summary-detail preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).getByText("Production route-summary-detail preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDetails).getByText("Synthetic staff note remains the open summary-detail preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDetails).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryNotes = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-note preview summary"
    });
    expect(within(workflowRouteSummaryNotes).getByText("Workflow route-summary-note preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryNotes).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryNotes).getByRole("list", {
        name: "CaseProof workflow route-summary-note preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryNotes).getByRole("list", {
          name: "CaseProof workflow route-summary-note preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryNotes).getByText("Packet route-summary-note preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).getByText("Staff note route-summary-note preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).getByText("Delivery route-summary-note preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).getByText("Exchange route-summary-note preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).getByText("Production route-summary-note preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryNotes).getByText("Synthetic staff note remains the open summary-note preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryNotes).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryStatuses = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-status preview summary"
    });
    expect(within(workflowRouteSummaryStatuses).getByText("Workflow route-summary-status preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStatuses).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStatuses).getByRole("list", {
        name: "CaseProof workflow route-summary-status preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryStatuses).getByRole("list", {
          name: "CaseProof workflow route-summary-status preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryStatuses).getByText("Packet route-summary-status preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).getByText("Staff note route-summary-status preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).getByText("Delivery route-summary-status preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).getByText("Exchange route-summary-status preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).getByText("Production route-summary-status preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStatuses).getByText("Synthetic staff note remains the open summary-status preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStatuses).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryVerdicts = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-verdict preview summary"
    });
    expect(within(workflowRouteSummaryVerdicts).getByText("Workflow route-summary-verdict preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryVerdicts).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryVerdicts).getByRole("list", {
        name: "CaseProof workflow route-summary-verdict preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryVerdicts).getByRole("list", {
          name: "CaseProof workflow route-summary-verdict preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryVerdicts).getByText("Packet route-summary-verdict preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).getByText("Staff note route-summary-verdict preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).getByText("Delivery route-summary-verdict preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).getByText("Exchange route-summary-verdict preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).getByText("Production route-summary-verdict preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryVerdicts).getByText("Synthetic staff note remains the open summary-verdict preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryVerdicts).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryDecisions = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-decision preview summary"
    });
    expect(within(workflowRouteSummaryDecisions).getByText("Workflow route-summary-decision preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDecisions).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDecisions).getByRole("list", {
        name: "CaseProof workflow route-summary-decision preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryDecisions).getByRole("list", {
          name: "CaseProof workflow route-summary-decision preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryDecisions).getByText("Packet route-summary-decision preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).getByText("Staff note route-summary-decision preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).getByText("Delivery route-summary-decision preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).getByText("Exchange route-summary-decision preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).getByText("Production route-summary-decision preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDecisions).getByText("Synthetic staff note remains the open summary-decision preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDecisions).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryStaffReviews = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-staff-review preview summary"
    });
    expect(
      within(workflowRouteSummaryStaffReviews).getByText("Workflow route-summary-staff-review preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStaffReviews).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStaffReviews).getByRole("list", {
        name: "CaseProof workflow route-summary-staff-review preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryStaffReviews).getByRole("list", {
          name: "CaseProof workflow route-summary-staff-review preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryStaffReviews).getByText("Packet route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).getByText("Staff note route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).getByText("Delivery route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).getByText("Exchange route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).getByText("Production route-summary-staff-review preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStaffReviews).getByText(
        "Synthetic staff note remains the open route-summary-staff-review preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStaffReviews).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryFollowUps = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-follow-up preview summary"
    });
    expect(
      within(workflowRouteSummaryFollowUps).getByText("Workflow route-summary-follow-up preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFollowUps).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFollowUps).getByRole("list", {
        name: "CaseProof workflow route-summary-follow-up preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryFollowUps).getByRole("list", {
          name: "CaseProof workflow route-summary-follow-up preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryFollowUps).getByText("Packet route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).getByText("Staff note route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).getByText("Delivery route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).getByText("Exchange route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).getByText("Production route-summary-follow-up preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFollowUps).getByText(
        "Synthetic staff note remains the open route-summary-follow-up preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFollowUps).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryWatchlists = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-watchlist preview summary"
    });
    expect(
      within(workflowRouteSummaryWatchlists).getByText("Workflow route-summary-watchlist preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryWatchlists).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryWatchlists).getByRole("list", {
        name: "CaseProof workflow route-summary-watchlist preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryWatchlists).getByRole("list", {
          name: "CaseProof workflow route-summary-watchlist preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryWatchlists).getByText("Packet route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).getByText("Staff note route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).getByText("Delivery route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).getByText("Exchange route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).getByText("Production route-summary-watchlist preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryWatchlists).getByText(
        "Synthetic staff note remains the open route-summary-watchlist preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryWatchlists).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryAttentions = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-attention preview summary"
    });
    expect(
      within(workflowRouteSummaryAttentions).getByText("Workflow route-summary-attention preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryAttentions).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryAttentions).getByRole("list", {
        name: "CaseProof workflow route-summary-attention preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryAttentions).getByRole("list", {
          name: "CaseProof workflow route-summary-attention preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryAttentions).getByText("Packet route-summary-attention preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).getByText("Staff note route-summary-attention preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).getByText("Delivery route-summary-attention preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).getByText("Exchange route-summary-attention preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).getByText("Production route-summary-attention preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryAttentions).getByText(
        "Synthetic staff note remains the open route-summary-attention preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryAttentions).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryEscalations = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-escalation preview summary"
    });
    expect(
      within(workflowRouteSummaryEscalations).getByText("Workflow route-summary-escalation preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryEscalations).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryEscalations).getByRole("list", {
        name: "CaseProof workflow route-summary-escalation preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryEscalations).getByRole("list", {
          name: "CaseProof workflow route-summary-escalation preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryEscalations).getByText("Packet route-summary-escalation preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).getByText("Staff note route-summary-escalation preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).getByText("Delivery route-summary-escalation preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).getByText("Exchange route-summary-escalation preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).getByText("Production route-summary-escalation preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryEscalations).getByText(
        "Synthetic staff note remains the open route-summary-escalation preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryEscalations).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryResolutions = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-resolution preview summary"
    });
    expect(
      within(workflowRouteSummaryResolutions).getByText("Workflow route-summary-resolution preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryResolutions).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryResolutions).getByRole("list", {
        name: "CaseProof workflow route-summary-resolution preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryResolutions).getByRole("list", {
          name: "CaseProof workflow route-summary-resolution preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryResolutions).getByText("Packet route-summary-resolution preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).getByText("Staff note route-summary-resolution preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).getByText("Delivery route-summary-resolution preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).getByText("Exchange route-summary-resolution preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).getByText("Production route-summary-resolution preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryResolutions).getByText(
        "Synthetic staff note remains the open route-summary-resolution preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryResolutions).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryClosures = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-closure preview summary"
    });
    expect(
      within(workflowRouteSummaryClosures).getByText("Workflow route-summary-closure preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryClosures).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryClosures).getByRole("list", {
        name: "CaseProof workflow route-summary-closure preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryClosures).getByRole("list", {
          name: "CaseProof workflow route-summary-closure preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryClosures).getByText("Packet route-summary-closure preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).getByText("Staff note route-summary-closure preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).getByText("Delivery route-summary-closure preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).getByText("Exchange route-summary-closure preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).getByText("Production route-summary-closure preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryClosures).getByText(
        "Synthetic staff note remains the open route-summary-closure preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryClosures).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryRecaps = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-recap preview summary"
    });
    expect(within(workflowRouteSummaryRecaps).getByText("Workflow route-summary-recap preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRecaps).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRecaps).getByRole("list", {
        name: "CaseProof workflow route-summary-recap preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryRecaps).getByRole("list", {
          name: "CaseProof workflow route-summary-recap preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryRecaps).getByText("Packet route-summary-recap preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).getByText("Staff note route-summary-recap preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).getByText("Delivery route-summary-recap preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).getByText("Exchange route-summary-recap preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).getByText("Production route-summary-recap preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRecaps).getByText(
        "Synthetic staff note remains the open route-summary-recap preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRecaps).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryReadouts = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-readout preview summary"
    });
    expect(
      within(workflowRouteSummaryReadouts).getByText("Workflow route-summary-readout preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryReadouts).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryReadouts).getByRole("list", {
        name: "CaseProof workflow route-summary-readout preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryReadouts).getByRole("list", {
          name: "CaseProof workflow route-summary-readout preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryReadouts).getByText("Packet route-summary-readout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).getByText("Staff note route-summary-readout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).getByText("Delivery route-summary-readout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).getByText("Exchange route-summary-readout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).getByText("Production route-summary-readout preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryReadouts).getByText(
        "Synthetic staff note remains the open route-summary-readout preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryReadouts).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryBriefs = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-brief preview summary"
    });
    expect(within(workflowRouteSummaryBriefs).getByText("Workflow route-summary-brief preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBriefs).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBriefs).getByRole("list", {
        name: "CaseProof workflow route-summary-brief preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryBriefs).getByRole("list", {
          name: "CaseProof workflow route-summary-brief preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryBriefs).getByText("Packet route-summary-brief preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).getByText("Staff note route-summary-brief preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).getByText("Delivery route-summary-brief preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).getByText("Exchange route-summary-brief preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).getByText("Production route-summary-brief preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBriefs).getByText("Synthetic staff note remains the open route-summary-brief preview item.")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBriefs).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryDigests = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-digest preview summary"
    });
    expect(within(workflowRouteSummaryDigests).getByText("Workflow route-summary-digest preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDigests).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDigests).getByRole("list", {
        name: "CaseProof workflow route-summary-digest preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryDigests).getByRole("list", {
          name: "CaseProof workflow route-summary-digest preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryDigests).getByText("Packet route-summary-digest preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).getByText("Staff note route-summary-digest preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).getByText("Delivery route-summary-digest preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).getByText("Exchange route-summary-digest preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).getByText("Production route-summary-digest preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryDigests).getByText(
        "Synthetic staff note remains the open route-summary-digest preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryDigests).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummarySnapshots = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-snapshot preview summary"
    });
    expect(within(workflowRouteSummarySnapshots).getByText("Workflow route-summary-snapshot preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySnapshots).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySnapshots).getByRole("list", {
        name: "CaseProof workflow route-summary-snapshot preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummarySnapshots).getByRole("list", {
          name: "CaseProof workflow route-summary-snapshot preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummarySnapshots).getByText("Packet route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).getByText("Staff note route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).getByText("Delivery route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).getByText("Exchange route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).getByText("Production route-summary-snapshot preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySnapshots).getByText(
        "Synthetic staff note remains the open route-summary-snapshot preview item."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySnapshots).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryOverviews = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-overview preview summary"
    });
    expect(within(workflowRouteSummaryOverviews).getByText("Workflow route-summary-overview preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByRole("list", {
        name: "CaseProof workflow route-summary-overview preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryOverviews).getByRole("list", {
          name: "CaseProof workflow route-summary-overview preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryOverviews).getByText("Packet route-summary-overview preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).getByText("Staff note route-summary-overview preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).getByText("Delivery route-summary-overview preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).getByText("Exchange route-summary-overview preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).getByText("Production route-summary-overview preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText(
        "Synthetic packet route-summary-overview context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText(
        "Synthetic staff note remains the open route-summary-overview preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText("Delivery route-summary-overview context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText("Exchange route-summary-overview context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryOverviews).getByText(
        "Production route-summary-overview context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryOverviews).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryStates = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-state preview summary"
    });
    expect(within(workflowRouteSummaryStates).getByText("Workflow route-summary-state preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByRole("list", {
        name: "CaseProof workflow route-summary-state preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryStates).getByRole("list", {
          name: "CaseProof workflow route-summary-state preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryStates).getByText("Packet route-summary-state preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).getByText("Staff note route-summary-state preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).getByText("Delivery route-summary-state preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).getByText("Exchange route-summary-state preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).getByText("Production route-summary-state preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText(
        "Synthetic packet route-summary-state context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText("Synthetic staff note remains the open route-summary-state preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText("Delivery route-summary-state context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText("Exchange route-summary-state context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStates).getByText(
        "Production route-summary-state context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStates).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryQueues = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-queue preview summary"
    });
    expect(within(workflowRouteSummaryQueues).getByText("Workflow route-summary-queue preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByRole("list", {
        name: "CaseProof workflow route-summary-queue preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryQueues).getByRole("list", {
          name: "CaseProof workflow route-summary-queue preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryQueues).getByText("Packet route-summary-queue preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).getByText("Staff note route-summary-queue preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).getByText("Delivery route-summary-queue preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).getByText("Exchange route-summary-queue preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).getByText("Production route-summary-queue preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText(
        "Synthetic packet route-summary-queue context is visible for staff review; Settings does not send, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText("Synthetic staff note remains the open route-summary-queue preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText("Delivery route-summary-queue context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText("Exchange route-summary-queue context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryQueues).getByText(
        "Production route-summary-queue context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryQueues).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryBoards = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-board preview summary"
    });
    expect(within(workflowRouteSummaryBoards).getByText("Workflow route-summary-board preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByRole("list", {
        name: "CaseProof workflow route-summary-board preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryBoards).getByRole("list", {
          name: "CaseProof workflow route-summary-board preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryBoards).getByText("Packet route-summary-board preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).getByText("Staff note route-summary-board preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).getByText("Delivery route-summary-board preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).getByText("Exchange route-summary-board preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).getByText("Production route-summary-board preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText(
        "Synthetic packet route-summary-board context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText("Synthetic staff note remains the open route-summary-board preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText("Delivery route-summary-board context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText("Exchange route-summary-board context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBoards).getByText(
        "Production route-summary-board context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBoards).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryGrids = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-grid preview summary"
    });
    expect(within(workflowRouteSummaryGrids).getByText("Workflow route-summary-grid preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByRole("list", {
        name: "CaseProof workflow route-summary-grid preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryGrids).getByRole("list", {
          name: "CaseProof workflow route-summary-grid preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryGrids).getByText("Packet route-summary-grid preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).getByText("Staff note route-summary-grid preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).getByText("Delivery route-summary-grid preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).getByText("Exchange route-summary-grid preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).getByText("Production route-summary-grid preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText(
        "Synthetic packet route-summary-grid context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText("Synthetic staff note remains the open route-summary-grid preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText("Delivery route-summary-grid context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText("Exchange route-summary-grid context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryGrids).getByText(
        "Production route-summary-grid context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryGrids).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryPanels = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-panel preview summary"
    });
    expect(within(workflowRouteSummaryPanels).getByText("Workflow route-summary-panel preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByRole("list", {
        name: "CaseProof workflow route-summary-panel preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryPanels).getByRole("list", {
          name: "CaseProof workflow route-summary-panel preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryPanels).getByText("Packet route-summary-panel preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).getByText("Staff note route-summary-panel preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).getByText("Delivery route-summary-panel preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).getByText("Exchange route-summary-panel preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).getByText("Production route-summary-panel preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText(
        "Synthetic packet route-summary-panel context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText("Synthetic staff note remains the open route-summary-panel preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText("Delivery route-summary-panel context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText("Exchange route-summary-panel context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPanels).getByText(
        "Production route-summary-panel context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPanels).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryLayouts = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-layout preview summary"
    });
    expect(within(workflowRouteSummaryLayouts).getByText("Workflow route-summary-layout preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByRole("list", {
        name: "CaseProof workflow route-summary-layout preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryLayouts).getByRole("list", {
          name: "CaseProof workflow route-summary-layout preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryLayouts).getByText("Packet route-summary-layout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).getByText("Staff note route-summary-layout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).getByText("Delivery route-summary-layout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).getByText("Exchange route-summary-layout preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).getByText("Production route-summary-layout preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText(
        "Synthetic packet route-summary-layout context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText("Synthetic staff note remains the open route-summary-layout preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText("Delivery route-summary-layout context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText("Exchange route-summary-layout context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLayouts).getByText(
        "Production route-summary-layout context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLayouts).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryStacks = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-stack preview summary"
    });
    expect(within(workflowRouteSummaryStacks).getByText("Workflow route-summary-stack preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByRole("list", {
        name: "CaseProof workflow route-summary-stack preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryStacks).getByRole("list", {
          name: "CaseProof workflow route-summary-stack preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryStacks).getByText("Packet route-summary-stack preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).getByText("Staff note route-summary-stack preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).getByText("Delivery route-summary-stack preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).getByText("Exchange route-summary-stack preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).getByText("Production route-summary-stack preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText(
        "Synthetic packet route-summary-stack context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText("Synthetic staff note remains the open route-summary-stack preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText("Delivery route-summary-stack context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText("Exchange route-summary-stack context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryStacks).getByText(
        "Production route-summary-stack context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryStacks).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryLists = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-list preview summary"
    });
    expect(within(workflowRouteSummaryLists).getByText("Workflow route-summary-list preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByRole("list", {
        name: "CaseProof workflow route-summary-list preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryLists).getByRole("list", {
          name: "CaseProof workflow route-summary-list preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryLists).getByText("Packet route-summary-list preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).getByText("Staff note route-summary-list preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).getByText("Delivery route-summary-list preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).getByText("Exchange route-summary-list preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).getByText("Production route-summary-list preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText(
        "Synthetic packet route-summary-list context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText("Synthetic staff note remains the open route-summary-list preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText("Delivery route-summary-list context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText("Exchange route-summary-list context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLists).getByText(
        "Production route-summary-list context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLists).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryTables = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-table preview summary"
    });
    expect(within(workflowRouteSummaryTables).getByText("Workflow route-summary-table preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByRole("list", {
        name: "CaseProof workflow route-summary-table preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryTables).getByRole("list", {
          name: "CaseProof workflow route-summary-table preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryTables).getByText("Packet route-summary-table preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).getByText("Staff note route-summary-table preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).getByText("Delivery route-summary-table preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).getByText("Exchange route-summary-table preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).getByText("Production route-summary-table preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText(
        "Synthetic packet route-summary-table context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText("Synthetic staff note remains the open route-summary-table preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText("Delivery route-summary-table context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText("Exchange route-summary-table context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTables).getByText(
        "Production route-summary-table context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTables).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryRows = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-row preview summary"
    });
    expect(within(workflowRouteSummaryRows).getByText("Workflow route-summary-row preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByRole("list", {
        name: "CaseProof workflow route-summary-row preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryRows).getByRole("list", {
          name: "CaseProof workflow route-summary-row preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryRows).getByText("Packet route-summary-row preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).getByText("Staff note route-summary-row preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).getByText("Delivery route-summary-row preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).getByText("Exchange route-summary-row preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).getByText("Production route-summary-row preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText(
        "Synthetic packet route-summary-row context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText("Synthetic staff note remains the open route-summary-row preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText("Delivery route-summary-row context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText("Exchange route-summary-row context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryRows).getByText(
        "Production route-summary-row context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryRows).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryColumns = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-column preview summary"
    });
    expect(within(workflowRouteSummaryColumns).getByText("Workflow route-summary-column preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByRole("list", {
        name: "CaseProof workflow route-summary-column preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryColumns).getByRole("list", {
          name: "CaseProof workflow route-summary-column preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryColumns).getByText("Packet route-summary-column preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).getByText("Staff note route-summary-column preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).getByText("Delivery route-summary-column preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).getByText("Exchange route-summary-column preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).getByText("Production route-summary-column preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText(
        "Synthetic packet route-summary-column context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText(
        "Synthetic staff note remains the open route-summary-column preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText("Delivery route-summary-column context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText("Exchange route-summary-column context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryColumns).getByText(
        "Production route-summary-column context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryColumns).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryCells = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-cell preview summary"
    });
    expect(within(workflowRouteSummaryCells).getByText("Workflow route-summary-cell preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByRole("list", {
        name: "CaseProof workflow route-summary-cell preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryCells).getByRole("list", {
          name: "CaseProof workflow route-summary-cell preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryCells).getByText("Packet route-summary-cell preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).getByText("Staff note route-summary-cell preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).getByText("Delivery route-summary-cell preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).getByText("Exchange route-summary-cell preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).getByText("Production route-summary-cell preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText(
        "Synthetic packet route-summary-cell context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText("Synthetic staff note remains the open route-summary-cell preview item.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText("Delivery route-summary-cell context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText("Exchange route-summary-cell context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryCells).getByText(
        "Production route-summary-cell context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryCells).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryFields = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-field preview summary"
    });
    expect(within(workflowRouteSummaryFields).getByText("Workflow route-summary-field preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByRole("list", {
        name: "CaseProof workflow route-summary-field preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryFields).getByRole("list", {
          name: "CaseProof workflow route-summary-field preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryFields).getByText("Packet route-summary-field preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).getByText("Staff note route-summary-field preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).getByText("Delivery route-summary-field preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).getByText("Exchange route-summary-field preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).getByText("Production route-summary-field preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText(
        "Synthetic packet route-summary-field context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText(
        "Synthetic staff note remains the open route-summary-field preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText("Delivery route-summary-field context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText("Exchange route-summary-field context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryFields).getByText(
        "Production route-summary-field context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryFields).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryValues = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-value preview summary"
    });
    expect(within(workflowRouteSummaryValues).getByText("Workflow route-summary-value preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByRole("list", {
        name: "CaseProof workflow route-summary-value preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryValues).getByRole("list", {
          name: "CaseProof workflow route-summary-value preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryValues).getByText("Packet route-summary-value preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).getByText("Staff note route-summary-value preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).getByText("Delivery route-summary-value preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).getByText("Exchange route-summary-value preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).getByText("Production route-summary-value preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText(
        "Synthetic packet route-summary-value context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText(
        "Synthetic staff note remains the open route-summary-value preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText("Delivery route-summary-value context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText("Exchange route-summary-value context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryValues).getByText(
        "Production route-summary-value context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryValues).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryMetrics = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-metric preview summary"
    });
    expect(within(workflowRouteSummaryMetrics).getByText("Workflow route-summary-metric preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByRole("list", {
        name: "CaseProof workflow route-summary-metric preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryMetrics).getByRole("list", {
          name: "CaseProof workflow route-summary-metric preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryMetrics).getByText("Packet route-summary-metric preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).getByText("Staff note route-summary-metric preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).getByText("Delivery route-summary-metric preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).getByText("Exchange route-summary-metric preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).getByText("Production route-summary-metric preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText(
        "Synthetic packet route-summary-metric context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText(
        "Synthetic staff note remains the open route-summary-metric preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText("Delivery route-summary-metric context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText("Exchange route-summary-metric context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMetrics).getByText(
        "Production route-summary-metric context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMetrics).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryIndicators = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-indicator preview summary"
    });
    expect(
      within(workflowRouteSummaryIndicators).getByText("Workflow route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByRole("list", {
        name: "CaseProof workflow route-summary-indicator preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryIndicators).getByRole("list", {
          name: "CaseProof workflow route-summary-indicator preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(
      within(workflowRouteSummaryIndicators).getByText("Packet route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText("Staff note route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText("Delivery route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText("Exchange route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText("Production route-summary-indicator preview")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText(
        "Synthetic packet route-summary-indicator context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText(
        "Synthetic staff note remains the open route-summary-indicator preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText(
        "Delivery route-summary-indicator context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText(
        "Exchange route-summary-indicator context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryIndicators).getByText(
        "Production route-summary-indicator context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryIndicators).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummarySignals = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-signal preview summary"
    });
    expect(within(workflowRouteSummarySignals).getByText("Workflow route-summary-signal preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByRole("list", {
        name: "CaseProof workflow route-summary-signal preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummarySignals).getByRole("list", {
          name: "CaseProof workflow route-summary-signal preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummarySignals).getByText("Packet route-summary-signal preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText("Staff note route-summary-signal preview")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).getByText("Delivery route-summary-signal preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).getByText("Exchange route-summary-signal preview")).toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).getByText("Production route-summary-signal preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText(
        "Synthetic packet route-summary-signal context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText(
        "Synthetic staff note remains the open route-summary-signal preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText("Delivery route-summary-signal context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText("Exchange route-summary-signal context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummarySignals).getByText(
        "Production route-summary-signal context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummarySignals).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryMarkers = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-marker preview summary"
    });
    expect(within(workflowRouteSummaryMarkers).getByText("Workflow route-summary-marker preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByRole("list", {
        name: "CaseProof workflow route-summary-marker preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryMarkers).getByRole("list", {
          name: "CaseProof workflow route-summary-marker preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryMarkers).getByText("Packet route-summary-marker preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText("Staff note route-summary-marker preview")
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).getByText("Delivery route-summary-marker preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).getByText("Exchange route-summary-marker preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).getByText("Production route-summary-marker preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText(
        "Synthetic packet route-summary-marker context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText(
        "Synthetic staff note remains the open route-summary-marker preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText(
        "Delivery route-summary-marker context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText(
        "Exchange route-summary-marker context stays parked in this demo."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryMarkers).getByText(
        "Production route-summary-marker context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryMarkers).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryBadges = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-badge preview summary"
    });
    expect(within(workflowRouteSummaryBadges).getByText("Workflow route-summary-badge preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByRole("list", {
        name: "CaseProof workflow route-summary-badge preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryBadges).getByRole("list", {
          name: "CaseProof workflow route-summary-badge preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryBadges).getByText("Packet route-summary-badge preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).getByText("Staff note route-summary-badge preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).getByText("Delivery route-summary-badge preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).getByText("Exchange route-summary-badge preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).getByText("Production route-summary-badge preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText(
        "Synthetic packet route-summary-badge context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText(
        "Synthetic staff note remains the open route-summary-badge preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText("Delivery route-summary-badge context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText("Exchange route-summary-badge context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryBadges).getByText(
        "Production route-summary-badge context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryBadges).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryChips = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-chip preview summary"
    });
    expect(within(workflowRouteSummaryChips).getByText("Workflow route-summary-chip preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByRole("list", {
        name: "CaseProof workflow route-summary-chip preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryChips).getByRole("list", {
          name: "CaseProof workflow route-summary-chip preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryChips).getByText("Packet route-summary-chip preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).getByText("Staff note route-summary-chip preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).getByText("Delivery route-summary-chip preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).getByText("Exchange route-summary-chip preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).getByText("Production route-summary-chip preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText(
        "Synthetic packet route-summary-chip context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText(
        "Synthetic staff note remains the open route-summary-chip preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText("Delivery route-summary-chip context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText("Exchange route-summary-chip context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryChips).getByText(
        "Production route-summary-chip context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryChips).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryTokens = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-token preview summary"
    });
    expect(within(workflowRouteSummaryTokens).getByText("Workflow route-summary-token preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByRole("list", {
        name: "CaseProof workflow route-summary-token preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryTokens).getByRole("list", {
          name: "CaseProof workflow route-summary-token preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryTokens).getByText("Packet route-summary-token preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).getByText("Staff note route-summary-token preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).getByText("Delivery route-summary-token preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).getByText("Exchange route-summary-token preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).getByText("Production route-summary-token preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText(
        "Synthetic packet route-summary-token context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText(
        "Synthetic staff note remains the open route-summary-token preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText("Delivery route-summary-token context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText("Exchange route-summary-token context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTokens).getByText(
        "Production route-summary-token context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTokens).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryTags = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-tag preview summary"
    });
    expect(within(workflowRouteSummaryTags).getByText("Workflow route-summary-tag preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByRole("list", {
        name: "CaseProof workflow route-summary-tag preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryTags).getByRole("list", {
          name: "CaseProof workflow route-summary-tag preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryTags).getByText("Packet route-summary-tag preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).getByText("Staff note route-summary-tag preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).getByText("Delivery route-summary-tag preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).getByText("Exchange route-summary-tag preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).getByText("Production route-summary-tag preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText(
        "Synthetic packet route-summary-tag context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText(
        "Synthetic staff note remains the open route-summary-tag preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText("Delivery route-summary-tag context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText("Exchange route-summary-tag context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryTags).getByText(
        "Production route-summary-tag context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryTags).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryLabels = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-label preview summary"
    });
    expect(within(workflowRouteSummaryLabels).getByText("Workflow route-summary-label preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByRole("list", {
        name: "CaseProof workflow route-summary-label preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryLabels).getByRole("list", {
          name: "CaseProof workflow route-summary-label preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryLabels).getByText("Packet route-summary-label preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).getByText("Staff note route-summary-label preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).getByText("Delivery route-summary-label preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).getByText("Exchange route-summary-label preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).getByText("Production route-summary-label preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText(
        "Synthetic packet route-summary-label context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText(
        "Synthetic staff note remains the open route-summary-label preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText("Delivery route-summary-label context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText("Exchange route-summary-label context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryLabels).getByText(
        "Production route-summary-label context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryLabels).queryByRole("radio")).not.toBeInTheDocument();
    const workflowRouteSummaryPills = within(demoDetail).getByRole("group", {
      name: "CaseProof demo workflow route-summary-pill preview summary"
    });
    expect(within(workflowRouteSummaryPills).getByText("Workflow route-summary-pill preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText("1 visible, 1 open item, 2 parked, 1 outside demo")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByRole("list", {
        name: "CaseProof workflow route-summary-pill preview items"
      })
    ).toBeInTheDocument();
    expect(
      within(
        within(workflowRouteSummaryPills).getByRole("list", {
          name: "CaseProof workflow route-summary-pill preview items"
        })
      ).getAllByRole("listitem")
    ).toHaveLength(5);
    expect(within(workflowRouteSummaryPills).getByText("Packet route-summary-pill preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).getByText("Staff note route-summary-pill preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).getByText("Delivery route-summary-pill preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).getByText("Exchange route-summary-pill preview")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).getByText("Production route-summary-pill preview")).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText(
        "Synthetic packet route-summary-pill context is visible for staff review; Settings does not send, assign, close, archive, or write status."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText(
        "Synthetic staff note remains the open route-summary-pill preview item."
      )
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText("Delivery route-summary-pill context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText("Exchange route-summary-pill context stays parked in this demo.")
    ).toBeInTheDocument();
    expect(
      within(workflowRouteSummaryPills).getByText(
        "Production route-summary-pill context remains outside this synthetic Settings preview."
      )
    ).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).getByText("Read-only")).toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).queryByRole("button")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).queryByRole("link")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(workflowRouteSummaryPills).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(demoDetail).queryByRole("button")).not.toBeInTheDocument();
    expect(within(demoDetail).queryByRole("link")).not.toBeInTheDocument();
    expect(api.listCaseProofAccountScopes).not.toHaveBeenCalled();
    expect(api.listCaseProofLabDirectoryEntries).not.toHaveBeenCalled();
    expect(screen.getAllByText("Patients").length).toBeGreaterThan(0);
    expect(screen.getByRole("complementary", { name: "Data status" })).toBeInTheDocument();
    expect(screen.getByText("Phone capture")).toBeInTheDocument();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Synced CDL records").length).toBeGreaterThan(0);
    expect(screen.getByText("CDL Workboard")).toBeInTheDocument();
    expect(screen.getByText("Active cases")).toBeInTheDocument();
    expect(screen.getByText("Daily report queue")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Operations snapshot" })).toBeInTheDocument();
    expect(screen.getByText("Data status")).toBeInTheDocument();
    expect(screen.getByText("Focused Queue: Overdue Returns")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus overdue queue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus due today queue" })).toBeInTheDocument();
    expect(screen.getAllByText("Synced web").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Backend online").length).toBeGreaterThan(0);
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(screen.getByText(/Web data fetched:/i)).toBeInTheDocument();
    expect(screen.getByText("CDL row")).toBeInTheDocument();
    expect(screen.getByText("Live web refresh on")).toBeInTheDocument();
  }, 10000);

  it("opens the read-only CaseProof readiness panel from the dashboard shortcut", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open CaseProof readiness" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    const readinessRegion = await screen.findByRole("region", { name: "CaseProof readiness" });
    expect(within(readinessRegion).getByRole("heading", { name: "CaseProof readiness" })).toBeInTheDocument();
    expect(within(readinessRegion).getByText("Always visible, read-only, synthetic-safe")).toBeInTheDocument();
    expect(within(readinessRegion).getAllByText("Read-only").length).toBeGreaterThan(0);
    expect(
      within(readinessRegion).getByText(
        /backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag\/gate status, and the next setup action/i
      )
    ).toBeInTheDocument();
    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Setup needed")).toBeInTheDocument();
    expect(within(readinessDashboard).getAllByText("Backend availability").length).toBeGreaterThan(0);
    expect(within(readinessDashboard).getByText("Connected")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("clinic-case-manager-sync-backend health check has responded.")
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getAllByText("Account-scope status").length).toBeGreaterThan(0);
    expect(within(readinessDashboard).getAllByText("Lab-directory status").length).toBeGreaterThan(0);
    expect(within(readinessDashboard).getAllByText("External-exchange draft status").length).toBeGreaterThan(0);
    expect(within(readinessDashboard).getByText("Gated off")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Draft preparation and exchange routes remain disabled here; this panel does not call draft APIs or create drafts.")
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getAllByText("Feature flag/gate status").length).toBeGreaterThan(0);
    expect(within(readinessDashboard).getByText("Partly off")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText(
        "accounts off or inaccessible; lab directory off or inaccessible; external-exchange drafts gated off; production and PHI behavior disabled"
      )
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Enabled in this view")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Settings display, read-only probes, and the synthetic demo workflow.")
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off.")
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Next setup action")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Enable the local/dev account-scope route with synthetic memberships.")
    ).toBeInTheDocument();
    const readinessDetails = within(readinessRegion).getByRole("group", { name: "CaseProof readiness detail checks" });
    expect(within(readinessDetails).getByText("The account-scope probe returned no display data.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("The lab-directory probe returned no display data.")).toBeInTheDocument();
    expect(within(readinessDetails).getByText("No synthetic lab entries are visible yet; add demo rows before previewing a workflow.")).toBeInTheDocument();
    expect(within(readinessRegion).getByRole("status")).toHaveTextContent(
      /Next setup action:\s*Enable the local\/dev account-scope route with synthetic memberships\./
    );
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

  it("opens the synthetic CaseProof demo workflow from the dashboard shortcut", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByText("SYN-WORKFLOW-001 - Demo readiness only")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open CaseProof demo workflow" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    const workflowRegion = await screen.findByRole("region", { name: "CaseProof demo workflow" });
    expect(within(workflowRegion).getByRole("heading", { name: "CaseProof demo workflow" })).toBeInTheDocument();
    expect(within(workflowRegion).getByText("Demo readiness only")).toBeInTheDocument();
    expect(within(workflowRegion).getByText("SYN-WORKFLOW-001")).toBeInTheDocument();
    await waitFor(() => expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1));
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(api.createCase).not.toHaveBeenCalled();
    expect(api.updateCase).not.toHaveBeenCalled();
    expect(api.deleteCase).not.toHaveBeenCalled();
    expect(api.extractCaseFields).not.toHaveBeenCalled();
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

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Data status" })).toBeInTheDocument();
    expect(screen.getByText("Phone capture")).toBeInTheDocument();
    expect(screen.queryByText(/Live operations snapshot/)).not.toBeInTheDocument();
    const operations = screen.getByRole("region", { name: "Operations snapshot" });
    const snapshotCard = (title: string) => {
      const card = within(operations).getByText(title).closest(".metric-card");
      if (!card) {
        throw new Error(`Missing metric card: ${title}`);
      }
      return card as HTMLElement;
    };
    expect(within(snapshotCard("Patients")).getByText("453")).toBeInTheDocument();
    expect(within(snapshotCard("Patients")).getByText("Active records")).toBeInTheDocument();
    expect(within(snapshotCard("Open Tasks")).getByText("0")).toBeInTheDocument();
    const casesOpenCard = screen.getByRole("button", { name: "Open active queue" });
    expect(within(casesOpenCard).getByText("67")).toBeInTheDocument();
    expect(within(casesOpenCard).getByText("9 overdue")).toBeInTheDocument();
    const reviewCard = screen.getByRole("button", { name: "Open review queue" });
    expect(within(reviewCard).getByText("0")).toBeInTheDocument();
    expect(within(reviewCard).getByText("Needs quality check")).toBeInTheDocument();
    const labCard = screen.getByRole("button", { name: "Open In-House Lab operations" });
    expect(within(labCard).getByText("1")).toBeInTheDocument();
    const reportsCard = screen.getByRole("button", { name: "Open reports" });
    expect(within(reportsCard).getByText("9")).toBeInTheDocument();
    expect(within(reportsCard).getByText("Reports + risk")).toBeInTheDocument();
    expect(within(snapshotCard("Equipment Due")).getByText("0")).toBeInTheDocument();
    expect(within(snapshotCard("Asset Data")).getByText("7")).toBeInTheDocument();
    expect(screen.getByText(/Sync:/)).toBeInTheDocument();
    expect(screen.getByText(/66 more open/)).toBeInTheDocument();
    expect(screen.queryByText(/Foreground Auto-Sync on/)).not.toBeInTheDocument();
    expect(screen.getByText("Missing fields")).toBeInTheDocument();
    expect(screen.queryByText(/iPhone snapshot/i)).not.toBeInTheDocument();
    expect(screen.queryByText("iPhone reference")).not.toBeInTheDocument();
    expect(screen.getAllByText("Synced CDL records").length).toBeGreaterThan(0);
  });

  it("opens synced patients from the dashboard patient count", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(iphoneDashboardSnapshot),
      listPatients: vi.fn().mockResolvedValue(syntheticPatientsForTests),
      listTaskItems: vi.fn().mockResolvedValue(syntheticTasksForTests)
    });
    render(<App apiClient={api} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    const patientButton = await screen.findByRole("button", { name: "Open synced patients" });
    expect(within(patientButton).getByText("453")).toBeInTheDocument();
    await userEvent.click(patientButton);

    expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5001")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, P5002")).toBeInTheDocument();
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    expect(api.listTaskItems).toHaveBeenCalledTimes(1);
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
    await waitFor(() => expect(api.listPatients).toHaveBeenCalledTimes(1));
    expect(api.listTaskItems).toHaveBeenCalledTimes(1);
  });

  it("opens dashboard patients even before an iPhone snapshot is available", async () => {
    const api = makeApi({
      getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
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
    const caseProofStatus = screen.getByRole("region", { name: "Executive CaseProof status" });
    expect(within(caseProofStatus).getByRole("heading", { name: "CaseProof Status" })).toBeInTheDocument();
    expect(within(caseProofStatus).getByRole("group", { name: "Executive CaseProof status summary" })).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("CaseProof platform status")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("Synthetic / read-only")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("Packet readiness preview")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("Account isolation")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("Lab directory posture")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("External exchange")).toBeInTheDocument();
    expect(within(caseProofStatus).getByText("No draft calls")).toBeInTheDocument();
    expect(
      within(caseProofStatus).getByText(
        "Report-only status band - no CaseProof backend calls, write paths, export content, sends, uploads, AI calls, production flags, or PHI behavior are added."
      )
    ).toBeInTheDocument();
    expect(within(caseProofStatus).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofStatus).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofStatus).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofStatus).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofStatus).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofScorecard = screen.getByRole("region", { name: "Executive CaseProof practice scorecard" });
    expect(within(caseProofScorecard).getByRole("heading", { name: "CaseProof Practice Scorecard" })).toBeInTheDocument();
    expect(within(caseProofScorecard).getByRole("group", { name: "Executive CaseProof practice scorecard summary" })).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Practice submission-quality scorecard")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Synthetic monthly preview")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Completeness preview")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Top missing item")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Shade")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Human review decisions")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Remake/rework inputs")).toBeInTheDocument();
    expect(within(caseProofScorecard).getByText("Future phase")).toBeInTheDocument();
    expect(
      within(caseProofScorecard).getByText(
        "Report-only scorecard preview - uses synthetic completeness proof only and stays out of copy/download output, backend calls, writes, sends, uploads, AI calls, production flags, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofScorecard).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofScorecard).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofScorecard).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofScorecard).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofScorecard).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofTrend = screen.getByRole("region", { name: "Executive CaseProof missing-item trend" });
    expect(within(caseProofTrend).getByRole("heading", { name: "CaseProof Missing-Item Trend" })).toBeInTheDocument();
    expect(within(caseProofTrend).getByRole("group", { name: "Executive CaseProof missing-item trend summary" })).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("Synthetic missing-item trend")).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("3-month preview")).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("Current synthetic month")).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("Prior synthetic month")).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("Baseline synthetic month")).toBeInTheDocument();
    expect(within(caseProofTrend).getByText("Reference only")).toBeInTheDocument();
    expect(
      within(caseProofTrend).getByText(
        "Report-only trend preview - uses synthetic completeness counts only and stays out of copy/download output, backend calls, writes, sends, uploads, AI calls, production flags, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofTrend).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofTrend).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofTrend).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofTrend).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofTrend).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofLabOwnerScorecard = screen.getByRole("region", {
      name: "Executive CaseProof lab-owner readiness scorecard"
    });
    expect(
      within(caseProofLabOwnerScorecard).getByRole("heading", { name: "CaseProof Lab-Owner Readiness" })
    ).toBeInTheDocument();
    expect(
      within(caseProofLabOwnerScorecard).getByRole("group", {
        name: "Executive CaseProof lab-owner readiness scorecard summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Synthetic lab-owner readiness scorecard")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Preview only")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Packet handoff readiness")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Lab-side blocker view")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Draft exchange posture")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("Ownership boundary")).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).getByText("No draft calls")).toBeInTheDocument();
    expect(
      within(caseProofLabOwnerScorecard).getByText(
        "Report-only lab-owner readiness preview - uses synthetic proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, work assignment, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofLabOwnerScorecard).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofRemakeReadiness = screen.getByRole("region", {
      name: "Executive CaseProof remake rework readiness"
    });
    expect(
      within(caseProofRemakeReadiness).getByRole("heading", { name: "CaseProof Remake/Rework Readiness" })
    ).toBeInTheDocument();
    expect(
      within(caseProofRemakeReadiness).getByRole("group", {
        name: "Executive CaseProof remake rework readiness summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("Synthetic remake/rework readiness")).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("Hold-impact preview")).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("Root-cause input readiness")).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("Waiver signal")).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("Reporting boundary")).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).getByText("No event write")).toBeInTheDocument();
    expect(
      within(caseProofRemakeReadiness).getByText(
        "Report-only remake/rework readiness preview - uses synthetic proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, work assignment, resolution, closure, archive, remake event creation, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofRemakeReadiness).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofOfficeReadiness = screen.getByRole("region", {
      name: "Executive CaseProof office readiness"
    });
    expect(
      within(caseProofOfficeReadiness).getByRole("heading", { name: "CaseProof Office Readiness" })
    ).toBeInTheDocument();
    expect(
      within(caseProofOfficeReadiness).getByRole("group", {
        name: "Executive CaseProof office readiness summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("Synthetic office readiness")).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("Workflow readiness")).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("Setup attention")).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("Review coverage")).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("Safeguard posture")).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).getByText("No draft calls")).toBeInTheDocument();
    expect(
      within(caseProofOfficeReadiness).getByText(
        "Report-only office readiness preview - uses synthetic workflow and review proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, operational routing, work assignment, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofOfficeReadiness).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofNextSetupActions = screen.getByRole("region", {
      name: "Executive CaseProof next setup actions"
    });
    expect(
      within(caseProofNextSetupActions).getByRole("heading", { name: "CaseProof Next Setup Actions" })
    ).toBeInTheDocument();
    expect(
      within(caseProofNextSetupActions).getByRole("group", {
        name: "Executive CaseProof next setup actions summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Synthetic next setup actions")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Next setup action")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Packet action posture")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Exchange action posture")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Account action posture")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("Blocked until review")).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).getByText("3/3 closed")).toBeInTheDocument();
    expect(
      within(caseProofNextSetupActions).getByText(
        "Report-only next setup preview - uses synthetic checklist and review proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, account switching, operational routing, follow-up, reminders, notifications, work assignment, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofNextSetupActions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofNextSetupActions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofNextSetupActions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofNextSetupActions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofNextSetupActions).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffBoundary = screen.getByRole("region", {
      name: "Executive CaseProof handoff boundary"
    });
    expect(
      within(caseProofHandoffBoundary).getByRole("heading", { name: "CaseProof Handoff Boundary" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffBoundary).getByRole("group", {
        name: "Executive CaseProof handoff boundary summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Synthetic handoff boundary")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Packet snapshot")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Review note")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Delivery channel")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Operational handoff")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getByText("Review boundary")).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).getAllByText("Parked boundary")).toHaveLength(2);
    expect(
      within(caseProofHandoffBoundary).getByText(
        "Report-only handoff boundary preview - uses synthetic handoff-boundary proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBoundary).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffGuardrails = screen.getByRole("region", {
      name: "Executive CaseProof handoff guardrails"
    });
    expect(
      within(caseProofHandoffGuardrails).getByRole("heading", { name: "CaseProof Handoff Guardrails" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffGuardrails).getByRole("group", {
        name: "Executive CaseProof handoff guardrails summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Synthetic handoff guardrails")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Synthetic/demo-safe only")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Read-only")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Route creation")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Write path")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("External transfer")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getByText("Runtime expansion")).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).getAllByText("Clear guardrail")).toHaveLength(2);
    expect(within(caseProofHandoffGuardrails).getAllByText("Parked guardrail")).toHaveLength(4);
    expect(
      within(caseProofHandoffGuardrails).getByText(
        "Report-only handoff guardrail preview - uses synthetic handoff-guardrail proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, external transfer, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffGuardrails).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffBlockers = screen.getByRole("region", {
      name: "Executive CaseProof handoff blockers"
    });
    expect(
      within(caseProofHandoffBlockers).getByRole("heading", { name: "CaseProof Handoff Blockers" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffBlockers).getByRole("group", {
        name: "Executive CaseProof handoff blockers summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Synthetic handoff blockers")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Packet visible")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Staff note open")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Delivery disabled")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Exchange disabled")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Production locked")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Clear blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getByText("Review blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).getAllByText("Parked blocker")).toHaveLength(3);
    expect(
      within(caseProofHandoffBlockers).getByText(
        "Report-only handoff blocker preview - uses synthetic handoff-blocker proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, delivery action, external transfer, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffBlockers).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffDependencies = screen.getByRole("region", {
      name: "Executive CaseProof handoff dependencies"
    });
    expect(
      within(caseProofHandoffDependencies).getByRole("heading", { name: "CaseProof Handoff Dependencies" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffDependencies).getByRole("group", {
        name: "Executive CaseProof handoff dependencies summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Synthetic handoff dependencies")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Packet preview")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Staff review")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Delivery control")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Exchange path")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Production release")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Clear dependency")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getByText("Review dependency")).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).getAllByText("Parked dependency")).toHaveLength(3);
    expect(
      within(caseProofHandoffDependencies).getByText(
        "Report-only handoff dependency preview - uses synthetic handoff-dependency proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, dependency action, delivery action, external transfer, production release, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffDependencies).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffReviewState = screen.getByRole("region", {
      name: "Executive CaseProof handoff review-state"
    });
    expect(
      within(caseProofHandoffReviewState).getByRole("heading", { name: "CaseProof Handoff Review-State" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffReviewState).getByRole("group", {
        name: "Executive CaseProof handoff review-state summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Synthetic handoff review-state")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Packet review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Staff note review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Delivery review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Exchange review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Production review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Clear review")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getByText("Review open")).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).getAllByText("Parked review")).toHaveLength(3);
    expect(
      within(caseProofHandoffReviewState).getByText(
        "Report-only handoff review-state preview - uses synthetic handoff-review-state proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, review action, delivery action, external transfer, production review, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReviewState).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffExceptions = screen.getByRole("region", {
      name: "Executive CaseProof handoff exceptions"
    });
    expect(
      within(caseProofHandoffExceptions).getByRole("heading", { name: "CaseProof Handoff Exceptions" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffExceptions).getByRole("group", {
        name: "Executive CaseProof handoff exceptions summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Synthetic handoff exceptions")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Packet exception check")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Staff note exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Delivery exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Exchange exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Production exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Clear exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getByText("Review exception")).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).getAllByText("Parked exception")).toHaveLength(3);
    expect(
      within(caseProofHandoffExceptions).getByText(
        "Report-only handoff exception preview - uses synthetic handoff-exception proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, exception action, delivery action, external transfer, production exception, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffExceptions).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffCompletion = screen.getByRole("region", {
      name: "Executive CaseProof handoff completion"
    });
    expect(
      within(caseProofHandoffCompletion).getByRole("heading", { name: "CaseProof Handoff Completion" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffCompletion).getByRole("group", {
        name: "Executive CaseProof handoff completion summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Synthetic handoff completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Packet completion check")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Staff note completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Delivery completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Exchange completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Production completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Clear completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getByText("Review completion")).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).getAllByText("Parked completion")).toHaveLength(3);
    expect(
      within(caseProofHandoffCompletion).getByText(
        "Report-only handoff completion preview - uses synthetic handoff-completion proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, completion action, delivery action, external transfer, production completion, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffCompletion).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffOutcome = screen.getByRole("region", {
      name: "Executive CaseProof handoff outcome"
    });
    expect(
      within(caseProofHandoffOutcome).getByRole("heading", { name: "CaseProof Handoff Outcome" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffOutcome).getByRole("group", {
        name: "Executive CaseProof handoff outcome summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Synthetic handoff outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Packet outcome check")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Staff note outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Delivery outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Exchange outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Production outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Clear outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getByText("Review outcome")).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).getAllByText("Parked outcome")).toHaveLength(3);
    expect(
      within(caseProofHandoffOutcome).getByText(
        "Report-only handoff outcome preview - uses synthetic handoff-outcome proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, outcome action, delivery action, external transfer, production outcome, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffOutcome).queryByRole("radio")).not.toBeInTheDocument();
    const caseProofHandoffReadinessToRoute = screen.getByRole("region", {
      name: "Executive CaseProof handoff readiness-to-route"
    });
    expect(
      within(caseProofHandoffReadinessToRoute).getByRole("heading", { name: "CaseProof Handoff Readiness-to-Route" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffReadinessToRoute).getByRole("group", {
        name: "Executive CaseProof handoff readiness-to-route summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Synthetic handoff readiness-to-route")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Packet route readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Staff note route readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Delivery route readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Exchange route readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Production route readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Clear readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getByText("Review readiness")).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).getAllByText("Parked readiness")).toHaveLength(3);
    expect(
      within(caseProofHandoffReadinessToRoute).getByText(
        "Report-only handoff readiness-to-route preview - uses synthetic handoff-readiness-to-route proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffReadinessToRoute).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteBlocker = screen.getByRole("region", {
      name: "Executive CaseProof handoff route blockers"
    });
    expect(
      within(caseProofHandoffRouteBlocker).getByRole("heading", { name: "CaseProof Handoff Route Blockers" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteBlocker).getByRole("group", {
        name: "Executive CaseProof handoff route blockers summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Synthetic handoff route blockers")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Packet route blocker check")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Staff note route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Delivery route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Exchange route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Production route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Clear route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getByText("Review route blocker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).getAllByText("Parked route blocker")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteBlocker).getByText(
        "Report-only handoff route-blocker preview - uses synthetic handoff-route-blockers proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteBlocker).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteChoice = screen.getByRole("region", {
      name: "Executive CaseProof handoff route choices"
    });
    expect(
      within(caseProofHandoffRouteChoice).getByRole("heading", { name: "CaseProof Handoff Route Choices" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteChoice).getByRole("group", {
        name: "Executive CaseProof handoff route choices summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Synthetic handoff route choices")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Packet route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Staff note route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Delivery route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Exchange route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Production route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Clear route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getByText("Review route choice")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).getAllByText("Parked route choice")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteChoice).getByText(
        "Report-only handoff route-choices preview - uses synthetic handoff-route-choices proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteChoice).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteReview = screen.getByRole("region", {
      name: "Executive CaseProof handoff route reviews"
    });
    expect(
      within(caseProofHandoffRouteReview).getByRole("heading", { name: "CaseProof Handoff Route Reviews" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteReview).getByRole("group", {
        name: "Executive CaseProof handoff route reviews summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Synthetic handoff route reviews")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Packet route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Staff note route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Delivery route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Exchange route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Production route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Clear route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getByText("Review route review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).getAllByText("Parked route review")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteReview).getByText(
        "Report-only handoff route-reviews preview - uses synthetic handoff-route-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReview).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteConfirmation = screen.getByRole("region", {
      name: "Executive CaseProof handoff route confirmations"
    });
    expect(
      within(caseProofHandoffRouteConfirmation).getByRole("heading", { name: "CaseProof Handoff Route Confirmations" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteConfirmation).getByRole("group", {
        name: "Executive CaseProof handoff route confirmations summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Synthetic handoff route confirmations")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Packet route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Staff note route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Delivery route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Exchange route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Production route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Clear route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getByText("Review route confirmation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).getAllByText("Parked route confirmation")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteConfirmation).getByText(
        "Report-only handoff route-confirmations preview - uses synthetic handoff-route-confirmations proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteConfirmation).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteReadinessReview = screen.getByRole("region", {
      name: "Executive CaseProof handoff route readiness reviews"
    });
    expect(
      within(caseProofHandoffRouteReadinessReview).getByRole("heading", { name: "CaseProof Handoff Route Readiness Reviews" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteReadinessReview).getByRole("group", {
        name: "Executive CaseProof handoff route readiness reviews summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Synthetic handoff route-readiness reviews")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Packet route-readiness review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Staff note route-readiness review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Delivery route-readiness review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Exchange route-readiness review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Production route-readiness review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Ready route-readiness review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getByText("Review route-readiness review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).getAllByText("Parked route-readiness review")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteReadinessReview).getByText(
        "Report-only handoff route-readiness preview - uses synthetic handoff-route-readiness-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteReadinessReview).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRoutePreflight = screen.getByRole("region", {
      name: "Executive CaseProof handoff route preflights"
    });
    expect(
      within(caseProofHandoffRoutePreflight).getByRole("heading", { name: "CaseProof Handoff Route Preflights" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRoutePreflight).getByRole("group", {
        name: "Executive CaseProof handoff route preflights summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Synthetic handoff route preflights")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Packet route-preflight preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Staff note route-preflight preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Delivery route-preflight preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Exchange route-preflight preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Production route-preflight preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Ready route-preflight")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getByText("Review route-preflight")).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).getAllByText("Parked route-preflight")).toHaveLength(3);
    expect(
      within(caseProofHandoffRoutePreflight).getByText(
        "Report-only handoff route-preflights preview - uses synthetic handoff-route-preflights proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRoutePreflight).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteFinalCheck = screen.getByRole("region", {
      name: "Executive CaseProof handoff route final checks"
    });
    expect(
      within(caseProofHandoffRouteFinalCheck).getByRole("heading", { name: "CaseProof Handoff Route Final Checks" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteFinalCheck).getByRole("group", {
        name: "Executive CaseProof handoff route final checks summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Synthetic handoff route final checks")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Packet route-final-check preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Staff note route-final-check preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Delivery route-final-check preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Exchange route-final-check preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Production route-final-check preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Ready route-final-check")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getByText("Review route-final-check")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).getAllByText("Parked route-final-check")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteFinalCheck).getByText(
        "Report-only handoff route-final-checks preview - uses synthetic handoff-route-final-checks proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteFinalCheck).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryCard = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary cards"
    });
    expect(
      within(caseProofHandoffRouteSummaryCard).getByRole("heading", { name: "CaseProof Handoff Route Summary Cards" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryCard).getByRole("group", {
        name: "Executive CaseProof handoff route summary cards summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Synthetic handoff route summary cards")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Packet route-summary-card preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Staff note route-summary-card preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Delivery route-summary-card preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Exchange route-summary-card preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Production route-summary-card preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Ready route-summary-card")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getByText("Review route-summary-card")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).getAllByText("Parked route-summary-card")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryCard).getByText(
        "Report-only handoff route-summary-cards preview - uses synthetic handoff-route-summary-cards proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCard).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryDetail = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary details"
    });
    expect(
      within(caseProofHandoffRouteSummaryDetail).getByRole("heading", { name: "CaseProof Handoff Route Summary Details" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryDetail).getByRole("group", {
        name: "Executive CaseProof handoff route summary details summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Synthetic handoff route-summary-details")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Packet route-summary-detail preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Staff note route-summary-detail preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Delivery route-summary-detail preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Exchange route-summary-detail preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Production route-summary-detail preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Ready route-summary-detail")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getByText("Review route-summary-detail")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).getAllByText("Parked route-summary-detail")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryDetail).getByText(
        "Report-only handoff route-summary-details preview - uses synthetic handoff-route-summary-details proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDetail).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryNote = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary notes"
    });
    expect(
      within(caseProofHandoffRouteSummaryNote).getByRole("heading", { name: "CaseProof Handoff Route Summary Notes" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryNote).getByRole("group", {
        name: "Executive CaseProof handoff route summary notes summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Synthetic handoff route-summary-notes")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Packet route-summary-note preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Staff note route-summary-note preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Delivery route-summary-note preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Exchange route-summary-note preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Production route-summary-note preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Ready route-summary-note")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getByText("Review route-summary-note")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).getAllByText("Parked route-summary-note")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryNote).getByText(
        "Report-only handoff route-summary-notes preview - uses synthetic handoff-route-summary-notes proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryNote).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryStatus = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary statuses"
    });
    expect(
      within(caseProofHandoffRouteSummaryStatus).getByRole("heading", { name: "CaseProof Handoff Route Summary Statuses" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryStatus).getByRole("group", {
        name: "Executive CaseProof handoff route summary statuses summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Synthetic handoff route-summary-statuses")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Packet route-summary-status preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Staff note route-summary-status preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Delivery route-summary-status preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Exchange route-summary-status preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Production route-summary-status preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Ready route-summary-status")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getByText("Review route-summary-status")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).getAllByText("Parked route-summary-status")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryStatus).getByText(
        "Report-only handoff route-summary-statuses preview - uses synthetic handoff-route-summary-statuses proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStatus).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryVerdict = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary verdicts"
    });
    expect(
      within(caseProofHandoffRouteSummaryVerdict).getByRole("heading", { name: "CaseProof Handoff Route Summary Verdicts" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryVerdict).getByRole("group", {
        name: "Executive CaseProof handoff route summary verdicts summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Synthetic handoff route-summary-verdicts")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Packet route-summary-verdict preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Staff note route-summary-verdict preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Delivery route-summary-verdict preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Exchange route-summary-verdict preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Production route-summary-verdict preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Ready route-summary-verdict")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getByText("Review route-summary-verdict")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).getAllByText("Parked route-summary-verdict")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryVerdict).getByText(
        "Report-only handoff route-summary-verdicts preview - uses synthetic handoff-route-summary-verdicts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryVerdict).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryDecision = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary decisions"
    });
    expect(
      within(caseProofHandoffRouteSummaryDecision).getByRole("heading", { name: "CaseProof Handoff Route Summary Decisions" })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryDecision).getByRole("group", {
        name: "Executive CaseProof handoff route summary decisions summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Synthetic handoff route-summary-decisions")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Packet route-summary-decision preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Staff note route-summary-decision preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Delivery route-summary-decision preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Exchange route-summary-decision preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Production route-summary-decision preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Ready route-summary-decision")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getByText("Review route-summary-decision")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).getAllByText("Parked route-summary-decision")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryDecision).getByText(
        "Report-only handoff route-summary-decisions preview - uses synthetic handoff-route-summary-decisions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDecision).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryStaffReview = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary staff reviews"
    });
    expect(
      within(caseProofHandoffRouteSummaryStaffReview).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Staff Reviews"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryStaffReview).getByRole("group", {
        name: "Executive CaseProof handoff route summary staff reviews summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Synthetic handoff route-summary-staff-reviews")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Packet route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Staff note route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Delivery route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Exchange route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Production route-summary-staff-review preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Ready route-summary-staff-review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getByText("Review route-summary-staff-review")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).getAllByText("Parked route-summary-staff-review")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryStaffReview).getByText(
        "Report-only handoff route-summary-staff-reviews preview - uses synthetic handoff-route-summary-staff-reviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStaffReview).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryFollowUp = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary follow ups"
    });
    expect(
      within(caseProofHandoffRouteSummaryFollowUp).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Follow Ups"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryFollowUp).getByRole("group", {
        name: "Executive CaseProof handoff route summary follow ups summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Synthetic handoff route-summary-follow-ups")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Packet route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Staff note route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Delivery route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Exchange route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Production route-summary-follow-up preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Ready route-summary-follow-up")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getByText("Review route-summary-follow-up")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).getAllByText("Parked route-summary-follow-up")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryFollowUp).getByText(
        "Report-only handoff route-summary-follow-ups preview - uses synthetic handoff-route-summary-follow-ups proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryFollowUp).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryWatchlist = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary watchlists"
    });
    expect(
      within(caseProofHandoffRouteSummaryWatchlist).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Watchlists"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryWatchlist).getByRole("group", {
        name: "Executive CaseProof handoff route summary watchlists summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Synthetic handoff route-summary-watchlists")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Packet route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Staff note route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Delivery route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Exchange route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Production route-summary-watchlist preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Ready route-summary-watchlist")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getByText("Review route-summary-watchlist")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).getAllByText("Parked route-summary-watchlist")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryWatchlist).getByText(
        "Report-only handoff route-summary-watchlists preview - uses synthetic handoff-route-summary-watchlists proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryWatchlist).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryAttention = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary attentions"
    });
    expect(
      within(caseProofHandoffRouteSummaryAttention).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Attentions"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryAttention).getByRole("group", {
        name: "Executive CaseProof handoff route summary attentions summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Synthetic handoff route-summary-attentions")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Packet route-summary-attention preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Staff note route-summary-attention preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Delivery route-summary-attention preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Exchange route-summary-attention preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Production route-summary-attention preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Ready route-summary-attention")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getByText("Review route-summary-attention")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).getAllByText("Parked route-summary-attention")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryAttention).getByText(
        "Report-only handoff route-summary-attentions preview - uses synthetic handoff-route-summary-attentions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryAttention).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryEscalation = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary escalations"
    });
    expect(
      within(caseProofHandoffRouteSummaryEscalation).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Escalations"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryEscalation).getByRole("group", {
        name: "Executive CaseProof handoff route summary escalations summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Synthetic handoff route-summary-escalations")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Packet route-summary-escalation preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Staff note route-summary-escalation preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Delivery route-summary-escalation preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Exchange route-summary-escalation preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Production route-summary-escalation preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Ready route-summary-escalation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getByText("Review route-summary-escalation")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).getAllByText("Parked route-summary-escalation")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryEscalation).getByText(
        "Report-only handoff route-summary-escalations preview - uses synthetic handoff-route-summary-escalations proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryEscalation).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryResolution = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary resolutions"
    });
    expect(
      within(caseProofHandoffRouteSummaryResolution).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Resolutions"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryResolution).getByRole("group", {
        name: "Executive CaseProof handoff route summary resolutions summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Synthetic handoff route-summary-resolutions")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Packet route-summary-resolution preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Staff note route-summary-resolution preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Delivery route-summary-resolution preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Exchange route-summary-resolution preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Production route-summary-resolution preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Ready route-summary-resolution")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getByText("Review route-summary-resolution")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).getAllByText("Parked route-summary-resolution")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryResolution).getByText(
        "Report-only handoff route-summary-resolutions preview - uses synthetic handoff-route-summary-resolutions proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryResolution).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryClosure = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary closures"
    });
    expect(
      within(caseProofHandoffRouteSummaryClosure).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Closures"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryClosure).getByRole("group", {
        name: "Executive CaseProof handoff route summary closures summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Synthetic handoff route-summary-closures")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Packet route-summary-closure preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Staff note route-summary-closure preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Delivery route-summary-closure preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Exchange route-summary-closure preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Production route-summary-closure preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Ready route-summary-closure")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getByText("Review route-summary-closure")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).getAllByText("Parked route-summary-closure")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryClosure).getByText(
        "Report-only handoff route-summary-closures preview - uses synthetic handoff-route-summary-closures proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryClosure).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryRecap = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary recaps"
    });
    expect(
      within(caseProofHandoffRouteSummaryRecap).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Recaps"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryRecap).getByRole("group", {
        name: "Executive CaseProof handoff route summary recaps summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Synthetic handoff route-summary-recaps")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Packet route-summary-recap preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Staff note route-summary-recap preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Delivery route-summary-recap preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Exchange route-summary-recap preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Production route-summary-recap preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Ready route-summary-recap")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getByText("Review route-summary-recap")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).getAllByText("Parked route-summary-recap")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryRecap).getByText(
        "Report-only handoff route-summary-recaps preview - uses synthetic handoff-route-summary-recaps proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRecap).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryReadout = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary readouts"
    });
    expect(
      within(caseProofHandoffRouteSummaryReadout).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Readouts"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryReadout).getByRole("group", {
        name: "Executive CaseProof handoff route summary readouts summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Synthetic handoff route-summary-readouts")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Packet route-summary-readout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Staff note route-summary-readout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Delivery route-summary-readout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Exchange route-summary-readout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Production route-summary-readout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Ready route-summary-readout")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getByText("Review route-summary-readout")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).getAllByText("Parked route-summary-readout")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryReadout).getByText(
        "Report-only handoff route-summary-readouts preview - uses synthetic handoff-route-summary-readouts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryReadout).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryBrief = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary briefs"
    });
    expect(
      within(caseProofHandoffRouteSummaryBrief).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Briefs"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryBrief).getByRole("group", {
        name: "Executive CaseProof handoff route summary briefs summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Synthetic handoff route-summary-briefs")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Packet route-summary-brief preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Staff note route-summary-brief preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Delivery route-summary-brief preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Exchange route-summary-brief preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Production route-summary-brief preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Ready route-summary-brief")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getByText("Review route-summary-brief")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).getAllByText("Parked route-summary-brief")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryBrief).getByText(
        "Report-only handoff route-summary-briefs preview - uses synthetic handoff-route-summary-briefs proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBrief).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryDigest = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary digests"
    });
    expect(
      within(caseProofHandoffRouteSummaryDigest).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Digests"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryDigest).getByRole("group", {
        name: "Executive CaseProof handoff route summary digests summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Synthetic handoff route-summary-digests")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Packet route-summary-digest preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Staff note route-summary-digest preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Delivery route-summary-digest preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Exchange route-summary-digest preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Production route-summary-digest preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Ready route-summary-digest")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getByText("Review route-summary-digest")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).getAllByText("Parked route-summary-digest")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryDigest).getByText(
        "Report-only handoff route-summary-digests preview - uses synthetic handoff-route-summary-digests proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryDigest).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummarySnapshot = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary snapshots"
    });
    expect(
      within(caseProofHandoffRouteSummarySnapshot).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Snapshots"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummarySnapshot).getByRole("group", {
        name: "Executive CaseProof handoff route summary snapshots summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Synthetic handoff route-summary-snapshots")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Packet route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Staff note route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Delivery route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Exchange route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Production route-summary-snapshot preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Ready route-summary-snapshot")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getByText("Review route-summary-snapshot")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).getAllByText("Parked route-summary-snapshot")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummarySnapshot).getByText(
        "Report-only handoff route-summary-snapshots preview - uses synthetic handoff-route-summary-snapshots proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySnapshot).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryOverview = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary overviews"
    });
    expect(
      within(caseProofHandoffRouteSummaryOverview).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Overviews"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryOverview).getByRole("group", {
        name: "Executive CaseProof handoff route summary overviews summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Synthetic handoff route-summary-overviews")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Packet route-summary-overview preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Staff note route-summary-overview preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Delivery route-summary-overview preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Exchange route-summary-overview preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Production route-summary-overview preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Ready route-summary-overview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getByText("Review route-summary-overview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).getAllByText("Parked route-summary-overview")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryOverview).getByText(
        "Report-only handoff route-summary-overviews preview - uses synthetic handoff-route-summary-overviews proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryOverview).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryState = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary states"
    });
    expect(
      within(caseProofHandoffRouteSummaryState).getByRole("heading", {
        name: "CaseProof Handoff Route Summary States"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryState).getByRole("group", {
        name: "Executive CaseProof handoff route summary states summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Synthetic handoff route-summary-states")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Packet route-summary-state preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Staff note route-summary-state preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Delivery route-summary-state preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Exchange route-summary-state preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Production route-summary-state preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Ready route-summary-state")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getByText("Review route-summary-state")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).getAllByText("Parked route-summary-state")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryState).getByText(
        "Report-only handoff route-summary-states preview - uses synthetic handoff-route-summary-states proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryState).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryQueue = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary queues"
    });
    expect(
      within(caseProofHandoffRouteSummaryQueue).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Queues"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryQueue).getByRole("group", {
        name: "Executive CaseProof handoff route summary queues summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Synthetic handoff route-summary-queues")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Packet route-summary-queue preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Staff note route-summary-queue preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Delivery route-summary-queue preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Exchange route-summary-queue preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Production route-summary-queue preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Ready route-summary-queue")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getByText("Review route-summary-queue")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).getAllByText("Parked route-summary-queue")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryQueue).getByText(
        "Report-only handoff route-summary-queues preview - uses synthetic handoff-route-summary-queues proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryQueue).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryBoard = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary boards"
    });
    expect(
      within(caseProofHandoffRouteSummaryBoard).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Boards"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryBoard).getByRole("group", {
        name: "Executive CaseProof handoff route summary boards summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Synthetic handoff route-summary-boards")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Packet route-summary-board preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Staff note route-summary-board preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Delivery route-summary-board preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Exchange route-summary-board preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Production route-summary-board preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Ready route-summary-board")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getByText("Review route-summary-board")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).getAllByText("Parked route-summary-board")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryBoard).getByText(
        "Report-only handoff route-summary-boards preview - uses synthetic handoff-route-summary-boards proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBoard).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryGrid = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary grids"
    });
    expect(
      within(caseProofHandoffRouteSummaryGrid).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Grids"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryGrid).getByRole("group", {
        name: "Executive CaseProof handoff route summary grids summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Synthetic handoff route-summary-grids")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Packet route-summary-grid preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Staff note route-summary-grid preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Delivery route-summary-grid preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Exchange route-summary-grid preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Production route-summary-grid preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Ready route-summary-grid")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getByText("Review route-summary-grid")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).getAllByText("Parked route-summary-grid")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryGrid).getByText(
        "Report-only handoff route-summary-grids preview - uses synthetic handoff-route-summary-grids proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryGrid).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryPanel = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary panels"
    });
    expect(
      within(caseProofHandoffRouteSummaryPanel).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Panels"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryPanel).getByRole("group", {
        name: "Executive CaseProof handoff route summary panels summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Synthetic handoff route-summary-panels")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Packet route-summary-panel preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Staff note route-summary-panel preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Delivery route-summary-panel preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Exchange route-summary-panel preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Production route-summary-panel preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Ready route-summary-panel")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getByText("Review route-summary-panel")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).getAllByText("Parked route-summary-panel")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryPanel).getByText(
        "Report-only handoff route-summary-panels preview - uses synthetic handoff-route-summary-panels proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPanel).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryLayout = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary layouts"
    });
    expect(
      within(caseProofHandoffRouteSummaryLayout).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Layouts"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryLayout).getByRole("group", {
        name: "Executive CaseProof handoff route summary layouts summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Synthetic handoff route-summary-layouts")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Packet route-summary-layout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Staff note route-summary-layout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Delivery route-summary-layout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Exchange route-summary-layout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Production route-summary-layout preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Ready route-summary-layout")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getByText("Review route-summary-layout")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).getAllByText("Parked route-summary-layout")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryLayout).getByText(
        "Report-only handoff route-summary-layouts preview - uses synthetic handoff-route-summary-layouts proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLayout).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryStack = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary stacks"
    });
    expect(
      within(caseProofHandoffRouteSummaryStack).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Stacks"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryStack).getByRole("group", {
        name: "Executive CaseProof handoff route summary stacks summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Synthetic handoff route-summary-stacks")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Packet route-summary-stack preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Staff note route-summary-stack preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Delivery route-summary-stack preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Exchange route-summary-stack preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Production route-summary-stack preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Ready route-summary-stack")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getByText("Review route-summary-stack")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).getAllByText("Parked route-summary-stack")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryStack).getByText(
        "Report-only handoff route-summary-stacks preview - uses synthetic handoff-route-summary-stacks proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryStack).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryList = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary lists"
    });
    expect(
      within(caseProofHandoffRouteSummaryList).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Lists"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryList).getByRole("group", {
        name: "Executive CaseProof handoff route summary lists summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Synthetic handoff route-summary-lists")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Packet route-summary-list preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Staff note route-summary-list preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Delivery route-summary-list preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Exchange route-summary-list preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Production route-summary-list preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Ready route-summary-list")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getByText("Review route-summary-list")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).getAllByText("Parked route-summary-list")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryList).getByText(
        "Report-only handoff route-summary-lists preview - uses synthetic handoff-route-summary-lists proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryList).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryTable = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary tables"
    });
    expect(
      within(caseProofHandoffRouteSummaryTable).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Tables"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryTable).getByRole("group", {
        name: "Executive CaseProof handoff route summary tables summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Synthetic handoff route-summary-tables")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Packet route-summary-table preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Staff note route-summary-table preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Delivery route-summary-table preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Exchange route-summary-table preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Production route-summary-table preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Ready route-summary-table")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getByText("Review route-summary-table")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).getAllByText("Parked route-summary-table")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryTable).getByText(
        "Report-only handoff route-summary-tables preview - uses synthetic handoff-route-summary-tables proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTable).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryRow = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary rows"
    });
    expect(
      within(caseProofHandoffRouteSummaryRow).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Rows"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryRow).getByRole("group", {
        name: "Executive CaseProof handoff route summary rows summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Synthetic handoff route-summary-rows")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Packet route-summary-row preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Staff note route-summary-row preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Delivery route-summary-row preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Exchange route-summary-row preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Production route-summary-row preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Ready route-summary-row")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getByText("Review route-summary-row")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).getAllByText("Parked route-summary-row")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryRow).getByText(
        "Report-only handoff route-summary-rows preview - uses synthetic handoff-route-summary-rows proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryRow).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryColumn = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary columns"
    });
    expect(
      within(caseProofHandoffRouteSummaryColumn).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Columns"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryColumn).getByRole("group", {
        name: "Executive CaseProof handoff route summary columns summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Synthetic handoff route-summary-columns")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Packet route-summary-column preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Staff note route-summary-column preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Delivery route-summary-column preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Exchange route-summary-column preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Production route-summary-column preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Ready route-summary-column")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getByText("Review route-summary-column")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).getAllByText("Parked route-summary-column")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryColumn).getByText(
        "Report-only handoff route-summary-columns preview - uses synthetic handoff-route-summary-columns proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryColumn).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryCell = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary cells"
    });
    expect(
      within(caseProofHandoffRouteSummaryCell).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Cells"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryCell).getByRole("group", {
        name: "Executive CaseProof handoff route summary cells summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Synthetic handoff route-summary-cells")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Packet route-summary-cell preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Staff note route-summary-cell preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Delivery route-summary-cell preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Exchange route-summary-cell preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Production route-summary-cell preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Ready route-summary-cell")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getByText("Review route-summary-cell")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).getAllByText("Parked route-summary-cell")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryCell).getByText(
        "Report-only handoff route-summary-cells preview - uses synthetic handoff-route-summary-cells proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryCell).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryField = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary fields"
    });
    expect(
      within(caseProofHandoffRouteSummaryField).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Fields"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryField).getByRole("group", {
        name: "Executive CaseProof handoff route summary fields summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Synthetic handoff route-summary-fields")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Packet route-summary-field preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Staff note route-summary-field preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Delivery route-summary-field preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Exchange route-summary-field preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Production route-summary-field preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Ready route-summary-field")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getByText("Review route-summary-field")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).getAllByText("Parked route-summary-field")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryField).getByText(
        "Report-only handoff route-summary-fields preview - uses synthetic handoff-route-summary-fields proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryField).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryValue = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary values"
    });
    expect(
      within(caseProofHandoffRouteSummaryValue).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Values"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryValue).getByRole("group", {
        name: "Executive CaseProof handoff route summary values summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Synthetic handoff route-summary-values")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Packet route-summary-value preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Staff note route-summary-value preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Delivery route-summary-value preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Exchange route-summary-value preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Production route-summary-value preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Ready route-summary-value")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getByText("Review route-summary-value")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).getAllByText("Parked route-summary-value")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryValue).getByText(
        "Report-only handoff route-summary-values preview - uses synthetic handoff-route-summary-values proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryValue).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryMetric = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary metrics"
    });
    expect(
      within(caseProofHandoffRouteSummaryMetric).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Metrics"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryMetric).getByRole("group", {
        name: "Executive CaseProof handoff route summary metrics summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Synthetic handoff route-summary-metrics")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Packet route-summary-metric preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Staff note route-summary-metric preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Delivery route-summary-metric preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Exchange route-summary-metric preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Production route-summary-metric preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Ready route-summary-metric")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getByText("Review route-summary-metric")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).getAllByText("Parked route-summary-metric")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryMetric).getByText(
        "Report-only handoff route-summary-metrics preview - uses synthetic handoff-route-summary-metrics proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMetric).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryIndicator = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary indicators"
    });
    expect(
      within(caseProofHandoffRouteSummaryIndicator).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Indicators"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryIndicator).getByRole("group", {
        name: "Executive CaseProof handoff route summary indicators summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Synthetic handoff route-summary-indicators")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Packet route-summary-indicator preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Staff note route-summary-indicator preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Delivery route-summary-indicator preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Exchange route-summary-indicator preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Production route-summary-indicator preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Ready route-summary-indicator")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getByText("Review route-summary-indicator")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).getAllByText("Parked route-summary-indicator")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryIndicator).getByText(
        "Report-only handoff route-summary-indicators preview - uses synthetic handoff-route-summary-indicators proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryIndicator).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummarySignal = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary signals"
    });
    expect(
      within(caseProofHandoffRouteSummarySignal).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Signals"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummarySignal).getByRole("group", {
        name: "Executive CaseProof handoff route summary signals summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Synthetic handoff route-summary-signals")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Packet route-summary-signal preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Staff note route-summary-signal preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Delivery route-summary-signal preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Exchange route-summary-signal preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Production route-summary-signal preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Ready route-summary-signal")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getByText("Review route-summary-signal")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).getAllByText("Parked route-summary-signal")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummarySignal).getByText(
        "Report-only handoff route-summary-signals preview - uses synthetic handoff-route-summary-signals proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummarySignal).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryMarker = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary markers"
    });
    expect(
      within(caseProofHandoffRouteSummaryMarker).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Markers"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryMarker).getByRole("group", {
        name: "Executive CaseProof handoff route summary markers summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Synthetic handoff route-summary-markers")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Packet route-summary-marker preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Staff note route-summary-marker preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Delivery route-summary-marker preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Exchange route-summary-marker preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Production route-summary-marker preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Ready route-summary-marker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getByText("Review route-summary-marker")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).getAllByText("Parked route-summary-marker")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryMarker).getByText(
        "Report-only handoff route-summary-markers preview - uses synthetic handoff-route-summary-markers proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryMarker).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryBadge = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary badges"
    });
    expect(
      within(caseProofHandoffRouteSummaryBadge).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Badges"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryBadge).getByRole("group", {
        name: "Executive CaseProof handoff route summary badges summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Synthetic handoff route-summary-badges")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Packet route-summary-badge preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Staff note route-summary-badge preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Delivery route-summary-badge preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Exchange route-summary-badge preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Production route-summary-badge preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Ready route-summary-badge")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getByText("Review route-summary-badge")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).getAllByText("Parked route-summary-badge")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryBadge).getByText(
        "Report-only handoff route-summary-badges preview - uses synthetic handoff-route-summary-badges proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryBadge).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryChip = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary chips"
    });
    expect(
      within(caseProofHandoffRouteSummaryChip).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Chips"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryChip).getByRole("group", {
        name: "Executive CaseProof handoff route summary chips summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Synthetic handoff route-summary-chips")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Packet route-summary-chip preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Staff note route-summary-chip preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Delivery route-summary-chip preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Exchange route-summary-chip preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Production route-summary-chip preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Ready route-summary-chip")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getByText("Review route-summary-chip")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).getAllByText("Parked route-summary-chip")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryChip).getByText(
        "Report-only handoff route-summary-chips preview - uses synthetic handoff-route-summary-chips proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryChip).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryToken = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary tokens"
    });
    expect(
      within(caseProofHandoffRouteSummaryToken).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Tokens"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryToken).getByRole("group", {
        name: "Executive CaseProof handoff route summary tokens summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Synthetic handoff route-summary-tokens")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Packet route-summary-token preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Staff note route-summary-token preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Delivery route-summary-token preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Exchange route-summary-token preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Production route-summary-token preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Ready route-summary-token")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getByText("Review route-summary-token")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).getAllByText("Parked route-summary-token")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryToken).getByText(
        "Report-only handoff route-summary-tokens preview - uses synthetic handoff-route-summary-tokens proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryToken).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryTag = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary tags"
    });
    expect(
      within(caseProofHandoffRouteSummaryTag).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Tags"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryTag).getByRole("group", {
        name: "Executive CaseProof handoff route summary tags summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Synthetic handoff route-summary-tags")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Packet route-summary-tag preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Staff note route-summary-tag preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Delivery route-summary-tag preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Exchange route-summary-tag preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Production route-summary-tag preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Ready route-summary-tag")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getByText("Review route-summary-tag")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).getAllByText("Parked route-summary-tag")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryTag).getByText(
        "Report-only handoff route-summary-tags preview - uses synthetic handoff-route-summary-tags proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryTag).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryLabel = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary labels"
    });
    expect(
      within(caseProofHandoffRouteSummaryLabel).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Labels"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryLabel).getByRole("group", {
        name: "Executive CaseProof handoff route summary labels summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Synthetic handoff route-summary-labels")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Packet route-summary-label preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Staff note route-summary-label preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Delivery route-summary-label preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Exchange route-summary-label preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Production route-summary-label preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Ready route-summary-label")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getByText("Review route-summary-label")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).getAllByText("Parked route-summary-label")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryLabel).getByText(
        "Report-only handoff route-summary-labels preview - uses synthetic handoff-route-summary-labels proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryLabel).queryByRole("radio")).not.toBeInTheDocument();

    const caseProofHandoffRouteSummaryPill = screen.getByRole("region", {
      name: "Executive CaseProof handoff route summary pills"
    });
    expect(
      within(caseProofHandoffRouteSummaryPill).getByRole("heading", {
        name: "CaseProof Handoff Route Summary Pills"
      })
    ).toBeInTheDocument();
    expect(
      within(caseProofHandoffRouteSummaryPill).getByRole("group", {
        name: "Executive CaseProof handoff route summary pills summary"
      })
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Synthetic handoff route-summary-pills")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Packet route-summary-pill preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Staff note route-summary-pill preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Delivery route-summary-pill preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Exchange route-summary-pill preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Production route-summary-pill preview")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Ready route-summary-pill")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getByText("Review route-summary-pill")).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).getAllByText("Parked route-summary-pill")).toHaveLength(3);
    expect(
      within(caseProofHandoffRouteSummaryPill).getByText(
        "Report-only handoff route-summary-pills preview - uses synthetic handoff-route-summary-pills proof only and stays out of copy/download output, backend calls, routes, stores, writes, sends, uploads, AI calls, production flags, live lab exchange, public links, account switching, operational routing, follow-up, reminders, notifications, escalation action, alerts, work assignment, resolution, closure, archive, remake/rework event writes, and PHI behavior."
      )
    ).toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).queryByRole("button")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).queryByRole("link")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(caseProofHandoffRouteSummaryPill).queryByRole("radio")).not.toBeInTheDocument();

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

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open active queue" }));

    expect(await screen.findByRole("heading", { name: "CDL Cases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveClass("active");
    expect(screen.getAllByText(/SYNTHETIC, S0000/).length).toBeGreaterThan(0);
    expect(screen.queryByText("SYNTHETIC, S0001")).not.toBeInTheDocument();
  });

  it("opens dashboard reports card to the report builder", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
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

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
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

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "In-House Lab" }));

    expect(await screen.findByRole("heading", { name: "In-House Lab" })).toBeInTheDocument();
    expect(screen.getByText("Snapshot pending")).toBeInTheDocument();
    expect(screen.getAllByText("Waiting for phone snapshot").length).toBeGreaterThan(0);
    expect(screen.getByText("Waiting for the next phone operations snapshot.")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
  });

  it("previews dashboard queue shortcuts before opening the full case list", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);

    expect(await screen.findByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Focus active queue" }));

    expect(screen.getByRole("heading", { name: "Focused Queue: Active Cases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open full queue" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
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

    await userEvent.click(screen.getByRole("button", { name: /Synthetic Provider Beta/i }));
    const selectedDoctor = screen.getByRole("heading", { name: "Synthetic Provider Beta" }).closest("section");
    expect(selectedDoctor).not.toBeNull();
    expect(within(selectedDoctor as HTMLElement).getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    expect(within(selectedDoctor as HTMLElement).queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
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

  it("prefills mailto To/CC from doctor contacts when contacts are available", async () => {
    const doctorContacts: DoctorContactEnvelope[] = [
      {
        contractVersion: 1,
        recordType: "doctorContact",
        record: {
          id: "00000000-0000-0000-0000-000000001001",
          doctorDisplayName: "Synthetic Provider Alpha",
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

    render(
      <App
        apiClient={makeApi({ listDoctorContacts: vi.fn().mockResolvedValue(doctorContacts) })}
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
        "This Settings-only panel always renders with backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag/gate status, and the next setup action. It exposes no writes, PHI behavior, sending, uploads, AI, or production enablement."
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
        "This Settings-only panel always renders with backend availability, account-scope status, lab-directory status, external-exchange draft status, feature flag/gate status, and the next setup action. It exposes no writes, PHI behavior, sending, uploads, AI, or production enablement."
      )
    ).toBeInTheDocument();
    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Local/dev visible")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText(
        "Settings can show account scope, lab directory, external-exchange draft gates, and synthetic workflow status."
      )
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Connected")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessDashboard).getAllByText("Available")).toHaveLength(2);
    expect(within(readinessDashboard).getByText("External-exchange draft status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Gated off")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText(
        "Draft preparation and exchange routes remain disabled here; this panel does not call draft APIs or create drafts."
      )
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Feature flag/gate status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Routes responding")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Ready")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Enabled in this view")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Read-only")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Settings display, read-only probes, and the synthetic demo workflow.")
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Off")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText(
        "Writes, sending, uploads, storage, AI review, public links, PHI behavior, and production flags remain off."
      )
    ).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Next setup action")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Next")).toBeInTheDocument();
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

    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Setup needed")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("One or more read-only display inputs is still unavailable.")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Backend availability")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Connected")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Account-scope status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Disabled")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Lab-directory status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("No entries")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("External-exchange draft status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Gated off")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Feature flag/gate status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Partly off")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Synthetic demo data")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Missing")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Disabled safeguards")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText(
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

    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Backend offline")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Settings is waiting for the sync backend before checking CaseProof readiness.")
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

    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("CaseProof status")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("Backend offline")).toBeInTheDocument();
    expect(
      within(readinessDashboard).getByText("Settings is waiting for the sync backend before checking CaseProof readiness.")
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
    const readinessDashboard = within(readinessRegion).getByRole("group", { name: "CaseProof readiness dashboard" });
    expect(within(readinessDashboard).getByText("Needs backend check")).toBeInTheDocument();
    expect(within(readinessDashboard).getByText("A read-only display check failed; raw backend details stay hidden.")).toBeInTheDocument();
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

  it("renders a Settings-only synthetic CaseProof demo workflow without actions, persistence, or extra APIs", async () => {
    const storageSet = vi.spyOn(Storage.prototype, "setItem");
    const storageRemove = vi.spyOn(Storage.prototype, "removeItem");
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const initialLocation = window.location.href;
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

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
    expect(window.location.href).toBe(initialLocation);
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
    const initialLocation = window.location.href;
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));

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
    expect(within(reviewRegion).getByText("6 confirmed, 0 corrected, 1 waived, 1 held")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Shade")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Needs review")).toBeInTheDocument();
    expect(within(reviewRegion).getByText("Scan or impression")).toBeInTheDocument();

    const countsAfterSettingsLoad = apiCallCountsFor(api);
    const shadeChoice = within(reviewRegion).getByRole("radiogroup", { name: "Human review choice for Shade" });
    await userEvent.click(within(shadeChoice).getByRole("radio", { name: "Corrected" }));
    expect(within(reviewRegion).getByText("6 confirmed, 1 corrected, 1 waived, 0 held")).toBeInTheDocument();
    await flushReact();
    expect(apiCallCountsFor(api)).toEqual(countsAfterSettingsLoad);
    expect(window.location.href).toBe(initialLocation);
    expect(window.history.state).toEqual({});
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|review|packet/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|review|packet/i.test(String(key)))).toBe(false);

    expect(within(reviewRegion).queryByRole("button")).not.toBeInTheDocument();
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

  it("shows a read-only Dashboard account-scope snapshot after the Settings probe", async () => {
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
    const initialDashboardAccountScope = screen.getByRole("region", { name: "CaseProof dashboard account-scope snapshot" });
    expect(within(initialDashboardAccountScope).getByText("Not loaded")).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    await screen.findByRole("region", { name: "CaseProof account scopes" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));

    const dashboardAccountScope = await screen.findByRole("region", { name: "CaseProof dashboard account-scope snapshot" });
    expect(within(dashboardAccountScope).getByText("Available")).toBeInTheDocument();
    expect(
      within(dashboardAccountScope).getByText("3 active scopes visible: VA clinic, Doctor office, Dental lab.")
    ).toBeInTheDocument();
    const accountRows = within(dashboardAccountScope).getAllByRole("listitem");
    expect(accountRows).toHaveLength(3);
    expect(within(dashboardAccountScope).getByText("acct-va")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("VA clinic - operator")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("acct-doctor")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("Doctor office - admin")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("acct-lab")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("Dental lab - viewer")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getAllByText("synthetic-operator")).toHaveLength(3);
    expect(
      within(dashboardAccountScope).getByText(
        "Read-only snapshot - this does not switch accounts, authorize access, filter cases, store choices, or change routing."
      )
    ).toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("radio")).not.toBeInTheDocument();
    expect(dashboardAccountScope.textContent).not.toMatch(
      /displayName|patientData|caseData|labData|casePacket|missingInfo|routingDecision|packetData|attachmentData|ocrText|aiResult|rawDbRow|phi/iu
    );
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofAccountScopes).toHaveBeenCalledWith();
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|account/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|account/i.test(String(key)))).toBe(false);
    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("keeps duplicate Dashboard account-scope snapshots visually fail-closed", async () => {
    const api = makeApi({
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
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    await screen.findByRole("region", { name: "CaseProof account scopes" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));

    const dashboardAccountScope = await screen.findByRole("region", { name: "CaseProof dashboard account-scope snapshot" });
    expect(within(dashboardAccountScope).getByText("Fail closed")).toBeInTheDocument();
    expect(within(dashboardAccountScope).getByText("No active scope")).toBeInTheDocument();
    expect(
      within(dashboardAccountScope).getAllByText(
        "The account-scope list is duplicate or invalid, so Dashboard does not show an active scope."
      ).length
    ).toBeGreaterThan(0);
    expect(within(dashboardAccountScope).queryByRole("list")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardAccountScope).queryByRole("radio")).not.toBeInTheDocument();
  });

  it("shows a read-only Dashboard lab-directory snapshot after the Settings probe", async () => {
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
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(labEntries)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const initialDashboardLabDirectory = screen.getByRole("region", { name: "CaseProof dashboard lab-directory snapshot" });
    expect(within(initialDashboardLabDirectory).getByText("Not loaded")).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    await screen.findByRole("region", { name: "CaseProof lab directory" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));

    const dashboardLabDirectory = await screen.findByRole("region", { name: "CaseProof dashboard lab-directory snapshot" });
    expect(within(dashboardLabDirectory).getByText("Available")).toBeInTheDocument();
    expect(
      within(dashboardLabDirectory).getByText("2 directory entries visible: CaseProof lab, Unmanaged lab.")
    ).toBeInTheDocument();
    const candidateCounts = within(dashboardLabDirectory).getByRole("group", {
      name: "CaseProof lab-directory candidate counts"
    });
    expect(within(candidateCounts).getByText("Manual packet candidates")).toBeInTheDocument();
    expect(within(candidateCounts).getByText("Seamless candidates")).toBeInTheDocument();
    expect(within(candidateCounts).getByText("Synthetic rows")).toBeInTheDocument();
    expect(within(candidateCounts).getAllByText("2")).toHaveLength(1);
    expect(within(candidateCounts).getAllByText("1")).toHaveLength(2);
    const labRows = within(dashboardLabDirectory).getAllByRole("listitem");
    expect(labRows).toHaveLength(2);
    expect(within(dashboardLabDirectory).getByText("Synthetic Verified CaseProof Lab")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("CaseProof lab - Connected - Verified")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("ID lab.synthetic-verified")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getAllByText("Manual packet candidate")).toHaveLength(2);
    expect(within(dashboardLabDirectory).getByText("Seamless candidate")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getAllByText("Synthetic").length).toBeGreaterThanOrEqual(1);
    expect(within(dashboardLabDirectory).getByText("Synthetic Manual Packet Lab")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("Unmanaged lab - Manual Packet - Not Verified")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("ID lab.synthetic-manual")).toBeInTheDocument();
    expect(
      within(dashboardLabDirectory).getByText(
        "Display names are recognition only. Candidate status does not send cases, approve lab exchange, create public links, or change routing."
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

    expect(within(dashboardLabDirectory).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("radio")).not.toBeInTheDocument();
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledTimes(1);
    expect(api.listCaseProofLabDirectoryEntries).toHaveBeenCalledWith();
    expect(storageSet.mock.calls.some(([key, value]) => /caseproof|lab|directory/i.test(`${String(key)} ${String(value)}`))).toBe(false);
    expect(storageRemove.mock.calls.some(([key]) => /caseproof|lab|directory/i.test(String(key)))).toBe(false);
    storageSet.mockRestore();
    storageRemove.mockRestore();
  });

  it("keeps Dashboard lab-directory errors read-only and payload-free", async () => {
    const api = makeApi({
      listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
      listCaseProofLabDirectoryEntries: vi.fn().mockRejectedValue(new ApiError(503, { error: "raw-payload-do-not-render" }))
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Settings" }));
    await screen.findByRole("region", { name: "CaseProof lab directory" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: "Dashboard" }));

    const dashboardLabDirectory = await screen.findByRole("region", { name: "CaseProof dashboard lab-directory snapshot" });
    expect(within(dashboardLabDirectory).getByText("Error")).toBeInTheDocument();
    expect(within(dashboardLabDirectory).getByText("Unavailable")).toBeInTheDocument();
    expect(
      within(dashboardLabDirectory).getAllByText(
        "The read-only lab-directory probe failed; raw backend details stay hidden."
      ).length
    ).toBeGreaterThan(0);
    expect(within(dashboardLabDirectory).queryByRole("list")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("button")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("link")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(dashboardLabDirectory).queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText("raw-payload-do-not-render")).not.toBeInTheDocument();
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
    const initialLocation = window.location.href;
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
    expect(window.location.href).toBe(initialLocation);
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

  it("opens patient detail from an explicit patient row action", async () => {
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
    await userEvent.click(screen.getByRole("button", { name: "View SYNTHETIC, P5001" }));

    const detail = await screen.findByRole("region", { name: "Patient detail: SYNTHETIC, P5001" });
    expect(within(detail).getByRole("heading", { name: "SYNTHETIC, P5001" })).toBeInTheDocument();
    expect(within(detail).getByText("Linked CDL Cases (0)")).toBeInTheDocument();
    expect(within(detail).getByText("Linked Tasks (1)")).toBeInTheDocument();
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
    await userEvent.click(screen.getByRole("button", { name: "View SYNTHETIC, S0000" }));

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
