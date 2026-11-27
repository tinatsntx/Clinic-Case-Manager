/**
 * caseOutbox.ts
 *
 * Tiny IndexedDB wrapper for the offline case-create outbox.
 *
 * DB names use a caller-supplied scope key. Current queues include backend,
 * auth mode and account. Rollout recovery also opens the exact legacy name.
 *
 * Operations fail when IndexedDB is unavailable. A write is acknowledged only
 * after the transaction commits, never just when its request succeeds.
 */

import type { CDLCaseSyncEnvelope } from "../types";

export interface QueuedEnvelope {
  /** Auto-assigned by IndexedDB */
  id?: number;
  /** The case envelope to send */
  envelope: CDLCaseSyncEnvelope;
  /** ISO timestamp when the item was queued */
  queuedAt: string;
}

export interface CaseOutbox {
  /** Backend+account scope this queue belongs to. */
  readonly scopeKey: string;
  enqueue(envelope: CDLCaseSyncEnvelope): Promise<number>;
  listQueued(): Promise<QueuedEnvelope[]>;
  remove(id: number): Promise<void>;
  count(): Promise<number>;
}

const DB_VERSION = 1;
const STORE_NAME = "queued-creates";

function openDb(dbName: string, createIfMissing: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("Offline storage is unavailable."));
      return;
    }
    const request = window.indexedDB.open(dbName, DB_VERSION);
    let blocked = false;
    let missing = false;
    request.onupgradeneeded = (event) => {
      if (!createIfMissing && event.oldVersion === 0) {
        missing = true;
        // Aborting the first upgrade rolls back the database creation.
        request.transaction!.abort();
        return;
      }
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => {
      if (missing && request.error?.name === "AbortError") resolve(null);
      else reject(request.error);
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Offline storage is blocked by another open page."));
    };
  });
}

function committedRequest<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error("Offline storage transaction was aborted."));
    tx.onerror = () => reject(new Error("Offline storage transaction failed."));
    const request = operation(tx.objectStore(STORE_NAME));
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(new Error("Offline storage request failed."));
  });
}

function makeDbName(scopeKey: string): string {
  return `ccm-case-outbox-${scopeKey}`;
}

/**
 * Open an outbox scoped to the given key.
 * Every operation rejects if durable storage cannot be used.
 */
function makeOutbox(scopeKey: string, createIfMissing: boolean): CaseOutbox {
  const dbName = makeDbName(scopeKey);

  async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>, whenMissing?: T): Promise<T> {
    const db = await openDb(dbName, createIfMissing);
    if (!db) {
      if (whenMissing === undefined) throw new Error("Offline storage does not exist.");
      return whenMissing;
    }
    try {
      return await fn(db);
    } finally {
      db.close();
    }
  }

  return {
    scopeKey,

    async enqueue(envelope: CDLCaseSyncEnvelope): Promise<number> {
      const id = await withDb((db) => committedRequest(db, "readwrite", (store) => store.add({
        envelope,
        queuedAt: new Date().toISOString()
      } satisfies Omit<QueuedEnvelope, "id">)));
      return id as number;
    },

    async listQueued(): Promise<QueuedEnvelope[]> {
      return withDb((db) => committedRequest(db, "readonly", (store) => store.getAll()), []);
    },

    async remove(id: number): Promise<void> {
      await withDb((db) => committedRequest(db, "readwrite", (store) => store.delete(id)), null);
    },

    async count(): Promise<number> {
      return withDb((db) => committedRequest(db, "readonly", (store) => store.count()), 0);
    }
  };
}

export function openOutbox(scopeKey: string): CaseOutbox {
  return makeOutbox(scopeKey, true);
}

/** Use the original fold verbatim so an older tab can still write to this queue. */
export function openLegacyOutbox(backendUrl: string, userId: string): CaseOutbox {
  const foldedUrl = backendUrl.replace(/[^a-zA-Z0-9]/g, "-").slice(0, 40);
  return makeOutbox(`${foldedUrl}-${userId}`, false);
}
