import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError, type ApiClient } from "../api/client";
import type { CDLCaseSyncEnvelope, Session } from "../types";

const operatorSession: Session = {
  userId: "synthetic-operator",
  role: "operator"
};

const adminSession: Session = {
  userId: "synthetic-admin",
  role: "admin"
};

const viewerSession: Session = {
  userId: "synthetic-viewer",
  role: "viewer"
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
    localStorage.clear();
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
    for (const fragment of ["Bearer ", "OPENAI_API_KEY", "DATABASE_URL", "postgres://", "sk-", "John Smith", "Jane Doe"]) {
      expect(json).not.toContain(fragment);
    }
  });
});
