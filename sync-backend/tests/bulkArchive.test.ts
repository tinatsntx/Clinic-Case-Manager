import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { parseRestoreArgs, restoreBulkArchive } from "../src/admin/restoreBulkArchive";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { admin, archive, device, syntheticCase } from "./fixtures/bulkArchive";
import { deviceRecords } from "./fixtures/deviceRecordPush";

function setup(count: number) {
  const cases = Array.from({ length: count }, syntheticCase);
  const store = new MemoryCaseStore(cases);
  const service = new CDLCaseSyncService(store, 100, 1_048_576);
  function push(rows: typeof cases, clientId = device, actor = admin) {
    return service.push({ clientId, changes: rows.map(archive) }, actor);
  }
  return { store, cases, service, push };
}

afterEach(() => vi.useRealTimers());

describe("iPhone bulk archive hold", () => {
  it.each([[20, 5], [200, 10], [600, 25]])("allows the exact limit for %i active cases and holds one more", async (size, limit) => {
    const { cases, push, store } = setup(size);
    const hold = await push(cases.slice(0, limit + 1));
    expect(hold.rejected).toHaveLength(limit + 1);
    expect(hold.rejected.every(item => item.error === "bulk_archive_held" && item.message!.length <= 100)).toBe(true);
    expect(await store.listCases()).toHaveLength(size);
    const audits = await store.listAuditEvents();
    expect(audits.filter(event => event.action === "iphone_sync_archive")).toHaveLength(0);
    expect(audits.filter(event => event.action === "iphone_sync_archive_held")).toMatchObject([
      { actorId: admin.id, recordId: "00000000-0000-0000-0000-000000000000", changedFields: [`held:${limit + 1}`, `limit:${limit}`] }
    ]);
    const accepted = await push(cases.slice(0, limit));
    expect(accepted.accepted.filter(item => item.status === "archived")).toHaveLength(limit);
    expect((await push([cases[0]])).accepted[0].status).toBe("unchanged");
    expect((await push([cases[limit]])).rejected[0].error).toBe("bulk_archive_held");
  });

  it("applies a mixed batch's upsert while holding every archive", async () => {
    const { cases, store, service } = setup(6);
    const addition = syntheticCase();
    const response = await service.push({ clientId: device, changes: [
      ...cases.map(archive), { ...archive(addition), operation: "upsert", baseSyncVersion: 0, case: addition }
    ] }, admin);
    expect(response.accepted).toMatchObject([{ status: "inserted" }]);
    expect(response.rejected).toHaveLength(6);
    expect(await store.listCases()).toHaveLength(7);
  });

  it("holds the rest of a stalled batch if its admission expires before a case write", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    const { cases, store, push } = setup(3);
    const getCase = store.getCase.bind(store);
    vi.spyOn(store, "getCase").mockImplementationOnce(id => {
      vi.setSystemTime(new Date("2026-11-30T12:10:00Z"));
      return getCase(id);
    });
    const result = await push(cases);
    expect(result.rejected.map(item => item.error)).toEqual(Array(3).fill("bulk_archive_held"));
    expect(await store.listCases()).toHaveLength(3);
    expect((await store.listAuditEvents()).filter(row => row.action === "iphone_sync_archive_held"))
      .toMatchObject([{ changedFields: ["held:3"] }]);
  });

  it("isolates unrelated phones, resists identity rotation, and expires at the window boundary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    const { cases, push } = setup(12);
    const other = { ...admin, id: "synthetic-other" };
    expect((await push(cases.slice(0, 5))).accepted).toHaveLength(5);
    expect((await push([cases[5]], "another-phone")).rejected).toHaveLength(1);
    expect((await push([cases[5]], device, other)).rejected).toHaveLength(1);
    expect((await push([cases[5]], "another-phone", other)).accepted).toHaveLength(1);
    vi.setSystemTime(new Date("2026-11-30T12:09:59.999Z"));
    expect((await push([cases[6]])).rejected).toHaveLength(1);
    vi.setSystemTime(new Date("2026-11-30T12:10:00Z"));
    expect((await push([cases[6]])).accepted).toHaveLength(1);
  });

  it.each([
    ["patients", "patients", deviceRecords.patient],
    ["task-items", "taskItems", deviceRecords.taskItem],
    ["operational-assets", "operationalAssets", deviceRecords.operationalAsset]
  ] as const)("guards %s pushes using the shared actor window and preserves unmarked edits", async (path, key, fixture) => {
    const { cases, store, push } = setup(6);
    await push(cases.slice(0, 5));
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, taskItemSyncEnabled: true, operationalAssetSyncEnabled: true }), store });
    try {
      const id = randomUUID();
      const regular = { ...fixture, record: { ...fixture.record, id }, sync: { ...fixture.sync, stableId: id, deletedAt: null } };
      const marked = { ...fixture, sync: { ...fixture.sync, sourceDeviceId: null, updatedByUserId: "synthetic-untrusted" } };
      const response = await app.inject({ method: "POST", url: "/v1/sync/" + path + "/push",
        headers: { "x-dev-role": "admin", "x-dev-user": admin.id }, payload: { [key]: [marked, regular] } });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ upserted: 1, accepted: [{ stableId: id }],
        rejected: [{ stableId: marked.sync.stableId, error: "bulk_archive_held" }] });
      expect(await store.listAuditEvents(marked.sync.stableId)).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it("reads threshold overrides and refuses malformed configurations", () => {
    const env = { IPHONE_BULK_ARCHIVE_MAX_ITEMS: "8", IPHONE_BULK_ARCHIVE_PERCENT: "2", IPHONE_BULK_ARCHIVE_WINDOW_MINUTES: "3" };
    expect(loadConfig(env).bulkArchivePolicy).toEqual({ maxItems: 8, percent: 2, windowMinutes: 3 });
    for (const [key, value] of Object.entries(env)) {
      expect(() => loadConfig({ ...env, [key]: value + "x" })).toThrow(key);
      expect(() => loadConfig({ ...env, [key]: "0" })).toThrow(key);
    }
  });
});

describe("admin bulk restore arguments", () => {
  const from = "2026-11-30T12:00:00Z", to = "2026-11-30T12:10:00Z";
  it("defaults to a read-only inspection with case IDs for review", async () => {
    const options = parseRestoreArgs(["--from", from, "--to", to, "--device", device]);
    const id = randomUUID();
    const pool = { query: vi.fn().mockResolvedValue({ rows: [
      { stable_id: id, matches_identity: true, untouched_archive: true, incident_identity: true, deleted_at: new Date(from) }
    ] }) };
    expect(await restoreBulkArchive(pool as never, options)).toMatchObject({
      eligible: 1, candidateIds: [id], restored: 0, conflicts: 0, skipped: 0, timedOut: 0, ambiguity: []
    });
    expect(pool.query).toHaveBeenCalledTimes(2);
    expect(pool.query.mock.calls.every(([sql]) => sql.trimStart().startsWith("SELECT"))).toBe(true);
    expect(parseRestoreArgs(["--from", from, "--to", to, "--actor", admin.id, "--apply"]).apply).toBe(true);
  });
  it.each([[], ["--apply"], ["--from", from, "--actor", admin.id], ["--to", to, "--actor", admin.id],
    ["--from", from, "--to", to], ["--from", to, "--to", from, "--actor", admin.id],
    ["--from", "2026-11-30", "--to", to, "--actor", admin.id],
    ["--from", from, "--to", to, "--actor", admin.id, "--actor", "another"]])("refuses unsafe or ambiguous arguments %#", (...args) => {
    expect(() => parseRestoreArgs(args)).toThrow();
  });
});
