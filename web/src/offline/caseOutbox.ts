/**
 * caseOutbox.ts
 *
 * Tiny IndexedDB wrapper for the offline case-create outbox.
 *
 * DB name is scoped by a caller-supplied key (derived from backendUrl+userId)
 * so different accounts on the same device get separate queues.
 *
 * All methods guard against environments without indexedDB (jsdom, SSR) and
 * return safe no-op values when unavailable.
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
  enqueue(envelope: CDLCaseSyncEnvelope): Promise<number>;
  listQueued(): Promise<QueuedEnvelope[]>;
  remove(id: number): Promise<void>;
  count(): Promise<number>;
}

const DB_VERSION = 1;
const STORE_NAME = "queued-creates";

function isIndexedDbAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.indexedDB !== "undefined" &&
    window.indexedDB !== null
  );
}

function openDb(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(dbName, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = (event) => resolve((event.target as IDBOpenDBRequest).result);
    request.onerror = (event) => reject((event.target as IDBOpenDBRequest).error);
  });
}

/** Build a scoped DB name from backend base URL and user ID. */
function makeDbName(scopeKey: string): string {
  return `ccm-case-outbox-${scopeKey}`;
}

/**
 * Open an outbox scoped to the given key.
 * Returns a no-op outbox when IndexedDB is unavailable (e.g. jsdom without shim).
 */
export function openOutbox(scopeKey: string): CaseOutbox {
  if (!isIndexedDbAvailable()) {
    return noopOutbox();
  }

  const dbName = makeDbName(scopeKey);

  async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
    const db = await openDb(dbName);
    try {
      return await fn(db);
    } finally {
      db.close();
    }
  }

  return {
    async enqueue(envelope: CDLCaseSyncEnvelope): Promise<number> {
      return withDb((db) =>
        new Promise((resolve, reject) => {
          const item: Omit<QueuedEnvelope, "id"> = {
            envelope,
            queuedAt: new Date().toISOString()
          };
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const req = store.add(item);
          req.onsuccess = () => resolve(req.result as number);
          req.onerror = () => reject(req.error);
        })
      );
    },

    async listQueued(): Promise<QueuedEnvelope[]> {
      return withDb((db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.getAll();
          req.onsuccess = () => resolve(req.result as QueuedEnvelope[]);
          req.onerror = () => reject(req.error);
        })
      );
    },

    async remove(id: number): Promise<void> {
      return withDb((db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const req = store.delete(id);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        })
      );
    },

    async count(): Promise<number> {
      return withDb((db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.count();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        })
      );
    }
  };
}

/** Safe no-op outbox for environments without IndexedDB. */
function noopOutbox(): CaseOutbox {
  return {
    enqueue: async () => 0,
    listQueued: async () => [],
    remove: async () => undefined,
    count: async () => 0
  };
}
