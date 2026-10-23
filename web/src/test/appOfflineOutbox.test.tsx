/**
 * appOfflineOutbox.test.tsx
 *
 * App-level tests for offline quick-capture outbox:
 *   1. createCase rejecting with TypeError + navigator.onLine=false enqueues
 *      and shows the queued message
 *   2. "online" event triggers replay; success summary shown and case list refreshed
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type { ApiClient } from "../api/client";
import type { CDLCaseSyncEnvelope, Session } from "../types";

// ── Module mocks (must be at module scope) ────────────────────────────────

// Mock the outbox module so we can control enqueue/count/listQueued/remove
// without needing a real IndexedDB.

vi.mock("../offline/caseOutbox", () => {
  const queuedItems: Array<{ id: number; envelope: CDLCaseSyncEnvelope; queuedAt: string }> = [];
  let nextId = 1;

  const mockOutbox = {
    enqueue: vi.fn().mockImplementation(async (envelope: CDLCaseSyncEnvelope) => {
      const id = nextId++;
      queuedItems.push({ id, envelope, queuedAt: new Date().toISOString() });
      return id;
    }),
    listQueued: vi.fn().mockImplementation(async () => [...queuedItems]),
    remove: vi.fn().mockImplementation(async (id: number) => {
      const index = queuedItems.findIndex((item) => item.id === id);
      if (index !== -1) queuedItems.splice(index, 1);
    }),
    count: vi.fn().mockImplementation(async () => queuedItems.length)
  };

  // Expose a helper to clear state between tests
  (mockOutbox as unknown as { _clear: () => void })._clear = () => {
    queuedItems.length = 0;
    nextId = 1;
    vi.clearAllMocks();
    // Re-bind implementations after clearAllMocks
    mockOutbox.enqueue.mockImplementation(async (envelope: CDLCaseSyncEnvelope) => {
      const id = nextId++;
      queuedItems.push({ id, envelope, queuedAt: new Date().toISOString() });
      return id;
    });
    mockOutbox.listQueued.mockImplementation(async () => [...queuedItems]);
    mockOutbox.remove.mockImplementation(async (id: number) => {
      const index = queuedItems.findIndex((item) => item.id === id);
      if (index !== -1) queuedItems.splice(index, 1);
    });
    mockOutbox.count.mockImplementation(async () => queuedItems.length);
  };

  return {
    openOutbox: vi.fn().mockReturnValue(mockOutbox)
  };
});

// ── Fixtures ──────────────────────────────────────────────────────────────

const operatorSession: Session = {
  userId: "synthetic-operator",
  role: "operator",
  authMode: "dev",
  backendVerified: true
};

const syntheticCase: CDLCaseSyncEnvelope = {
  contractVersion: 1,
  recordType: "cdlCaseLog",
  record: {
    id: "00000000-0000-0000-0000-000000009901",
    caseDate: "2026-06-01T10:00:00.000Z",
    direction: "Outgoing",
    status: "intake",
    providerName: "Synthetic Provider Offline",
    patientIdentifier: "OFFLINE, O0001",
    caseType: "Crown",
    priority: "routine",
    labName: "CDL",
    doctorCaseId: null,
    digitalCase: null,
    deliveryMode: null,
    product: null,
    tooth: null,
    shade: null,
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: null,
    nextWalkoverDate: null,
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
    stableId: "00000000-0000-0000-0000-000000009901",
    syncVersion: 1,
    createdAt: "2026-06-01T10:00:00.000Z",
    updatedAt: "2026-06-01T10:00:00.000Z",
    deletedAt: null,
    lastSyncedAt: null,
    baseSyncVersion: 0,
    updateSource: "web",
    sourceDeviceId: "chrome-web-app",
    updatedByUserId: "synthetic-operator",
    conflict: null
  }
};

function makeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    health: vi.fn().mockResolvedValue({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-06-01T00:00:00.000Z" }),
    me: vi.fn().mockResolvedValue({ id: "synthetic-operator", role: "operator", authMode: "dev" }),
    listCases: vi.fn().mockResolvedValue([syntheticCase]),
    getCase: vi.fn().mockResolvedValue(syntheticCase),
    createCase: vi.fn().mockImplementation((payload: CDLCaseSyncEnvelope) => Promise.resolve(payload)),
    updateCase: vi.fn().mockImplementation((_id: string, payload: CDLCaseSyncEnvelope) => Promise.resolve(payload)),
    deleteCase: vi.fn().mockResolvedValue(syntheticCase),
    syncSince: vi.fn().mockResolvedValue([]),
    auditForCase: vi.fn().mockResolvedValue([]),
    listSyncConflictAudit: vi.fn().mockResolvedValue([]),
    getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
    listDoctorContacts: vi.fn().mockResolvedValue(null),
    listPendingReviews: vi.fn().mockResolvedValue(null),
    listPatients: vi.fn().mockResolvedValue(null),
    createPatient: vi.fn().mockResolvedValue(null),
    updatePatient: vi.fn().mockResolvedValue(null),
    deletePatient: vi.fn().mockResolvedValue(null),
    listTaskItems: vi.fn().mockResolvedValue(null),
    createTaskItem: vi.fn().mockResolvedValue(null),
    updateTaskItem: vi.fn().mockResolvedValue(null),
    deleteTaskItem: vi.fn().mockResolvedValue(null),
    listOperationalAssets: vi.fn().mockResolvedValue(null),
    dryRunIphoneBackup: vi.fn().mockResolvedValue({}),
    commitIphoneBackup: vi.fn().mockResolvedValue({}),
    createIphoneImportSession: vi.fn().mockResolvedValue({}),
    getIphoneImportSession: vi.fn().mockResolvedValue({}),
    cancelIphoneImportSession: vi.fn().mockResolvedValue({}),
    exportBackendData: vi.fn().mockRejectedValue(new Error("disabled")),
    listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
    listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null),
    getCaseProofRuntimePosture: vi.fn().mockResolvedValue({
      contractVersion: 1,
      environment: "local_development",
      dataBoundary: "local_configuration",
      auth: { mode: "dev", mfa: "not_applicable" },
      gates: {
        accountsEnabled: true,
        labDirectoryEnabled: true,
        externalExchangeEnabled: false,
        syntheticTrialWorkspaceEnabled: true,
        syntheticCaseSummariesEnabled: false,
        syntheticTrialReviewProgressEnabled: false,
        syntheticTrialHandoffRehearsalEnabled: false,
        productionEnabled: false
      },
      actions: {
        workspaceResetAvailable: false,
        sendingAvailable: false,
        uploadsAvailable: false,
        aiAvailable: false
      }
    }),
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
    extractCaseFields: vi.fn().mockResolvedValue(null),
    aiExtractAvailable: vi.fn().mockResolvedValue(false),
    ...overrides
  };
}

// ── Test helpers ──────────────────────────────────────────────────────────

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("App offline outbox", () => {
  beforeEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    // Clear the mock outbox state
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = (openOutbox as ReturnType<typeof vi.fn>).mock.results[0]?.value;
    if (outbox?._clear) {
      (outbox as { _clear: () => void })._clear();
    }
    // Ensure we re-reset the mock so it's clean for each test
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("does not start a new enqueue when an outstanding create fails after logout", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    let reject!: (reason: unknown) => void;
    const createCase = vi.fn().mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    fireEvent.click(screen.getByRole("button", { name: /New Case/i }));
    fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic Doctor" } });
    fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "SYNTHETIC, S0000" } });
    fireEvent.change(screen.getByLabelText("Case type"), { target: { value: "Crown" } });
    fireEvent.click(screen.getByRole("button", { name: /Save/i }));
    await waitFor(() => expect(createCase).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await act(async () => { reject(new TypeError("synthetic offline failure")); });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = (openOutbox as ReturnType<typeof vi.fn>).mock.results[0].value;
    expect(outbox.enqueue).not.toHaveBeenCalled();
    expect(screen.queryByText(/Saved to offline outbox/i)).not.toBeInTheDocument();
  });

  it("does not replay queued work for a viewer or after sign-out", async () => {
    const api = makeApi();
    render(<App apiClient={api} initialSession={{ ...operatorSession, role: "viewer" }} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = (openOutbox as ReturnType<typeof vi.fn>).mock.results[0].value;
    await outbox.enqueue(syntheticCase);
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(api.createCase).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(api.createCase).not.toHaveBeenCalled();
    expect(await outbox.count()).toBe(1);
  });

  it("enqueues a new case when createCase throws TypeError and browser is offline", async () => {
    // Set browser to offline
    vi.stubGlobal("navigator", { ...navigator, onLine: false });

    const networkError = new TypeError("Failed to fetch");
    const api = makeApi({
      createCase: vi.fn().mockRejectedValue(networkError)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");

    // Navigate to New Case form
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    expect(screen.getByText("Enter CDL case details.")).toBeInTheDocument();

    // Fill in required fields
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Offline");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "OFFLINE, O0001");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");

    // Submit the form
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    // Should show the offline queued message
    await waitFor(() => {
      expect(screen.getByText(/Saved to offline outbox/i)).toBeInTheDocument();
    });

    // Should show the queued count badge in the sidebar
    await waitFor(() => {
      expect(screen.getByText(/queued offline/i)).toBeInTheDocument();
    });

    // Should NOT navigate to a detail page (case is not on backend)
    expect(screen.queryByText("Sync / Activity")).not.toBeInTheDocument();
    // Form heading should still be visible (stayed on form or dashboard)
    // createCase was called but rejected
    expect(api.createCase).toHaveBeenCalledTimes(1);
  });

  it("does not enqueue when createCase throws TypeError but browser is online", async () => {
    // Browser is online (default)
    vi.stubGlobal("navigator", { ...navigator, onLine: true });

    const networkError = new TypeError("Failed to fetch");
    const api = makeApi({
      createCase: vi.fn().mockRejectedValue(networkError)
    });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");

    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Online");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "ONLINE, O0002");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    // Should show a generic error, not the offline queued message
    await waitFor(() => {
      expect(screen.getByText(/Save failed/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/offline outbox/i)).not.toBeInTheDocument();
  });

  it("online event triggers replay and shows summary", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });

    const networkError = new TypeError("Failed to fetch");
    // First call (form submit) fails; second call (replay on online) succeeds.
    const createCase = vi.fn()
      .mockRejectedValueOnce(networkError)
      .mockImplementation((payload: CDLCaseSyncEnvelope) => Promise.resolve(payload));

    const api = makeApi({ createCase });

    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");

    // Enqueue a case while offline
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Offline");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "OFFLINE, O0001");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => {
      expect(screen.getByText(/Saved to offline outbox/i)).toBeInTheDocument();
    });

    // Now go back online and fire the online event
    vi.stubGlobal("navigator", { ...navigator, onLine: true });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await flushReact();

    // Should show a replay summary message
    await waitFor(() => {
      expect(screen.getByText(/queued case.*sent/i)).toBeInTheDocument();
    });
  });
});
