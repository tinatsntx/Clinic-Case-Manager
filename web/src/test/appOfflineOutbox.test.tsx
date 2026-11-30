/**
 * appOfflineOutbox.test.tsx
 *
 * App-level tests for offline quick-capture outbox:
 *   1. createCase rejecting with TypeError + navigator.onLine=false enqueues
 *      and shows the queued message
 *   2. "online" event triggers replay; success summary shown and case list refreshed
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { AuthProvider } from "../auth/AuthContext";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";
import { CASE_DRAFT_LIFETIME_MS, caseDraftKey, openCaseDraftStore, sweepExpiredCaseDrafts } from "../offline/caseDraftStore";
import { CaseFormPage } from "../pages/CaseFormPage";
import { makeFakeIndexedDB } from "./fakeIndexedDB";
import { ApiError, createApiClient, type ApiClient } from "../api/client";
import type { AuthenticatedActor, CDLCaseSyncEnvelope, Session } from "../types";

// ── Module mocks (must be at module scope) ────────────────────────────────

// Mock the outbox module so we can control enqueue/count/listQueued/remove
// without needing a real IndexedDB.

vi.mock("../offline/caseOutbox", () => {
  const queuedItems: Array<{ id: number; envelope: CDLCaseSyncEnvelope; queuedAt: string }> = [];
  let nextId = 1;

  const mockOutbox = {
    scopeKey: "synthetic-backend-synthetic-operator",
    enqueueUpdate: vi.fn(),
    listUpdates: vi.fn().mockResolvedValue([]),
    changeUpdate: vi.fn(),
    changeCreate: vi.fn(),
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
    openOutbox: vi.fn().mockReturnValue(mockOutbox),
    openLegacyOutbox: vi.fn().mockImplementation(() => ({
      scopeKey: "synthetic-legacy",
      enqueue: vi.fn(),
      listQueued: vi.fn().mockResolvedValue([]),
      remove: vi.fn().mockResolvedValue(undefined),
      count: vi.fn().mockResolvedValue(0)
    }))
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
    unarchiveCase: vi.fn().mockResolvedValue(syntheticCase),
    listArchivedCases: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    getArchivedCase: vi.fn().mockRejectedValue(new ApiError(404, { error: "archived_case_not_found" })),
    syncSince: vi.fn().mockResolvedValue([]),
    auditForCase: vi.fn().mockResolvedValue({ data: [] }),
    listSyncConflictAudit: vi.fn().mockResolvedValue({ data: [] }),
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

async function openOfflineCapture() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: `I am ${operatorSession.userId}` }));
  await user.click(screen.getByRole("button", { name: "New Case" }));
  return user;
}

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

function mockWebLocks() {
  const held = new Map<string, Promise<void>>();
  return vi.fn((name: string, run: () => Promise<void>) => {
    const next = (held.get(name) ?? Promise.resolve()).then(run);
    held.set(name, next.catch(() => {}));
    return next;
  });
}

function mockBroadcastChannels() {
  const channels = new Set<TestChannel>();
  class TestChannel extends EventTarget {
    constructor(readonly name: string) {
      super();
      channels.add(this);
    }

    postMessage(data: unknown) {
      for (const peer of channels) {
        if (peer !== this && peer.name === this.name) {
          queueMicrotask(() => {
            if (channels.has(peer)) peer.dispatchEvent(new MessageEvent("message", { data }));
          });
        }
      }
    }

    close() {
      channels.delete(this);
    }
  }
  vi.stubGlobal("BroadcastChannel", TestChannel);
}

// A second account's outbox, returned by openOutbox for that account's scope.
const secondOperatorId = "synthetic-operator-b";

async function routeSecondOperatorOutbox(count: () => Promise<number> = async () => 0) {
  const { openOutbox } = await import("../offline/caseOutbox");
  const firstOutbox = openOutbox("synthetic-first-scope");
  const secondOutbox = {
    scopeKey: outboxScopeKey(webConfig.apiBaseUrl, "dev", secondOperatorId),
    enqueueUpdate: vi.fn(),
    listUpdates: vi.fn().mockResolvedValue([]),
    changeUpdate: vi.fn(),
    changeCreate: vi.fn(),
    enqueue: vi.fn().mockResolvedValue(1),
    listQueued: vi.fn().mockResolvedValue([]),
    remove: vi.fn().mockResolvedValue(undefined),
    count: vi.fn().mockImplementation(count)
  };
  vi.mocked(openOutbox).mockImplementation((scopeKey: string) =>
    scopeKey === secondOutbox.scopeKey ? secondOutbox : firstOutbox
  );
  return {
    firstOutbox,
    restore: () => vi.mocked(openOutbox).mockImplementation(() => firstOutbox)
  };
}

async function mockLegacyQueue(items: Array<{ id: number; envelope: CDLCaseSyncEnvelope }>) {
  const { openLegacyOutbox } = await import("../offline/caseOutbox");
  const legacy = {
    scopeKey: "synthetic-legacy",
    listQueued: vi.fn(async () => items.map((item) => ({ ...item, queuedAt: "2026-06-01T10:00:00.000Z" }))),
    remove: vi.fn(async (id: number) => {
      items = items.filter((item) => item.id !== id);
    }),
    count: vi.fn(async () => items.length),
    enqueue: vi.fn()
  };
  vi.mocked(openLegacyOutbox).mockReturnValueOnce(legacy);
  return legacy;
}

function separateCase(stableId: string): CDLCaseSyncEnvelope {
  return { ...syntheticCase, record: { ...syntheticCase.record, id: stableId }, sync: { ...syntheticCase.sync, stableId } };
}

async function signOutAndSignInAsSecondOperator() {
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  const user = await screen.findByLabelText("User");
  await userEvent.clear(user);
  await userEvent.type(user, secondOperatorId);
  await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
  await screen.findByText("CDL Dashboard");
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("App offline outbox", () => {
  beforeEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
    vi.stubGlobal("navigator", { ...navigator, onLine: true, locks: { request: mockWebLocks() } });
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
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
    vi.unstubAllGlobals();
  });

  it.each(["draft", "queue"] as const)("warns before signing out with a %s and lets the operator cancel or proceed", async (work) => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    const outbox = openOutbox(scope);
    if (work === "queue") await outbox.enqueue(syntheticCase);

    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    if (work === "draft") {
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.type(screen.getByLabelText("Patient identifier"), "FICTIONAL, F0123");
    }
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(
      work === "draft" ? "Your unsaved case changes will be discarded" : "the next time you sign in with this account"
    ));
    expect(screen.queryByRole("heading", { name: "You are signed out" })).not.toBeInTheDocument();
    if (work === "draft") expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTIONAL, F0123");
    else expect(await outbox.count()).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(window.location.pathname).toBe("/");
    expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
    if (work === "queue") {
      expect(await outbox.listQueued()).toEqual([expect.objectContaining({ envelope: syntheticCase })]);
      expect(outbox.remove).not.toHaveBeenCalled();
    }
  });

  describe("durable case drafts", () => {
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    const newCase = caseDraftKey();
    const exampleDraft = { record: syntheticCase.record, baseVersion: 0 };
    const databaseName = (owner: string) => `ccm-case-drafts-${owner}`;

    function saveExpired(owner: string, key = newCase) {
      const clock = vi.spyOn(Date, "now").mockReturnValueOnce(Date.now() - CASE_DRAFT_LIFETIME_MS);
      try {
        return openCaseDraftStore(owner).save(key, exampleDraft);
      } finally {
        clock.mockRestore();
      }
    }

    beforeEach(() => {
      vi.stubGlobal("indexedDB", makeFakeIndexedDB());
    });

    it("debounces a new case, hides it from a second account, then restores and discards it for its owner", async () => {
      vi.useFakeTimers();
      window.history.replaceState({}, "", "/cases/new");
      const first = render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      await flushReact();
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(350));
      expect(await openCaseDraftStore(scope).load(newCase)).toMatchObject({ record: { patientIdentifier: "FICTION, F1234" } });
      first.unmount();

      const second = render(<App apiClient={makeApi()} initialSession={{ ...operatorSession, userId: secondOperatorId }} />);
      await flushReact();
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("");
      expect(screen.queryByRole("button", { name: "Restore saved draft" })).not.toBeInTheDocument();
      second.unmount();

      const returned = render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      await flushReact();
      fireEvent.click(screen.getByRole("button", { name: "Restore saved draft" }));
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTION, F1234");
      returned.unmount();

      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      await flushReact();
      fireEvent.click(screen.getByRole("button", { name: "Discard saved draft" }));
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("");
    });

    it("preserves an undecided restore offer when the user cancels and reopens the form", async () => {
      await openCaseDraftStore(scope).save(newCase, exampleDraft);
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);

      await screen.findByRole("button", { name: "Restore saved draft" });
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "New Case" }));
      await userEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      expect(screen.getByLabelText("Patient identifier")).toHaveValue(exampleDraft.record.patientIdentifier);
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
    });

    it.each(["Restore", "Discard"])("locks the fields until the user chooses %s", async (choice) => {
      await openCaseDraftStore(scope).save(newCase, exampleDraft);
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);

      const button = await screen.findByRole("button", { name: `${choice} saved draft` });
      const patient = screen.getByLabelText("Patient identifier");
      expect(patient).toBeDisabled();
      expect(screen.getByLabelText("Digital case")).toBeDisabled();
      expect(screen.getByLabelText("Needs review")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
      await userEvent.type(patient, "SYNTHETIC, S0123");
      expect(patient).toHaveValue("");
      await userEvent.click(button);
      expect(patient).toBeEnabled();
      expect(screen.getByLabelText("Digital case")).toBeEnabled();
      expect(screen.getByLabelText("Needs review")).toBeEnabled();
      expect(patient).toHaveValue(choice === "Restore" ? exampleDraft.record.patientIdentifier : "");
    });

    it("preserves an existing-case draft's base version across a reload and removes it after saving", async () => {
      const key = caseDraftKey(syntheticCase.record.id);
      await openCaseDraftStore(scope).save(key, {
        record: { ...syntheticCase.record, caseType: "Fictional bridge" }, baseVersion: 1
      });
      const newer = { ...syntheticCase, sync: { ...syntheticCase.sync, syncVersion: 2 } };
      const updateCase = vi.fn().mockResolvedValue(newer);
      window.history.replaceState({}, "", `/cases/${newer.record.id}/edit`);
      render(<App apiClient={makeApi({
        updateCase, listCases: vi.fn().mockResolvedValue([newer]), getCase: vi.fn().mockResolvedValue(newer)
      })} initialSession={operatorSession} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(updateCase).toHaveBeenCalledWith(newer.record.id, expect.objectContaining({
        record: expect.objectContaining({ caseType: "Fictional bridge" }),
        sync: expect.objectContaining({ baseSyncVersion: 1 })
      })));
      expect(await openCaseDraftStore(scope).load(key)).toBeNull();
    });

    it("uses the newer server version after a restored edit returns to its clean baseline", async () => {
      const draftStore = openCaseDraftStore(scope);
      await draftStore.save(caseDraftKey(syntheticCase.record.id), {
        record: { ...syntheticCase.record, caseType: "Fictional bridge" }, baseVersion: 1
      });
      const existing = { ...syntheticCase, sync: { ...syntheticCase.sync, syncVersion: 2 } };
      const newer = {
        ...existing,
        record: { ...existing.record, labName: "Synthetic lab" },
        sync: { ...existing.sync, syncVersion: 3 }
      };
      const onSubmit = vi.fn().mockResolvedValue(true);
      const form = (server: CDLCaseSyncEnvelope) => (
        <AuthProvider authMode="token" initialSession={operatorSession}>
          <CaseFormPage cases={[]} existing={server} draftStore={draftStore}
            turnaroundSettings={{ defaultWorkdays: 11, caseTypeOverrides: {}, caseTypeLabels: {} }}
            conflict={null} onSubmit={onSubmit} onCancel={() => {}} />
        </AuthProvider>
      );
      const { rerender } = render(form(existing));
      await userEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      const caseType = screen.getByLabelText("Case type");
      expect(caseType).toHaveValue("Fictional bridge");
      fireEvent.change(caseType, { target: { value: existing.record.caseType } });
      rerender(form(newer));
      expect(screen.getByLabelText("Lab")).toHaveValue("Synthetic lab");
      fireEvent.change(caseType, { target: { value: "Synthetic restoration" } });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        sync: expect.objectContaining({ baseSyncVersion: 3 })
      }), null);
    });

    it("keeps a pending draft on lock and clears it after explicit sign-out", async () => {
      vi.useFakeTimers();
      const createCase = vi.fn().mockRejectedValue(new ApiError(401, { error: "authentication_required" }));
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
      await flushReact();
      fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic Provider" } });
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
      fireEvent.change(screen.getByLabelText("Case type"), { target: { value: "Crown" } });
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await flushReact();
      expect(screen.getByText("Your session is no longer authorized. Sign in again.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
      expect(await openCaseDraftStore(scope).load(newCase)).toMatchObject({ record: { patientIdentifier: "FICTION, F1234" } });

      fireEvent.click(screen.getByRole("button", { name: /discard draft and sign out/i }));
      await flushReact();
      expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Your saved case drafts will be removed."));
      expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
      // Clearing the marker here proves that the draft was physically deleted.
      localStorage.clear();
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
    });

    it("warns about saved drafts even when the active form is clean", async () => {
      await openCaseDraftStore(scope).save(newCase, exampleDraft);
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      vi.mocked(window.confirm).mockReturnValueOnce(false);
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      await waitFor(() => expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Your saved case drafts will be removed.")));
      expect(await openCaseDraftStore(scope).load(newCase)).toMatchObject(exampleDraft);
    });

    it("expires the latest committed write at twelve hours", async () => {
      vi.useFakeTimers();
      const desk = openCaseDraftStore(scope);
      const otherTab = openCaseDraftStore(scope);
      const changed = { ...exampleDraft, record: { ...exampleDraft.record, caseType: "Fictional bridge" } };
      await desk.save(newCase, exampleDraft);
      await otherTab.save(newCase, changed);
      await vi.advanceTimersByTimeAsync(CASE_DRAFT_LIFETIME_MS - 1);
      expect(await desk.load(newCase)).toMatchObject(changed);
      await vi.advanceTimersByTimeAsync(1);
      expect(await desk.load(newCase)).toBeNull();
    });

    it("sweeps expired-only databases at signed-out startup and sign-in while preserving another user's draft", async () => {
      const db = makeFakeIndexedDB();
      vi.stubGlobal("indexedDB", db);
      const startupScope = "synthetic-expired-at-startup";
      const signInScope = "synthetic-expired-at-sign-in";
      const recoverableScope = "synthetic-recoverable";
      expect(await saveExpired(startupScope)).toBe(true);
      expect(await saveExpired(recoverableScope, caseDraftKey(syntheticCase.record.id))).toBe(true);
      expect(await openCaseDraftStore(recoverableScope).save(newCase, exampleDraft)).toBe(true);
      const unrelated = indexedDB.open("synthetic-unrelated");
      await new Promise<void>((resolve) => { unrelated.onsuccess = () => { unrelated.result.close(); resolve(); }; });

      render(<App apiClient={makeApi()} initialSession={null} />);
      await waitFor(() => expect(db.recordCount(databaseName(startupScope))).toBeUndefined());
      expect(await saveExpired(signInScope)).toBe(true);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await screen.findByText("CDL Dashboard");
      await waitFor(() => expect(db.recordCount(databaseName(signInScope))).toBeUndefined());
      expect(await indexedDB.databases()).toContainEqual({ name: "synthetic-unrelated", version: 1 });
      expect(db.recordCount(databaseName(recoverableScope))).toBe(1);
      expect(await openCaseDraftStore(recoverableScope).load(newCase)).toMatchObject(exampleDraft);
    });

    it.each([true, false])("sweeps the known scope without database enumeration (Web Locks: %s)", async (withLocks) => {
      const db = makeFakeIndexedDB();
      const otherScope = "synthetic-not-enumerable";
      vi.stubGlobal("indexedDB", { open: db.open, deleteDatabase: db.deleteDatabase });
      if (!withLocks) vi.stubGlobal("navigator", { ...navigator, locks: undefined });
      expect(await saveExpired(scope)).toBe(true);
      expect(await saveExpired(otherScope)).toBe(true);

      await expect(sweepExpiredCaseDrafts()).resolves.toBeUndefined();
      expect(db.recordCount(databaseName(scope))).toBe(1);
      await expect(sweepExpiredCaseDrafts(scope)).resolves.toBeUndefined();
      expect(db.recordCount(databaseName(scope))).toBe(withLocks ? undefined : 0);
      expect(db.recordCount(databaseName(otherScope))).toBe(1);
    });

    it("preserves recoverable version 1 drafts and fences old writers before deleting an empty database", async () => {
      const db = makeFakeIndexedDB();
      const expiredScope = "synthetic-legacy-expired";
      const currentScope = "synthetic-legacy-current";
      const racingScope = "synthetic-legacy-racing";
      const unexpired = Date.now() + CASE_DRAFT_LIFETIME_MS;
      const saveLegacyDraft = (owner: string, expiresAt: number) => new Promise<void>((resolve) => {
        const open = db.open(databaseName(owner), 1);
        open.onsuccess = () => {
          const tx = open.result.transaction("drafts", "readwrite");
          tx.objectStore("drafts").put({ ...exampleDraft, key: newCase, expiresAt, generation: 0 });
          tx.oncomplete = () => { open.result.close(); resolve(); };
        };
      });
      await saveLegacyDraft(expiredScope, Date.now());
      await saveLegacyDraft(currentScope, unexpired);
      await saveLegacyDraft(racingScope, Date.now());

      let legacyOpen: Promise<string | undefined> | undefined;
      vi.stubGlobal("indexedDB", {
        ...db,
        open(name: string, version?: number) {
          if (name === databaseName(racingScope) && version === 2) {
            // A v1 tab commits after the expiry scan and before the exclusive upgrade.
            db.commitRecord(name, newCase, { ...exampleDraft, key: newCase, expiresAt: unexpired, generation: 0 });
          }
          return db.open(name, version);
        },
        deleteDatabase(name: string) {
          const open = db.open(name, 1);
          legacyOpen = new Promise((resolve) => {
            open.onerror = () => resolve(open.error?.name);
            open.onsuccess = () => { open.result.close(); resolve(undefined); };
          });
          return db.deleteDatabase(name);
        }
      });

      await sweepExpiredCaseDrafts();
      expect(await legacyOpen).toBe("VersionError");
      expect(await db.databases()).toEqual([
        { name: databaseName(currentScope), version: 1 },
        { name: databaseName(racingScope), version: 1 }
      ]);
      expect(await openCaseDraftStore(currentScope).load(newCase)).toMatchObject(exampleDraft);
      expect(await openCaseDraftStore(racingScope).load(newCase)).toMatchObject(exampleDraft);
    });

    it.each([true, false])("acknowledges a draft write after the transaction settles (commits: %s)", async (commits) => {
      const indexedDB = makeFakeIndexedDB("manual");
      vi.stubGlobal("indexedDB", indexedDB);
      let settled = false;
      const save = openCaseDraftStore(scope).save(newCase, exampleDraft).then((saved) => {
        settled = true;
        return saved;
      });
      await flushReact();
      const [transaction] = indexedDB.transactions;
      expect(transaction.requestSucceeded).toBe(true);
      expect(settled).toBe(false);
      if (commits) transaction.complete();
      else transaction.abort();
      await expect(save).resolves.toBe(commits);
    });

    it("keeps the in-memory form usable when IndexedDB throws", async () => {
      vi.stubGlobal("indexedDB", { open() { throw new DOMException("Synthetic unavailable storage", "SecurityError"); } });
      vi.useFakeTimers();
      window.history.replaceState({}, "", "/cases/new");
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      await flushReact();
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "FICTION, F1234" } });
      await act(() => vi.advanceTimersByTimeAsync(350));
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("FICTION, F1234");
      expect(await openCaseDraftStore(scope).load(newCase)).toBeNull();
    });
  });

  describe("reload with stored credentials", () => {
    const sessionKey = "clinic-case-manager-web-token-session";

    function reload(api: ApiClient) {
      localStorage.setItem(sessionKey, JSON.stringify({ ...operatorSession, signedInAt: Date.now() }));
      window.history.replaceState({}, "", "/");
      return render(<App apiClient={api} />);
    }

    it.each([true, false])("preserves offline lab entry after reload with feature-off marker=%s", async (featureOff) => {
      if (featureOff) {
        const listClinicSettings = vi.fn().mockRejectedValue(new ApiError(404, null));
        const first = render(<App apiClient={makeApi({ listClinicSettings })} initialSession={operatorSession} />);
        fireEvent.click(await screen.findByRole("button", { name: "New Case" }));
        expect(await screen.findByRole("textbox", { name: "Lab" })).toHaveValue("CDL");
        first.unmount();
      }
      reload(makeApi({ me: vi.fn().mockRejectedValue(new ApiError(503, null)) }));
      await openOfflineCapture();
      if (featureOff) {
        const lab = screen.getByRole("textbox", { name: "Lab" });
        fireEvent.change(lab, { target: { value: "Fictional Offline Lab" } });
        expect(lab).toHaveValue("Fictional Offline Lab");
      } else {
        const lab = screen.getByRole("combobox", { name: "Lab" });
        expect(lab).toBeEnabled();
        expect(within(lab).getAllByRole("option").map((option) => option.textContent)).toEqual(["CDL"]);
      }
    });

    it("keeps a stored OIDC session and sends its queue once after reconnect verifies the same account", async () => {
      const { openOutbox } = await import("../offline/caseOutbox");
      const outbox = openOutbox(outboxScopeKey(webConfig.apiBaseUrl, "oidc", operatorSession.userId));
      await outbox.enqueue(syntheticCase);
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const oidcKey = "clinic-case-manager-web-oidc-session";
      sessionStorage.setItem(oidcKey, JSON.stringify({
        ...operatorSession, authMode: "oidc", accessToken: "synthetic-token", signedInAt: Date.now()
      }));
      const signOut = vi.fn().mockResolvedValue(undefined);
      const oidcHandlers = { signIn: vi.fn(), completeSignIn: vi.fn(), signOut };
      const me = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({
        id: operatorSession.userId, role: "operator", authMode: "oidc"
      });
      const api = makeApi({ me });
      window.history.replaceState({}, "", `/cases/${syntheticCase.record.id}/edit`);
      render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);

      expect(await screen.findByText("Offline, not yet verified")).toBeInTheDocument();
      expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
      expect(sessionStorage.getItem(oidcKey)).toContain("synthetic-token");
      expect(signOut).not.toHaveBeenCalled();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(api.getCase).not.toHaveBeenCalled();
      expect(api.createCase).not.toHaveBeenCalled();
      expect(screen.queryByText(syntheticCase.record.patientIdentifier)).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();

      vi.stubGlobal("navigator", { ...navigator, onLine: true });
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(await screen.findByText("1 queued case sent")).toBeInTheDocument();
      expect(api.createCase).toHaveBeenCalledTimes(1);
      expect(me).toHaveBeenCalledTimes(2);
      expect(await outbox.count()).toBe(0);
    });

    it("retries a 503 periodically without clearing the session or loading the desk early", async () => {
      vi.useFakeTimers();
      const me = vi.fn().mockRejectedValueOnce(new ApiError(503, null)).mockResolvedValue({
        id: operatorSession.userId, role: "operator", authMode: "dev"
      });
      const api = makeApi({ me });
      reload(api);
      await flushReact();
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
      expect(localStorage.getItem(sessionKey)).not.toBeNull();
      expect(api.listCases).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(me).toHaveBeenCalledTimes(2);
      expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
    });

    it("counts v2 and distinct movable legacy cases, and reports legacy review without moving anything", async () => {
      const { openOutbox } = await import("../offline/caseOutbox");
      const outbox = openOutbox("synthetic-offline-combined");
      await outbox.enqueue(syntheticCase);
      const unique = separateCase("00000000-0000-4000-8000-00000000a502");
      const legacy = await mockLegacyQueue([
        { id: 1, envelope: syntheticCase },
        { id: 2, envelope: unique },
        { id: 3, envelope: unique },
        { id: 4, envelope: { ...unique, sync: { ...unique.sync, updatedByUserId: secondOperatorId } } }
      ]);
      reload(makeApi({ me: vi.fn().mockRejectedValue(new ApiError(503, null)) }));
      expect(await screen.findByText("2 queued offline")).toBeInTheDocument();
      expect(screen.getByText("1 case from an earlier version needs review")).toBeInTheDocument();
      expect(legacy.remove).not.toHaveBeenCalled();
      expect(await outbox.count()).toBe(1);
    });

    it("aborts the underlying /v1/me fetch at the verification deadline", async () => {
      vi.useFakeTimers();
      const aborted = vi.fn();
      const fetchMe = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted();
          reject(init.signal?.reason);
        });
      }));
      vi.stubGlobal("fetch", fetchMe);
      const { me } = createApiClient({
        baseUrl: webConfig.apiBaseUrl, getSession: () => operatorSession, devAuthEnabled: true, authMode: "token"
      });
      reload(makeApi({ me }));
      await flushReact();
      expect(fetchMe).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/me$/), expect.objectContaining({
        signal: expect.any(AbortSignal)
      }));
      expect(aborted).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(aborted).toHaveBeenCalledOnce();
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
    });

    it("times out a hung verification, can retry, and ignores the late response after sign-out", async () => {
      vi.useFakeTimers();
      let completeHungRequest!: (actor: AuthenticatedActor) => void;
      let signal: AbortSignal | undefined;
      const me = vi.fn<ApiClient["me"]>()
        .mockImplementationOnce((init) => {
          signal = init?.signal;
          return new Promise<AuthenticatedActor>((resolve) => { completeHungRequest = resolve; });
        })
        .mockRejectedValue(new ApiError(503, null));
      const api = makeApi({ me });
      reload(api);
      expect(screen.getByText("Verifying staff session...")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
      await flushReact();
      expect(signal?.aborted).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(signal?.aborted).toBe(true);
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Retry verification" }));
      await flushReact();
      expect(me).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      await act(async () => completeHungRequest({ id: operatorSession.userId, role: "operator", authMode: "dev" }));
      expect(localStorage.getItem(sessionKey)).toBeNull();
      expect(api.listCases).not.toHaveBeenCalled();
    });

    it.each(["viewer", "caseproof_tester"] as const)("keeps the queue and blocks open capture when verification returns %s", async (role) => {
      const { openOutbox } = await import("../offline/caseOutbox");
      const outbox = openOutbox("synthetic-role-change");
      await outbox.enqueue(syntheticCase);
      const api = makeApi({
        me: vi.fn().mockRejectedValueOnce(new ApiError(503, null)).mockResolvedValue({
          id: operatorSession.userId, role, authMode: "dev"
        })
      });
      reload(api);
      const user = await openOfflineCapture();
      await user.type(screen.getByLabelText("Provider"), "Synthetic Demoted Provider");
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(await screen.findByText("Your draft is held in this tab. Your current role cannot send this case.")).toBeInTheDocument();
      expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
      expect(screen.queryByDisplayValue("Synthetic Demoted Provider")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Discard draft and sign out" })).toBeInTheDocument();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(api.createCase).not.toHaveBeenCalled();
      expect(await outbox.count()).toBe(1);
      await user.click(screen.getByRole("button", {
        name: role === "viewer" ? "Discard draft and open clinic desk" : "Discard draft and open CaseProof"
      }));
      await waitFor(() => expect(JSON.parse(localStorage.getItem(sessionKey)!).role).toBe(role));
      expect(screen.queryByText(/Your draft is held/)).not.toBeInTheDocument();
    });

    it("keeps a draft in memory at expiry and resumes it for the same OIDC account during an outage", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-01T10:00:00.000Z"));
      const expiresAt = Date.now() / 1000 + 5;
      const identity = { issuer: "https://synthetic.example.invalid", subject: "synthetic-idp-account" };
      const oidcKey = "clinic-case-manager-web-oidc-session";
      sessionStorage.setItem(oidcKey, JSON.stringify({
        ...operatorSession, authMode: "oidc", email: "operator@example.invalid", accessToken: "synthetic-old-token",
        oidcIdentity: identity, expiresAt, signedInAt: Date.now()
      } satisfies Session & { signedInAt: number }));
      window.history.replaceState({}, "", "/");
      const reauthenticate = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({
        userId: identity.subject, identity, accessToken: "synthetic-new-token", expiresAt: expiresAt + 600
      });
      const oidcHandlers = { signIn: vi.fn(), completeSignIn: vi.fn(), signOut: vi.fn(), reauthenticate };
      let failPendingVerification!: (error: Error) => void;
      const me = vi.fn<ApiClient["me"]>().mockRejectedValueOnce(new ApiError(503, null))
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { failPendingVerification = reject; }));
      const api = makeApi({ me });
      render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      fireEvent.click(screen.getByRole("button", { name: "I am operator@example.invalid" }));
      fireEvent.click(screen.getByRole("button", { name: "New Case" }));
      fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "Synthetic Preserved Provider" } });
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "DRAFT, D0001" } });
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(screen.getByText(/Your draft is held in this tab/)).toBeInTheDocument();
      expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
      expect(sessionStorage.getItem(oidcKey)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
      await flushReact();
      expect(screen.getByText("Sign in with the same clinic account to resume offline capture.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Provider")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
      await flushReact();
      expect(screen.getByText("Checking access")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Discard draft and sign out" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Sign out$/ })).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("DRAFT, D0001")).not.toBeInTheDocument();
      const confirm = vi.fn().mockReturnValue(false);
      vi.stubGlobal("confirm", confirm);
      fireEvent.click(screen.getByRole("button", { name: "Discard draft and sign out" }));
      await flushReact();
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Your unsaved case changes will be discarded."));
      expect(screen.getByText("Checking access")).toBeInTheDocument();
      await act(async () => failPendingVerification(new ApiError(503, null)));
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Resume draft" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "I am operator@example.invalid" }));
      fireEvent.click(screen.getByRole("button", { name: "Resume draft" }));
      expect(screen.getByLabelText("Provider")).toHaveValue("Synthetic Preserved Provider");
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("DRAFT, D0001");
      fireEvent.change(screen.getByLabelText("Case type"), { target: { value: "Crown" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await flushReact();
      expect(screen.getByText("1 queued offline")).toBeInTheDocument();
      expect(api.createCase).not.toHaveBeenCalled();
      expect(api.listCases).not.toHaveBeenCalled();
      const { openOutbox } = await import("../offline/caseOutbox");
      const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
      expect(await outbox.listQueued()).toMatchObject([{ envelope: { sync: { updatedByUserId: operatorSession.userId } } }]);
    });

    it("recovers offline access after expiry without a draft or stored OIDC identity", async () => {
      vi.useFakeTimers();
      window.history.replaceState({}, "", "/");
      const expiresAt = Math.floor(Date.now() / 1000) + 5;
      sessionStorage.setItem("clinic-case-manager-web-oidc-session", JSON.stringify({
        ...operatorSession, authMode: "oidc", accessToken: "synthetic-legacy-token", expiresAt, signedInAt: Date.now()
      } satisfies Session & { signedInAt: number }));
      const reauthenticate = vi.fn().mockResolvedValue({
        userId: "synthetic-idp-subject",
        accessToken: "synthetic-recovered-token",
        expiresAt: expiresAt + 600,
        identity: { issuer: "https://synthetic.example.invalid", subject: "synthetic-idp-subject" },
        matchesPreviousIdentity: true
      });
      const oidcHandlers = { signIn: vi.fn(), completeSignIn: vi.fn(), signOut: vi.fn(), reauthenticate };
      const me = vi.fn().mockRejectedValue(new ApiError(503, { error: "identity_provider_unavailable" }));
      const api = makeApi({ me });
      render(<App apiClient={api} authOptions={{ authMode: "oidc", oidcHandlers }} />);
      await flushReact();
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      expect(screen.getByText("Session locked")).toBeInTheDocument();
      expect(me).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
      await flushReact();
      expect(screen.getByText("Offline, not yet verified")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: `I am ${operatorSession.userId}` }));
      expect(screen.getByRole("button", { name: "New Case" })).toBeInTheDocument();
      expect(api.listCases).not.toHaveBeenCalled();
      expect(api.createCase).not.toHaveBeenCalled();
    });

    it("keeps a new-case form open when verification finishes during entry", async () => {
      const me = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({
        id: operatorSession.userId, role: "operator", authMode: "dev"
      });
      const api = makeApi({ me });
      reload(api);
      expect(await screen.findByText(`New cases will be queued under ${operatorSession.userId}.`)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "New Case" })).not.toBeInTheDocument();
      const user = await openOfflineCapture();
      await user.type(screen.getByLabelText("Provider"), "Synthetic Provider");
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(await screen.findByText("Finish offline capture")).toBeInTheDocument();
      expect(screen.getByLabelText("Provider")).toHaveValue("Synthetic Provider");
      expect(api.listCases).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    });

    it.each(["same account", "different account", "forbidden"])(
      "queues a new case locally before verification and handles %s on reconnect",
      async (outcome) => {
        const me = vi.fn()
          .mockRejectedValueOnce(new TypeError("Failed to fetch"))
          .mockImplementation(() => outcome === "forbidden"
            ? Promise.reject(new ApiError(403, null))
            : Promise.resolve({
              id: outcome === "same account" ? operatorSession.userId : secondOperatorId,
              role: "operator",
              authMode: "dev"
            }));
        const api = makeApi({ me });
        reload(api);
        const user = await openOfflineCapture();
        await user.type(screen.getByLabelText("Provider"), "Synthetic New Provider");
        await user.type(screen.getByLabelText("Patient identifier"), "QUEUED, Q0002");
        await user.type(screen.getByLabelText("Case type"), "Crown");
        await user.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
        expect(api.createCase).not.toHaveBeenCalled();
        expect(api.listCases).not.toHaveBeenCalled();

        await act(async () => { window.dispatchEvent(new Event("online")); });
        const { openOutbox } = await import("../offline/caseOutbox");
        const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
        const outbox = openOutbox(scope);
        if (outcome === "same account") {
          expect(await screen.findByText("1 queued case sent")).toBeInTheDocument();
          expect(api.createCase).toHaveBeenCalledOnce();
          expect(vi.mocked(api.createCase).mock.calls[0][0].sync.updatedByUserId).toBe(operatorSession.userId);
          expect(await outbox.count()).toBe(0);
        } else {
          expect(await screen.findByText("Access could not be verified by the backend.")).toBeInTheDocument();
          expect(localStorage.getItem(sessionKey)).toBeNull();
          expect(api.listCases).not.toHaveBeenCalled();
          expect(api.createCase).not.toHaveBeenCalled();
          expect(await outbox.count()).toBe(1);
          expect(screen.queryByDisplayValue("QUEUED, Q0002")).not.toBeInTheDocument();
        }
      }
    );
  });

  it.each(["same", "different"] as const)("isolates the retained edit and queue when the %s account signs in after a 401", async (account) => {
    vi.useFakeTimers();
    const { firstOutbox, restore } = await routeSecondOperatorOutbox();
    const id = account === "same" ? operatorSession.userId : secondOperatorId;
    const updateCase = vi.fn<ApiClient["updateCase"]>()
      .mockRejectedValueOnce(new ApiError(401, { error: "authentication_required" }))
      .mockImplementation(async (_id, envelope) => envelope);
    const api = makeApi({
      updateCase,
      me: vi.fn().mockResolvedValue({ id, role: "operator", authMode: "dev" })
    });
    window.history.replaceState({}, "", `/cases/${syntheticCase.record.id}/edit`);
    try {
      render(<App apiClient={api} initialSession={operatorSession} />);
      await flushReact();
      await firstOutbox.enqueue(separateCase("00000000-0000-4000-8000-00000000f503"));
      fireEvent.change(screen.getByLabelText("Patient identifier"), { target: { value: "LOCKED, L0001" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await flushReact();

      expect(screen.getByText("Your session is no longer authorized. Sign in again.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("LOCKED, L0001")).not.toBeInTheDocument();
      expect(document.body.textContent).not.toContain(syntheticCase.record.patientIdentifier);
      expect(api.createCase).not.toHaveBeenCalled();
      expect(await firstOutbox.count()).toBe(1);
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(api.me).not.toHaveBeenCalled();
      expect(api.createCase).not.toHaveBeenCalled();

      vi.mocked(api.getCase).mockResolvedValue({
        ...syntheticCase,
        sync: { ...syntheticCase.sync, syncVersion: syntheticCase.sync.syncVersion + 1 }
      });
      fireEvent.change(screen.getByLabelText("User"), { target: { value: id } });
      fireEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await flushReact();
      if (account === "same") {
        expect(api.me).toHaveBeenCalledOnce();
        expect(screen.queryByLabelText("Patient identifier")).not.toBeInTheDocument();
        expect(api.createCase).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Resume your unsaved edit" }));
        await flushReact();
        expect(screen.getByLabelText("Patient identifier")).toHaveValue("LOCKED, L0001");
        expect(api.createCase).toHaveBeenCalledOnce();
        expect(await firstOutbox.count()).toBe(0);
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await flushReact();
        expect(updateCase).toHaveBeenLastCalledWith(syntheticCase.record.id, expect.objectContaining({
          record: expect.objectContaining({ patientIdentifier: "LOCKED, L0001" }),
          sync: expect.objectContaining({ baseSyncVersion: syntheticCase.sync.syncVersion })
        }));
      } else {
        expect(screen.getByText("CDL Dashboard")).toBeInTheDocument();
        expect(window.location.pathname).toBe("/");
        expect(screen.queryByText(/queued offline/)).not.toBeInTheDocument();
        expect(screen.queryByDisplayValue("LOCKED, L0001")).not.toBeInTheDocument();
        expect(api.createCase).not.toHaveBeenCalled();
        expect(await firstOutbox.count()).toBe(1);
      }
    } finally {
      restore();
    }
  });

  it("counts a matching legacy row, shows the mismatched row and picks up a late write on reconnect", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const mismatched = { ...syntheticCase, sync: { ...syntheticCase.sync, updatedByUserId: secondOperatorId } };
    const items = [
      { id: 1, envelope: mismatched },
      { id: 2, envelope: syntheticCase }
    ];
    const legacy = await mockLegacyQueue(items);
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByText("1 case from an earlier version needs review")).toBeInTheDocument();
    expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
    expect(api.createCase).not.toHaveBeenCalled();
    expect(legacy.remove).toHaveBeenCalledExactlyOnceWith(2);

    const late = { id: 3, envelope: separateCase("00000000-0000-4000-8000-00000000f502"), queuedAt: "2026-06-01T10:00:00.000Z" };
    const readLegacy = legacy.listQueued.getMockImplementation()!;
    legacy.listQueued.mockImplementation(async () => {
      const queued = await readLegacy();
      return legacy.remove.mock.calls.some(([id]) => id === late.id) ? queued : [...queued, late];
    });
    vi.stubGlobal("navigator", { ...navigator, onLine: true });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(await screen.findByText("2 queued cases sent")).toBeInTheDocument();
    expect(api.createCase).toHaveBeenCalledTimes(2);
    expect(legacy.remove.mock.calls).toEqual([[2], [3]]);
    expect(screen.getByText("1 case from an earlier version needs review")).toBeInTheDocument();
  });

  it.each(["inspect", "move"] as const)("replays v2 when legacy %s fails", async (failure) => {
    vi.stubGlobal("navigator", { ...navigator, onLine: true });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-legacy-storage-failure");
    await outbox.enqueue(syntheticCase);
    const legacy = await mockLegacyQueue([{ id: 1, envelope: separateCase("00000000-0000-4000-8000-00000000a503") }]);
    if (failure === "inspect") legacy.listQueued.mockRejectedValue(new Error("Synthetic legacy open failure"));
    else vi.mocked(outbox.enqueue).mockRejectedValueOnce(new Error("Synthetic move failure"));
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    expect(await screen.findByText(/Cases from an earlier version could not be checked or moved/)).toBeInTheDocument();
    expect(await screen.findByText("1 queued case sent")).toBeInTheDocument();
    expect(api.createCase).toHaveBeenCalledOnce();
    expect(await outbox.count()).toBe(0);
  });

  it("does not double count a pending legacy copy on the desk after a failed delete", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-desk-dedup");
    await outbox.enqueue(syntheticCase);
    const legacy = await mockLegacyQueue([{ id: 1, envelope: syntheticCase }]);
    legacy.remove.mockRejectedValue(new Error("Synthetic legacy delete failure"));
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
    expect(await screen.findByText(/Cases from an earlier version could not be checked or moved/)).toBeInTheDocument();
    expect(outbox.enqueue).toHaveBeenCalledOnce();
  });

  it("holds the scope lock across legacy drain and replay while another tab waits", async () => {
    const request = mockWebLocks();
    vi.stubGlobal("navigator", { ...navigator, onLine: true, locks: { request } });
    const legacy = await mockLegacyQueue([{ id: 1, envelope: syntheticCase }]);
    const { openLegacyOutbox, openOutbox } = await import("../offline/caseOutbox");
    vi.mocked(openLegacyOutbox).mockReturnValueOnce(legacy);
    const outbox = openOutbox("synthetic-two-tabs");
    let finishCreate!: (item: CDLCaseSyncEnvelope) => void;
    const firstApi = makeApi({
      createCase: vi.fn(() => new Promise<CDLCaseSyncEnvelope>((resolve) => { finishCreate = resolve; }))
    });
    const secondApi = makeApi();
    const first = render(<App apiClient={firstApi} initialSession={operatorSession} />);
    const second = render(<App apiClient={secondApi} initialSession={operatorSession} />);
    await waitFor(() => expect(firstApi.createCase).toHaveBeenCalledOnce());
    const scopeKey = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    expect(request.mock.calls.map(([key]) => key)).toEqual(Array(2).fill(`ccm-case-outbox-${scopeKey}`));
    expect(legacy.remove).toHaveBeenCalledOnce();
    expect(outbox.enqueue).toHaveBeenCalledOnce();
    expect(secondApi.createCase).not.toHaveBeenCalled();
    await act(async () => {
      finishCreate(syntheticCase);
      await request.mock.results[1].value;
    });
    expect(await within(first.container).findByText("1 queued case sent")).toBeInTheDocument();
    expect(within(second.container).queryByText("1 queued case sent")).not.toBeInTheDocument();
    expect(secondApi.createCase).not.toHaveBeenCalled();
    expect(await outbox.count()).toBe(0);
  });

  it("releases the held lock when the sending tab closes and lets the waiting tab replay", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-close-replay");
    await outbox.enqueue(syntheticCase);
    let firstSignal: AbortSignal | null | undefined;
    const firstApi = makeApi({
      createCase: vi.fn<ApiClient["createCase"]>((_payload, init) => new Promise((_resolve, reject) => {
        firstSignal = init?.signal;
        firstSignal?.addEventListener("abort", () => reject(firstSignal?.reason), { once: true });
      }))
    });
    const secondApi = makeApi();
    const first = render(<App apiClient={firstApi} initialSession={operatorSession} />);
    const second = render(<App apiClient={secondApi} initialSession={operatorSession} />);
    await waitFor(() => expect(firstApi.createCase).toHaveBeenCalledOnce());
    expect(secondApi.createCase).not.toHaveBeenCalled();
    first.unmount();
    expect(firstSignal?.aborted).toBe(true);
    expect(await within(second.container).findByText("1 queued case sent")).toBeInTheDocument();
    expect(secondApi.createCase).toHaveBeenCalledOnce();
    expect(secondApi.createCase).toHaveBeenCalledWith(syntheticCase, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(await outbox.count()).toBe(0);
  });

  it("does not replay a waiting scope after the operator signs in as someone else", async () => {
    const request = mockWebLocks();
    vi.stubGlobal("navigator", { ...navigator, locks: { request } });
    const scopeKey = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    let release!: () => void;
    void request("ccm-case-outbox-" + scopeKey, () => new Promise((resolve) => { release = resolve; }));
    const { firstOutbox, restore } = await routeSecondOperatorOutbox();
    await firstOutbox.enqueue(syntheticCase);
    const api = makeApi({
      me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" })
    });
    try {
      render(<App apiClient={api} initialSession={operatorSession} />);
      await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
      await signOutAndSignInAsSecondOperator();
      await act(async () => {
        release();
        await request.mock.results[1].value;
      });
      expect(api.createCase).not.toHaveBeenCalled();
      expect(await firstOutbox.count()).toBe(1);
      expect(screen.queryByText("1 queued offline")).not.toBeInTheDocument();
    } finally {
      release?.();
      restore();
    }
  });

  it("broadcasts queued and needs-review badge changes to a peer, scoped to the same account", async () => {
    mockBroadcastChannels();
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const legacyItems: Array<{ id: number; envelope: CDLCaseSyncEnvelope }> = [];
    const legacy = await mockLegacyQueue(legacyItems);
    const { openLegacyOutbox } = await import("../offline/caseOutbox");
    vi.mocked(openLegacyOutbox).mockReturnValueOnce(legacy);
    const { restore } = await routeSecondOperatorOutbox();
    const firstApi = makeApi({ createCase: vi.fn<ApiClient["createCase"]>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementation(async (payload) => payload) });
    try {
      const first = within(render(<App apiClient={firstApi} initialSession={operatorSession} />).container);
      const peerApi = makeApi();
      const peer = within(render(<App apiClient={peerApi} initialSession={{ ...operatorSession, role: "viewer" }} />).container);
      const other = within(render(<App apiClient={makeApi()} initialSession={{ ...operatorSession, userId: secondOperatorId, role: "viewer" }} />).container);
      await peer.findByText("CDL Dashboard");
      expect(peer.queryByText(/queued offline|earlier version needs review/)).not.toBeInTheDocument();
      legacyItems.push({
        id: 1,
        envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, updatedByUserId: secondOperatorId } }
      });
      const user = userEvent.setup();
      await user.click(first.getByRole("button", { name: /New Case/i }));
      await user.type(first.getByLabelText("Provider"), "Synthetic Provider Offline");
      await user.type(first.getByLabelText("Patient identifier"), "OFFLINE, O0001");
      await user.type(first.getByLabelText("Case type"), "Crown");
      await user.click(first.getByRole("button", { name: "Save" }));
      expect(await peer.findByText("1 queued offline")).toBeInTheDocument();
      expect(await peer.findByText("1 case from an earlier version needs review")).toBeInTheDocument();
      expect(other.queryByText(/queued offline|earlier version needs review/)).not.toBeInTheDocument();

      vi.stubGlobal("navigator", { ...navigator, onLine: true });
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(await first.findByText("1 queued case sent")).toBeInTheDocument();
      await waitFor(() => expect(peer.queryByText(/queued offline/)).not.toBeInTheDocument());
      expect(peer.getByText("1 case from an earlier version needs review")).toBeInTheDocument();
      expect(peerApi.createCase).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("polls badges without BroadcastChannel and leaves cases queued without Web Locks", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("BroadcastChannel", undefined);
    vi.stubGlobal("navigator", { ...navigator, locks: undefined });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-polling");
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await flushReact();
    expect(screen.queryByText(/queued offline/)).not.toBeInTheDocument();
    await outbox.enqueue(syntheticCase);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    expect(screen.getByText("1 queued offline")).toBeInTheDocument();
    expect(screen.getByText(/Queued cases need a browser that supports coordinating offline replay/)).toBeInTheDocument();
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

  describe("durable case outbox", () => {
    const id = syntheticCase.record.id;
    const editPath = `/cases/${id}/edit`;
    const detailPath = `/cases/${id}`;
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "dev", operatorSession.userId);
    const localEdit = "Fictional local bridge";
    let storage: IDBFactory;
    let outbox: import("../offline/caseOutbox").CaseOutbox;
    let restoreMock: (() => void) | undefined;

    beforeEach(async () => {
      storage = window.indexedDB;
      Object.defineProperty(window, "indexedDB", { configurable: true, value: makeFakeIndexedDB() });
      const mocked = await import("../offline/caseOutbox");
      const actual = await vi.importActual<typeof mocked>("../offline/caseOutbox");
      const prior = vi.mocked(mocked.openOutbox).getMockImplementation();
      restoreMock = () => { if (prior) vi.mocked(mocked.openOutbox).mockImplementation(prior); };
      vi.mocked(mocked.openOutbox).mockImplementation(actual.openOutbox);
      outbox = actual.openOutbox(scope);
    });

    afterEach(() => {
      restoreMock?.();
      Object.defineProperty(window, "indexedDB", { configurable: true, value: storage });
    });

    async function saveEditedCase() {
      const caseType = await screen.findByLabelText("Case type");
      fireEvent.change(caseType, { target: { value: localEdit } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved on this computer, will sync when online");
    }

    it("shows that an offline queued edit cannot replay without Web Locks", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false, locks: undefined });
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      const field = await screen.findByLabelText("Case type");
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
      fireEvent.change(field, { target: { value: localEdit } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Saved in this browser. Sending requires Web Locks in this browser profile.")).toBeVisible();
      expect(await outbox.count()).toBe(1);
    });

    it("continues replay after a rejected create and keeps it counted after reload until discarded", async () => {
      const queued = separateCase("00000000-0000-4000-8000-00000000a506");
      await outbox.enqueue(queued);
      await outbox.enqueue(separateCase("00000000-0000-4000-8000-00000000a507"));
      const createCase = vi.fn().mockRejectedValueOnce(new ApiError(422, null)).mockResolvedValue(syntheticCase);
      const api = makeApi({ createCase });
      const first = render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText(/1 queued case sent; Server did not accept 1 queued new case/);
      expect(await screen.findByRole("region", { name: "Rejected new case" })).toHaveTextContent(queued.record.patientIdentifier);
      expect(await outbox.listQueued()).toMatchObject([{ status: "rejected", envelope: queued }]);
      first.unmount();

      render(<App apiClient={api} initialSession={operatorSession} />);
      const notice = await screen.findByRole("region", { name: "Rejected new case" });
      expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
      expect(within(notice).queryByRole("button", { name: "Reload latest" })).toBeNull();
      await userEvent.click(within(notice).getByRole("button", { name: "Discard" }));
      await waitFor(() => expect(notice).not.toBeInTheDocument());
      expect(await outbox.count()).toBe(0);
      expect(createCase).toHaveBeenCalledTimes(2);
    });

    it.each([401, 408, 429])("keeps a %s create pending and sends it when replay resumes", async (status) => {
      await outbox.enqueue(syntheticCase);
      const pending = await outbox.listQueued();
      const createCase = vi.fn().mockRejectedValueOnce(new ApiError(status, null)).mockResolvedValue(syntheticCase);
      render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
      await waitFor(() => expect(createCase).toHaveBeenCalledOnce());
      expect(await outbox.listQueued()).toEqual(pending);
      expect(screen.queryByRole("region", { name: "Rejected new case" })).toBeNull();
      if (status === 401) {
        await screen.findByText("Your session is no longer authorized. Sign in again.");
        await userEvent.click(screen.getByRole("button", { name: "Enter dashboard" }));
      } else {
        await act(async () => { window.dispatchEvent(new Event("online")); });
      }
      await screen.findByText("1 queued case sent");
      expect(await outbox.count()).toBe(0);
    });

    it("clears the draft, restores the saved values after an offline reload, and replays the original base", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const key = caseDraftKey(id);
      const draftStore = openCaseDraftStore(scope);
      await draftStore.save(key, { record: { ...syntheticCase.record, caseType: localEdit }, baseVersion: 1 });
      window.history.replaceState({}, "", editPath);
      const first = render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved on this computer, will sync when online");
      expect(await draftStore.load(key)).toBeNull();
      expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
      expect(await outbox.listUpdates()).toMatchObject([{ baseSyncVersion: 1, envelope: { record: { caseType: localEdit } } }]);
      expect(window.location.pathname).toBe(detailPath);
      first.unmount();

      const getCase = vi.fn().mockRejectedValue(new TypeError("Offline"));
      const updateCase = vi.fn().mockResolvedValue(syntheticCase);
      render(<App apiClient={makeApi({ getCase, updateCase })} initialSession={operatorSession} />);
      expect(await screen.findByText(localEdit)).toBeInTheDocument();
      expect(await screen.findByText("Saved on this computer, will sync when online")).toBeInTheDocument();
      getCase.mockResolvedValue(syntheticCase);
      vi.stubGlobal("navigator", { ...navigator, onLine: true });
      act(() => window.dispatchEvent(new Event("online")));

      await screen.findByText("1 queued case sent");
      expect(updateCase).toHaveBeenCalledExactlyOnceWith(id, expect.objectContaining({
        record: expect.objectContaining({ caseType: localEdit }),
        sync: expect.objectContaining({ baseSyncVersion: 1 })
      }), expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(await outbox.count()).toBe(0);
    });

    it.each([new TypeError("Failed to fetch"), new ApiError(503, { error: "writes_paused" })])(
      "queues a failed edit while the browser reports being online (%s)",
      async (failure) => {
        const updateCase = vi.fn().mockRejectedValue(failure);
        window.history.replaceState({}, "", editPath);
        render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
        await saveEditedCase();
        expect(updateCase).toHaveBeenCalledOnce();
        expect(await outbox.listUpdates()).toMatchObject([{ status: "pending", envelope: { record: { caseType: localEdit } } }]);
        expect(screen.queryByText(/Save failed/)).not.toBeInTheDocument();
      }
    );

    it.each([true, false])("keeps both edits when a peer queues from the same server version (online=%s)", async (online) => {
      vi.stubGlobal("navigator", { ...navigator, onLine: online });
      const draftStore = openCaseDraftStore(scope);
      const key = caseDraftKey(id);
      const updateCase = vi.fn().mockResolvedValue(syntheticCase);
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
      const field = await screen.findByLabelText("Case type");
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
      fireEvent.change(field, { target: { value: localEdit } });
      await waitFor(async () => expect(await draftStore.load(key)).toMatchObject({ record: { caseType: localEdit } }));

      const peerChange = "Fictional peer instructions";
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, product: peerChange }
      }, null);
      const [peer] = await outbox.listUpdates();
      act(() => window.dispatchEvent(new Event("focus")));
      await screen.findByText("Saved on this computer, will sync when online");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText(/another tab saved a queued change to this case/i)).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "Queued edit values" })).getByText(peerChange)).toBeInTheDocument();
      expect(field).toHaveValue(localEdit);
      expect(screen.getByRole("button", { name: "Apply my changes on top of the queued edit" })).toBeEnabled();
      expect(window.location.pathname).toBe(editPath);
      expect(await draftStore.load(key)).toMatchObject({ record: { caseType: localEdit } });
      expect(await outbox.listUpdates()).toEqual([peer]);
      expect(updateCase).not.toHaveBeenCalled();
    });

    it("merges a reverted blank product and an intentionally cleared shade using saved field values", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const original = { ...syntheticCase, record: { ...syntheticCase.record, shade: "Original shade" } };
      const getCase = vi.fn().mockResolvedValue(original);
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi({ getCase })} initialSession={operatorSession} />);
      const product = await screen.findByLabelText(/^Product/);
      const shade = screen.getByLabelText(/^Shade/);
      const save = screen.getByRole("button", { name: "Save" });
      await waitFor(() => expect(save).toBeEnabled());
      expect(product).toHaveValue("");
      expect(shade).toHaveValue("Original shade");
      fireEvent.change(product, { target: { value: "Temporary product" } });
      fireEvent.change(product, { target: { value: "" } });
      fireEvent.change(shade, { target: { value: "" } });

      const peer = { ...original, record: { ...original.record, product: "Peer product", shade: "Peer shade" } };
      await outbox.enqueueUpdate(peer, null);
      fireEvent.click(save);
      fireEvent.click(await screen.findByRole("button", { name: /apply my changes on top/i }));
      fireEvent.click(save);
      await waitFor(() => expect(window.location.pathname).toBe(detailPath));
      expect(await outbox.listUpdates()).toMatchObject([{ envelope: { record: { product: "Peer product", shade: null } } }]);
    });

    it.each([undefined, "older-queued-revision"])("keeps a restored draft with baseline %s separate from the current queue", async (queuedRevision) => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const draftStore = openCaseDraftStore(scope);
      const key = caseDraftKey(id);
      await draftStore.save(key, {
        record: { ...syntheticCase.record, caseType: localEdit },
        baseVersion: 1,
        ...(queuedRevision && { queuedRevision })
      });
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, product: "Fictional peer product" }
      }, null);
      const [peer] = await outbox.listUpdates();
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await screen.findByText(/another tab saved a queued change to this case/i);
      expect(screen.getByText(/draft lacks its original field values/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /apply my changes on top/i })).toBeNull();
      expect(screen.getByLabelText("Case type")).toHaveValue(localEdit);
      expect(await outbox.listUpdates()).toEqual([peer]);
      expect(await draftStore.load(key)).toMatchObject({ record: { caseType: localEdit } });
    });

    it("rebases a restored draft onto the reviewed queue revision and catches a subsequent peer save", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const original = { ...syntheticCase, sync: { ...syntheticCase.sync, syncVersion: 3, baseSyncVersion: 3 } };
      await outbox.enqueueUpdate(original, null);
      const [first] = await outbox.listUpdates();
      const store = openCaseDraftStore(scope);
      const key = caseDraftKey(id);
      window.history.replaceState({}, "", editPath);
      const api = makeApi();
      const firstTab = render(<App apiClient={api} initialSession={operatorSession} />);
      const field = await screen.findByLabelText("Case type");
      await screen.findByText("Base version 3");
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
      fireEvent.change(field, { target: { value: localEdit } });
      await waitFor(async () => expect(await store.load(key)).toMatchObject({
        queuedRevision: first!.revision, originalRecord: original.record, record: { caseType: localEdit }
      }));
      firstTab.unmount();

      const peerRecord = { ...original.record, caseType: "Synthetic peer crown", product: "Synthetic peer product" };
      await outbox.enqueueUpdate({ ...original, record: peerRecord }, first!.revision);
      const [peer] = await outbox.listUpdates();
      render(<App apiClient={api} initialSession={operatorSession} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      const save = screen.getByRole("button", { name: "Save" });
      fireEvent.click(save);
      const apply = await screen.findByRole("button", { name: "Apply my changes on top of the queued edit" });
      fireEvent.click(apply);
      expect(screen.getByLabelText("Case type")).toHaveValue(localEdit);
      expect(screen.getByLabelText(/^Product/)).toHaveValue(peerRecord.product);
      expect(await outbox.listUpdates()).toEqual([peer]);
      await waitFor(async () => expect(await store.load(key)).toMatchObject({
        queuedRevision: peer!.revision, originalRecord: peerRecord
      }));

      const newer = { ...peerRecord, product: "Synthetic newer product", shade: "Synthetic shade" };
      await outbox.enqueueUpdate({ ...original, record: newer }, peer!.revision);
      fireEvent.click(save);
      fireEvent.click(await screen.findByRole("button", { name: /apply my changes on top/i }));
      expect(screen.getByLabelText(/^Product/)).toHaveValue(newer.product);
      fireEvent.click(save);
      await waitFor(() => expect(window.location.pathname).toBe(detailPath));
      expect(await outbox.listUpdates()).toMatchObject([{
        baseSyncVersion: 3, envelope: { record: { ...newer, caseType: localEdit }, sync: { baseSyncVersion: 3 } }
      }]);
      expect(await store.load(key)).toBeNull();
      expect(api.updateCase).not.toHaveBeenCalled();
    });

    it.each([false, true])("replaces the queued revision the form was built from (restore=%s)", async (restore) => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const peerChange = "Fictional peer instructions";
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, product: peerChange }
      }, null);
      const [original] = await outbox.listUpdates();
      if (restore) {
        await openCaseDraftStore(scope).save(caseDraftKey(id), {
          record: { ...original!.envelope.record, caseType: localEdit },
          baseVersion: original!.baseSyncVersion,
          queuedRevision: original!.revision
        });
      }
      window.history.replaceState({}, "", editPath);
      render(<App apiClient={makeApi()} initialSession={operatorSession} />);
      const field = await screen.findByLabelText("Case type");
      if (restore) fireEvent.click(await screen.findByRole("button", { name: "Restore saved draft" }));
      else {
        await waitFor(() => expect(screen.getByLabelText(/^Product/)).toHaveValue(peerChange));
        fireEvent.change(field, { target: { value: localEdit } });
      }
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(window.location.pathname).toBe(detailPath));
      const [replacement] = await outbox.listUpdates();
      expect(replacement).toMatchObject({
        id: original!.id, baseSyncVersion: original!.baseSyncVersion,
        envelope: { record: { caseType: localEdit, product: peerChange } }
      });
      expect(replacement?.revision).not.toBe(original!.revision);
    });

    it.each(["keep", "server"] as const)("keeps a 409 queued until staff choose %s", async (choice) => {
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, caseType: localEdit },
        sync: { ...syntheticCase.sync, baseSyncVersion: 1 }
      }, null);
      const latest = {
        ...syntheticCase, record: { ...syntheticCase.record, caseType: "Fictional server crown" },
        sync: { ...syntheticCase.sync, syncVersion: 4 }
      };
      const updateCase = vi.fn().mockRejectedValueOnce(new ApiError(409, { code: "sync_conflict" })).mockResolvedValue(latest);
      render(<App apiClient={makeApi({
        updateCase, getCase: vi.fn().mockResolvedValue(latest), listCases: vi.fn().mockResolvedValue([latest])
      })} initialSession={operatorSession} />);
      await screen.findByText(/your queued edit needs review/i);
      expect(await outbox.listUpdates()).toMatchObject([{ baseSyncVersion: 1, status: "conflicted" }]);
      fireEvent.click(screen.getByRole("button", { name: "Review" }));
      expect(window.location.pathname).toBe(detailPath);
      expect(screen.getByRole("button", { name: "Keep my edit" })).toBeDisabled();

      if (choice === "keep") {
        fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));
        const comparison = await screen.findByRole("region", { name: "Latest server values" });
        expect(within(comparison).getByText("Fictional server crown")).toBeInTheDocument();
        expect(within(comparison).getByText(localEdit)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
        expect(await screen.findByLabelText("Case type")).toHaveValue(localEdit);
        expect(updateCase).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.getByRole("button", { name: "Keep my edit" })).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Keep my edit" })).toBeEnabled());
        fireEvent.click(screen.getByRole("button", { name: "Keep my edit" }));
        await screen.findByText("1 queued case sent");
        expect(updateCase).toHaveBeenNthCalledWith(2, id, expect.objectContaining({
          record: expect.objectContaining({ caseType: localEdit }),
          sync: expect.objectContaining({ baseSyncVersion: 4 })
        }), expect.any(Object));
      } else {
        fireEvent.click(screen.getByRole("button", { name: "Use the server version" }));
        expect(await screen.findByText("Fictional server crown")).toBeInTheDocument();
        expect(updateCase).toHaveBeenCalledOnce();
      }
      await waitFor(async () => expect(await outbox.count()).toBe(0));
    });

    it.each(["latest loaded", "server unavailable"] as const)(
      "keeps a dirty edit and its version after a peer discards the queue entry (%s)",
      async (connection) => {
        const latest = { ...syntheticCase, sync: { ...syntheticCase.sync, syncVersion: 4 } };
        await outbox.enqueueUpdate({
          ...syntheticCase, record: { ...syntheticCase.record, caseType: localEdit },
          sync: { ...syntheticCase.sync, baseSyncVersion: 1 }
        }, null);
        const [queued] = await outbox.listUpdates();
        await outbox.changeUpdate(queued!, "conflicted");
        const getCase = connection === "latest loaded" ? vi.fn().mockResolvedValue(latest)
          : vi.fn().mockRejectedValue(new TypeError("Offline"));
        const updateCase = vi.fn().mockResolvedValue(latest);
        window.history.replaceState({}, "", editPath);
        render(<App apiClient={makeApi({
          updateCase, getCase, listCases: vi.fn().mockResolvedValue([latest])
        })} initialSession={operatorSession} />);

        const field = await screen.findByLabelText("Case type");
        await waitFor(() => expect(field).toHaveValue(localEdit));
        fireEvent.change(field, { target: { value: "Fictional in-progress edit" } });
        const [conflicted] = await outbox.listUpdates();
        expect(await outbox.changeUpdate(conflicted!, "remove")).toBe(true);
        act(() => window.dispatchEvent(new Event("focus")));
        await waitFor(() => expect(screen.queryByText(/your queued edit needs review/i)).not.toBeInTheDocument());
        expect(screen.getByLabelText("Case type")).toHaveValue("Fictional in-progress edit");
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(updateCase).toHaveBeenCalledExactlyOnceWith(id, expect.objectContaining({
          record: expect.objectContaining({ caseType: "Fictional in-progress edit" }),
          sync: expect.objectContaining({ baseSyncVersion: 1 })
        })));
      }
    );

    it("keeps a deleted edit until staff discard it", async () => {
      await outbox.enqueueUpdate(syntheticCase, null);
      const missing = new ApiError(404, { error: "not_found" });
      const updateCase = vi.fn().mockRejectedValue(missing);
      render(<App apiClient={makeApi({ updateCase, getCase: vi.fn().mockRejectedValue(missing) })} initialSession={operatorSession} />);
      await screen.findByText(/case was deleted on the server/i);
      expect(await outbox.listUpdates()).toMatchObject([{ status: "deleted" }]);
      fireEvent.click(screen.getByRole("button", { name: "Review" }));
      expect(window.location.pathname).toBe(detailPath);
      fireEvent.click(screen.getByRole("button", { name: "Discard edit" }));
      await waitFor(async () => expect(await outbox.count()).toBe(0));
      expect(updateCase).toHaveBeenCalledOnce();
    });

    it("shows the rejected edit, lets staff compare, and counts it until discarded", async () => {
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, caseType: localEdit }
      }, null);
      const updateCase = vi.fn().mockRejectedValue(new ApiError(403, { error: "forbidden" }));
      render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
      await screen.findByText(/the server did not accept your queued edit/i);
      expect(await screen.findByText("1 queued offline")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Review" }));
      fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));
      const values = await screen.findByRole("region", { name: "Latest server values" });
      expect(within(values).getByText(localEdit)).toBeInTheDocument();
      expect(await outbox.listUpdates()).toMatchObject([{ status: "rejected" }]);
      fireEvent.click(screen.getByRole("button", { name: "Discard edit" }));
      await waitFor(async () => expect(await outbox.count()).toBe(0));
      expect(updateCase).toHaveBeenCalledOnce();
    });

    it("reviews a previously missing case only when it returns unarchived", async () => {
      await outbox.enqueueUpdate({
        ...syntheticCase, record: { ...syntheticCase.record, caseType: localEdit }
      }, null);
      const missing = new ApiError(404, { error: "not_found" });
      const getCase = vi.fn().mockRejectedValue(missing);
      const updateCase = vi.fn().mockRejectedValueOnce(missing);
      render(<App apiClient={makeApi({ updateCase, getCase })} initialSession={operatorSession} />);
      await screen.findByText(/case was deleted on the server/i);
      fireEvent.click(screen.getByRole("button", { name: "Review" }));
      await waitFor(() => expect(getCase).toHaveBeenCalled());
      getCase.mockResolvedValue({ ...syntheticCase, sync: { ...syntheticCase.sync, deletedAt: "2026-06-01T00:00:00Z" } });
      fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));
      await screen.findByText(/case is still unavailable/i);
      expect(await outbox.listUpdates()).toMatchObject([{ status: "deleted" }]);

      const restored = { ...syntheticCase, sync: { ...syntheticCase.sync, syncVersion: 4 } };
      getCase.mockResolvedValue(restored);
      fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));
      const values = await screen.findByRole("region", { name: "Latest server values" });
      expect(within(values).getByText(syntheticCase.record.caseType)).toBeInTheDocument();
      expect(within(values).getByText(localEdit)).toBeInTheDocument();
      expect(await outbox.listUpdates()).toMatchObject([{ status: "conflicted", envelope: { record: { caseType: localEdit } } }]);
      expect(updateCase).toHaveBeenCalledOnce();
      updateCase.mockResolvedValue(restored);
      fireEvent.click(screen.getByRole("button", { name: "Keep my edit" }));
      await screen.findByText("1 queued case sent");
      expect(updateCase).toHaveBeenNthCalledWith(2, id, expect.objectContaining({
        sync: expect.objectContaining({ baseSyncVersion: 4 })
      }), expect.any(Object));
    });

    it("requires edit permission before storing an offline edit from a direct edit URL", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      window.history.replaceState({}, "", editPath);
      const updateCase = vi.fn();
      render(<App apiClient={makeApi({ updateCase })} initialSession={{ ...operatorSession, role: "viewer" }} />);
      fireEvent.change(await screen.findByLabelText("Case type"), { target: { value: localEdit } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Offline editing requires case capture permission.")).toBeInTheDocument();
      expect(await outbox.count()).toBe(0);
      expect(updateCase).not.toHaveBeenCalled();
    });

    it("retries local removal after an acknowledged PUT without sending the edit again", async () => {
      vi.useFakeTimers();
      await outbox.enqueueUpdate(syntheticCase, null);
      const [queued] = await outbox.listUpdates();
      const { openOutbox } = await import("../offline/caseOutbox");
      vi.mocked(openOutbox).mockReturnValue(outbox);
      let storageReady = false;
      const changeUpdate = outbox.changeUpdate.bind(outbox);
      const removal = vi.spyOn(outbox, "changeUpdate").mockImplementation((item, change) => {
        if (!storageReady) throw new Error("Synthetic storage failure");
        return changeUpdate(item, change);
      });
      const updateCase = vi.fn().mockResolvedValue(syntheticCase);
      render(<App apiClient={makeApi({ updateCase })} initialSession={operatorSession} />);
      await flushReact();
      expect(updateCase).toHaveBeenCalledOnce();
      expect(removal).toHaveBeenCalledWith(queued, "remove");
      expect(await outbox.count()).toBe(1);
      storageReady = true;
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      expect(await outbox.count()).toBe(0);
      expect(removal).toHaveBeenCalledTimes(2);
      expect(removal).toHaveBeenLastCalledWith(queued, "remove");
      expect(updateCase).toHaveBeenCalledOnce();
    });

    it("keeps the edit through lock and sign-out and hides it from a different account", async () => {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      window.history.replaceState({}, "", editPath);
      const health = vi.fn().mockResolvedValue({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-06-01T00:00:00.000Z" });
      render(<App apiClient={makeApi({ health, me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }) })}
        initialSession={operatorSession} />);
      await saveEditedCase();
      health.mockRejectedValueOnce(new ApiError(401, { error: "authentication_required" }));
      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await screen.findByText("Your session is no longer authorized. Sign in again.");
      expect(screen.queryByText(localEdit)).not.toBeInTheDocument();
      expect(await outbox.count()).toBe(1);

      await signOutAndSignInAsSecondOperator();
      expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Your queued cases will stay in this browser"));
      expect(screen.queryByText("Saved on this computer, will sync when online")).not.toBeInTheDocument();
      expect(screen.queryByText(localEdit)).not.toBeInTheDocument();
      expect(await outbox.count()).toBe(1);
    });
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

  it.each(["unavailable", "transaction aborted"])("shows %s storage failure and keeps the form editable", async (failure) => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const api = makeApi({ createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    vi.mocked(outbox.enqueue).mockRejectedValueOnce(new Error(failure));
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Retained");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "RETAINED, R9011");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));
    await screen.findByText(/Offline storage could not save the case/);
    expect(screen.queryByText(/Saved to offline outbox/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Provider")).toHaveValue("Synthetic Provider Retained");
    expect(screen.getByLabelText("Patient identifier")).toHaveValue("RETAINED, R9011");
    expect(screen.getByLabelText("Case type")).toHaveValue("Crown");
    expect(screen.getByRole("button", { name: /^Save$/i })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    await screen.findByText(/Saved to offline outbox/);
    expect(api.createCase).toHaveBeenCalledTimes(2);
  });

  it("does not display saved status while the durable enqueue is pending", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const api = makeApi({ createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    let commit!: (id: number) => void;
    vi.mocked(outbox.enqueue).mockImplementationOnce(() => new Promise<number>((resolve) => { commit = resolve; }));
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Pending");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "PENDING, P9011");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledOnce());
    expect(screen.queryByText(/Saved to offline outbox/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Saving/i })).toBeDisabled();
    // Counting can fail after a successful commit; the confirmed save remains valid.
    vi.mocked(outbox.count).mockRejectedValueOnce(new Error("storage closed"));
    await act(async () => { commit(1); });
    await screen.findByText(/Saved to offline outbox/);
    expect(screen.queryByText(/Save failed/)).not.toBeInTheDocument();
  });

  it("quota failure preserves the draft and enables retry", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic-quota");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    try {
      const api = makeApi({ createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      const { openOutbox } = await import("../offline/caseOutbox");
      const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
      vi.mocked(outbox.enqueue).mockRejectedValueOnce(new DOMException("Synthetic quota exceeded", "QuotaExceededError"));
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.upload(
        screen.getByLabelText("Add case slip photo (reference only)"),
        new File(["synthetic-image-bytes"], "slip.jpg", { type: "image/jpeg" })
      );
      await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Quota");
      await userEvent.type(screen.getByLabelText("Patient identifier"), "QUOTA, Q9011");
      await userEvent.type(screen.getByLabelText("Case type"), "Crown");
      await userEvent.click(screen.getByRole("button", { name: /Save/i }));

      await screen.findByText(/Offline storage could not save the case/);
      expect(screen.queryByText(/Saved to offline outbox/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Provider")).toHaveValue("Synthetic Provider Quota");
      expect(screen.getByLabelText("Patient identifier")).toHaveValue("QUOTA, Q9011");
      expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Save$/i })).toBeEnabled();

      await userEvent.click(screen.getByRole("button", { name: /^Save$/i }));
      await screen.findByText(/Saved to offline outbox/);
      expect(outbox.enqueue).toHaveBeenCalledTimes(2);
      expect(vi.mocked(outbox.enqueue).mock.calls[1][0].record.patientIdentifier).toBe("QUOTA, Q9011");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("a count failure after a committed enqueue keeps the saved message and releases the form", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const api = makeApi({ createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    await waitFor(() => expect(outbox.count).toHaveBeenCalled());
    vi.mocked(outbox.count).mockRejectedValueOnce(new Error("synthetic count failure"));
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Count");
    await userEvent.type(screen.getByLabelText("Patient identifier"), "COUNT, C9011");
    await userEvent.type(screen.getByLabelText("Case type"), "Crown");
    await userEvent.click(screen.getByRole("button", { name: /Save/i }));

    await screen.findByText(/Saved to offline outbox – will send when back online$/);
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Save failed|Offline storage could not save/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Save$/i })).toBeInTheDocument());
  });

  it("reports replay storage failures without an unhandled rejection", async () => {
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    vi.mocked(outbox.listQueued).mockRejectedValueOnce(new Error("storage unavailable"));
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await screen.findByText(/Queued cases could not be read or updated/);
    expect(api.createCase).not.toHaveBeenCalled();
  });

  it("reports cases sent before a replay removal failure and refreshes the list", async () => {
    const createCase = vi.fn().mockImplementation((payload: CDLCaseSyncEnvelope) => Promise.resolve(payload));
    const api = makeApi({ createCase });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    vi.mocked(outbox.listQueued).mockResolvedValueOnce([
      { id: 1, envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f201" } }, queuedAt: "2026-06-01T10:00:00.000Z" }
    ]);
    vi.mocked(outbox.remove).mockRejectedValueOnce(new Error("synthetic quota failure"));
    const listCallsBefore = vi.mocked(api.listCases).mock.calls.length;

    await act(async () => { window.dispatchEvent(new Event("online")); });

    await screen.findByText(/Queued cases could not be read or updated/);
    expect(screen.getByText(/1 queued case sent/)).toBeInTheDocument();
    expect(screen.queryByText(/re-enter/)).not.toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(api.listCases).mock.calls.length).toBeGreaterThan(listCallsBefore));
  });

  it("reports and refreshes confirmed sends when the final queue count fails", async () => {
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    await waitFor(() => expect(outbox.count).toHaveBeenCalled());
    vi.mocked(outbox.listQueued).mockResolvedValueOnce([
      { id: 1, envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f301" } }, queuedAt: "2026-06-01T10:00:00.000Z" }
    ]);
    vi.mocked(outbox.count).mockRejectedValueOnce(new Error("synthetic count failure"));
    const listCallsBefore = vi.mocked(api.listCases).mock.calls.length;

    await act(async () => { window.dispatchEvent(new Event("online")); });

    await screen.findByText(/1 queued case sent/);
    expect(api.createCase).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/re-enter/)).not.toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(api.listCases).mock.calls.length).toBeGreaterThan(listCallsBefore));
  });

  it("a replayed case the server already holds is reported as already on the server, not re-enter", async () => {
    // A queued create carries its record id as its stable id, as the case form builds it.
    const stableId = "00000000-0000-4000-8000-00000000f351";
    const queued = { ...syntheticCase, record: { ...syntheticCase.record, id: stableId }, sync: { ...syntheticCase.sync, stableId } };
    const createCase = vi.fn().mockRejectedValue(
      new ApiError(409, { code: "sync_conflict", stableId: queued.sync.stableId, conflictingFields: [], serverRecord: { ...queued, sync: { ...queued.sync, syncVersion: 2 } } })
    );
    const api = makeApi({ createCase });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    // Queue it in the mock store, not as a one-time listQueued reply: since WEB-09b the dashboard
    // also lists the queue (rejected creates), and a slower runner let that read take the reply.
    const queuedId = await outbox.enqueue(queued);
    await waitFor(() => expect(api.listCases).toHaveBeenCalled());
    const listCallsBefore = vi.mocked(api.listCases).mock.calls.length;

    await act(async () => { window.dispatchEvent(new Event("online")); });

    await screen.findByText(/^1 already on the server$/);
    expect(outbox.remove).toHaveBeenCalledWith(queuedId);
    expect(screen.queryByText(/re-enter|queued case sent/)).not.toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(api.listCases).mock.calls.length).toBeGreaterThan(listCallsBefore));
  });

  it("a corrected second offline save of the same form is a conflict to re-enter, not already on the server", async () => {
    const first = { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f361" } };
    const corrected = { ...first, record: { ...first.record, providerName: "Synthetic Provider B corrected" } };
    const createCase = vi.fn()
      .mockResolvedValueOnce({ ...first, sync: { ...first.sync, syncVersion: 1 } })
      .mockRejectedValueOnce(
        new ApiError(409, { code: "sync_conflict", stableId: first.sync.stableId, conflictingFields: ["providerName"], serverRecord: { ...first, sync: { ...first.sync, syncVersion: 1 } } })
      );
    const api = makeApi({ createCase });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    vi.mocked(outbox.listQueued).mockResolvedValueOnce([
      { id: 1, envelope: first, queuedAt: "2026-06-01T10:00:00.000Z" },
      { id: 2, envelope: corrected, queuedAt: "2026-06-01T10:01:00.000Z" }
    ]);

    await act(async () => { window.dispatchEvent(new Event("online")); });

    await screen.findByText(/^1 queued case sent; 1 conflict \(re-enter\)$/);
    expect(screen.queryByText(/already on the server/)).not.toBeInTheDocument();
  });

  it("a replay whose removal settles after sign-out does not refresh or report for the previous account", async () => {
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    vi.mocked(outbox.listQueued).mockResolvedValueOnce([
      { id: 1, envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f401" } }, queuedAt: "2026-06-01T10:00:00.000Z" }
    ]);
    let rejectRemoval!: (error: Error) => void;
    vi.mocked(outbox.remove).mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectRemoval = reject; }));

    await act(async () => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(outbox.remove).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.queryByText("CDL Dashboard")).not.toBeInTheDocument());
    const listCallsAfterSignOut = vi.mocked(api.listCases).mock.calls.length;

    await act(async () => { rejectRemoval(new Error("synthetic quota failure")); });
    await flushReact();
    await flushReact();

    expect(vi.mocked(api.listCases).mock.calls.length).toBe(listCallsAfterSignOut);

    // The next operator to sign in must not inherit the previous account's
    // replay summary or storage error.
    await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    await screen.findByText("CDL Dashboard");
    await flushReact();
    expect(screen.queryByText(/queued case sent/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Queued cases could not be read or updated/)).not.toBeInTheDocument();
  });

  it("a replay paused in removal sends nothing more once the operator signs out", async () => {
    const api = makeApi();
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    const queuedEntry = (id: number, stableId: string) => ({
      id,
      envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, stableId } },
      queuedAt: "2026-06-01T10:00:00.000Z"
    });
    vi.mocked(outbox.listQueued).mockResolvedValueOnce([
      queuedEntry(1, "00000000-0000-4000-8000-00000000f451"),
      queuedEntry(2, "00000000-0000-4000-8000-00000000f452")
    ]);
    let finishRemoval!: () => void;
    vi.mocked(outbox.remove).mockImplementationOnce(() => new Promise<void>((resolve) => { finishRemoval = resolve; }));

    await act(async () => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(outbox.remove).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.queryByText("CDL Dashboard")).not.toBeInTheDocument());

    await act(async () => { finishRemoval(); });
    await flushReact();
    await flushReact();

    // The second entry stays queued; the signed-out client sends nothing more.
    expect(api.createCase).toHaveBeenCalledTimes(1);
    expect(outbox.remove).toHaveBeenCalledTimes(1);
  });

  it("another account signing in does not inherit the previous account's replay banner", async () => {
    const { firstOutbox, restore } = await routeSecondOperatorOutbox();
    try {
      const api = makeApi({ me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }) });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      vi.mocked(firstOutbox.listQueued).mockResolvedValueOnce([
        { id: 1, envelope: { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f481" } }, queuedAt: "2026-06-01T10:00:00.000Z" }
      ]);
      vi.mocked(firstOutbox.remove).mockRejectedValueOnce(new Error("synthetic quota failure"));
      await act(async () => { window.dispatchEvent(new Event("online")); });
      await screen.findByText(/1 queued case sent/);
      await screen.findByText(/Queued cases could not be read or updated/);

      await signOutAndSignInAsSecondOperator();
      await flushReact();

      expect(screen.queryByText(/queued case sent/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Queued cases could not be read or updated/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it.each(["resolves", "rejects"])("a first-account count that %s after another account signs in is ignored", async (settle) => {
    const { firstOutbox, restore } = await routeSecondOperatorOutbox();
    try {
      let resolveCount!: (count: number) => void;
      let rejectCount!: (error: Error) => void;
      vi.mocked(firstOutbox.count).mockImplementationOnce(() => new Promise<number>((resolve, reject) => {
        resolveCount = resolve;
        rejectCount = reject;
      }));
      const api = makeApi({ me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" }) });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");

      await signOutAndSignInAsSecondOperator();
      await act(async () => {
        if (settle === "resolves") resolveCount(3);
        else rejectCount(new Error("synthetic storage failure"));
      });
      await flushReact();

      expect(screen.queryByText(/queued offline/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Offline saving is unavailable/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("an offline save that commits after another account signs in shows that account nothing", async () => {
    const { firstOutbox, restore } = await routeSecondOperatorOutbox();
    try {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      let committed = false;
      let commit!: (id: number) => void;
      vi.mocked(firstOutbox.enqueue).mockImplementationOnce(() => new Promise<number>((resolve) => { commit = resolve; }));
      vi.mocked(firstOutbox.count).mockImplementation(async () => (committed ? 1 : 0));
      const api = makeApi({
        createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
        me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" })
      });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Late");
      await userEvent.type(screen.getByLabelText("Patient identifier"), "LATE, L9021");
      await userEvent.type(screen.getByLabelText("Case type"), "Crown");
      await userEvent.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => expect(firstOutbox.enqueue).toHaveBeenCalledOnce());

      // Sign in as the second operator while the first save is still pending.
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      const user = await screen.findByLabelText("User");
      await userEvent.clear(user);
      await userEvent.type(user, secondOperatorId);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await screen.findByRole("button", { name: "Sign out" });
      await act(async () => {
        committed = true;
        commit(1);
      });
      await flushReact();

      expect(screen.queryByText(/Saved to offline outbox/)).not.toBeInTheDocument();
      expect(screen.queryByText(/queued offline/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("an online save that succeeds after another account signs in leaves that account where it is", async () => {
    const { restore } = await routeSecondOperatorOutbox();
    try {
      let finishCreate!: (envelope: CDLCaseSyncEnvelope) => void;
      const createCase = vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((resolve) => { finishCreate = resolve; }));
      const api = makeApi({
        createCase,
        me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" })
      });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Late Online");
      await userEvent.type(screen.getByLabelText("Patient identifier"), "LATE, L9022");
      await userEvent.type(screen.getByLabelText("Case type"), "Crown");
      await userEvent.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => expect(createCase).toHaveBeenCalledOnce());

      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      const user = await screen.findByLabelText("User");
      await userEvent.clear(user);
      await userEvent.type(user, secondOperatorId);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await screen.findByRole("button", { name: "Sign out" });
      const pathAfterSignIn = window.location.pathname;
      vi.mocked(api.getCase).mockClear();
      await act(async () => {
        finishCreate({ ...syntheticCase, record: { ...syntheticCase.record, id: "00000000-0000-4000-8000-00000000f522" } });
      });
      await flushReact();

      expect(window.location.pathname).toBe(pathAfterSignIn);
      expect(api.getCase).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("an online save that fails after another account signs in shows that account no error", async () => {
    const { restore } = await routeSecondOperatorOutbox();
    try {
      let failCreate!: (error: Error) => void;
      const createCase = vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((_resolve, reject) => { failCreate = reject; }));
      const api = makeApi({
        createCase,
        me: vi.fn().mockResolvedValue({ id: secondOperatorId, role: "operator", authMode: "dev" })
      });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Late Failure");
      await userEvent.type(screen.getByLabelText("Patient identifier"), "LATE, L9023");
      await userEvent.type(screen.getByLabelText("Case type"), "Crown");
      await userEvent.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => expect(createCase).toHaveBeenCalledOnce());

      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      const user = await screen.findByLabelText("User");
      await userEvent.clear(user);
      await userEvent.type(user, secondOperatorId);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await screen.findByRole("button", { name: "Sign out" });
      await act(async () => {
        failCreate(new ApiError(500, null));
      });
      await flushReact();

      expect(screen.queryByText(/Save failed/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("an offline save that commits after the same account signs back in shows its queued count", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const sharedOutbox = openOutbox("synthetic-first-scope");
    // The real openOutbox returns a new object over the same storage on each call.
    vi.mocked(openOutbox).mockImplementation(() => ({ ...sharedOutbox }));
    try {
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      let committed = false;
      let commit!: (id: number) => void;
      vi.mocked(sharedOutbox.enqueue).mockImplementationOnce(() => new Promise<number>((resolve) => { commit = resolve; }));
      vi.mocked(sharedOutbox.count).mockImplementation(async () => (committed ? 1 : 0));
      const api = makeApi({ createCase: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) });
      render(<App apiClient={api} initialSession={operatorSession} />);
      await screen.findByText("CDL Dashboard");
      await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
      await userEvent.type(screen.getByLabelText("Provider"), "Synthetic Provider Same Account");
      await userEvent.type(screen.getByLabelText("Patient identifier"), "SAME, S9024");
      await userEvent.type(screen.getByLabelText("Case type"), "Crown");
      await userEvent.click(screen.getByRole("button", { name: /Save/i }));
      await waitFor(() => expect(sharedOutbox.enqueue).toHaveBeenCalledOnce());

      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      const user = await screen.findByLabelText("User");
      await userEvent.clear(user);
      await userEvent.type(user, operatorSession.userId);
      await userEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
      await screen.findByRole("button", { name: "Sign out" });
      await act(async () => {
        committed = true;
        commit(1);
      });
      await flushReact();

      expect(await screen.findByText(/1 queued offline/)).toBeInTheDocument();
    } finally {
      vi.mocked(openOutbox).mockImplementation(() => sharedOutbox);
    }
  });

  it("overlapping online events send a queued case once and report it once", async () => {
    let finishCreate!: (envelope: CDLCaseSyncEnvelope) => void;
    const createCase = vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((resolve) => { finishCreate = resolve; }));
    const api = makeApi({ createCase });
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = vi.mocked(openOutbox).mock.results.at(-1)!.value;
    const queued = { ...syntheticCase, sync: { ...syntheticCase.sync, stableId: "00000000-0000-4000-8000-00000000f501" } };
    await outbox.enqueue(queued);
    await waitFor(() => expect(api.listCases).toHaveBeenCalled());
    const listCallsBefore = vi.mocked(api.listCases).mock.calls.length;

    await act(async () => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(createCase).toHaveBeenCalledTimes(1));
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await flushReact();
    await act(async () => { finishCreate(queued); });

    await screen.findByText(/^1 queued case sent$/);
    await flushReact();
    expect(createCase).toHaveBeenCalledTimes(1);
    expect(outbox.remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/re-enter/)).not.toBeInTheDocument();
    expect(vi.mocked(api.listCases).mock.calls.length).toBe(listCallsBefore + 1);
  });

  it("picks up a case queued during replay when another online event arrives", async () => {
    vi.useFakeTimers();
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-rerun");
    const first = separateCase("00000000-0000-4000-8000-00000000f501");
    const second = separateCase("00000000-0000-4000-8000-00000000f502");
    await outbox.enqueue(first);
    let finishCreate!: () => void;
    const createCase = vi.fn(async (envelope: CDLCaseSyncEnvelope) => envelope)
      .mockImplementationOnce(() => new Promise((resolve) => { finishCreate = () => resolve(first); }));
    render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
    await flushReact();
    expect(createCase).toHaveBeenCalledTimes(1);

    await act(async () => {
      await outbox.enqueue(second);
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("online"));
      finishCreate();
    });

    expect(createCase.mock.calls.map(([envelope]) => envelope)).toEqual([first, second]);
    expect(await outbox.count()).toBe(0);
  });

  it("checks health for a write pause on load, while paused, and when visible", async () => {
    vi.useFakeTimers();
    const health = vi.fn().mockResolvedValue({ ok: true, writesPaused: true });
    render(<App apiClient={makeApi({ health })} initialSession={operatorSession} />);
    await flushReact();
    expect(screen.getByText("Saving is paused by the clinic admin.")).toBeInTheDocument();

    const previousChecks = health.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(health.mock.calls.length).toBeGreaterThan(previousChecks);

    health.mockResolvedValue({ ok: true });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    try {
      await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(screen.queryByText("Saving is paused by the clinic admin.")).not.toBeInTheDocument();
    } finally {
      visibility.mockRestore();
    }
  });

  it.each([
    new TypeError("Synthetic network failure"),
    new ApiError(503, { error: "writes_paused" })
  ])("applies jittered exponential backoff, stops at the budget and retries on reconnect (%s)", async (failure) => {
    vi.useFakeTimers();
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-backoff");
    await outbox.enqueue(syntheticCase);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const createCase = vi.fn().mockRejectedValue(failure);
    render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
    await flushReact();
    expect(createCase).toHaveBeenCalledTimes(1);
    if (failure instanceof ApiError) {
      expect(screen.getByText("Saving is paused by the clinic admin.")).toBeInTheDocument();
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        window.dispatchEvent(new Event("online"));
      });
      expect(createCase).toHaveBeenCalledTimes(1);
      expect(outbox.remove).not.toHaveBeenCalled();
    }
    for (const [index, delay] of [3_750, 7_500, 15_000, 30_000, 45_000].entries()) {
      await act(() => vi.advanceTimersByTimeAsync(delay - 1));
      expect(createCase).toHaveBeenCalledTimes(index + 1);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(createCase).toHaveBeenCalledTimes(index + 2);
    }
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(createCase).toHaveBeenCalledTimes(6);
    expect(screen.getByText(/automatic retries stopped/i)).toBeInTheDocument();
    expect(await outbox.count()).toBe(1);
    createCase.mockResolvedValue(syntheticCase);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(createCase).toHaveBeenCalledTimes(7);
    expect(await outbox.count()).toBe(0);
    random.mockRestore();
  });

  it.each(["unmount", "sign-out", "lock"])("cancels a scheduled replay retry on %s", async (end) => {
    vi.useFakeTimers();
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-cancel");
    await outbox.enqueue(syntheticCase);
    const createCase = vi.fn().mockRejectedValue(new TypeError("Synthetic network error"));
    const { unmount } = render(<App apiClient={makeApi({ createCase })} initialSession={{
      ...operatorSession, expiresAt: Date.now() / 1000 + 1
    }} />);
    await flushReact();
    expect(createCase).toHaveBeenCalledOnce();
    if (end === "unmount") unmount();
    if (end === "sign-out") {
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      await flushReact();
      expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    }
    if (end === "lock") {
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(screen.getByText("Session expired. Sign in again.")).toBeInTheDocument();
    }
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(createCase).toHaveBeenCalledOnce();
    expect(await outbox.count()).toBe(1);
  });

  it.each(["denied", "pending", "granted"] as const)("uses the %s Web Lock outcome when signing out of a locked desk", async (outcome) => {
    vi.useFakeTimers();
    const request = vi.fn(async (_name: string, run: () => Promise<void>) => {
      if (outcome === "denied") throw new DOMException("Synthetic denial", "SecurityError");
      if (outcome === "pending") return new Promise<void>(() => {});
      await run();
    });
    vi.stubGlobal("navigator", { ...navigator, onLine: false, locks: { request } });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-lock-sign-out");
    await outbox.enqueue(syntheticCase);
    render(<App apiClient={makeApi()} initialSession={{ ...operatorSession, expiresAt: Date.now() / 1000 + 2 }} />);
    await flushReact();
    expect(request).toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(screen.getByText("Session expired. Sign in again.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await flushReact();
    const wording = {
      denied: "Sending requires Web Locks in this browser profile.",
      pending: "if this browser grants a Web Lock",
      granted: "will send the next time you sign in with this account"
    };
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining(wording[outcome]));
  });

  it("explains that an offline save stays on this device without Web Locks", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false, locks: undefined });
    const createCase = vi.fn().mockRejectedValue(new TypeError("Synthetic network failure"));
    render(<App apiClient={makeApi({ createCase })} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /New Case/i }));
    await user.type(screen.getByLabelText("Provider"), "Synthetic Provider");
    await user.type(screen.getByLabelText("Patient identifier"), "OFFLINE, O0001");
    await user.type(screen.getByLabelText("Case type"), "Crown");
    await user.click(screen.getByRole("button", { name: /Save/i }));
    expect(await screen.findByText(/stays in this browser. Sending requires Web Locks in this browser profile/)).toBeInTheDocument();
    expect(screen.queryByText(/will send when back online/)).not.toBeInTheDocument();
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Sending requires Web Locks in this browser profile."));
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
