import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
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

afterEach(() => vi.useRealTimers());

describe("iPhone pull feed after writes with historical timestamps", () => {
  it("delivers backup-imported cases whose updatedAt is older than the device cursor", async () => {
    const app = buildApp({
      config: testConfig({ iphoneBidirectionalSyncEnabled: true, iphoneBackupImportEnabled: true }),
      store: new MemoryCaseStore(syntheticSeedCases)
    });

    const initial = await pullAll(app);
    expect(initial.cases).toBe(syntheticSeedCases.length);

    const imported = Array.from({ length: 5 }, (_, i) => syntheticBackupCase(i + 1));
    const commit = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: adminHeaders,
      payload: { schemaVersion: 5, cdlCases: imported }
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

  it("withholds recent positions and delivers them after the settle window", async () => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true, syncPullSettleMs: 30000}), store});
    expect((await pullAll(app)).cases).toBe(0);
    vi.setSystemTime(new Date("2026-10-25T12:00:31Z"));
    expect((await pullAll(app)).cases).toBe(syntheticSeedCases.length);
    await app.close();
  });

  it("does not advance past a transaction committing later than 30 seconds", async () => {
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
    const store = new MemoryCaseStore([]) as MemoryCaseStore & {caseSyncSafeBefore: () => Promise<string | null>};
    let active: string | null = "2026-10-25T11:59:00Z";
    store.caseSyncSafeBefore = async () => active;
    const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true, syncPullSettleMs: 30000}), store});
    await store.saveCase(syntheticSeedCases[0]);
    vi.setSystemTime(new Date("2026-10-25T12:01:00Z"));
    expect((await pullAll(app)).cases).toBe(0);
    // The old write becomes visible only on commit; a newer committed row must
    // not have moved the cursor beyond it while the transaction was active.
    active = null;
    const committed = await pullAll(app);
    expect(committed.cases).toBe(1);
    expect((await pullAll(app, committed.cursor)).cases).toBe(0);
    await app.close();
  });
});


it("does not move a memory-store fallback boundary after a delayed watermark read", async () => {
  vi.useFakeTimers({toFake: ["Date"]});
  vi.setSystemTime(new Date("2026-10-25T12:00:40Z"));
  const store = new MemoryCaseStore(syntheticSeedCases) as MemoryCaseStore & {caseSyncSafeBefore: () => Promise<string | null>};
  store.caseSyncSafeBefore = async () => {
    vi.setSystemTime(new Date("2026-10-25T12:02:00Z"));
    return null;
  };
  vi.setSystemTime(new Date("2026-10-25T12:01:00Z"));
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true, syncPullSettleMs: 30000}), store});
  expect((await pullAll(app)).cases).toBe(0);
  await app.close();
});


it("recovers a legacy cursor poisoned by a future client timestamp once", async () => {
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true}), store: new MemoryCaseStore(syntheticSeedCases)});
  const legacy = Buffer.from(JSON.stringify({v: 1, changedAt: "2099-01-01T00:00:00.000Z", stableId: syntheticSeedCases[0].sync.stableId})).toString("base64url");
  const recovery = await pullAll(app, legacy);
  expect(recovery.cases).toBe(syntheticSeedCases.length);
  expect(JSON.parse(Buffer.from(recovery.cursor!, "base64url").toString("utf8")).v).toBe(2);
  expect((await pullAll(app, recovery.cursor)).cases).toBe(0);
  await app.close();
});


it("pages same-millisecond ties, holds recent rows and pages legacy replay without gaps", async () => {
  vi.useFakeTimers({toFake: ["Date"]});
  vi.setSystemTime(new Date("2026-10-25T12:02:00Z"));
  const store = new MemoryCaseStore(syntheticSeedCases);
  store.listCaseSyncChangeTimes = async () => new Map(syntheticSeedCases.map((row, i) => [row.sync.stableId,
    i === 1 ? "2026-10-25T12:01:59.000Z" : "2026-10-25T12:00:00.000Z"]));
  const app = buildApp({config: testConfig({iphoneBidirectionalSyncEnabled: true, syncPullSettleMs: 30000}), store});
  let cursor = Buffer.from(JSON.stringify({v: 1, changedAt: "2099-01-01T00:00:00.000Z", stableId: syntheticSeedCases[0].sync.stableId})).toString("base64url");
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
  expect(seen).toEqual([syntheticSeedCases[0].sync.stableId, syntheticSeedCases[2].sync.stableId]);
  expect((await pullAll(app, cursor)).cases).toBe(0);
  vi.setSystemTime(new Date("2026-10-25T12:02:31Z"));
  expect((await pullAll(app, cursor)).cases).toBe(1);
  await app.close();
});
