/**
 * caseOutbox.test.ts
 *
 * Unit tests for the offline case outbox.
 *
 * Since jsdom ships without a real IndexedDB implementation, these tests
 * exercise the no-op path via feature detection (window.indexedDB is absent
 * in jsdom) — exactly the guard the module provides.
 *
 * Separate tests verify that the module's logic is correct via a lightweight
 * in-memory shim injected into the test scope.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { CDLCaseSyncEnvelope } from "../types";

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

// ── In-memory IndexedDB shim ───────────────────────────────────────────────
//
// Minimal shim that supports add, getAll, delete, count on a single store.
// Enough to exercise the openOutbox logic without a real browser environment.

interface FakeStore {
  records: Map<number, unknown>;
  nextId: number;
}

function makeFakeIndexedDB() {
  const databases = new Map<string, FakeStore>();

  function getOrCreateStore(name: string): FakeStore {
    if (!databases.has(name)) {
      databases.set(name, { records: new Map(), nextId: 1 });
    }
    return databases.get(name)!;
  }

  function makeFakeRequest<T>(result: T): IDBRequest<T> {
    const callbacks: { onsuccess?: ((ev: Event) => void) | null; onerror?: ((ev: Event) => void) | null } = {};
    const req = {
      result,
      error: null,
      get onsuccess() { return callbacks.onsuccess ?? null; },
      set onsuccess(fn) { callbacks.onsuccess = fn; Promise.resolve().then(() => fn?.({ target: req } as unknown as Event)); },
      get onerror() { return callbacks.onerror ?? null; },
      set onerror(_fn) { /* not fired for success path */ }
    } as unknown as IDBRequest<T>;
    return req;
  }

  function makeObjectStore(store: FakeStore): IDBObjectStore {
    return {
      add(value: unknown) {
        const id = store.nextId++;
        store.records.set(id, { ...(value as object), id });
        return makeFakeRequest<IDBValidKey>(id);
      },
      getAll() {
        return makeFakeRequest(Array.from(store.records.values()));
      },
      delete(key: unknown) {
        store.records.delete(key as number);
        return makeFakeRequest<undefined>(undefined);
      },
      count() {
        return makeFakeRequest(store.records.size);
      }
    } as unknown as IDBObjectStore;
  }

  function makeFakeDb(name: string): IDBDatabase {
    const store = getOrCreateStore(name);
    return {
      close() { /* no-op */ },
      transaction(_storeName: string, _mode: string): IDBTransaction {
        return {
          objectStore(_name: string): IDBObjectStore {
            return makeObjectStore(store);
          }
        } as unknown as IDBTransaction;
      },
      objectStoreNames: {
        contains: (_name: string) => true
      }
    } as unknown as IDBDatabase;
  }

  function makeOpenRequest(name: string): IDBOpenDBRequest {
    const db = makeFakeDb(name);
    const callbacks: {
      onsuccess?: ((ev: Event) => void) | null;
      onerror?: ((ev: Event) => void) | null;
      onupgradeneeded?: ((ev: IDBVersionChangeEvent) => void) | null;
    } = {};
    const req = {
      result: db,
      error: null,
      get onsuccess() { return callbacks.onsuccess ?? null; },
      set onsuccess(fn) {
        callbacks.onsuccess = fn;
        Promise.resolve().then(() => fn?.({ target: req } as unknown as Event));
      },
      get onerror() { return callbacks.onerror ?? null; },
      set onerror(_fn) { /* not fired */ },
      get onupgradeneeded() { return callbacks.onupgradeneeded ?? null; },
      set onupgradeneeded(_fn) { /* not triggered in tests */ }
    } as unknown as IDBOpenDBRequest;
    return req;
  }

  return {
    open(name: string, _version?: number): IDBOpenDBRequest {
      return makeOpenRequest(name);
    }
  } as unknown as IDBFactory;
}

// ── Tests: no-op path (jsdom without IndexedDB) ───────────────────────────

describe("caseOutbox – no-op path (no indexedDB)", () => {
  it("enqueue returns 0 and listQueued returns empty array", async () => {
    // jsdom has no indexedDB, so openOutbox returns the no-op implementation.
    const { openOutbox } = await import("../offline/caseOutbox");
    const outbox = openOutbox("synthetic-scope");

    const id = await outbox.enqueue(syntheticEnvelope);
    expect(id).toBe(0);

    const items = await outbox.listQueued();
    expect(items).toHaveLength(0);

    const c = await outbox.count();
    expect(c).toBe(0);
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
});
