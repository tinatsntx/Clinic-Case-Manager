import { signOutGeneration } from "../auth/signOutChannel";
import type { CDLCaseRecord } from "../types";

export const CASE_DRAFT_LIFETIME_MS = 12 * 60 * 60 * 1000;
const STORE = "drafts";
const DB_PREFIX = "ccm-case-drafts-";
const DELETE_FENCE_VERSION = 2;

export interface CaseDraft {
  record: CDLCaseRecord;
  baseVersion: number;
  queuedRevision?: string | null;
  // Older drafts only saved the revision, which cannot identify field-level edits.
  originalRecord?: CDLCaseRecord;
}

interface StoredDraft extends CaseDraft {
  key: string;
  expiresAt: number;
  generation: number;
}

const signOutRevisions = new Map<string, number>();
const operations = new Map<string, Promise<unknown>>();

export function caseDraftKey(caseId?: string): string {
  return caseId === undefined ? "new" : `case:${caseId}`;
}

export function invalidateCaseDraftStores(scopeKey: string) {
  signOutRevisions.set(scopeKey, (signOutRevisions.get(scopeKey) ?? 0) + 1);
}

function openDraftDb(scopeKey: string, existingOnly: boolean, version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_PREFIX + scopeKey, version);
    let blocked = false;
    request.onupgradeneeded = ({ oldVersion }) => {
      const upgrade = request.transaction!;
      if (blocked || (existingOnly && oldVersion === 0)) {
        upgrade.abort();
        return;
      }
      if (oldVersion === 0) {
        request.result.createObjectStore(STORE, { keyPath: "key" });
        return;
      }
      // Only upgrade empty databases. The exclusive upgrade transaction
      // catches writes by legacy tabs that opened v1 without the Web Lock.
      const count = upgrade.objectStore(STORE).count();
      count.onsuccess = () => { if (count.result !== 0) upgrade.abort(); };
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Case draft storage is blocked."));
    };
  });
}

async function transactDrafts<T>(
  scopeKey: string,
  fallback: T,
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void,
  existingOnly = false
): Promise<T> {
  const db = await openDraftDb(scopeKey, existingOnly);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      let result = fallback;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      action(tx.objectStore(STORE), (value) => { result = value; });
    });
  } finally {
    db.close();
  }
}

function queueDraftOperation<T>(
  scopeKey: string,
  fallback: T,
  run: (canDeleteDatabase: boolean) => Promise<T>
): Promise<T> {
  // Preserve issue order within this tab, including a debounce followed by discard.
  // Across tabs, prevent a write between the sweep's empty check and database deletion.
  const operation = Promise.resolve(operations.get(scopeKey)).then(async () => {
    if (!window.indexedDB) return fallback;
    const locks = navigator.locks;
    return locks ? await locks.request(DB_PREFIX + scopeKey, () => run(true)) : await run(false);
  }).catch(() => fallback);
  operations.set(scopeKey, operation);
  void operation.then(() => {
    if (operations.get(scopeKey) === operation) operations.delete(scopeKey);
  });
  return operation;
}

function transact<T>(
  scopeKey: string,
  fallback: T,
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void
): Promise<T> {
  return queueDraftOperation(scopeKey, fallback, () => transactDrafts(scopeKey, fallback, action));
}

function sweepDraftScope(scopeKey: string): Promise<void> {
  return queueDraftOperation<void>(scopeKey, undefined, async (canDeleteDatabase) => {
    const now = Date.now();
    const empty = await transactDrafts(scopeKey, false, (store, setResult) => {
      let hasUnexpiredDrafts = false;
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          setResult(!hasUnexpiredDrafts);
          return;
        }
        // Inspect expiry only. Draft payloads stay inside the storage transaction.
        const { expiresAt } = cursor.value as Pick<StoredDraft, "expiresAt">;
        if (expiresAt <= now) cursor.delete();
        else hasUnexpiredDrafts = true;
        cursor.continue();
      };
    }, true);
    // Without Web Locks, retain empty databases so a concurrent tab can safely write.
    if (empty && canDeleteDatabase) {
      // Version 1 tabs can no longer reopen this empty database after the fence.
      const fenced = await openDraftDb(scopeKey, true, DELETE_FENCE_VERSION);
      fenced.close();
      await new Promise<void>((resolve, reject) => {
        const request = window.indexedDB.deleteDatabase(DB_PREFIX + scopeKey);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });
}

export async function sweepExpiredCaseDrafts(currentScope?: string): Promise<void> {
  let scopes = currentScope ? [currentScope] : [];
  try {
    const indexedDB = window.indexedDB;
    if (!indexedDB) return;
    const databases = await indexedDB.databases?.();
    if (databases) {
      scopes = databases.flatMap(({ name }) =>
        name?.startsWith(DB_PREFIX) ? [name.slice(DB_PREFIX.length)] : []
      );
    }
  } catch {
    // When enumeration is unavailable or denied, only the signed-in scope is known.
  }
  await Promise.all(scopes.map(sweepDraftScope));
}

export type CaseDraftStore = ReturnType<typeof openCaseDraftStore>;

export function openCaseDraftStore(scopeKey: string) {
  const generation = signOutGeneration(scopeKey);
  const revision = signOutRevisions.get(scopeKey);
  const isCurrent = () => generation !== undefined && generation === signOutGeneration(scopeKey) &&
    revision === signOutRevisions.get(scopeKey);

  async function readCurrent() {
    const drafts = await transact<StoredDraft[]>(scopeKey, [], (store, setResult) => {
      if (!isCurrent()) return;
      const request = store.getAll();
      request.onsuccess = () => {
        if (!isCurrent()) return;
        const current: StoredDraft[] = [];
        for (const draft of request.result as StoredDraft[]) {
          if (draft.expiresAt <= Date.now() || draft.generation < generation!) store.delete(draft.key);
          else if (draft.generation === generation) current.push(draft);
        }
        setResult(current);
      };
    });
    return isCurrent() ? drafts : [];
  }

  return {
    async load(key: string): Promise<(CaseDraft & { expiresAt: number }) | null> {
      return (await readCurrent()).find((draft) => draft.key === key) ?? null;
    },
    async hasDrafts(): Promise<boolean> {
      return (await readCurrent()).length > 0;
    },
    save(key: string, draft: CaseDraft): Promise<boolean> {
      const expiresAt = Date.now() + CASE_DRAFT_LIFETIME_MS;
      return transact<boolean>(scopeKey, false, (store, setResult) => {
        if (!isCurrent()) return;
        // Same account and case in two tabs: the last committed draft write wins.
        const request = store.put({ ...draft, key, expiresAt, generation: generation! } satisfies StoredDraft);
        request.onsuccess = () => setResult(true);
      });
    },
    discard(key: string, recordId?: string): Promise<void> {
      return transact<void>(scopeKey, undefined, (store) => {
        if (!isCurrent()) return;
        if (recordId === undefined) {
          store.delete(key);
          return;
        }
        const request = store.get(key);
        request.onsuccess = () => {
          const draft = request.result as StoredDraft | undefined;
          if (isCurrent() && draft?.record.id === recordId) store.delete(key);
        };
      });
    }
  };
}

export function clearSignedOutCaseDrafts(scopeKey: string, nextGeneration: number | undefined): Promise<void> {
  return transact<void>(scopeKey, undefined, (store) => {
    if (nextGeneration === undefined) {
      store.clear();
      return;
    }
    const request = store.getAll();
    request.onsuccess = () => {
      for (const draft of request.result as StoredDraft[]) {
        if (draft.generation < nextGeneration) store.delete(draft.key);
      }
    };
  });
}
