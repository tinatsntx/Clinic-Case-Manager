import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type DeskLoopModule = {
  DESK_LOOP_SCENARIOS: ReadonlyArray<{ key: string; action: string; status: string; statusLabel: string; tracking: string }>;
  DeskLoopConfigError: new (message: string) => Error;
  resolveDeskLoopConfig: (env?: Record<string, string | undefined>) => {
    webOrigin: string;
    backendOrigin: string;
    channel: string | null;
    failureScreenshotDir: string | null;
  };
  buildFictionalDeskCase: (runTag: string, index: number) => Record<string, string>;
  newRunTag: (bytes?: Uint8Array) => string;
  trackingBatchEventCount: (postData: string | null) => number | null;
  trackingReceiptFor: (eventCount: number) => Record<string, unknown>;
  DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS: number;
  heldTrackingToSaveMs: (heldAts: readonly number[], saveIssuedAt: number | null) => number | null;
  trackingBatchEvents: (
    postData: string | null
  ) => Array<{ eventType: string | null; workflow: string | null; workflowRunId: string | null }> | null;
  receiveTrackingEventTypes: (status: string) => readonly string[];
  receiveTrackingProgress: (
    batches: ReadonlyArray<ReadonlyArray<{ eventType: string | null; workflow: string | null; workflowRunId: string | null }>>,
    options: { status: string; priorRunIds: Set<string | null> }
  ) => { runId: string | null; missing: string[] };
  assertDeskLoopAudit: (events: unknown, ids: { creatorId: string; receiverId: string }) => void;
  assertReceivedCase: (
    envelope: unknown,
    expected: { status: string; receiverId: string; notBefore: number; notAfter: number }
  ) => void;
  redactDeskLoopMessage: (message: string, values: Set<string>) => string;
};

function loadModule(): Promise<DeskLoopModule> {
  // The desk loop runner is plain Node ESM and intentionally has no web bundle types.
  // @ts-expect-error importing the Node-only clinic desk loop runner for helper tests
  return import("../../scripts/clinic-desk-loop.mjs") as Promise<DeskLoopModule>;
}

const LABEL = "ccm-caseproof-synthetic-staging";
const patientPattern = /^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$/u;

describe("clinic desk loop helpers", () => {
  it("covers close and rework with tracking responding and unavailable", async () => {
    const { DESK_LOOP_SCENARIOS } = await loadModule();
    expect(DESK_LOOP_SCENARIOS.map((scenario) => [scenario.action, scenario.statusLabel, scenario.tracking])).toEqual([
      ["Receive + close", "Completed", "responding"],
      ["Receive + rework", "Rework", "responding"],
      ["Receive + close", "Completed", "unavailable"],
      ["Receive + rework", "Rework", "unavailable"]
    ]);
  });

  it("targets only the labelled loopback synthetic stack", async () => {
    const { resolveDeskLoopConfig, DeskLoopConfigError } = await loadModule();
    expect(resolveDeskLoopConfig({ CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL })).toEqual({
      webOrigin: "http://localhost:5174",
      backendOrigin: "http://localhost:8789",
      channel: null,
      failureScreenshotDir: null
    });
    const ci = resolveDeskLoopConfig({
      CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL,
      CLINIC_DESK_LOOP_BROWSER_CHANNEL: "chrome",
      RUNNER_TEMP: "/tmp/runner"
    });
    expect(ci.channel).toBe("chrome");
    expect(ci.failureScreenshotDir?.replace(/\\/gu, "/")).toBe("/tmp/runner/clinic-desk-loop");

    for (const env of [
      {},
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: "production" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, NODE_ENV: "production" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, CLINIC_DESK_LOOP_BROWSER_CHANNEL: "msedge" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, CLINIC_DESK_LOOP_WEB_URL: "https://clinic.example.invalid" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, CLINIC_DESK_LOOP_BACKEND_URL: "http://10.0.0.5:8789" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, CLINIC_DESK_LOOP_WEB_URL: "http://localhost:5174/cases" },
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: LABEL, CLINIC_DESK_LOOP_BACKEND_URL: "http://localhost:5174" }
    ]) {
      expect(() => resolveDeskLoopConfig(env)).toThrow(DeskLoopConfigError);
    }
  });

  it("builds unique fictional cases that pass the case form validation", async () => {
    const { buildFictionalDeskCase, newRunTag } = await loadModule();
    const tag = newRunTag(new Uint8Array([0, 1, 2, 3, 4, 5]));
    expect(tag).toMatch(/^[A-Z0-9]{6}$/u);
    const cases = [1, 2, 3, 4].map((index) => buildFictionalDeskCase(tag, index));
    for (const item of cases) {
      expect(item.patientIdentifier).toMatch(patientPattern);
      expect(item.patientIdentifier.startsWith("DESKLOOP ")).toBe(true);
      expect(JSON.stringify(item)).not.toMatch(/@|synthetic[-_:]/iu);
    }
    expect(new Set(cases.map((item) => item.patientIdentifier)).size).toBe(4);
    expect(new Set(cases.map((item) => item.doctorCaseId)).size).toBe(4);
    expect(() => buildFictionalDeskCase("bad", 1)).toThrow();
  });

  it("answers a tracking batch with a receipt the web client accepts", async () => {
    const { trackingBatchEventCount, trackingReceiptFor } = await loadModule();
    const batch = JSON.stringify({ schemaVersion: "ccm.improvementEventBatch.v1", events: [{}, {}, {}] });
    expect(trackingBatchEventCount(batch)).toBe(3);
    expect(trackingBatchEventCount("{")).toBeNull();
    expect(trackingBatchEventCount(null)).toBeNull();
    expect(trackingBatchEventCount(JSON.stringify({ schemaVersion: "other", events: [{}] }))).toBeNull();
    expect(trackingBatchEventCount(JSON.stringify({ schemaVersion: "ccm.improvementEventBatch.v1", events: [] }))).toBeNull();
    const receipt = trackingReceiptFor(3);
    expect(Object.keys(receipt).sort()).toEqual(["accepted", "duplicates", "expiredPruned", "schemaVersion"]);
    expect(receipt).toEqual({ schemaVersion: "ccm.improvementEventBatch.v1", accepted: 3, duplicates: 0, expiredPruned: 0 });
    expect(() => trackingReceiptFor(0)).toThrow();
  });

  it("measures real time from the first held tracking request to the case save", async () => {
    const { DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS, heldTrackingToSaveMs } = await loadModule();
    expect(DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS).toBe(500);
    // No tracking held before the save: nothing to bound.
    expect(heldTrackingToSaveMs([], 100)).toBeNull();
    expect(heldTrackingToSaveMs([150, 200], 100)).toBeNull();
    // Measured from the earliest request held before the save; later ones are ignored.
    expect(heldTrackingToSaveMs([40, 10, 300], 100)).toBe(90);
    expect(heldTrackingToSaveMs([1_000], 2_250)).toBeGreaterThan(DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS);
    expect(() => heldTrackingToSaveMs([10], null)).toThrow();
  });

  it("waits for the receive's tracking event types across any number of batches", async () => {
    const { trackingBatchEvents, receiveTrackingEventTypes, receiveTrackingProgress } = await loadModule();
    expect(receiveTrackingEventTypes("completed")).toEqual(["workflow_started", "case_status_changed", "workflow_completed"]);
    expect(receiveTrackingEventTypes("rework")).toEqual(["workflow_started", "case_rework_recorded", "workflow_completed"]);
    expect(() => receiveTrackingEventTypes("at-CDL")).toThrow();

    const event = (eventType: string, workflowRunId: string, workflow = "case_management") => ({
      eventType,
      workflow,
      workflowRunId
    });
    const body = (...events: unknown[]) => JSON.stringify({ schemaVersion: "ccm.improvementEventBatch.v1", events });
    expect(trackingBatchEvents(body(event("workflow_started", "run-1")))).toEqual([event("workflow_started", "run-1")]);
    expect(trackingBatchEvents("{")).toBeNull();

    const prior = new Set<string | null>(["run-0"]);
    const earlier = [event("workflow_started", "run-0"), event("workflow_completed", "run-0")];
    // Nothing from the receive yet: an unrelated earlier run never counts.
    expect(receiveTrackingProgress([earlier], { status: "completed", priorRunIds: prior })).toEqual({
      runId: null,
      missing: ["workflow_started", "case_status_changed", "workflow_completed"]
    });
    // One batch holding all three (resent alongside the earlier run).
    expect(
      receiveTrackingProgress(
        [[...earlier, event("workflow_started", "run-1"), event("case_status_changed", "run-1"), event("workflow_completed", "run-1")]],
        { status: "completed", priorRunIds: prior }
      )
    ).toEqual({ runId: "run-1", missing: [] });
    // Spread over several batches, with resends; the status event is still missing.
    const partial = [[event("workflow_started", "run-1")], [event("workflow_started", "run-1"), event("workflow_completed", "run-1")]];
    expect(receiveTrackingProgress(partial, { status: "rework", priorRunIds: prior })).toEqual({
      runId: "run-1",
      missing: ["case_rework_recorded"]
    });
    expect(
      receiveTrackingProgress([...partial, [event("case_rework_recorded", "run-1")]], { status: "rework", priorRunIds: prior })
    ).toEqual({ runId: "run-1", missing: [] });
    // The wrong status event does not satisfy the receive.
    expect(
      receiveTrackingProgress([...partial, [event("case_status_changed", "run-1")]], { status: "rework", priorRunIds: prior }).missing
    ).toEqual(["case_rework_recorded"]);
    // Other workflows are ignored; two new case runs are ambiguous.
    expect(
      receiveTrackingProgress([[event("workflow_started", "run-x", "case_intake")]], { status: "completed", priorRunIds: prior }).runId
    ).toBeNull();
    expect(() =>
      receiveTrackingProgress([[event("workflow_started", "run-1"), event("workflow_started", "run-2")]], {
        status: "completed",
        priorRunIds: prior
      })
    ).toThrow();
  });

  it("requires one create by the coordinator and one update by the receiver", async () => {
    const { assertDeskLoopAudit } = await loadModule();
    const create = { action: "create", actorId: "actor-a", role: "operator", changedFields: ["status"] };
    const update = {
      action: "update",
      actorId: "actor-b",
      role: "operator",
      changedFields: ["direction", "status", "receivedFromCdlAt", "completedAt"]
    };
    const ids = { creatorId: "actor-a", receiverId: "actor-b" };
    expect(() => assertDeskLoopAudit([update, create], ids)).not.toThrow();
    expect(() => assertDeskLoopAudit([create], ids)).toThrow();
    expect(() => assertDeskLoopAudit([create, { ...update, actorId: "actor-a" }], ids)).toThrow();
    expect(() => assertDeskLoopAudit([create, update], { creatorId: "actor-a", receiverId: "actor-a" })).toThrow();
    expect(() => assertDeskLoopAudit([create, { ...update, changedFields: ["status"] }], ids)).toThrow();
    try {
      assertDeskLoopAudit([create, { ...update, actorId: "actor-z" }], ids);
    } catch (error) {
      expect((error as Error).message).not.toContain("actor-");
    }
  });

  it("checks the saved status, direction, and timestamps of a received case", async () => {
    const { assertReceivedCase } = await loadModule();
    const at = "2026-11-26T15:00:00.000Z";
    const window = { notBefore: Date.parse(at) - 1_000, notAfter: Date.parse(at) + 1_000, receiverId: "actor-b" };
    const envelope = (record: Record<string, unknown>) => ({
      record: { direction: "Incoming", receivedFromCdlAt: at, ...record },
      sync: { syncVersion: 2, updatedByUserId: "actor-b", deletedAt: null }
    });
    expect(() => assertReceivedCase(envelope({ status: "completed", completedAt: at }), { ...window, status: "completed" })).not.toThrow();
    expect(() => assertReceivedCase(envelope({ status: "rework", completedAt: null }), { ...window, status: "rework" })).not.toThrow();
    expect(() => assertReceivedCase(envelope({ status: "rework", completedAt: at }), { ...window, status: "rework" })).toThrow();
    expect(() => assertReceivedCase(envelope({ status: "completed", completedAt: null }), { ...window, status: "completed" })).toThrow();
    expect(() =>
      assertReceivedCase(envelope({ status: "completed", completedAt: at, direction: "Outgoing" }), { ...window, status: "completed" })
    ).toThrow();
    expect(() =>
      assertReceivedCase(envelope({ status: "rework", completedAt: null, receivedFromCdlAt: null }), { ...window, status: "rework" })
    ).toThrow();
  });

  it("redacts case values, tokens, emails, and synthetic actor ids from failure output", async () => {
    const { redactDeskLoopMessage } = await loadModule();
    // Built at runtime so the repository secret scan never sees a token-shaped literal.
    const tokenShaped = ["eyJ" + "a".repeat(12), "b".repeat(12), "c".repeat(12)].join(".");
    const message = redactDeskLoopMessage(
      `DESKLOOP ABC1231, Q1234 seen by synthetic-viewer-staff viewer.synthetic@example.invalid ${tokenShaped}\nsecond line`,
      new Set(["DESKLOOP ABC1231, Q1234"])
    );
    expect(message).toBe("[redacted] seen by [redacted-actor] [redacted-email] [redacted-token]");
  });

  it("prints no case data and keeps screenshots under RUNNER_TEMP only", () => {
    const source = readFileSync(resolve(process.cwd(), "scripts/clinic-desk-loop.mjs"), "utf8");
    expect(source).not.toMatch(/console\.(log|info|debug)/u);
    expect(source).toContain("failureScreenshotDir");
    expect(source).toContain("synthetic staging stack not reachable");
    expect(source).not.toMatch(/upload-artifact|setInputFiles/u);
    // Receive under unavailable tracking runs with the receiver's browser clock paused.
    expect(source).toContain("clock.install()");
    expect(source).toContain("clock.pauseAt(");
    expect(source).not.toMatch(/RECEIVE_TRACKING_POSTS/u);
    // A real-time bound, independent of the browser clock, also applies.
    expect(source).toContain("heldTrackingToSaveMs(");
    expect(source).toContain("DESK_LOOP_STATUS_AFTER_SAVE_MAX_MS");
    expect(source).toContain("!(await pill.isVisible())");
    expect(source).toContain("performance.now() - saveRespondedAt");
    expect(source).toContain("DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS");
    // The desk loop finds the new case form by its grid class.
    expect(source).toContain('page.locator(".form-grid")');
    const caseForm = readFileSync(resolve(process.cwd(), "src/pages/CaseFormPage.tsx"), "utf8");
    expect(caseForm).toMatch(/className="form-grid"/u);
  });
});
