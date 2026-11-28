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
import type { ApiClient } from "../api/client";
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
      const oldTab = openOutbox("https---synthetic-invalid-synthetic-operator");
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
      const { legacy } = await legacyQueues();
      expect(await legacy.listQueued()).toEqual([]);
      expect(await legacy.count()).toBe(0);
      expect(createObjectStore).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledTimes(2);
      expect(open).toHaveBeenCalledWith("ccm-case-outbox-https---synthetic-invalid-synthetic-operator", 1);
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
