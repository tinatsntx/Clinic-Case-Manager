// ── In-memory IndexedDB shim ───────────────────────────────────────────────
//
// Minimal shim for the case outbox and draft store transactions.
// Each database has its own store and only committed transactions become visible.

interface FakeStore {
  records: Map<IDBValidKey, unknown>;
  nextId: number;
  version: number;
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
      databases.set(name, { records: new Map(), nextId: 1, version: 0 });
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

  function makeObjectStore(
    store: FakeStore,
    succeeded = () => {},
    beginCursor = () => {},
    endCursor = () => {}
  ): IDBObjectStore {
    return {
      add(value: unknown) {
        const id = store.nextId++;
        store.records.set(id, { ...(value as object), id });
        return makeFakeRequest<IDBValidKey>(id, succeeded);
      },
      put(value: { key?: string; id?: number }) {
        const key = value.key ?? value.id!;
        store.records.set(key, value);
        return makeFakeRequest<IDBValidKey>(key, succeeded);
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
      openCursor() {
        beginCursor();
        const entries = store.records.entries();
        const request = { result: null, onsuccess: null } as unknown as IDBRequest<IDBCursorWithValue | null>;
        const advance = () => queueMicrotask(() => {
          const next = entries.next();
          let continued = false;
          const cursor = next.done ? null : {
            value: next.value[1],
            delete: () => store.records.delete(next.value[0]),
            update: (value: unknown) => store.records.set(next.value[0], value),
            continue() { continued = true; advance(); }
          };
          Object.assign(request, { result: cursor });
          request.onsuccess?.call(request, new Event("success"));
          if (!continued) endCursor();
        });
        advance();
        return request;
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
      createObjectStore() { return makeObjectStore(store); },
      transaction(_storeName: string, mode: string): IDBTransaction {
        const pending = { ...store, records: new Map(store.records) };
        let completed = false;
        let cursorPending = false;
        const requestSucceeded = () => {
          control.requestSucceeded = true;
          if (cursorPending) return;
          if (outcome === "complete" || outcome === "request-error") queueMicrotask(control.complete);
          if (outcome === "abort") queueMicrotask(control.abort);
          if (outcome === "error") queueMicrotask(control.fail);
        };
        const tx = {
          oncomplete: null,
          onabort: null,
          onerror: null,
          objectStore(_name: string): IDBObjectStore {
            return makeObjectStore(pending, requestSucceeded, () => {
              cursorPending = true;
              requestSucceeded();
            }, () => {
              cursorPending = false;
              requestSucceeded();
            });
          }
        } as unknown as IDBTransaction;
        const control: TransactionControl = {
          requestSucceeded: false,
          complete() {
            if (completed) return;
            completed = true;
            if (mode !== "readonly") {
              store.records = pending.records;
              store.nextId = pending.nextId;
            }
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

  function makeOpenRequest(name: string, version?: number): IDBOpenDBRequest {
    const store = getOrCreateStore(name);
    const oldVersion = store.version;
    const nextVersion = version ?? (oldVersion || 1);
    const db = makeFakeDb(name);
    let error = nextVersion < oldVersion ? new DOMException("Older version requested", "VersionError") : null;
    const callbacks: {
      onsuccess?: ((ev: Event) => void) | null;
      onerror?: ((ev: Event) => void) | null;
      onupgradeneeded?: ((ev: IDBVersionChangeEvent) => void) | null;
      onblocked?: ((ev: Event) => void) | null;
    } = {};
    const req = {
      result: db,
      get error() { return error; },
      transaction: {
        abort() { error = new DOMException("Upgrade aborted", "AbortError"); },
        objectStore() { return makeObjectStore(store); }
      },
      get onsuccess() { return callbacks.onsuccess ?? null; },
      set onsuccess(fn) {
        callbacks.onsuccess = fn;
        // When blocked, the open succeeds only after the other page lets go.
        if (outcome === "blocked") setTimeout(() => fn?.({ target: req } as unknown as Event), 0);
        else queueMicrotask(() => {
          if (nextVersion > oldVersion) callbacks.onupgradeneeded?.({ oldVersion } as IDBVersionChangeEvent);
          queueMicrotask(() => {
            if (error) {
              if (!oldVersion) databases.delete(name);
              callbacks.onerror?.(new Event("error"));
            } else {
              store.version = nextVersion;
              fn?.({ target: req } as unknown as Event);
            }
          });
        });
      },
      get onerror() { return callbacks.onerror ?? null; },
      set onerror(fn) { callbacks.onerror = fn; },
      get onupgradeneeded() { return callbacks.onupgradeneeded ?? null; },
      set onupgradeneeded(fn) { callbacks.onupgradeneeded = fn; },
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
    recordCount(name: string) { return databases.get(name)?.records.size; },
    commitRecord(name: string, key: IDBValidKey, value: unknown) {
      getOrCreateStore(name).records.set(key, value);
    },
    async databases(): Promise<IDBDatabaseInfo[]> {
      return Array.from(databases, ([name, store]) => ({ name, version: store.version }));
    },
    deleteDatabase(name: string): IDBOpenDBRequest {
      databases.delete(name);
      return makeFakeRequest(undefined, () => {}) as unknown as IDBOpenDBRequest;
    },
    open(name: string, version?: number): IDBOpenDBRequest {
      return makeOpenRequest(name, version);
    }
  } as unknown as IDBFactory & {
    transactions: TransactionControl[];
    closedDatabases: string[];
    recordCount(name: string): number | undefined;
    commitRecord(name: string, key: IDBValidKey, value: unknown): void;
  };
}
