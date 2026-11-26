import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";

const event = {
  schemaVersion: "ccm.improvementEvent.v1",
  eventId: "00000000-0000-4000-8000-000000000001",
  workflowRunId: "00000000-0000-4000-8000-000000000002",
  occurredAt: "2026-08-20T12:00:00.000Z",
  appSurface: "caseproof",
  workflow: "synthetic_vision",
  stage: "ai_review",
  eventType: "ai_requested",
  appVersion: "caseproof-web.v1",
  buildVersion: "web.local",
  configurationVersion: "caseproof.syntheticVisionDemo.v1",
  promptVersion: "caseproof.syntheticVisionPrompt.v1"
} as const;

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) };
}

function client() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "synthetic-admin", role: "admin", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

describe("ApiClient bounded improvement", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("posts only the exact versioned batch and accepts a complete receipt", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, {
      schemaVersion: "ccm.improvementEventBatch.v1", accepted: 1, duplicates: 0, expiredPruned: 0
    }));
    await expect(client().postImprovementEvents?.({ schemaVersion: "ccm.improvementEventBatch.v1", events: [event] })).resolves.toMatchObject({ accepted: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://test.local/v1/improvement/events/batch");
    expect(JSON.parse(String(init.body))).toEqual({ schemaVersion: "ccm.improvementEventBatch.v1", events: [event] });
    expect(JSON.stringify(init.body)).not.toMatch(/account|actor|patient|image|ocr|note|raw/i);
  });

  it("passes the caller's abort signal to fetch for the tracking POST", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, {
      schemaVersion: "ccm.improvementEventBatch.v1", accepted: 1, duplicates: 0, expiredPruned: 0
    }));
    const controller = new AbortController();
    await client().postImprovementEvents?.({ schemaVersion: "ccm.improvementEventBatch.v1", events: [event] }, { signal: controller.signal });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://test.local/v1/improvement/events/batch");
    expect(init.signal).toBe(controller.signal);
  });

  it("does not treat an incomplete receipt as successful", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, {
      schemaVersion: "ccm.improvementEventBatch.v1", accepted: 0, duplicates: 0, expiredPruned: 0
    }));
    await expect(client().postImprovementEvents?.({ schemaVersion: "ccm.improvementEventBatch.v1", events: [event] })).rejects.toThrow("Incomplete improvement event receipt");
  });

  it("parses aggregate-only summary and fixed runtime configuration", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", windowDays: 90, totalEventCount: 3, lastEventAt: "2026-08-20T12:00:00.000Z",
        eventsByType: [{ eventType: "ai_requested", count: 3 }], contributorCount: 5,
        roleBreakdownSuppressed: true, eventsByRole: null
      }))
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", configVersion: "builtin.v1", source: "builtin", activeReleaseId: null,
        rollbackAvailable: false, layoutDensity: "comfortable", defaultTab: "overview", defaultSort: "updated_desc",
        optionalShortcuts: [], workflowPresentation: "standard"
      }));
    await expect(client().getImprovementSummary?.()).resolves.toMatchObject({ totalEventCount: 3, eventsByRole: null });
    await expect(client().getImprovementConfig?.()).resolves.toMatchObject({ configVersion: "builtin.v1", rollbackAvailable: false });
  });

  it("rejects unknown or contradictory aggregate rows instead of normalizing them", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", windowDays: 90, totalEventCount: 1, lastEventAt: "2026-08-20T12:00:00.000Z",
        eventsByType: [{ eventType: "unbounded_event", count: 1 }], contributorCount: 1,
        roleBreakdownSuppressed: true, eventsByRole: null
      }))
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", windowDays: 90, totalEventCount: 1, lastEventAt: "2026-08-20T12:00:00.000Z",
        eventsByType: [{ eventType: "ai_requested", count: 1 }], contributorCount: 4,
        roleBreakdownSuppressed: false, eventsByRole: [{ role: "owner", count: 1 }]
      }))
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", windowDays: 90, totalEventCount: 1, lastEventAt: "2026-08-20T12:00:00.000Z",
        eventsByType: [{ eventType: "ai_requested", count: 1 }], contributorCount: 5,
        roleBreakdownSuppressed: false, eventsByRole: null
      }));
    await expect(client().getImprovementSummary?.()).rejects.toThrow("Malformed improvement summary");
    await expect(client().getImprovementSummary?.()).rejects.toThrow("Contradictory improvement summary");
    await expect(client().getImprovementSummary?.()).rejects.toThrow("Contradictory improvement summary");
  });

  it("rejects extra keys and invalid builtin/release rollback relationships", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(202, {
        schemaVersion: "ccm.improvementEventBatch.v1", accepted: 1, duplicates: 0, expiredPruned: 0, accountId: "leak"
      }))
      .mockResolvedValueOnce(jsonResponse(200, {
        schemaVersion: "1.0.0", configVersion: "builtin.v1", source: "builtin", activeReleaseId: "00000000-0000-4000-8000-000000000003",
        rollbackAvailable: true, layoutDensity: "comfortable", defaultTab: "overview", defaultSort: "updated_desc",
        optionalShortcuts: [], workflowPresentation: "standard"
      }));
    await expect(client().postImprovementEvents?.({ schemaVersion: "ccm.improvementEventBatch.v1", events: [event] })).rejects.toThrow("Malformed improvement event receipt");
    await expect(client().getImprovementConfig?.()).rejects.toThrow("Contradictory improvement configuration");
  });
});
