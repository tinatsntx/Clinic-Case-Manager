import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { syntheticSeedCases } from "../src/db/seedData";

// Regression: cases written with a sync.updatedAt older than a device's pull
// cursor (iPhone backup import keeps the backup's historical timestamps) were
// never returned by cursor pulls, so they only reached the iPhone after a later
// edit bumped their timestamp. Synthetic data only.

const viewerHeaders = { "x-dev-user": "synthetic-viewer", "x-dev-role": "viewer" };
const adminHeaders = { "x-dev-user": "synthetic-admin", "x-dev-role": "admin" };

function syntheticBackupCase(n: number) {
  const id = `00000000-0000-0000-0000-00000000${(9000 + n).toString()}`;
  return {
    id,
    date: "2026-04-01T14:00:00Z",
    direction: "Outgoing",
    status: "at-CDL",
    provider: "Synthetic Provider Historical",
    patientId: `SYNTHETIC, H${(1000 + n).toString()}`,
    caseType: "Crown",
    priority: "routine",
    sentToCdlAt: "2026-04-01T15:00:00Z",
    receivedFromCdlAt: null,
    completedAt: null,
    labName: "CDL",
    docCaseId: `CN90${(1000 + n).toString()}-1`,
    digitalCase: false,
    deliveryMode: "walk-over",
    needsReview: false,
    createdAt: "2026-04-01T14:05:00Z",
    // Older than every synthetic seed case, i.e. behind the device cursor.
    updatedAt: "2026-04-01T14:10:00Z"
  };
}

async function pullAll(app: ReturnType<typeof buildApp>, sinceCursor?: string) {
  let cursor = sinceCursor;
  let cases = 0;
  for (let page = 0; page < 50; page += 1) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "synthetic-iphone", ...(cursor ? { sinceCursor: cursor } : {}) }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    cases += body.cases.length;
    cursor = body.nextCursor ?? cursor;
    if (!body.hasMore) break;
  }
  return { cases, cursor };
}

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("iPhone pull feed after writes with historical timestamps", () => {
  it("delivers backup-imported cases whose updatedAt is older than the device cursor", async () => {
    const app = buildApp({
      config: testConfig({ iphoneBidirectionalSyncEnabled: true, iphoneBackupImportEnabled: true }),
      store: new MemoryCaseStore(syntheticSeedCases)
    });

    const initial = await pullAll(app);
    expect(initial.cases).toBe(syntheticSeedCases.length);

    const imported = Array.from({ length: 5 }, (_, i) => syntheticBackupCase(i + 1));
    const payload = { schemaVersion: 5, cdlCases: imported };
    const preview = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload
    });
    expect(preview.statusCode).toBe(200);
    const commit = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: { ...adminHeaders, "x-import-preview-token": preview.json().previewToken },
      payload
    });
    expect(commit.statusCode).toBe(200);
    expect(commit.json()).toMatchObject({ newCases: 5, committed: true });

    const incremental = await pullAll(app, initial.cursor);
    expect(incremental.cases).toBe(5);

    // Cursor advanced past them: a further pull is empty, no duplicates.
    const again = await pullAll(app, incremental.cursor);
    expect(again.cases).toBe(0);
    await app.close();
  });

  it("delivers a web-created case that carries an old client updatedAt", async () => {
    const app = buildApp({
      config: testConfig({ iphoneBidirectionalSyncEnabled: true }),
      store: new MemoryCaseStore(syntheticSeedCases)
    });
    const initial = await pullAll(app);
    const template = structuredClone(syntheticSeedCases[0]);
    const id = "00000000-0000-0000-0000-000000009101";
    template.record.id = id;
    template.record.doctorCaseId = "CN909101-1";
    template.sync.stableId = id;
    template.sync.createdAt = "2026-04-01T00:00:00.000Z";
    template.sync.updatedAt = "2026-04-01T00:00:00.000Z";
    const created = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: { "x-dev-user": "synthetic-operator", "x-dev-role": "operator" },
      payload: template
    });
    expect(created.statusCode).toBeLessThan(300);

    const incremental = await pullAll(app, initial.cursor);
    expect(incremental.cases).toBe(1);
    await app.close();
  });
});


describe("settled server pull positions", () => {
  it("ignores future client timestamps when advancing the cursor", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
    const initial = await pullAll(app);
    const row = structuredClone(syntheticSeedCases[0]);
    row.sync.updatedAt = "2099-01-01T00:00:00.000Z";
    await store.saveCase(row, {allowIdempotentUpsert: true});
    const future = await pullAll(app, initial.cursor);
    expect(future.cases).toBe(1);
    row.sync.updatedAt = "2020-01-01T00:00:00.000Z";
    await store.saveCase(row, {allowIdempotentUpsert: true});
    expect((await pullAll(app, future.cursor)).cases).toBe(1);
    await app.close();
  });

  it("uses a strictly increasing memory counter even when the wall clock moves backwards", async () => {
    vi.useFakeTimers({toFake: ["Date"]});
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
    const initial = await pullAll(app);
    vi.setSystemTime(new Date("2000-01-01T00:00:00Z"));
    await store.saveCase(syntheticSeedCases[0], {allowIdempotentUpsert: true});
    expect((await pullAll(app, initial.cursor)).cases).toBe(1);
    await app.close();
  });

  it("does not advance past an open writer and delivers each position once after release", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const read = store.readCaseSyncPage.bind(store);
    let held = true;
    vi.spyOn(store, "readCaseSyncPage").mockImplementation(async options => {
      const page = await read(options);
      return held ? {...page, rows: [], fenceXid: "1", hasWaiting: true} : page;
    });
    const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
    expect((await pullAll(app)).cases).toBe(0);
    held = false;
    const committed = await pullAll(app);
    expect(committed.cases).toBe(syntheticSeedCases.length);
    expect((await pullAll(app, committed.cursor)).cases).toBe(0);
    await app.close();
  });
});

it("never pairs content with a separately read position", async () => {
  const store = new MemoryCaseStore(syntheticSeedCases);
  vi.spyOn(store, "listCases").mockRejectedValue(new Error("separate read forbidden"));
  vi.spyOn(store, "getCase").mockRejectedValue(new Error("separate cursor read forbidden"));
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
  const first = await pullAll(app);
  expect(first.cases).toBe(syntheticSeedCases.length);
  expect((await pullAll(app, first.cursor)).cases).toBe(0);
  await app.close();
});

it("recovers a legacy cursor poisoned by a future client timestamp once", async () => {
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store: new MemoryCaseStore(syntheticSeedCases)});
  const legacy = Buffer.from(JSON.stringify({v: 1, changedAt: "2099-01-01T00:00:00.000Z", stableId: syntheticSeedCases[0].sync.stableId})).toString("base64url");
  const recovery = await pullAll(app, legacy);
  expect(recovery.cases).toBe(syntheticSeedCases.length);
  expect(JSON.parse(Buffer.from(recovery.cursor!, "base64url").toString("utf8")).v).toBe(3);
  expect((await pullAll(app, recovery.cursor)).cases).toBe(0);
  await app.close();
});


it.each([1, 2])("pages legacy v%s replay once, preserving order and withheld boundaries", async v => {
  const store = new MemoryCaseStore(syntheticSeedCases);
  const read = store.readCaseSyncPage.bind(store);
  let held = true;
  vi.spyOn(store, "readCaseSyncPage").mockImplementation(async options => {
    const page = await read({...options, limit: 100});
    const visible = held ? page.rows.filter(row => BigInt(row.position.xid) < 3n) : page.rows;
    return {...page, rows: visible.slice(0, options.limit), fenceXid: held ? "3" : page.fenceXid, hasWaiting: held};
  });
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
  let cursor = Buffer.from(JSON.stringify({v, changedAt: "2099-01-01T00:00:00.000Z", stableId: syntheticSeedCases[0].sync.stableId})).toString("base64url");
  const seen: string[] = [];
  for (let i = 0; i < 2; i++) {
    const response = await app.inject({method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders,
      payload: {clientId: "synthetic-paged", sinceCursor: cursor, limit: 1}});
    expect(response.statusCode).toBe(200);
    const body = response.json();
    seen.push(...body.cases.map((row: {sync: {stableId: string}}) => row.sync.stableId));
    cursor = body.nextCursor;
    expect(body.hasMore).toBe(i === 0);
  }
  expect(seen).toEqual(syntheticSeedCases.slice(0, 2).map(row => row.sync.stableId));
  expect((await pullAll(app, cursor)).cases).toBe(0);
  held = false;
  const final = await pullAll(app, cursor);
  expect(final.cases).toBe(1);
  expect((await pullAll(app, final.cursor)).cases).toBe(0);
  await app.close();
});

it("warns only once per unchanged waiting fence after five minutes, with wait time only", async () => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const store = new MemoryCaseStore([]);
  let fenceXid = "50";
  let hasWaiting = true;
  const readPage = store.readCaseSyncPage.bind(store);
  vi.spyOn(store, "readCaseSyncPage").mockImplementation(async options => ({
    ...await readPage(options), rows: [], fenceXid, hasWaiting: options.stableIds ? false : hasWaiting
  }));
  const warning = vi.fn();
  const service = new CDLCaseSyncService(store, 100, 1000000, 0, 300000, warning);
  const pull = () => service.pull({clientId: "synthetic"}, {id: "synthetic-viewer", role: "viewer"});
  await pull();
  now = 150000;
  await service.pull({clientId: "synthetic", stableIds: [syntheticSeedCases[0].sync.stableId]}, {id: "synthetic-viewer", role: "viewer"});
  now = 299999; await pull(); expect(warning).not.toHaveBeenCalled();
  now = 300000; await pull(); now = 900000; await pull();
  expect(warning.mock.calls).toEqual([[300000]]);
  fenceXid = "51"; await pull(); now += 300000; await pull();
  expect(warning.mock.calls).toEqual([[300000], [300000]]);
  hasWaiting = false; await pull(); now += 900000; await pull();
  expect(warning).toHaveBeenCalledTimes(2);
  vi.restoreAllMocks();
});

it.each([false, true])("rejects unknown cursor versions (targeted=%s) and preserves xid8 precision", async targeted => {
  const store = new MemoryCaseStore(syntheticSeedCases);
  const read = vi.spyOn(store, "readCaseSyncPage");
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store});
  const cursor = (v: number, xid: string) => Buffer.from(JSON.stringify({v, xid, stableId: syntheticSeedCases[0].sync.stableId})).toString("base64url");
  const bad = await app.inject({method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders,
    payload: {clientId: "synthetic", sinceCursor: cursor(4, "1"), ...(targeted ? {stableIds: [syntheticSeedCases[0].sync.stableId]} : {})}});
  expect(bad.statusCode).toBe(400);
  expect(bad.json()).toEqual({error: "invalid_cursor"});
  await app.inject({method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders,
    payload: {clientId: "synthetic", sinceCursor: cursor(3, "9007199254740993")}});
  expect(read.mock.lastCall?.[0].after?.xid).toBe("9007199254740993");
  await app.close();
});
