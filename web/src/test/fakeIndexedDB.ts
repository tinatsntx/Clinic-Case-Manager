// ── In-memory IndexedDB shim ───────────────────────────────────────────────
//
// Minimal shim for the case outbox and draft store transactions.
// Each database has its own store and only committed transactions become visible.

interface FakeStore {
  records: Map<IDBValidKey, unknown>;
  nextId: number;
}

type TransactionControl = {
  requestSucceeded: boolean;
  complete: () => void;
  abort: () => void;
  fail: () => void;
};

export function makeFakeIndexedDB(outcome: "complete" | "manual" | "abort" | "error" | "request-error" | "blocked" = "complete") {
  const databases = new Map<string, FakeStore>();
  const transactions: TransactionControl[] = [];
  const closedDatabases: string[] = [];

  function getOrCreateStore(name: string): FakeStore {
    if (!databases.has(name)) {
      databases.set(name, { records: new Map(), nextId: 1 });
    }
    return databases.get(name)!;
  }

  function makeFakeRequest<T>(result: T, succeeded: () => void): IDBRequest<T> {
    const callbacks: { onsuccess?: ((ev: Event) => void) | null; onerror?: ((ev: Event) => void) | null } = {};
    const failRequest = outcome === "request-error";
    const req = {
      result,
      error: failRequest ? new DOMException("synthetic quota exceeded", "QuotaExceededError") : null,
      get onsuccess() { return callbacks.onsuccess ?? null; },
      set onsuccess(fn) { callbacks.onsuccess = fn; },
      get onerror() { return callbacks.onerror ?? null; },
      set onerror(fn) { callbacks.onerror = fn; }
    } as unknown as IDBRequest<T>;
    queueMicrotask(() => {
      const handler = failRequest ? callbacks.onerror : callbacks.onsuccess;
      handler?.({ target: req } as unknown as Event);
      succeeded();
    });
    return req;
  }

  function makeObjectStore(store: FakeStore, succeeded: () => void): IDBObjectStore {
    return {
      add(value: unknown) {
        const id = store.nextId++;
        store.records.set(id, { ...(value as object), id });
        return makeFakeRequest<IDBValidKey>(id, succeeded);
      },
      put(value: { key: string }) {
        store.records.set(value.key, value);
        return makeFakeRequest<IDBValidKey>(value.key, succeeded);
      },
      get(key: IDBValidKey) {
        return makeFakeRequest(store.records.get(key), succeeded);
      },
      clear() {
        store.records.clear();
        return makeFakeRequest<undefined>(undefined, succeeded);
      },
      getAll() {
        return makeFakeRequest(Array.from(store.records.values()), succeeded);
      },
      delete(key: unknown) {
        store.records.delete(key as IDBValidKey);
        return makeFakeRequest<undefined>(undefined, succeeded);
      },
      count() {
        return makeFakeRequest(store.records.size, succeeded);
      }
    } as unknown as IDBObjectStore;
  }

  function makeFakeDb(name: string): IDBDatabase {
    const store = getOrCreateStore(name);
    return {
      close() { closedDatabases.push(name); },
      transaction(_storeName: string, _mode: string): IDBTransaction {
        const pending = { records: new Map(store.records), nextId: store.nextId };
        let completed = false;
        const tx = {
          oncomplete: null,
          onabort: null,
          onerror: null,
          objectStore(_name: string): IDBObjectStore {
            return makeObjectStore(pending, () => {
              control.requestSucceeded = true;
              if (outcome === "complete" || outcome === "request-error") queueMicrotask(control.complete);
              if (outcome === "abort") queueMicrotask(control.abort);
              if (outcome === "error") queueMicrotask(control.fail);
            });
          }
        } as unknown as IDBTransaction;
        const control: TransactionControl = {
          requestSucceeded: false,
          complete() {
            if (completed) return;
            completed = true;
            store.records = pending.records;
            store.nextId = pending.nextId;
            tx.oncomplete?.call(tx, new Event("complete"));
          },
          abort() { tx.onabort?.call(tx, new Event("abort")); },
          fail() { tx.onerror?.call(tx, new Event("error")); }
        };
        if (outcome === "complete") queueMicrotask(() => queueMicrotask(() => {
          if (!control.requestSucceeded) control.complete();
        }));
        transactions.push(control);
        return tx;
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
      onblocked?: ((ev: Event) => void) | null;
    } = {};
    const req = {
      result: db,
      error: null,
      get onsuccess() { return callbacks.onsuccess ?? null; },
      set onsuccess(fn) {
        callbacks.onsuccess = fn;
        // When blocked, the open succeeds only after the other page lets go.
        if (outcome === "blocked") setTimeout(() => fn?.({ target: req } as unknown as Event), 0);
        else Promise.resolve().then(() => fn?.({ target: req } as unknown as Event));
      },
      get onerror() { return callbacks.onerror ?? null; },
      set onerror(_fn) { /* not fired */ },
      get onupgradeneeded() { return callbacks.onupgradeneeded ?? null; },
      set onupgradeneeded(_fn) { /* not triggered in tests */ },
      get onblocked() { return callbacks.onblocked ?? null; },
      set onblocked(fn) {
        callbacks.onblocked = fn;
        if (outcome === "blocked") Promise.resolve().then(() => fn?.({ target: req } as unknown as Event));
      }
    } as unknown as IDBOpenDBRequest;
    return req;
  }

  return {
    transactions,
    closedDatabases,
    open(name: string, _version?: number): IDBOpenDBRequest {
      return makeOpenRequest(name);
    }
  } as unknown as IDBFactory & { transactions: TransactionControl[]; closedDatabases: string[] };
}
