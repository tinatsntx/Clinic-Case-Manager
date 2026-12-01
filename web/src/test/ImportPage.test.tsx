import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, type ApiClient, type BackendExportDocument } from "../api/client";
import { ImportPage } from "../pages/ImportPage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function syntheticExportDoc(): BackendExportDocument {
  return {
    exportedAt: "2026-06-10T12:00:00.000Z",
    contractVersion: 1,
    counts: {
      cdlCases: 42,
      doctorContacts: 3,
      pendingReviews: 1,
      patients: 7,
      taskItems: 5,
      operationalAssets: 2
    },
    cdlCases: [{ id: "synthetic-case-001" }],
    dashboardSnapshot: null,
    doctorContacts: [],
    pendingReviews: [],
    patients: [],
    taskItems: [],
    operationalAssets: []
  };
}

function makeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    health: vi.fn().mockResolvedValue({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-06-10T00:00:00.000Z" }),
    me: vi.fn().mockResolvedValue({ id: "synthetic-admin", role: "admin", authMode: "dev" }),
    listCases: vi.fn().mockResolvedValue([]),
    getCase: vi.fn().mockResolvedValue(null),
    createCase: vi.fn().mockResolvedValue(null),
    updateCase: vi.fn().mockResolvedValue(null),
    deleteCase: vi.fn().mockResolvedValue(null),
    unarchiveCase: vi.fn().mockResolvedValue(null),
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
    exportBackendData: vi.fn().mockRejectedValue(new ApiError(404, { error: "not_found" })),
    dryRunIphoneBackup: vi.fn().mockResolvedValue({
      source: "iphone_backup",
      sourceType: "metadata_json",
      schemaVersion: 5,
      recordsFound: 0,
      newCases: 0,
      updates: 0,
      unchanged: 0,
      conflicts: 0,
      skipped: 0,
      warnings: [],
      previewToken: "synthetic-preview-token",
      committed: false
    }),
    commitIphoneBackup: vi.fn().mockResolvedValue(null),
    createIphoneImportSession: vi.fn().mockResolvedValue({ session: { id: "abc", status: "pending", expiresAt: "2026-06-11T00:00:00.000Z" }, uploadCode: "ABCD-1234" }),
    getIphoneImportSession: vi.fn().mockResolvedValue(null),
    cancelIphoneImportSession: vi.fn().mockResolvedValue(null),
    extractCaseFields: vi.fn().mockResolvedValue(null),
    aiExtractAvailable: vi.fn().mockResolvedValue(false),
    ...overrides
  };
}

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

it("shows a support reference after a failed import preview", async () => {
  const user = userEvent.setup();
  const api = makeApi({
    dryRunIphoneBackup: vi.fn().mockRejectedValue(new ApiError(500, {
      requestId: "fedcba98-7654-4321-8765-abcdef123456",
      failureCode: "unexpected_error",
      error: "Fictional Patient, F1234"
    }))
  });
  render(<ImportPage apiClient={api} onImported={async () => {}} />);

  await user.upload(screen.getByLabelText("iPhone metadata JSON file"), new File(["{}"], "metadata.json"));
  await user.click(screen.getByRole("button", { name: "Preview import" }));

  expect(await screen.findByText("The backend could not process that backup metadata file.")).toBeInTheDocument();
  expect(screen.getByText("Support reference: fedcba98")).toBeInTheDocument();
  expect(screen.queryByText("Fictional Patient, F1234")).not.toBeInTheDocument();
});

it("sends the preview token and asks for a fresh preview when commit rejects it", async () => {
  const user = userEvent.setup();
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
    JSON.stringify({ error: "invalid_import_preview" }), { status: 400 }
  ));
  const client = createApiClient({
    baseUrl: "https://synthetic.example.invalid", getSession: () => null, devAuthEnabled: false, authMode: "oidc"
  });
  const summary = await makeApi().dryRunIphoneBackup({});
  const api = makeApi({
    dryRunIphoneBackup: vi.fn().mockResolvedValue({ ...summary, newCases: 1 }),
    commitIphoneBackup: client.commitIphoneBackup
  });
  render(<ImportPage apiClient={api} onImported={async () => {}} />);

  await user.upload(screen.getByLabelText("iPhone metadata JSON file"), new File(["{}"], "metadata.json"));
  await user.click(screen.getByRole("button", { name: "Preview import" }));
  const commit = screen.getByRole("button", { name: "Import cases" });
  await waitFor(() => expect(commit).toBeEnabled());
  await user.click(commit);

  expect(await screen.findByText("Run a new preview before importing.")).toBeInTheDocument();
  expect(commit).toBeDisabled();
  expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("x-import-preview-token")).toBe(summary.previewToken);
});

describe("ImportPage export backend data button", () => {
  beforeEach(() => {
    // Stub URL.createObjectURL and URL.revokeObjectURL
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn().mockReturnValue("blob:synthetic-url"),
      revokeObjectURL: vi.fn()
    });
  });

  it("renders the 'Export backend data (JSON)' button", () => {
    const api = makeApi();
    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    expect(screen.getByRole("button", { name: /export backend data/i })).toBeInTheDocument();
  });

  it("shows 'Export is disabled' hint when the API returns 404", async () => {
    const api = makeApi({
      exportBackendData: vi.fn().mockRejectedValue(new ApiError(404, { error: "not_found" }))
    });
    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /export backend data/i }));
    await flushReact();

    await waitFor(() => {
      expect(screen.getByText(/export is disabled/i)).toBeInTheDocument();
    });
  });

  it("triggers download and shows count summary on success", async () => {
    const doc = syntheticExportDoc();
    const api = makeApi({
      exportBackendData: vi.fn().mockResolvedValue(doc)
    });

    // Stub document.createElement to capture the download link
    const originalCreateElement = document.createElement.bind(document);
    const clickSpy = vi.fn();
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      const el = originalCreateElement(tag);
      if (tag === "a") {
        Object.defineProperty(el, "click", { value: clickSpy, configurable: true });
      }
      return el;
    });

    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /export backend data/i }));
    await flushReact();

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalled();
    });

    // Count summary should be visible
    await waitFor(() => {
      expect(screen.getByText(/42 CDL cases/i)).toBeInTheDocument();
    });
  });

  it("shows error banner on non-404 API error", async () => {
    const api = makeApi({
      exportBackendData: vi.fn().mockRejectedValue(new ApiError(500, { error: "internal_server_error" }))
    });
    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /export backend data/i }));
    await flushReact();

    await waitFor(() => {
      expect(screen.getByText(/backend unavailable/i)).toBeInTheDocument();
    });
  });

  it("shows 403 error message when user lacks permission", async () => {
    const api = makeApi({
      exportBackendData: vi.fn().mockRejectedValue(new ApiError(403, { error: "insufficient_role" }))
    });
    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /export backend data/i }));
    await flushReact();

    await waitFor(() => {
      expect(screen.getByText(/do not have permission/i)).toBeInTheDocument();
    });
  });

  it("uses filename ccm-backend-export-<date>.json on download", async () => {
    const doc = syntheticExportDoc(); // exportedAt: 2026-06-10T12:00:00.000Z
    const api = makeApi({
      exportBackendData: vi.fn().mockResolvedValue(doc)
    });

    const originalCreateElement = document.createElement.bind(document);
    let capturedHref: string | null = null;
    let capturedDownload: string | null = null;
    const clickSpy = vi.fn();
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      const el = originalCreateElement(tag);
      if (tag === "a") {
        const originalHrefDescriptor = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, "href");
        Object.defineProperty(el, "href", {
          set(value: string) { capturedHref = value; },
          get() { return capturedHref ?? ""; },
          configurable: true
        });
        Object.defineProperty(el, "download", {
          set(value: string) { capturedDownload = value; },
          get() { return capturedDownload ?? ""; },
          configurable: true
        });
        Object.defineProperty(el, "click", { value: clickSpy, configurable: true });
        void originalHrefDescriptor;
      }
      return el;
    });

    render(<ImportPage apiClient={api} onImported={async () => {}} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /export backend data/i }));
    await flushReact();
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());

    expect(capturedDownload).toBe("ccm-backend-export-2026-06-10.json");
  });
});
