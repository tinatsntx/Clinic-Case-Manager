/**
 * caseOutbox.ts
 *
 * Tiny IndexedDB wrapper for the offline case outbox.
 *
 * DB names use a caller-supplied scope key. Current queues include backend,
 * auth mode and account. Rollout recovery also opens the exact legacy name.
 *
 * Operations fail when IndexedDB is unavailable. A write is acknowledged only
 * after the transaction commits, never just when its request succeeds.
 */

import type { CDLCaseSyncEnvelope } from "../types";

interface QueuedCase {
  /** Auto-assigned by IndexedDB */
  id?: number;
  /** The case envelope to send */
  envelope: CDLCaseSyncEnvelope;
  /** ISO timestamp when the item was queued */
  queuedAt: string;
}

export interface QueuedCreate extends QueuedCase {
  /** Older callers and version 1 rows have an implicit create kind. */
  kind?: "create";
  /** Existing rows without a status are pending. */
  status?: "rejected";
}

export type QueuedUpdateStatus = "pending" | "conflicted" | "deleted" | "rejected";

export interface QueuedUpdate extends QueuedCase {
  id: number;
  kind: "update";
  caseId: string;
  baseSyncVersion: number;
  /** The operator approved replaying this particular revision at this version. */
  reviewedBaseSyncVersion?: number;
  /** Only new rows created by the opt-in build are eligible for update replay. */
  queuedWithOfflineCaseEdits?: true;
  status: QueuedUpdateStatus;
  /** An older replay or review must not change a replacement edit. */
  revision: string;
}

export type QueuedEnvelope = QueuedCreate | QueuedUpdate;

type EnqueueUpdateResult =
  | { kind: "saved"; id: number }
  | { kind: "revision-mismatch"; current: QueuedUpdate };

export type QueuedUpdateChange = QueuedUpdateStatus | "remove" | "restore" | number;

export interface CaseQueue {
  /** Backend+account scope this queue belongs to. */
  readonly scopeKey: string;
  enqueue(envelope: CDLCaseSyncEnvelope): Promise<number>;
  listQueued(): Promise<QueuedEnvelope[]>;
  remove(id: number): Promise<void>;
  count(): Promise<number>;
}

export interface CaseOutbox extends CaseQueue {
  changeCreate(id: number, change: "rejected" | "discard"): Promise<boolean>;
  listUpdates(): Promise<QueuedUpdate[]>;
  enqueueUpdate(envelope: CDLCaseSyncEnvelope, expectedRevision: string | null): Promise<EnqueueUpdateResult>;
  /** Apply the change only if the exact queued revision is still current.
   * A number is a server version explicitly reviewed by the operator.
   */
  changeUpdate(item: QueuedUpdate, change: QueuedUpdateChange): Promise<boolean>;
}

const DB_VERSION = 2;
const STORE_NAME = "queued-creates";

function openDb(dbName: string, createIfMissing: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("Offline storage is unavailable."));
      return;
    }
    const request = window.indexedDB.open(dbName, createIfMissing ? DB_VERSION : 1);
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
      } else if (createIfMissing && event.oldVersion === 1) {
        const cursor = request.transaction!.objectStore(STORE_NAME).openCursor();
        cursor.onsuccess = () => {
          const row = cursor.result;
          if (!row) return;
          row.update({ ...row.value, kind: "create" });
          row.continue();
        };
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

/** Read and write in the same transaction, including across tabs. */
function modifyQueue<T, R>(
  db: IDBDatabase,
  read: (store: IDBObjectStore) => IDBRequest<T>,
  write: (store: IDBObjectStore, current: T) => IDBRequest<R> | IDBRequest<undefined> | undefined
): Promise<{ value: R | undefined } | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    let result: { value: R | undefined } | undefined;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error("Offline storage transaction was aborted."));
    tx.onerror = () => reject(new Error("Offline storage transaction failed."));
    const request = read(store);
    request.onsuccess = () => {
      try {
        const change = write(store, request.result);
        if (change) change.onsuccess = () => { result = { value: change.result }; };
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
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
        kind: "create",
        envelope,
        queuedAt: new Date().toISOString()
      } satisfies QueuedCreate)));
      return id as number;
    },

    async changeCreate(id, change) {
      const result = await withDb((db) => modifyQueue<QueuedEnvelope | undefined, IDBValidKey>(
        db, (store) => store.get(id), (store, current) => {
          if (!current || current.kind === "update") return;
          if (change === "discard") {
            if (current.status === "rejected") return store.delete(id);
          } else if (current.status !== "rejected") {
            return store.put({ ...current, status: "rejected" } satisfies QueuedCreate);
          }
        }
      ));
      return result !== undefined;
    },

    async enqueueUpdate(envelope, expectedRevision) {
      const caseId = envelope.record.id;
      const base = envelope.sync.baseSyncVersion;
      if (!createIfMissing || base === null) throw new Error("An offline edit needs a case version.");
      const revision = crypto.randomUUID();
      let mismatch: QueuedUpdate | undefined;
      const id = await withDb((db) => modifyQueue<QueuedEnvelope[], IDBValidKey>(
        db,
        (store) => store.getAll(),
        (store, items) => {
          const previous = items.find((item): item is QueuedUpdate => item.kind === "update" && item.caseId === caseId);
          if (previous && previous.revision !== expectedRevision) {
            mismatch = previous;
            return;
          }
          const baseSyncVersion = previous?.baseSyncVersion ?? base;
          const update: Omit<QueuedUpdate, "id"> = {
            kind: "update", caseId, baseSyncVersion, revision, queuedWithOfflineCaseEdits: true,
            // A corrected edit of a rejected change is sent once more.
            status: previous?.status === "rejected" ? "pending" : previous?.status ?? "pending",
            queuedAt: previous?.queuedAt ?? new Date().toISOString(),
            envelope: { ...envelope, sync: { ...envelope.sync, syncVersion: baseSyncVersion, baseSyncVersion } }
          };
          return previous ? store.put({ ...update, id: previous.id }) : store.add(update);
        }
      ));
      return mismatch ? { kind: "revision-mismatch", current: mismatch } : { kind: "saved", id: id!.value as number };
    },

    async changeUpdate(item, change): Promise<boolean> {
      const result = await withDb((db) => modifyQueue<QueuedEnvelope | undefined, IDBValidKey>(
        db,
        (store) => store.get(item.id),
        (store, current) => {
          if (current?.kind !== "update" || current.revision !== item.revision || current.status !== item.status) return;
          if (change === "restore") {
            if (current.status !== "deleted") return;
            // The envelope is unchanged, so the comparison just loaded still applies.
            return store.put({ ...current, status: "conflicted" } satisfies QueuedUpdate);
          }
          if (change === "conflicted" && current.status !== "pending") return;
          if (change === "remove") return store.delete(item.id);
          if (typeof change === "number") {
            if (current.status !== "conflicted") return;
            return store.put({
              ...current,
              revision: crypto.randomUUID(),
              status: "pending",
              reviewedBaseSyncVersion: change
            } satisfies QueuedUpdate);
          }
          return store.put({ ...current, status: change, revision: crypto.randomUUID() } satisfies QueuedUpdate);
        }
      ));
      return result !== undefined;
    },

    async listQueued(): Promise<QueuedEnvelope[]> {
      return withDb((db) => committedRequest(db, "readonly", (store) => store.getAll()), []);
    },

    async listUpdates(): Promise<QueuedUpdate[]> {
      const items = await withDb<QueuedEnvelope[]>((db) => committedRequest(db, "readonly", (store) => store.getAll()), []);
      return items.filter((item): item is QueuedUpdate => item.kind === "update");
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
export function openLegacyOutbox(backendUrl: string, userId: string): CaseQueue {
  const foldedUrl = backendUrl.replace(/[^a-zA-Z0-9]/g, "-").slice(0, 40);
  return makeOutbox(`${foldedUrl}-${userId}`, false);
}
