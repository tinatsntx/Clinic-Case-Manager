import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError, createApiClient, type ApiClient } from "../api/client";
import type { CDLCaseSyncEnvelope, Session } from "../types";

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
      product: "Synthetic Crown",
      tooth: "12",
      shade: "A1",
      requestedReturnDate: "2026-05-24T20:00:00.000Z",
      sentToCdlAt: "2026-05-20T15:30:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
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
      product: "Synthetic Bridge",
      tooth: "19",
      shade: "B2",
      requestedReturnDate: "2026-05-29T20:00:00.000Z",
      sentToCdlAt: "2026-05-21T15:00:00.000Z",
      receivedFromCdlAt: "2026-05-22T15:00:00.000Z",
      completedAt: "2026-05-22T16:00:00.000Z",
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
    ...overrides
  };
}

describe("Clinic Case Manager web app", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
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

  it("renders the dashboard from backend data", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    expect(await screen.findByText("CDL Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Total open")).toBeInTheDocument();
    expect(screen.getByText("Backend online")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
  });

  it("renders case list, filters cases, and searches cases", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    expect(screen.getByRole("button", { name: "Attention" })).toHaveClass("active");
    expect(screen.getByText("SYNTHETIC, S0000")).toBeInTheDocument();
    expect(screen.queryByText("SYNTHETIC, S0001")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Search cases"), "Bridge");
    expect(screen.queryByText("SYNTHETIC, S0000")).not.toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC, S0001")).toBeInTheDocument();
  });

  it("opens detail and displays audit summary", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    expect(await screen.findByText("Audit summary")).toBeInTheDocument();
    expect(screen.getByText("Synthetic Provider Alpha")).toBeInTheDocument();
    expect(screen.getByText("update")).toBeInTheDocument();
  });

  it("validates create form input", async () => {
    render(<App apiClient={makeApi()} initialSession={operatorSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /New Case/i }));
    expect(screen.getByText("Provider is required.")).toBeInTheDocument();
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
    await screen.findByText("Audit summary");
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
    expect(await screen.findByText("Audit summary")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archive/i })).not.toBeInTheDocument();
  });

  it("shows admin archive control", async () => {
    render(<App apiClient={makeApi()} initialSession={adminSession} />);
    await screen.findByText("CDL Dashboard");
    await userEvent.click(screen.getByRole("button", { name: /CDL Cases/i }));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "SYNTHETIC, S0000" }));
    const detail = await screen.findByText("Audit summary");
    expect(detail).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archive/i })).toBeInTheDocument();
  });

  it("handles backend unavailable state", async () => {
    render(<App apiClient={makeApi({ listCases: vi.fn().mockRejectedValue(new Error("offline")) })} initialSession={operatorSession} />);
    expect(await screen.findByText(/Backend unavailable/)).toBeInTheDocument();
    expect(screen.getByText("Stale view")).toBeInTheDocument();
  });

  it("uses synthetic fixtures only", () => {
    const json = JSON.stringify(cases);
    expect(json).toContain("SYNTHETIC, S0000");
    for (const fragment of ["Bearer ", "OPENAI_API_KEY", "DATABASE_URL", "postgres://", "sk-", "REAL_PATIENT_NAME", "REAL_DOCTOR_NAME"]) {
      expect(json).not.toContain(fragment);
    }
  });
});
