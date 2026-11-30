import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { restoreBulkArchive } from "../src/admin/restoreBulkArchive";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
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
  async function archivedAt(id: string, actorId: string, tags: string[], stamp = start, delay = 0) {
    await pool.query(`UPDATE cdl_cases SET updated_at = $2, deleted_at = $2, updated_by_user_id = $3,
      source_device_id = $4, sync_version = 2, base_sync_version = 1 WHERE stable_id = $1`, [id, stamp, actorId, device]);
    await pool.query(`INSERT INTO audit_events VALUES ($1, $2, 'admin', 'iphone_sync_archive', $3, 'iphone-sync',
      $4::timestamptz + $5 * interval '1 second', $6)`, [randomUUID(), actorId, id, stamp, delay, tags]);
  }
  async function event(id: string, action: string, time: string) {
    await pool.query("INSERT INTO audit_events VALUES ($1, $2, 'admin', $3, $4, 'iphone-sync', $5, '{}')",
      [randomUUID(), admin.id, action, id, time]);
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
    const tags = ["deletedAt", "baseSyncVersion:1", "syncVersion:2", "clientId:" + device];
    for (const id of [clean, edited, conflict]) await archivedAt(id, admin.id, tags);
    await event(clean, "iphone_sync_pull", "2026-11-30T12:01:00Z");
    await archivedAt(legacy, admin.id, ["deletedAt"], start, 2);
    await event(legacy, "soft_delete", "2026-11-30T12:00:01Z");
    await pool.query("UPDATE cdl_cases SET updated_at = deleted_at + interval '1 second' WHERE stable_id = $1", [edited]);
    await event(conflict, "iphone_sync_conflict", "2026-11-30T12:11:00Z");
    await archivedAt(otherActor, "other-actor", tags);
    await archivedAt(otherDevice, admin.id, ["deletedAt", "clientId:other-device"]);
    await archivedAt(outside, admin.id, tags, end);
    await pool.query("UPDATE cdl_cases SET updated_at = $2, deleted_at = $2 WHERE stable_id = $1", [noAudit, start]);
    expect(await cli("--actor", admin.id)).toEqual({ eligible: 3, restored: 0, skipped: 0, conflicts: 0 });
    expect(await cli("--actor", admin.id, "--device", device)).toEqual({ eligible: 1, restored: 0, skipped: 0, conflicts: 0 });
    expect(await store.listCases()).toHaveLength(0);
    expect(await cli("--actor", admin.id, "--device", device, "--apply")).toEqual({ eligible: 1, restored: 1, skipped: 0, conflicts: 0 });
    expect(await cli("--actor", admin.id, "--apply")).toEqual({ eligible: 2, restored: 2, skipped: 0, conflicts: 0 });
    expect(await cli("--actor", admin.id, "--apply")).toEqual({ eligible: 0, restored: 0, skipped: 0, conflicts: 0 });
    const restored = await store.listCases();
    expect(restored.map(row => row.record.id).sort()).toEqual([clean, legacy, otherDevice].sort());
    expect(restored.every(row => row.sync.syncVersion === 3 && row.sync.deletedAt === null)).toBe(true);
    const audits = await pool.query("SELECT actor_id, changed_fields FROM audit_events WHERE action = 'soft_restore'");
    expect(audits.rows).toEqual(Array(3).fill({ actor_id: "admin-bulk-archive-restore", changed_fields: ["deletedAt"] }));
  }, 30000);

  it("skips a row locked by another writer and restores it on a later run", async () => {
    const [row] = await seed(1);
    await archivedAt(row.record.id, admin.id, ["deletedAt"]);
    const writer = await pool.connect();
    const options = { from: start, to: end, actor: admin.id, apply: true };
    try {
      await writer.query("BEGIN");
      await writer.query("SELECT stable_id FROM cdl_cases WHERE stable_id = $1 FOR UPDATE", [row.record.id]);
      expect(await restoreBulkArchive(pool, options)).toEqual({ eligible: 1, restored: 0, skipped: 0, conflicts: 1 });
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
    }
    expect(await restoreBulkArchive(pool, options)).toEqual({ eligible: 1, restored: 1, skipped: 0, conflicts: 0 });
  });

  it("rechecks the original version and audit-only activity after candidate selection", async () => {
    const rows = await seed(2);
    for (const row of rows) await archivedAt(row.record.id, admin.id, ["deletedAt"]);
    const original = PostgresCaseStore.prototype.restoreIfEligible;
    const hook = vi.spyOn(PostgresCaseStore.prototype, "restoreIfEligible").mockImplementation(async function(id, restore) {
      if (id === rows[0].record.id) await event(id, "iphone_sync_conflict", end);
      else await pool.query("UPDATE cdl_cases SET sync_version = sync_version + 1 WHERE stable_id = $1", [id]);
      return original.call(this, id, restore);
    });
    try {
      expect(await restoreBulkArchive(pool, { from: start, to: end, actor: admin.id, apply: true }))
        .toEqual({ eligible: 2, restored: 0, skipped: 2, conflicts: 0 });
      expect(await store.listCases()).toHaveLength(0);
    } finally { hook.mockRestore(); }
  });
});
