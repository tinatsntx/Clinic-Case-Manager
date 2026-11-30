import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { restoreBulkArchive } from "../src/admin/restoreBulkArchive";
import { deviceRecordProjection } from "../src/db/deviceRecordPush";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { CDLCaseService } from "../src/services/cdlCaseService";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { DeviceRecordPushService } from "../src/services/deviceRecordPushService";
import { admin, archive, device, syntheticCase } from "./fixtures/bulkArchive";
import { deviceRecords } from "./fixtures/deviceRecordPush";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const exec = promisify(execFile);

describe.skipIf(!databaseUrl)("PostgreSQL archive admission and administrative restore", () => {
  const database = "ccm_bulk_archive_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let target: string;
  let pool: Pool;
  let store: PostgresCaseStore;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
    bootstrap.on("error", () => {});
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = "/" + database;
    target = url.href;
    const createPool = (connectionString: string) => {
      const result = new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 30000 });
      result.on("error", () => {});
      result.on("connect", client => client.on("error", () => {}));
      return result;
    };
    await runMigrations(target, { createPool: url => createPool(url) as never });
    pool = createPool(target);
    store = new PostgresCaseStore(target, pool);
  }, 60000);

  afterAll(async () => {
    try {
      await pool?.end();
    } finally {
      try {
        if (created) {
          try { await bootstrap!.query(`DROP DATABASE ${database}`); }
          catch (error) {
            if ((error as { code?: string }).code !== "55006") throw error;
            await bootstrap!.query(`DROP DATABASE ${database} WITH (FORCE)`);
          }
        }
      } finally { await bootstrap?.end(); }
    }
  });

  beforeEach(async () => {
    await pool.query("TRUNCATE cdl_cases, audit_events, iphone_archive_admissions, patients CASCADE");
  });

  async function seed(count: number) {
    const rows = Array.from({ length: count }, syntheticCase);
    for (const row of rows) await store.saveCase(row);
    return rows;
  }
  function push(rows: ReturnType<typeof syntheticCase>[], clientId = device, actor = admin) {
    // Independent service instances use durable, shared counters.
    const service = new CDLCaseSyncService(new PostgresCaseStore(target, pool), 100, 1048576);
    return service.push({ clientId, changes: rows.map(archive) }, actor);
  }

  it("admits only one concurrent batch, holds a device-record push, and expires both counters", async () => {
    const rows = await seed(7);
    const result = await Promise.all([push(rows.slice(0, 3)), push(rows.slice(3, 6))]);
    expect(result.map(r => r.accepted.length).sort()).toEqual([0, 3]);
    const held = result.find(r => r.rejected.length)!;
    expect(held.rejected).toHaveLength(3);
    expect(held.rejected.every(item => item.error === "bulk_archive_held")).toBe(true);
    for (const item of held.rejected) {
      expect((await store.getCase(item.stableId!))?.sync).toMatchObject({ deletedAt: null, syncVersion: 1 });
      expect(await store.listAuditEvents(item.stableId!)).toHaveLength(0);
    }
    const patients = Array.from({ length: 3 }, () => {
      const row = structuredClone(deviceRecords.patient);
      row.sync.stableId = row.record.id = randomUUID();
      return row;
    });
    const phone = new DeviceRecordPushService(store);
    const heldPatients = await phone.push(patients, admin, id => store.getPatient(id));
    expect(heldPatients.rejected.map(i => i.error)).toEqual(Array(3).fill("bulk_archive_held"));
    expect(await store.listPatients(true)).toHaveLength(0);
    expect((await pool.query("SELECT changed_fields FROM audit_events WHERE action = 'iphone_sync_archive_held'")).rows)
      .toEqual(Array(2).fill({ changed_fields: ["held:3", "limit:5"] }));
    await pool.query("UPDATE iphone_archive_admissions SET admitted_at = now() - interval '11 minutes'");
    // Archives committed by a previous binary still count via their audit history.
    expect((await phone.push(patients, admin, id => store.getPatient(id))).upserted).toBe(0);
    await pool.query("UPDATE audit_events SET timestamp = now() - interval '11 minutes'");
    expect((await phone.push(patients, admin, id => store.getPatient(id))).upserted).toBe(3);
  });

  it("checks the admission again inside the case transaction before writing", async () => {
    const rows = await seed(2);
    const read = store.getCase.bind(store);
    const spy = vi.spyOn(store, "getCase").mockImplementationOnce(async id => {
      await pool.query("UPDATE iphone_archive_admissions SET admitted_at = now() - interval '11 minutes'");
      return read(id);
    });
    try {
      const service = new CDLCaseSyncService(store, 100, 1048576);
      const result = await service.push({ clientId: device, changes: rows.map(archive) }, admin);
      expect(result.rejected.map(item => item.error)).toEqual(["bulk_archive_held", "bulk_archive_held"]);
      expect(await store.listCases()).toHaveLength(2);
      expect((await store.listAuditEvents()).filter(row => row.action === "iphone_sync_archive_held"))
        .toMatchObject([{ changedFields: ["held:2"] }]);
    } finally { spy.mockRestore(); }
  });

  const start = "2026-11-30T12:00:00Z", end = "2026-11-30T12:10:00Z";
  const tags = ["deletedAt", "baseSyncVersion:1", "syncVersion:2", "clientId:" + device];
  async function archivedAt(id: string, actorId: string, tags: string[], stamp = start, delay = 0) {
    await pool.query(`UPDATE cdl_cases SET updated_at = $2, deleted_at = $2, updated_by_user_id = $3,
      source_device_id = $4, sync_version = 2, base_sync_version = 1 WHERE stable_id = $1`, [id, stamp, actorId, device]);
    await pool.query(`INSERT INTO audit_events VALUES ($1, $2, 'admin', 'iphone_sync_archive', $3, 'iphone-sync',
      $4::timestamptz + $5 * interval '1 second', $6)`, [randomUUID(), actorId, id, stamp, delay, tags]);
  }
  async function event(id: string, action: string, time: string) {
    await pool.query("INSERT INTO audit_events VALUES ($1, $2, 'admin', $3, $4, 'iphone-sync', $5, $6)",
      [randomUUID(), admin.id, action, id, time, action === "soft_delete" ? ["deletedAt"] : []]);
  }
  async function withIdsFile(ids: string[], run: (path: string) => Promise<void>) {
    const path = join(process.cwd(), ".be29-" + randomUUID() + ".txt");
    await writeFile(path, ids.join("\n") + "\n", { flag: "wx" });
    try { await run(path); } finally { await unlink(path); }
  }

  async function cli(...args: string[]) {
    const result = await exec(process.execPath, ["--import", "tsx", "src/admin/restoreBulkArchive.ts",
      "--from", start, "--to", end, ...args], { env: { ...process.env, DATABASE_URL: target } });
    expect(result.stderr).toBe("");
    return JSON.parse(result.stdout);
  }

  it("dry-runs and restores only untouched, matching current and legacy archives with one soft_restore each", async () => {
    const rows = await seed(8);
    const [clean, legacy, edited, conflict, otherActor, otherDevice, outside, noAudit] = rows.map(row => row.record.id);
    for (const id of [clean, edited, conflict]) await archivedAt(id, admin.id, tags);
    await event(clean, "iphone_sync_pull", "2026-11-30T12:01:00Z");
    await archivedAt(legacy, admin.id, ["deletedAt"], start, 2);
    await event(legacy, "soft_delete", "2026-11-30T12:00:01Z");
    await pool.query("UPDATE cdl_cases SET updated_at = deleted_at + interval '1 second' WHERE stable_id = $1", [edited]);
    await event(conflict, "iphone_sync_conflict", "2026-11-30T12:11:00Z");
    await archivedAt(otherActor, "other-actor", tags);
    await archivedAt(otherDevice, admin.id, [...tags.slice(0, 3), "clientId:other-device"]);
    await archivedAt(outside, admin.id, tags, end);
    await pool.query("UPDATE cdl_cases SET updated_at = $2, deleted_at = $2 WHERE stable_id = $1", [noAudit, start]);
    const dry = await cli("--actor", admin.id);
    expect(dry).toMatchObject({ eligible: 3, restored: 0, skipped: 0, conflicts: 0, timedOut: 0 });
    expect(dry.candidateIds.sort()).toEqual([clean, legacy, otherDevice].sort());
    expect(dry.unmatchedIds.sort()).toEqual([otherActor, noAudit].sort());
    expect(dry.excludedIds.sort()).toEqual([edited, conflict].sort());
    expect(await cli("--actor", admin.id, "--device", device)).toMatchObject({ eligible: 1, candidateIds: [clean] });
    expect(await store.listCases()).toHaveLength(0);
    await withIdsFile([clean], async file => {
      expect(await cli("--actor", admin.id, "--device", device, "--ids-file", file, "--apply")).toMatchObject({ restored: 1 });
    });
    await withIdsFile([legacy, otherDevice], async file => {
      expect(await cli("--actor", admin.id, "--ids-file", file, "--apply")).toMatchObject({ restored: 2 });
    });
    expect(await cli("--actor", admin.id, "--apply")).toMatchObject({ eligible: 0, restored: 0, refused: false });
    const restored = await store.listCases();
    expect(restored.map(row => row.record.id).sort()).toEqual([clean, legacy, otherDevice].sort());
    expect(restored.every(row => row.sync.syncVersion === 3 && row.sync.deletedAt === null)).toBe(true);
    const audits = await pool.query("SELECT actor_id, changed_fields FROM audit_events WHERE action = 'soft_restore'");
    expect(audits.rows).toEqual(Array(3).fill({ actor_id: "admin-bulk-archive-restore", changed_fields: ["deletedAt"] }));
  }, 30000);

  it("excludes a same-actor edit even before its separate batch audit commits", async () => {
    const [row] = await seed(1);
    const service = new CDLCaseService(store);
    const tombstone = (await service.archiveCaseFromIPhone(row.record.id, 1, admin, device))!;
    const time = Date.parse(tombstone.sync.deletedAt!);
    const options = { from: new Date(time - 1000).toISOString(), to: new Date(time + 1000).toISOString(), actor: admin.id };
    expect((await restoreBulkArchive(pool, { ...options, apply: false })).candidateIds).toEqual([row.record.id]);
    const addAudit = store.addAuditEvent.bind(store);
    const hook = vi.spyOn(store, "addAuditEvent").mockImplementationOnce(async audit => {
      const edited = (await store.getCase(row.record.id))!;
      expect(edited.sync).toMatchObject({ syncVersion: 3, updatedAt: edited.sync.deletedAt, updatedByUserId: admin.id });
      for (const apply of [false, true]) {
        expect(await restoreBulkArchive(pool, { ...options, apply })).toMatchObject({
          candidateIds: [], excludedIds: [row.record.id], restored: 0
        });
      }
      await addAudit(audit);
    });
    try {
      tombstone.sync.baseSyncVersion = 2;
      tombstone.record.labName = "Fictional edited lab";
      expect((await service.batchSync([tombstone], admin)).accepted).toHaveLength(1);
      expect(hook).toHaveBeenCalledOnce();
    } finally { hook.mockRestore(); }
  });

  it("requires reviewed IDs for outliers and overlapping sessions sharing the reported client ID", async () => {
    const [first, overlap, outlier] = (await seed(3)).map(row => row.record.id);
    await archivedAt(first, admin.id, tags);
    await archivedAt(overlap, "synthetic-second-actor", tags);
    const narrowed = { from: start, to: "2026-11-30T12:00:02Z", actor: admin.id, device, apply: true };
    expect(await restoreBulkArchive(pool, narrowed)).toMatchObject({
      candidateIds: [first], ambiguity: ["possibleOverlappingSessions"], refused: true, restored: 0
    });
    await archivedAt(outlier, admin.id, tags, "2026-11-30T12:09:00Z");
    const args = ["--device", device];
    const dry = await cli(...args);
    expect(dry.candidateIds.sort()).toEqual([first, overlap, outlier].sort());
    expect(dry.ambiguity).toEqual(["possibleOverlappingSessions", "separateBursts"]);
    await expect(cli(...args, "--apply")).rejects.toMatchObject({ code: 1, stdout: expect.stringContaining('"refused":true') });
    await withIdsFile([first, randomUUID()], async file => {
      await expect(cli(...args, "--apply", "--ids-file", file)).rejects.toMatchObject({ code: 1 });
    });
    await withIdsFile(["not-a-case-id"], async file => {
      await expect(cli(...args, "--apply", "--ids-file", file)).rejects.toMatchObject({ code: 2 });
    });
    expect(await store.listCases()).toHaveLength(0);
    await withIdsFile([first], async file => {
      expect(await cli(...args, "--ids-file", file, "--apply")).toMatchObject({ eligible: 1, restored: 1, refused: false });
    });
    expect((await store.listCases()).map(row => row.record.id)).toEqual([first]);
    await new CDLCaseService(store).unarchiveCase(overlap, 2, admin);
    // After a partial restore, the outlier still shares its identity with the
    // earlier burst even if it is the only remaining candidate for this actor.
    expect(await restoreBulkArchive(pool, { from: start, to: end, actor: admin.id, device, apply: true })).toMatchObject({
      candidateIds: [outlier], ambiguity: ["possibleOverlappingSessions", "separateBursts"], refused: true
    });
  }, 30000);

  it("matches a delayed legacy audit past --to and reports missing, late and ambiguous evidence", async () => {
    const [valid, missing, late, intervening, duplicate, noCompanion, partial] = (await seed(7)).map(row => row.record.id);
    const stamp = "2026-11-30T12:09:59Z";
    for (const id of [valid, late, intervening, duplicate, noCompanion]) {
      await archivedAt(id, admin.id, ["deletedAt"], stamp, id === late ? 181 : 2);
      if (id !== noCompanion) await event(id, "soft_delete", stamp);
    }
    await event(intervening, "update", end);
    await event(duplicate, "soft_delete", end);
    await archivedAt(partial, admin.id, ["deletedAt", "clientId:" + device], stamp);
    await pool.query("UPDATE cdl_cases SET updated_at = $2, deleted_at = $2, updated_by_user_id = $3 WHERE stable_id = $1",
      [missing, stamp, admin.id]);
    const options = { from: start, to: end, actor: admin.id };
    expect((await restoreBulkArchive(pool, { from: start, to: end, apply: true })).restored).toBe(0);
    const dry = await restoreBulkArchive(pool, { ...options, apply: false });
    expect(dry.candidateIds).toEqual([valid]);
    expect(dry.unmatchedIds.sort()).toEqual([late, missing].sort());
    expect(dry.excludedIds.sort()).toEqual([duplicate, intervening, noCompanion, partial].sort());
    expect(await restoreBulkArchive(pool, { ...options, ids: [valid], apply: true })).toMatchObject({ restored: 1 });
  });

  it.each(["patient", "taskItem", "operationalAsset"] as const)(
    "rechecks each %s reservation at write time, audits expired items once, and continues", async kind => {
      const fixture = deviceRecords[kind];
      const items = Array.from({ length: 4 }, (_, i) => {
        const id = randomUUID();
        return { ...fixture, record: { ...fixture.record, id },
          sync: { ...fixture.sync, stableId: id, deletedAt: i === 1 ? null : fixture.sync.deletedAt } };
      });
      const [expired1, ordinary, expired2, valid] = items.map(item => item.sync.stableId);
      const admit = store.admitArchiveBatch.bind(store);
      const hook = vi.spyOn(store, "admitArchiveBatch").mockImplementationOnce(async (...args) => {
        const admitted = await admit(...args);
        await pool.query("UPDATE iphone_archive_admissions SET admitted_at = now() - interval '11 minutes' WHERE item = ANY($1)",
          [[expired1, expired2].map(id => [kind, id, 0].join(":"))]);
        return admitted;
      });
      try {
        const result = await new DeviceRecordPushService(store).push(items, admin, async () => null);
        expect(result.accepted.map(item => item.stableId)).toEqual([ordinary, valid]);
        expect(result.rejected.map(({ stableId, error }) => [stableId, error])).toEqual([
          [expired1, "bulk_archive_held"], [expired2, "bulk_archive_held"]
        ]);
        // PostgreSQL's tuple transaction IDs prove that the reservation refresh
        // and the actual projection write committed in the very same transaction.
        const pinned = await pool.query(
          `SELECT r.xmin = a.xmin AS pinned FROM ${deviceRecordProjection[kind].table} r
           JOIN iphone_archive_admissions a ON a.item = $2 WHERE r.stable_id = $1`, [valid, [kind, valid, 0].join(":")]);
        expect(pinned.rows).toEqual([{ pinned: true }, { pinned: true }]);
        expect(await store.listAuditEvents(expired1)).toEqual([]);
        expect(await store.listAuditEvents(expired2)).toEqual([]);
        expect((await store.listAuditEvents()).filter(a => a.action === "iphone_sync_archive_held"))
          .toMatchObject([{ changedFields: ["held:2"] }]);
      } finally { hook.mockRestore(); }
    }
  );

  it.each(["statement", "idle"])("rolls back a %s timeout, releases the audit fence, and restores the next case", async kind => {
    const ids = (await seed(2)).map(row => row.record.id).sort();
    for (const id of ids) await archivedAt(id, admin.id, tags);
    const original = PostgresCaseStore.prototype.restoreIfEligible;
    const hook = vi.spyOn(PostgresCaseStore.prototype, "restoreIfEligible").mockImplementation(function(id, restore) {
      return original.call(this, id, async connection => {
        const result = await restore(connection);
        if (id === ids[0]) {
          // Stall after both the case update and soft_restore insert. Neither can survive the timeout.
          if (kind === "statement") await connection.query("SELECT pg_sleep(10)");
          else await new Promise(resolve => setTimeout(resolve, 4000));
        }
        return result;
      });
    });
    try {
      expect(await restoreBulkArchive(pool, { from: start, to: end, actor: admin.id, ids, apply: true }))
        .toMatchObject({ eligible: 2, restored: 1, timedOut: 1, skipped: 0, conflicts: 0 });
      expect((await store.listCases()).map(row => row.record.id)).toEqual([ids[1]]);
      expect((await store.listAuditEvents()).filter(a => a.action === "soft_restore").map(a => a.recordId)).toEqual([ids[1]]);
    } finally { hook.mockRestore(); }
  }, 20000);

  it("skips a row locked by another writer and restores it on a later run", async () => {
    const [row] = await seed(1);
    await archivedAt(row.record.id, admin.id, ["deletedAt"]);
    const writer = await pool.connect();
    const options = { from: start, to: end, actor: admin.id, apply: true };
    try {
      await writer.query("BEGIN");
      await writer.query("SELECT stable_id FROM cdl_cases WHERE stable_id = $1 FOR UPDATE", [row.record.id]);
      expect(await restoreBulkArchive(pool, options)).toMatchObject({ eligible: 1, restored: 0, skipped: 0, conflicts: 1 });
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
    }
    expect(await restoreBulkArchive(pool, options)).toMatchObject({ eligible: 1, restored: 1, skipped: 0, conflicts: 0 });
  });

  it("rechecks the original version and audit-only activity after candidate selection", async () => {
    const rows = await seed(3);
    for (const row of rows) await archivedAt(row.record.id, admin.id, tags);
    const original = PostgresCaseStore.prototype.restoreIfEligible;
    const hook = vi.spyOn(PostgresCaseStore.prototype, "restoreIfEligible").mockImplementation(async function(id, restore) {
      if (id === rows[0].record.id) await event(id, "iphone_sync_conflict", end);
      else if (id === rows[2].record.id) await pool.query(
        "UPDATE audit_events SET changed_fields = array_replace(changed_fields, 'baseSyncVersion:1', 'baseSyncVersion:0') WHERE record_id = $1", [id]);
      else await pool.query("UPDATE cdl_cases SET sync_version = sync_version + 1 WHERE stable_id = $1", [id]);
      return original.call(this, id, restore);
    });
    try {
      expect(await restoreBulkArchive(pool, { from: start, to: end, actor: admin.id, apply: true, ids: rows.map(r => r.record.id) }))
        .toMatchObject({ eligible: 3, restored: 0, skipped: 3, conflicts: 0 });
      expect(await store.listCases()).toHaveLength(0);
    } finally { hook.mockRestore(); }
  });
});
