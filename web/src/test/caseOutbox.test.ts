/**
 * caseOutbox.test.ts
 *
 * Unit tests for the offline case outbox.
 *
 * Controlled request and transaction events prove that a successful request
 * alone is never treated as a durable save.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { BackendAuthMode, CDLCaseSyncEnvelope } from "../types";
import { outboxScopeKey } from "../offline/outboxScope";
import { inspectLegacyOutbox, moveLegacyCases } from "../offline/legacyCaseOutbox";
import { replayQueued } from "../offline/outboxReplay";
import { ApiError, createApiClient, type ApiClient } from "../api/client";
import { makeFakeIndexedDB } from "./fakeIndexedDB";

// ── Helpers ────────────────────────────────────────────────────────────────

const syntheticEnvelope: CDLCaseSyncEnvelope = {
  contractVersion: 1,
  recordType: "cdlCaseLog",
  record: {
    id: "00000000-0000-0000-0000-000000009901",
    caseDate: "2026-06-01T10:00:00.000Z",
    direction: "Outgoing",
    status: "intake",
    providerName: "Synthetic Provider Outbox",
    patientIdentifier: "OUTBOX, O0001",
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

// ── Tests: no-op path (jsdom without IndexedDB) ───────────────────────────

describe("caseOutbox - unavailable storage", () => {
  it("rejects every operation instead of pretending data was saved or the queue is empty", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-scope");

    await expect(outbox.enqueue(syntheticEnvelope)).rejects.toThrow("unavailable");
    await expect(outbox.listQueued()).rejects.toThrow("unavailable");
    await expect(outbox.remove(1)).rejects.toThrow("unavailable");
    await expect(outbox.count()).rejects.toThrow("unavailable");
  });
});

// ── Tests: real IndexedDB path via shim ───────────────────────────────────

describe("caseOutbox – in-memory shim path", () => {
  let originalIndexedDB: IDBFactory | undefined;

  beforeEach(() => {
    originalIndexedDB = window.indexedDB;
    // Replace with our shim
    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      writable: true,
      value: makeFakeIndexedDB()
    });
    // Clear module cache so openOutbox picks up the new indexedDB state.
    vi.resetModules();
  });

  afterEach(() => {
    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      writable: true,
      value: originalIndexedDB
    });
    vi.resetModules();
  });

  it("enqueue adds an item that appears in listQueued", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-test-scope");

    const id = await outbox.enqueue(syntheticEnvelope);
    expect(typeof id).toBe("number");

    const items = await outbox.listQueued();
    expect(items).toHaveLength(1);
    expect(items[0]?.envelope.record.patientIdentifier).toBe("OUTBOX, O0001");
    expect(items[0]?.queuedAt).toBeTruthy();
  });

  it("upgrades version 1 in place, preserving the queued create and its ID", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const name = "ccm-case-outbox-upgrade-scope";
    const open = window.indexedDB.open(name, 1);
    const queuedAt = "2026-06-01T10:00:00.000Z";
    await new Promise<void>((resolve, reject) => {
      open.onupgradeneeded = () => open.result
        .createObjectStore("queued-creates", { keyPath: "id", autoIncrement: true })
        .add({ envelope: syntheticEnvelope, queuedAt });
      open.onsuccess = () => { open.result.close(); resolve(); };
      open.onerror = () => reject(open.error);
    });
    expect(await openOutbox("upgrade-scope").listQueued()).toEqual([
      { id: 1, kind: "create", envelope: syntheticEnvelope, queuedAt }
    ]);
    expect(await window.indexedDB.databases()).toContainEqual({ name, version: 2 });
  });

  it("replaces an edit in place and preserves the original base and newer revision", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-scope");
    const payload = { ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, baseSyncVersion: 4 } };
    const saved = await outbox.enqueueUpdate(payload, null);
    const [first] = await outbox.listUpdates();
    expect(await outbox.enqueueUpdate({
      ...payload,
      record: { ...payload.record, caseType: "Fictional bridge" },
      sync: { ...payload.sync, baseSyncVersion: 6 }
    }, first!.revision)).toEqual(saved);
    const id = first!.id;
    expect(saved).toEqual({ kind: "saved", id });
    expect(await outbox.changeUpdate(first!, "remove")).toBe(false);
    expect(await outbox.listUpdates()).toMatchObject([{
      id, status: "pending", baseSyncVersion: 4,
      envelope: { record: { caseType: "Fictional bridge" }, sync: { baseSyncVersion: 4 } }
    }]);
  });

  it.each(["pending", "conflicted"] as const)("does not replace a %s edit from a server or stale baseline", async (status) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("mismatched-edit");
    const peer = openOutbox(outbox.scopeKey);
    await peer.enqueueUpdate(syntheticEnvelope, null);
    if (status === "conflicted") {
      const [pending] = await peer.listUpdates();
      await peer.changeUpdate(pending!, status);
    }
    const [queued] = await peer.listUpdates();
    const stalePayload = { ...syntheticEnvelope, record: { ...syntheticEnvelope.record, caseType: "Fictional stale draft" } };
    for (const revision of [null, "older-revision"]) {
      expect(await outbox.enqueueUpdate(stalePayload, revision)).toEqual({ kind: "revision-mismatch", current: queued });
      expect(await outbox.listUpdates()).toEqual([queued]);
    }
  });

  it("only restores an exact deleted snapshot and preserves its queued edit", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("restore-edit");
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const [pending] = await outbox.listUpdates();
    expect(await outbox.changeUpdate(pending!, "restore")).toBe(false);
    expect(await outbox.changeUpdate(pending!, "deleted")).toBe(true);
    const [deleted] = await outbox.listUpdates();
    expect(await outbox.changeUpdate({ ...deleted!, revision: pending!.revision }, "restore")).toBe(false);
    expect(await outbox.changeUpdate(deleted!, "restore")).toBe(true);
    expect(await outbox.changeUpdate(deleted!, "remove")).toBe(false);
    expect(await outbox.listUpdates()).toEqual([{ ...deleted, status: "conflicted" }]);
  });

  it("limits approval for a new server version to the reviewed edit", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-reviewed");
    const payload = { ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, baseSyncVersion: 4 } };
    await outbox.enqueueUpdate(payload, null);
    const [pending] = await outbox.listUpdates();
    expect(await outbox.changeUpdate(pending!, "conflicted")).toBe(true);
    const [conflicted] = await outbox.listUpdates();
    expect(await outbox.changeUpdate(conflicted!, 6)).toBe(true);
    expect(await outbox.listUpdates()).toMatchObject([{
      baseSyncVersion: 4, reviewedBaseSyncVersion: 6, status: "pending"
    }]);

    const [reviewed] = await outbox.listUpdates();
    await outbox.enqueueUpdate({ ...payload, record: { ...payload.record, caseType: "Unreviewed bridge" } }, reviewed!.revision);
    const [replacement] = await outbox.listUpdates();
    expect(replacement?.reviewedBaseSyncVersion).toBeUndefined();
    const updateCase = vi.fn().mockResolvedValue(payload);
    await replayQueued({ updateCase } as unknown as ApiClient, outbox, undefined, undefined, true);
    expect(updateCase).toHaveBeenCalledWith(payload.record.id, expect.objectContaining({
      record: expect.objectContaining({ caseType: "Unreviewed bridge" }),
      sync: expect.objectContaining({ baseSyncVersion: 4 })
    }), expect.any(Object));
  });

  it.each([false, true])("holds pre-S0 rows and sends the later create (flag on: %s)", async (flag) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = "synthetic-mixed-build";
    const outbox = openOutbox(scope);
    const open = window.indexedDB.open(`ccm-case-outbox-${scope}`, 2);
    await new Promise<void>((resolve, reject) => {
      open.onupgradeneeded = () => open.result.createObjectStore("queued-creates", { keyPath: "id", autoIncrement: true });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("queued-creates", "readwrite");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        const store = tx.objectStore("queued-creates");
        for (const status of ["pending", "reviewed-pending", "conflicted", "rejected", "deleted"]) {
          const caseId = "synthetic-" + status;
          store.add({
            kind: "update", caseId, baseSyncVersion: 3,
            status: status === "reviewed-pending" ? "pending" : status,
            ...(status === "reviewed-pending" ? { reviewedBaseSyncVersion: 7 } : {}),
            revision: caseId,
            queuedAt: "2026-06-01T10:00:00.000Z",
            envelope: { ...syntheticEnvelope, record: { ...syntheticEnvelope.record, id: caseId } }
          });
        }
      };
    });
    const held = await outbox.listQueued();
    await outbox.enqueue(syntheticEnvelope);
    const fetch = vi.fn(async (_url: unknown, _options: RequestInit) =>
      new Response(JSON.stringify(syntheticEnvelope), { status: 201 }));
    const client = createApiClient({
      baseUrl: "https://backend.synthetic.invalid",
      devAuthEnabled: false,
      authMode: "token",
      getSession: () => null
    });
    vi.stubGlobal("fetch", fetch);
    try {
      expect(await replayQueued(client, outbox, undefined, undefined, flag)).toMatchObject({ sent: 1, remaining: 5 });
      expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual(["POST"]);
      expect(await openOutbox(scope).listQueued()).toEqual(held);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("holds an acknowledged revision when cleanup is retried with offline editing off", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-held-cleanup");
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const held = await outbox.listUpdates();
    const change = vi.spyOn(outbox, "changeUpdate").mockRejectedValueOnce(new Error("Synthetic storage failure"));
    const updateCase = vi.fn().mockResolvedValue(syntheticEnvelope);
    const createCase = vi.fn().mockResolvedValue(syntheticEnvelope);
    const api = { updateCase, createCase } as unknown as ApiClient;
    await expect(replayQueued(api, outbox, undefined, undefined, true)).rejects.toMatchObject({ partial: { sent: 1 } });
    change.mockClear();
    updateCase.mockClear();
    await outbox.enqueue(syntheticEnvelope);
    expect(await replayQueued(api, outbox)).toMatchObject({ sent: 1, alreadySent: 0, remaining: 1 });
    expect(change).not.toHaveBeenCalled();
    expect(updateCase).not.toHaveBeenCalled();
    expect(await outbox.listQueued()).toEqual(held);
  });

  it("replays an update with the original base and preserves order with queued creates", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-replay");
    const payload = { ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, baseSyncVersion: 4 } };
    await outbox.enqueueUpdate(payload, null);
    await outbox.enqueue(syntheticEnvelope);
    const [original] = await outbox.listUpdates();
    await outbox.enqueueUpdate({ ...payload, sync: { ...payload.sync, baseSyncVersion: 8 } }, original!.revision);
    const updateCase = vi.fn().mockResolvedValue(payload);
    const createCase = vi.fn().mockResolvedValue(syntheticEnvelope);
    expect(await replayQueued({ updateCase, createCase } as unknown as ApiClient, outbox, undefined, undefined, true)).toMatchObject({
      sent: 2, remaining: 0
    });
    expect(updateCase).toHaveBeenCalledWith(payload.record.id, expect.objectContaining({
      sync: expect.objectContaining({ baseSyncVersion: 4, syncVersion: 4 })
    }), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(updateCase.mock.invocationCallOrder[0]).toBeLessThan(createCase.mock.invocationCallOrder[0]!);
  });

  it("preserves a peer revision that replaces an acknowledged edit before cleanup retries", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = "replaced-before-cleanup";
    const outbox = openOutbox(scope);
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const [first] = await outbox.listUpdates();
    const failedRemoval = vi.spyOn(outbox, "changeUpdate").mockRejectedValue(new Error("Synthetic storage failure"));
    const updateCase = vi.fn().mockResolvedValue(syntheticEnvelope);
    const api = { updateCase } as unknown as ApiClient;
    await expect(replayQueued(api, outbox, undefined, undefined, true)).rejects.toMatchObject({ partial: { sent: 1 } });
    expect(failedRemoval).toHaveBeenCalledWith(first, "remove");

    const peer = openOutbox(scope);
    const replacement = { ...syntheticEnvelope, record: { ...syntheticEnvelope.record, product: "Peer product" } };
    await peer.enqueueUpdate(replacement, first!.revision);
    const [current] = await peer.listUpdates();
    expect(current.revision).not.toBe(first.revision);
    updateCase.mockRejectedValue(new ApiError(409, { serverRecord: syntheticEnvelope, conflictingFields: ["product"] }));
    expect(await replayQueued(api, peer, undefined, undefined, true)).toMatchObject({ sent: 0, updateConflicts: 1, remaining: 1 });
    expect(updateCase).toHaveBeenCalledTimes(2);
    expect(updateCase).toHaveBeenLastCalledWith(current.caseId, current.envelope, expect.any(Object));
    expect(await peer.listUpdates()).toMatchObject([{ status: "conflicted", envelope: { record: replacement.record } }]);
  });

  it.each([
    { identical: true, base: 1 }, { identical: true, base: 4 }, { identical: false, base: 1 }
  ])("reconciles only an identical pending update after reload (identical=$identical, base=$base)", async ({ identical, base }) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = "acknowledged-before-reload";
    const payload = { ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, baseSyncVersion: 1 } };
    const outbox = openOutbox(scope);
    await outbox.enqueueUpdate(payload, null);
    if (base !== payload.sync.baseSyncVersion) {
      const [pending] = await outbox.listUpdates();
      await outbox.changeUpdate(pending, "conflicted");
      const [conflicted] = await outbox.listUpdates();
      await outbox.changeUpdate(conflicted, base);
    }
    const reopened = openOutbox(scope);
    const record = identical ? syntheticEnvelope.record : { ...syntheticEnvelope.record, product: "Different product" };
    const serverRecord = { ...payload, record, sync: { ...payload.sync, baseSyncVersion: base, syncVersion: base + 1 } };
    const updateCase = vi.fn().mockRejectedValue(new ApiError(409, {
      code: "sync_conflict", serverRecord, conflictingFields: []
    }));
    const result = await replayQueued({ updateCase } as unknown as ApiClient, reopened, undefined, undefined, true);
    if (base !== payload.sync.baseSyncVersion) {
      expect(result).toMatchObject({ sent: 0, alreadySent: 0, remaining: 1 });
      expect(updateCase).not.toHaveBeenCalled();
      expect(await reopened.listUpdates()).toMatchObject([{ status: "pending", reviewedBaseSyncVersion: base }]);
    } else if (identical) {
      expect(result).toEqual({ sent: 0, alreadySent: 1, conflicts: 0, remaining: 0 });
      expect(await reopened.listUpdates()).toEqual([]);
    } else {
      expect(result).toMatchObject({ alreadySent: 0, updateConflicts: 1, remaining: 1 });
      expect(await reopened.listUpdates()).toMatchObject([{ status: "conflicted", envelope: { record: syntheticEnvelope.record } }]);
    }
  });

  it.each([
    ["updatedAt", { updatedAt: "2026-06-01T10:01:00.000Z" }],
    ["lastSyncedAt", { lastSyncedAt: "2026-06-01T10:00:00.000Z" }],
    ["updateSource", { updateSource: "iphone" }],
    ["sourceDeviceId", { sourceDeviceId: "other-device" }],
    ["updatedByUserId", { updatedByUserId: "other-operator" }],
    ["version", { baseSyncVersion: 2, syncVersion: 3 }]
  ] as const)("keeps the queued edit conflicted after reload when the matching case differs in %s", async (_field, difference) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = "peer-saved-same-product";
    const payload = {
      ...syntheticEnvelope,
      record: { ...syntheticEnvelope.record, product: "Synthetic crown" },
      sync: { ...syntheticEnvelope.sync, baseSyncVersion: 1, updatedAt: "2026-06-01T10:02:00.000Z" }
    };
    await openOutbox(scope).enqueueUpdate(payload, null);
    const reopened = openOutbox(scope);
    const serverRecord = { ...payload, sync: { ...payload.sync, syncVersion: 2, ...difference } };
    const updateCase = vi.fn().mockRejectedValue(new ApiError(409, {
      code: "sync_conflict", serverRecord, conflictingFields: []
    }));

    expect(await replayQueued({ updateCase } as unknown as ApiClient, reopened, undefined, undefined, true)).toMatchObject({
      alreadySent: 0, updateConflicts: 1, remaining: 1
    });
    expect(await reopened.listUpdates()).toMatchObject([{ status: "conflicted", envelope: payload }]);
  });

  it.each([
    [409, "conflicted", "updateConflicts"],
    [404, "deleted", "deletedUpdates"],
    [400, "rejected", "rejectedUpdates"],
    [403, "rejected", "rejectedUpdates"],
    [422, "rejected", "rejectedUpdates"]
  ] as const)("retains a %s update as %s and sends the later create", async (status, state, countKey) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-held");
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    await outbox.enqueue(syntheticEnvelope);
    const updateCase = vi.fn().mockRejectedValue(new ApiError(status, null));
    const createCase = vi.fn().mockResolvedValue(syntheticEnvelope);
    const api = { updateCase, createCase } as unknown as ApiClient;
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 1, remaining: 1, [countKey]: 1 });
    expect(createCase).toHaveBeenCalledOnce();
    expect(await outbox.listUpdates()).toMatchObject([{ status: state, envelope: { record: syntheticEnvelope.record } }]);
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 0, remaining: 1 });
    expect(updateCase).toHaveBeenCalledOnce();
  });

  it.each([400, 403, 404, 422])("retains a rejected create after %s, sends later work and discards only the rejected create", async (status) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("create-held");
    const id = await outbox.enqueue(syntheticEnvelope);
    const later = await outbox.enqueue(syntheticEnvelope);
    expect(await outbox.changeCreate(later, "discard")).toBe(false);
    const createCase = vi.fn().mockRejectedValueOnce(new ApiError(status, null)).mockResolvedValue(syntheticEnvelope);
    const api = { createCase } as unknown as ApiClient;

    expect(await replayQueued(api, outbox, undefined, undefined, true)).toEqual({ sent: 1, alreadySent: 0, conflicts: 0, rejectedCreates: 1, remaining: 1 });
    const reopened = openOutbox("create-held");
    expect(await reopened.listQueued()).toMatchObject([{ id, status: "rejected", envelope: syntheticEnvelope }]);
    expect(await replayQueued(api, reopened, undefined, undefined, true)).toMatchObject({ sent: 0, remaining: 1 });
    expect(createCase).toHaveBeenCalledTimes(2);
    expect(await reopened.changeCreate(id, "discard")).toBe(true);
    expect(await reopened.count()).toBe(0);
  });

  it.each([401, 408, 429])("keeps a %s create pending for a later retry", async (status) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("create-unjudged");
    await outbox.enqueue(syntheticEnvelope);
    const pending = await outbox.listQueued();
    const createCase = vi.fn().mockRejectedValueOnce(new ApiError(status, null)).mockResolvedValue(syntheticEnvelope);
    const api = { createCase } as unknown as ApiClient;

    const first = await replayQueued(api, outbox, undefined, undefined, true);
    expect(first).toMatchObject({ sent: 0, remaining: 1 });
    expect(first.rejectedCreates).toBeUndefined();
    expect(first.retryableFailure ?? false).toBe(status !== 401);
    expect(await outbox.listQueued()).toEqual(pending);
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 1, remaining: 0 });
    expect(createCase.mock.calls[1]?.[0]).toEqual(createCase.mock.calls[0]?.[0]);
  });

  it("sends a corrected edit of a rejected change once more", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-rejected-corrected");
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const updateCase = vi.fn()
      .mockRejectedValueOnce(new ApiError(422, null))
      .mockResolvedValue(syntheticEnvelope);
    const api = { updateCase } as unknown as ApiClient;
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ rejectedUpdates: 1, remaining: 1 });
    const [rejected] = await outbox.listUpdates();
    expect(rejected).toMatchObject({ status: "rejected" });
    const corrected = { ...syntheticEnvelope, record: { ...syntheticEnvelope.record, caseType: "Corrected synthetic crown" } };
    expect(await outbox.enqueueUpdate(corrected, rejected!.revision)).toMatchObject({ kind: "saved" });
    expect(await outbox.listUpdates()).toMatchObject([{ status: "pending", envelope: { record: { caseType: "Corrected synthetic crown" } } }]);
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 1, remaining: 0 });
    expect(updateCase).toHaveBeenCalledTimes(2);
  });

  it.each([401, 408])("keeps a %s update pending for a later retry", async (status) => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox(`edit-unjudged-${status}`);
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const updateCase = vi.fn().mockRejectedValueOnce(new ApiError(status, null)).mockResolvedValue(syntheticEnvelope);
    const api = { updateCase } as unknown as ApiClient;
    const first = await replayQueued(api, outbox, undefined, undefined, true);
    expect(first).toMatchObject({ sent: 0, remaining: 1 });
    expect(first.retryableFailure ?? false).toBe(status === 408);
    expect(await outbox.listUpdates()).toMatchObject([{ status: "pending" }]);
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 1, remaining: 0 });
  });

  it("keeps paused updates pending and retries them unchanged", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("edit-paused");
    await outbox.enqueueUpdate(syntheticEnvelope, null);
    const updateCase = vi.fn()
      .mockRejectedValueOnce(new ApiError(503, { error: "writes_paused" }))
      .mockResolvedValue(syntheticEnvelope);
    const api = { updateCase } as unknown as ApiClient;
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ remaining: 1, retryableFailure: true, writesPaused: true });
    expect(await outbox.listUpdates()).toMatchObject([{ status: "pending", baseSyncVersion: 0 }]);
    expect(await replayQueued(api, outbox, undefined, undefined, true)).toMatchObject({ sent: 1, remaining: 0 });
    expect(updateCase.mock.calls[1]?.slice(0, 2)).toEqual(updateCase.mock.calls[0]?.slice(0, 2));
  });

  it("remove deletes the item so count returns 0", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-test-scope");

    const id = await outbox.enqueue(syntheticEnvelope);
    expect(await outbox.count()).toBe(1);

    await outbox.remove(id);
    expect(await outbox.count()).toBe(0);
    const items = await outbox.listQueued();
    expect(items).toHaveLength(0);
  });

  it("count reflects the number of queued items", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-count-scope");

    expect(await outbox.count()).toBe(0);
    await outbox.enqueue(syntheticEnvelope);
    expect(await outbox.count()).toBe(1);
    await outbox.enqueue({ ...syntheticEnvelope });
    expect(await outbox.count()).toBe(2);
  });

  it("separate scope keys produce independent queues", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const outboxA = openOutbox("scope-a");
    const outboxB = openOutbox("scope-b");

    await outboxA.enqueue(syntheticEnvelope);
    expect(await outboxA.count()).toBe(1);
    expect(await outboxB.count()).toBe(0);
  });

  it("preserves distinct backends, auth modes and accounts in independent v2 queues", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scopes: Array<[string, BackendAuthMode, string]> = [
      ["https://synthetic.invalid/path", "oidc", "operator"],
      ["https://synthetic.invalid:444/path", "oidc", "operator"],
      ["https://synthetic.invalid/Path", "oidc", "operator"],
      ["https://synthetic.invalid/path|a", "oidc", "operator"],
      ["https://synthetic.invalid/path:a", "oidc", "operator"],
      ["https://synthetic.invalid/path%a", "oidc", "operator"],
      ["https://synthetic.invalid/path%7Ca", "oidc", "operator"],
      ["https://synthetic.invalid/path", "oidc", "operator|:"],
      ["https://synthetic.invalid/path", "oidc", "operator|%3A"],
      ["https://synthetic.invalid/path", "oidc", "operator%7C:"],
      ["https://synthetic.invalid/path", "token", "operator"],
      ["https://synthetic.invalid/path", "dev", "operator"],
      ["https://synthetic.invalid/long-common-prefix/a", "oidc", "operator"],
      ["https://synthetic.invalid/long-common-prefix/b", "oidc", "operator"]
    ];
    const keys = scopes.map(([url, mode, user]) => outboxScopeKey(url, mode, user));
    expect(new Set(keys).size).toBe(scopes.length);

    await openOutbox(keys[0]).enqueue(syntheticEnvelope);
    for (const key of keys.slice(1)) {
      expect(await openOutbox(key).count()).toBe(0);
    }
    expect(await openOutbox(keys[0]).count()).toBe(1);
  });

  it("finds queued cases after cosmetic URL changes", async () => {
    const { openOutbox } = await import("../offline/caseOutbox");
    const scope = (url: string) => outboxScopeKey(url, "oidc", "synthetic-operator");
    await openOutbox(scope("https://synthetic.invalid/path")).enqueue(syntheticEnvelope);
    const sameQueue = openOutbox(scope("HTTPS://SYNTHETIC.invalid:443/path/"));
    expect(await sameQueue.count()).toBe(1);
  });

  describe("legacy rollout recovery", () => {
    async function legacyQueues() {
      const { openLegacyOutbox, openOutbox } = await import("../offline/caseOutbox");
      const apiUrl = "https://synthetic.invalid";
      const userId = "synthetic-operator";
      // Seed the name used by the older build independently of the reader.
      const open = window.indexedDB.open("ccm-case-outbox-https---synthetic-invalid-synthetic-operator", 1);
      await new Promise<void>((resolve, reject) => {
        open.onupgradeneeded = () => open.result.createObjectStore("queued-creates", { keyPath: "id", autoIncrement: true });
        open.onsuccess = () => { open.result.close(); resolve(); };
        open.onerror = () => reject(open.error);
      });
      const oldTab = openLegacyOutbox(apiUrl, userId);
      const legacy = openLegacyOutbox(apiUrl, userId);
      const v2 = openOutbox(outboxScopeKey(apiUrl, "oidc", userId));
      return { oldTab, legacy, v2, userId };
    }

    it("rolls back database creation when the legacy database is missing", async () => {
      const createObjectStore = vi.fn();
      const open = vi.fn(() => {
        const request: {
          result: { createObjectStore: typeof createObjectStore };
          error?: DOMException;
          onupgradeneeded?: (event: { oldVersion: number }) => void;
          onerror?: () => void;
          transaction: { abort(): void };
        } = {
          result: { createObjectStore },
          transaction: {
            abort() {
              request.error = new DOMException("Synthetic upgrade rolled back", "AbortError");
              queueMicrotask(() => request.onerror?.());
            }
          }
        };
        queueMicrotask(() => request.onupgradeneeded?.({ oldVersion: 0 }));
        return request;
      });
      Object.defineProperty(window, "indexedDB", { configurable: true, value: { open } });
      const { openLegacyOutbox } = await import("../offline/caseOutbox");
      const legacy = openLegacyOutbox("https://synthetic.invalid", "synthetic-operator");
      expect(await legacy.listQueued()).toEqual([]);
      expect(await legacy.count()).toBe(0);
      expect(createObjectStore).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledTimes(2);
      expect(open).toHaveBeenCalledWith("ccm-case-outbox-https---synthetic-invalid-synthetic-operator", 1);
    });

    it.each([null, 1])("keeps a legacy create with base %s in the legacy queue for review", async (baseSyncVersion) => {
      const { oldTab, legacy, v2, userId } = await legacyQueues();
      const envelope = { ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, baseSyncVersion } };
      await oldTab.enqueue(envelope);
      const inspected = await inspectLegacyOutbox(legacy, userId);
      expect(inspected).toEqual({ movable: [], needsReview: 1 });
      await moveLegacyCases(legacy, v2, inspected.movable, () => true);
      expect(await legacy.listQueued()).toMatchObject([{ envelope }]);
      expect(await v2.listQueued()).toEqual([]);
    });

    it("does not enqueue a second v2 copy when legacy deletion fails", async () => {
      const { oldTab, legacy, v2, userId } = await legacyQueues();
      await oldTab.enqueue(syntheticEnvelope);
      const { movable } = await inspectLegacyOutbox(legacy, userId);
      const brokenLegacy = { ...legacy, remove: vi.fn().mockRejectedValue(new Error("Synthetic delete failure")) };
      await expect(moveLegacyCases(brokenLegacy, v2, movable, () => true)).rejects.toThrow("Synthetic delete failure");
      await expect(moveLegacyCases(brokenLegacy, v2, movable, () => true)).rejects.toThrow("Synthetic delete failure");
      expect(await v2.count()).toBe(1);
      await moveLegacyCases(legacy, v2, movable, () => true);
      expect(await oldTab.count()).toBe(0);
      expect(await v2.count()).toBe(1);
    });

    it("counts, moves and replays a matching item once, including a later old-tab write", async () => {
      const { oldTab, legacy, v2, userId } = await legacyQueues();
      const createCase = vi.fn().mockResolvedValue(syntheticEnvelope);
      for (let replay = 1; replay <= 2; replay++) {
        await oldTab.enqueue(syntheticEnvelope);
        const { movable, needsReview } = await inspectLegacyOutbox(legacy, userId);
        expect(movable).toHaveLength(1);
        expect(needsReview).toBe(0);
        await moveLegacyCases(legacy, v2, movable, () => true);
        expect(await oldTab.count()).toBe(0);
        expect(await v2.count()).toBe(1);
        expect(await replayQueued({ createCase } as unknown as ApiClient, v2)).toMatchObject({ sent: 1, remaining: 0 });
        expect(createCase).toHaveBeenCalledTimes(replay);
      }
    });

    it.each([
      { updatedByUserId: "another-synthetic-user" },
      { updateSource: "iphone" as const },
      { stableId: "different-stable-id" }
    ])("reports a mismatched item and keeps it out of replay (%j)", async (mismatch) => {
      const { oldTab, legacy, v2, userId } = await legacyQueues();
      await oldTab.enqueue({ ...syntheticEnvelope, sync: { ...syntheticEnvelope.sync, ...mismatch } });
      const { movable, needsReview } = await inspectLegacyOutbox(legacy, userId);
      expect(needsReview).toBe(1);
      await moveLegacyCases(legacy, v2, movable, () => true);
      const createCase = vi.fn();
      await replayQueued({ createCase } as unknown as ApiClient, v2);
      expect(createCase).not.toHaveBeenCalled();
      expect(await oldTab.count()).toBe(1);
    });

    it("keeps both copies if interrupted after commit and deletes the legacy duplicate on retry", async () => {
      const { oldTab, legacy, v2, userId } = await legacyQueues();
      await oldTab.enqueue(syntheticEnvelope);
      const { movable } = await inspectLegacyOutbox(legacy, userId);
      let current = true;
      const stoppingOutbox = {
        ...v2,
        async enqueue(envelope: CDLCaseSyncEnvelope) {
          const id = await v2.enqueue(envelope);
          current = false;
          return id;
        }
      };
      await moveLegacyCases(legacy, stoppingOutbox, movable, () => current);
      expect(await oldTab.count()).toBe(1);
      expect(await v2.count()).toBe(1);

      await moveLegacyCases(legacy, v2, (await inspectLegacyOutbox(legacy, userId)).movable, () => true);
      expect(await oldTab.count()).toBe(0);
      expect(await v2.count()).toBe(1);
      const createCase = vi.fn().mockResolvedValue(syntheticEnvelope);
      expect(await replayQueued({ createCase } as unknown as ApiClient, v2))
        .toEqual({ sent: 1, alreadySent: 0, conflicts: 0, remaining: 0 });
      expect(createCase).toHaveBeenCalledOnce();
    });
  });

  it("waits for transaction completion after both add and delete requests succeed", async () => {
    const db = makeFakeIndexedDB("manual");
    Object.defineProperty(window, "indexedDB", { configurable: true, value: db });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("commit-scope");
    const saved = vi.fn();
    const writing = outbox.enqueue(syntheticEnvelope).then(saved);
    await vi.waitFor(() => expect(db.transactions[0]?.requestSucceeded).toBe(true));
    expect(saved).not.toHaveBeenCalled();
    db.transactions[0]!.complete();
    await writing;
    expect(saved).toHaveBeenCalledWith(1);

    const removed = vi.fn();
    const deleting = outbox.remove(1).then(removed);
    await vi.waitFor(() => expect(db.transactions[1]?.requestSucceeded).toBe(true));
    expect(removed).not.toHaveBeenCalled();
    db.transactions[1]!.complete();
    await deleting;
    expect(removed).toHaveBeenCalledOnce();
  });

  it.each(["abort", "error"] as const)("rejects a transaction %s after request success", async (outcome) => {
    const db = makeFakeIndexedDB(outcome);
    Object.defineProperty(window, "indexedDB", { configurable: true, value: db });
    const { openOutbox } = await import("../offline/caseOutbox");
    await expect(openOutbox("failure-scope").enqueue(syntheticEnvelope)).rejects.toThrow("transaction");
    expect(db.transactions[0]?.requestSucceeded).toBe(true);
  });

  it("keeps a queued item when its delete transaction aborts", async () => {
    const db = makeFakeIndexedDB("manual");
    Object.defineProperty(window, "indexedDB", { configurable: true, value: db });
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("delete-abort-scope");
    const writing = outbox.enqueue(syntheticEnvelope);
    await vi.waitFor(() => expect(db.transactions[0]?.requestSucceeded).toBe(true));
    db.transactions[0]!.complete();
    const id = await writing;
    const rejection = expect(outbox.remove(id)).rejects.toThrow("aborted");
    await vi.waitFor(() => expect(db.transactions[1]?.requestSucceeded).toBe(true));
    db.transactions[1]!.abort();
    await rejection;
    const reading = outbox.listQueued();
    await vi.waitFor(() => expect(db.transactions[2]?.requestSucceeded).toBe(true));
    db.transactions[2]!.complete();
    expect(await reading).toHaveLength(1);
  });

  it("rejects a request error even if the transaction later completes", async () => {
    const db = makeFakeIndexedDB("request-error");
    Object.defineProperty(window, "indexedDB", { configurable: true, value: db });
    const { openOutbox } = await import("../offline/caseOutbox");
    const saved = vi.fn();
    await expect(openOutbox("request-error-scope").enqueue(syntheticEnvelope).then(saved)).rejects.toThrow("request failed");
    expect(saved).not.toHaveBeenCalled();
  });

  it("rejects a blocked open and closes the connection when it later opens", async () => {
    const db = makeFakeIndexedDB("blocked");
    Object.defineProperty(window, "indexedDB", { configurable: true, value: db });
    const { openOutbox } = await import("../offline/caseOutbox");
    await expect(openOutbox("blocked-scope").enqueue(syntheticEnvelope)).rejects.toThrow("blocked");
    await vi.waitFor(() => expect(db.closedDatabases).toEqual(["ccm-case-outbox-blocked-scope"]));
    expect(db.transactions).toHaveLength(0);
  });

  it("rejects when opening storage throws", async () => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: { open() { throw new Error("storage denied"); } } });
    const { openOutbox } = await import("../offline/caseOutbox");
    await expect(openOutbox("denied-scope").enqueue(syntheticEnvelope)).rejects.toThrow("storage denied");
  });
});
