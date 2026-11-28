import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { CaseSlipPhotoAid } from "../components/CaseSlipPhotoAid";
import type { Session } from "../types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const operatorSession: Session = {
  userId: "synthetic-operator",
  role: "operator",
  authMode: "dev",
  backendVerified: true
};

function makeApi() {
  return {
    health: vi.fn().mockResolvedValue({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-05-26T00:00:00.000Z" }),
    me: vi.fn().mockResolvedValue({ id: "synthetic-operator", role: "operator", authMode: "dev" }),
    listCases: vi.fn().mockResolvedValue([]),
    getCase: vi.fn().mockResolvedValue(null),
    createCase: vi.fn().mockImplementation((p: unknown) => Promise.resolve(p)),
    updateCase: vi.fn().mockResolvedValue(null),
    deleteCase: vi.fn().mockResolvedValue(null),
    unarchiveCase: vi.fn().mockResolvedValue(null),
    listArchivedCases: vi.fn(),
    getArchivedCase: vi.fn(),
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
    dryRunIphoneBackup: vi.fn().mockResolvedValue(null),
    commitIphoneBackup: vi.fn().mockResolvedValue(null),
    createIphoneImportSession: vi.fn().mockResolvedValue(null),
    getIphoneImportSession: vi.fn().mockResolvedValue(null),
    cancelIphoneImportSession: vi.fn().mockResolvedValue(null),
    exportBackendData: vi.fn().mockRejectedValue(new Error("disabled")),
    listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
    listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null),
    getCaseProofRuntimePosture: vi.fn().mockResolvedValue(null),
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
    aiExtractAvailable: vi.fn().mockResolvedValue(false)
  };
}

function syntheticImageFile(name = "slip.jpg") {
  return new File(["synthetic-image-bytes"], name, { type: "image/jpeg" });
}

// ---------------------------------------------------------------------------
// Unit tests for CaseSlipPhotoAid
// ---------------------------------------------------------------------------

describe("CaseSlipPhotoAid", () => {
  let mockCreate: ReturnType<typeof vi.fn>;
  let mockRevoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCreate = vi.fn().mockReturnValue("blob:synthetic/fake-url");
    mockRevoke = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: mockCreate,
      revokeObjectURL: mockRevoke
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders the add-photo control with correct label", () => {
    render(<CaseSlipPhotoAid />);
    expect(screen.getByLabelText("Add case slip photo (reference only)")).toBeInTheDocument();
    expect(screen.getByText("Add case slip photo (reference only)")).toBeInTheDocument();
  });

  it("renders the privacy caption on initial render", () => {
    render(<CaseSlipPhotoAid />);
    // The caption paragraph contains both phrases
    expect(screen.getByText(/not uploaded or saved/i)).toBeInTheDocument();
  });

  it("shows a preview img with an object URL src after selecting a file", () => {
    render(<CaseSlipPhotoAid />);

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    const img = screen.getByAltText("Case slip reference photo") as HTMLImageElement;
    expect(img).toBeInTheDocument();
    expect(img.src).toBe("blob:synthetic/fake-url");
    expect(mockCreate).toHaveBeenCalledTimes(1);
    // Caption paragraph still visible
    expect(screen.getByText(/not uploaded or saved/i)).toBeInTheDocument();
  });

  it("hides the preview and revokes the URL when Remove photo is clicked", () => {
    render(<CaseSlipPhotoAid />);

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));

    expect(screen.queryByAltText("Case slip reference photo")).not.toBeInTheDocument();
    expect(mockRevoke).toHaveBeenCalledWith("blob:synthetic/fake-url");
  });

  it("revokes the prior URL and creates a new one when a replacement file is selected", () => {
    let callCount = 0;
    mockCreate.mockImplementation(() => {
      callCount++;
      return `blob:synthetic/fake-url-${callCount}`;
    });

    render(<CaseSlipPhotoAid />);

    // Select first file
    const firstInput = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(firstInput, { target: { files: [syntheticImageFile("first.jpg")] } });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockRevoke).not.toHaveBeenCalled();

    // Select second file (replacement)
    const replaceInput = screen.getByLabelText("Replace case slip photo");
    fireEvent.change(replaceInput, { target: { files: [syntheticImageFile("second.jpg")] } });
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockRevoke).toHaveBeenCalledWith("blob:synthetic/fake-url-1");

    const img = screen.getByAltText("Case slip reference photo") as HTMLImageElement;
    expect(img.src).toBe("blob:synthetic/fake-url-2");
  });

  it("revokes the object URL on unmount", () => {
    const { unmount } = render(<CaseSlipPhotoAid />);

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    expect(mockRevoke).not.toHaveBeenCalled();
    unmount();
    expect(mockRevoke).toHaveBeenCalledWith("blob:synthetic/fake-url");
  });

  it("resets and revokes URL when resetKey prop changes", () => {
    const { rerender } = render(<CaseSlipPhotoAid resetKey={0} />);

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();

    rerender(<CaseSlipPhotoAid resetKey={1} />);

    expect(screen.queryByAltText("Case slip reference photo")).not.toBeInTheDocument();
    expect(mockRevoke).toHaveBeenCalledWith("blob:synthetic/fake-url");
    // Add-photo trigger should be back
    expect(screen.getByLabelText("Add case slip photo (reference only)")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// App-level assertion: New Case route shows the photo aid control
// ---------------------------------------------------------------------------

describe("CaseSlipPhotoAid in App", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the case slip photo aid on the New Case route", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));

    expect(screen.getByLabelText("Add case slip photo (reference only)")).toBeInTheDocument();
    expect(screen.getByText(/not uploaded or saved/i)).toBeInTheDocument();
  });

  it("browser back discards a local reference without extraction", async () => {
    const api = makeApi();
    api.aiExtractAvailable.mockResolvedValue(true);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    render(<App apiClient={api} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    await waitFor(() => expect(api.aiExtractAvailable).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    act(() => {
      window.history.replaceState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(screen.queryByAltText("Case slip reference photo")).not.toBeInTheDocument());
    expect(api.extractCaseFields).not.toHaveBeenCalled();
    expect(api.createCase).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
