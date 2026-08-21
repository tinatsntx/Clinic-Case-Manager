import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isImprovementEventEnvelopeV1, isStrictIsoOffsetDateTime } from "./contracts";
import {
  createImprovementWorkflowRunId,
  IMPROVEMENT_COLLECTION_STORAGE_KEY,
  SessionImprovementOutbox,
  SESSION_IMPROVEMENT_EVENT_LIMIT
} from "./sessionImprovementOutbox";

function runId(): string {
  const value = createImprovementWorkflowRunId();
  if (!value) throw new Error("Test browser lacks secure crypto");
  return value;
}

function event(workflowRunId = runId()) {
  return {
    workflowRunId,
    appSurface: "web" as const,
    workflow: "case_management" as const,
    stage: "persistence" as const,
    eventType: "workflow_started" as const,
    appVersion: "ccm-web.v1",
    buildVersion: "web.local",
    configurationVersion: "builtin.v1"
  };
}

describe("SessionImprovementOutbox", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("starts opted in, remains memory-only, and clears unsent events on opt-out", () => {
    const outbox = new SessionImprovementOutbox();
    const queued = outbox.enqueue(event());
    expect(queued).toMatchObject({ schemaVersion: "ccm.improvementEvent.v1", appSurface: "web" });
    expect(outbox.snapshot()).toEqual({ collectionEnabled: true, queuedCount: 1 });

    outbox.setCollectionEnabled(false);
    expect(outbox.snapshot()).toEqual({ collectionEnabled: false, queuedCount: 0 });
    expect(outbox.enqueue(event())).toBeNull();
  });

  it("rejects identity-bearing or arbitrary payload keys before queueing", () => {
    const outbox = new SessionImprovementOutbox();
    expect(() => outbox.enqueue({ ...event(), accountId: "not-allowed" } as never)).toThrow("Rejected unsafe improvement event");
    expect(() => outbox.enqueue({ ...event(), outcomeCode: "raw patient note" } as never)).toThrow("Rejected unsafe improvement event");
    expect(() => outbox.enqueue({ ...event(), eventType: "configuration_safety_failed" } as never)).toThrow("Rejected unsafe improvement event");
    expect(() => outbox.enqueue({ ...event(), configurationVersion: "Jane_Doe" } as never)).toThrow("Rejected unsafe improvement event");
    expect(outbox.snapshot().queuedCount).toBe(0);
  });

  it("fails closed when the browser has no cryptographically secure UUID source", () => {
    vi.stubGlobal("crypto", undefined);
    const outbox = new SessionImprovementOutbox();
    expect(createImprovementWorkflowRunId()).toBeNull();
    expect(outbox.enqueue(event("00000000-0000-4000-8000-000000000001"))).toBeNull();
  });

  it("accepts only the backend's strict ISO-8601 timestamp form", () => {
    expect(isStrictIsoOffsetDateTime("2026-08-20T12:00:00.000Z")).toBe(true);
    expect(isStrictIsoOffsetDateTime("2026-08-20T12:00:00+05:30")).toBe(true);
    expect(isStrictIsoOffsetDateTime("2026-08-20 12:00:00Z")).toBe(false);
    expect(isStrictIsoOffsetDateTime("2026-02-30T12:00:00Z")).toBe(false);
    expect(isImprovementEventEnvelopeV1({ ...event(), schemaVersion: "ccm.improvementEvent.v1", eventId: runId(), occurredAt: "2026-08-20 12:00:00Z" })).toBe(false);
  });

  it("persists only the collection choice and clears queued events on opt-out", () => {
    const first = new SessionImprovementOutbox();
    first.enqueue(event());
    first.setCollectionEnabled(false);
    expect(first.snapshot()).toEqual({ collectionEnabled: false, queuedCount: 0 });
    expect(window.localStorage.getItem(IMPROVEMENT_COLLECTION_STORAGE_KEY)).toBe("false");

    const afterReload = new SessionImprovementOutbox();
    expect(afterReload.snapshot()).toEqual({ collectionEnabled: false, queuedCount: 0 });
    afterReload.setCollectionEnabled(true);
    expect(window.localStorage.getItem(IMPROVEMENT_COLLECTION_STORAGE_KEY)).toBe("true");
    expect(new SessionImprovementOutbox().snapshot()).toEqual({ collectionEnabled: true, queuedCount: 0 });
  });

  it("bounds the session queue and acknowledges only accepted ids", () => {
    const outbox = new SessionImprovementOutbox();
    const events = Array.from({ length: SESSION_IMPROVEMENT_EVENT_LIMIT + 2 }, () => outbox.enqueue(event())!);
    expect(outbox.snapshot().queuedCount).toBe(SESSION_IMPROVEMENT_EVENT_LIMIT);
    expect(outbox.batch()[0]?.eventId).toBe(events[2]?.eventId);

    outbox.acknowledge([events[2]!.eventId]);
    expect(outbox.snapshot().queuedCount).toBe(SESSION_IMPROVEMENT_EVENT_LIMIT - 1);
  });
});
