import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ImprovementSettingsView } from "./ImprovementSettingsView";
import { SessionImprovementOutbox } from "./sessionImprovementOutbox";

const outbox = () => {
  const value = new SessionImprovementOutbox();
  value.enqueue({
    workflowRunId: "00000000-0000-4000-8000-000000000001", appSurface: "web", workflow: "case_management", stage: "persistence",
    eventType: "workflow_started", appVersion: "ccm-web.v1", buildVersion: "web.local", configurationVersion: "builtin.v1"
  });
  return value;
};

const api = {
  postImprovementEvents: vi.fn().mockResolvedValue({ schemaVersion: "ccm.improvementEventBatch.v1", accepted: 1, duplicates: 0, expiredPruned: 0 }),
  getImprovementSummary: vi.fn().mockResolvedValue({
    schemaVersion: "1.0.0", windowDays: 90, totalEventCount: 7, lastEventAt: "2026-08-20T12:00:00.000Z", eventsByType: [{ eventType: "workflow_started", count: 7 }],
    contributorCount: 5, roleBreakdownSuppressed: true, eventsByRole: null
  }),
  getImprovementConfig: vi.fn().mockResolvedValue({
    schemaVersion: "1.0.0", configVersion: "builtin.v1", source: "builtin", activeReleaseId: null,
    rollbackAvailable: false, layoutDensity: "comfortable", defaultTab: "overview", defaultSort: "updated_desc",
    optionalShortcuts: [], workflowPresentation: "standard"
  })
};

describe("ImprovementSettingsView", () => {
  beforeEach(() => window.localStorage.clear());

  it("shows aggregate-only state and clears the unsent queue on opt-out", async () => {
    const sessionOutbox = outbox();
    render(<ImprovementSettingsView apiClient={api} outbox={sessionOutbox} backendConnected canUpload />);
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(screen.getByText("Suppressed")).toBeInTheDocument();
    expect(screen.getByText("builtin.v1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Enable bounded improvement collection" }));
    expect(sessionOutbox.snapshot()).toEqual({ collectionEnabled: false, queuedCount: 0 });
    await waitFor(() => expect(screen.getByText(/Unsent session events were removed/)).toBeInTheDocument());
  });

  it("keeps events queued when backend admission is unavailable", async () => {
    const sessionOutbox = outbox();
    render(<ImprovementSettingsView apiClient={{}} outbox={sessionOutbox} backendConnected canUpload={false} />);
    await screen.findByText("Disabled");
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(sessionOutbox.snapshot().queuedCount).toBe(1);
    expect(screen.getByText(/stay in this browser session/)).toBeInTheDocument();
  });
});
