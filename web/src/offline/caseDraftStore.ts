import { signOutGeneration } from "../auth/signOutChannel";
import type { CDLCaseRecord } from "../types";

export const CASE_DRAFT_LIFETIME_MS = 12 * 60 * 60 * 1000;
const STORE = "drafts";

export interface CaseDraft {
  record: CDLCaseRecord;
  baseVersion: number;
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

function openDraftDb(scopeKey: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(`ccm-case-drafts-${scopeKey}`, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" });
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

function transact<T>(
  scopeKey: string,
  fallback: T,
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void
): Promise<T> {
  // Preserve issue order within this tab, including a debounce followed by discard.
  const run = async () => {
    const db = await openDraftDb(scopeKey);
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
  };
  const operation = Promise.resolve(operations.get(scopeKey)).then(run).catch(() => fallback);
  operations.set(scopeKey, operation);
  void operation.then(() => {
    if (operations.get(scopeKey) === operation) operations.delete(scopeKey);
  });
  return operation;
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
