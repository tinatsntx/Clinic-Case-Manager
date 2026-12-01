import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { applyBulkArchive, discoverBulkArchive } from "../src/admin/restoreBulkArchive";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { deviceRecordProjection } from "../src/db/deviceRecordPush";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { CDLCaseService } from "../src/services/cdlCaseService";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { DeviceRecordPushService } from "../src/services/deviceRecordPushService";
import { admin, archive, device, syntheticCase } from "./fixtures/bulkArchive";
import { withMigrationSubsetDirectory } from "./helpers/migrationSubsetDirectory";
import { deviceRecords } from "./fixtures/deviceRecordPush";
import { clinicPostgresTestUrl, clinicTestPool, createClinicTestDatabase } from "./helpers/clinicPostgresTestUrl";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const exec = promisify(execFile);

it("requires a loopback CCM test database before creating the archive scenario database", () => {
  const allowed = "postgresql://localhost/ccm_archive_test";
  expect(clinicPostgresTestUrl(allowed).pathname).toBe("/ccm_archive_test");
  expect(clinicPostgresTestUrl("postgres://127.0.0.1/ccm_clinic_ci").pathname).toBe("/ccm_clinic_ci");
  for (const invalid of [
    allowed.replace("localhost", "db.example.invalid"), allowed.replace("_test", ""),
    allowed.replace("postgresql:", "https:"), allowed + "?host=example.invalid", allowed + "#fragment"
  ]) {
    expect(() => clinicPostgresTestUrl(invalid)).toThrow("loopback CCM test database");
  }
});

describe.skipIf(!databaseUrl)("PostgreSQL archive admission and administrative restore", () => {
  let scenario: Awaited<ReturnType<typeof createClinicTestDatabase>>;
  let target: string;
  let pool: Pool;
  let store: PostgresCaseStore;

  beforeAll(async () => {
    scenario = await createClinicTestDatabase(databaseUrl!);
    target = scenario.url;
    await runMigrations(target, { createPool: clinicTestPool });
    pool = clinicTestPool(target);
    store = new PostgresCaseStore(target, pool);
  }, 60000);

  afterAll(async () => {
    try { await pool?.end(); }
    finally { await scenario?.drop(); }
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

  function newUpsert() {
    const row = syntheticCase();
    return { ...archive(row), operation: "upsert", baseSyncVersion: 0, case: row };
  }

  async function withAdmissionLock(scope: string, check: () => Promise<void>) {
    const locker = await pool.connect();
    try {
      await locker.query("BEGIN");
      await locker.query("SELECT pg_advisory_xact_lock(hashtextextended('iphone-archive:' || $1::text, 0))", [scope]);
      await check();
    } finally {
      try { await locker.query("ROLLBACK"); }
      finally { locker.release(); }
    }
  }

  // The restore lock allows the admission read but blocks audit inserts. Release
  // it only after an ordinary insert has waited longer than the held-audit budget.
  async function pushUnderBriefAuditLock<T>(push: () => PromiseLike<T>): Promise<T> {
    const locker = await pool.connect();
    try {
      await locker.query("BEGIN");
      await locker.query("LOCK TABLE audit_events IN SHARE ROW EXCLUSIVE MODE");
      const unlock = vi.waitFor(async () => {
        const waiting = await pool.query(`
          SELECT 1 FROM pg_locks
          WHERE database = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND relation = 'audit_events'::regclass AND mode = 'RowExclusiveLock' AND NOT granted
            AND waitstart < clock_timestamp() - interval '100 milliseconds'`);
        expect(waiting.rowCount).toBe(1);
      }, { timeout: 2000, interval: 20 }).finally(() => locker.query("ROLLBACK"));
      const [write, lock] = await Promise.allSettled([Promise.resolve().then(push), unlock]);
      if (write.status === "rejected") throw write.reason;
      if (lock.status === "rejected") throw lock.reason;
      return write.value;
    } finally {
      locker.release();
    }
  }

  it("returns threshold holds and an unchanged retry while a restore lock blocks audit inserts", async () => {
    const cases = await seed(6);
    const retry = newUpsert();
    const app = buildApp({ config: testConfig({ databaseUrl: target, iphoneBidirectionalSyncEnabled: true }) });
    const post = (changes: unknown[]) => app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push",
      headers: { "x-dev-user": admin.id, "x-dev-role": "admin" }, payload: { clientId: device, changes } });
    const locker = await pool.connect();
    const warn = vi.spyOn(console, "warn");
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      expect((await post([retry])).json().accepted).toMatchObject([{ status: "inserted" }]);
      await locker.query("BEGIN");
      await locker.query("LOCK TABLE audit_events IN SHARE ROW EXCLUSIVE MODE");
      const response = await Promise.race([
        post([...cases.map(archive), retry]),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(() => reject(new Error("Held push exceeded its deadline")), 7000);
        })
      ]);
      expect(response.statusCode).toBe(200);
      const result = response.json();
      expect(result.accepted).toMatchObject([{ stableId: retry.stableId, status: "unchanged" }]);
      expect(result.rejected.map((row: { error: string }) => row.error))
        .toEqual(Array(6).fill("bulk_archive_held"));
      expect(warn.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
        { operation: "iphone_sync_archive_held", missedAudits: 1, held: 6, limit: 5 },
        { operation: "iphone_sync_push", missedAudits: 1, accepted: 1, rejected: 6, conflicts: 0 }
      ]);
    } finally {
      clearTimeout(deadline);
      await locker.query("ROLLBACK");
      locker.release();
      warn.mockRestore();
      await app.close();
    }
  }, 15000);

  it("commits a mixed batch's ordinary case edit when the brief restore lock releases", async () => {
    const [ordinary, ...destructive] = await seed(7);
    const changed = structuredClone(ordinary);
    changed.record.cdlFollowUpResponseSummary = "synthetic updated summary";
    const edit = { ...archive(ordinary), operation: "upsert", case: changed };
    const app = buildApp({ config: testConfig({ databaseUrl: target, iphoneBidirectionalSyncEnabled: true }) });
    try {
      const response = await pushUnderBriefAuditLock(() => app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push",
        headers: { "x-dev-user": admin.id, "x-dev-role": "admin" },
        payload: { clientId: device, changes: [edit, ...destructive.map(archive)] } }));
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        accepted: [{ stableId: edit.stableId, status: "updated", syncVersion: 2 }], conflicts: [],
        rejected: destructive.map(row => ({ stableId: row.sync.stableId, error: "bulk_archive_held" }))
      });
      expect((await store.getCase(edit.stableId))?.record.cdlFollowUpResponseSummary)
        .toBe(changed.record.cdlFollowUpResponseSummary);
      expect(await store.listAuditEvents(edit.stableId)).toMatchObject([{ action: "update" }]);
      expect(await store.listCases()).toHaveLength(7);
    } finally {
      await app.close();
    }
  });

  it("commits an unmarked device write in the same push as held delete markers", async () => {
    const destructive = Array.from({ length: 6 }, () => {
      const item = structuredClone(deviceRecords.patient);
      item.sync.stableId = item.record.id = randomUUID();
      return item;
    });
    const ordinary = structuredClone(deviceRecords.patient);
    const unmarked = { ...ordinary, sync: { ...ordinary.sync, deletedAt: null } };
    const service = new DeviceRecordPushService(store);
    const result = await pushUnderBriefAuditLock(() =>
      service.push([...destructive, unmarked], admin, id => store.getPatient(id)));
    expect(result).toMatchObject({
      upserted: 1, accepted: [{ stableId: ordinary.record.id, status: "upserted" }], conflicts: [],
      rejected: destructive.map(item => ({ stableId: item.record.id, error: "bulk_archive_held" }))
    });
    expect(await store.listPatients(true)).toHaveLength(1);
    expect(await store.listAuditEvents(ordinary.record.id)).toMatchObject([{ action: "patient_iphone_push" }]);
  });

  it("waits for an ordinary push summary when no destructive items are held", async () => {
    const service = new CDLCaseSyncService(store, 100, 1048576);
    const result = await pushUnderBriefAuditLock(() => service.push({ clientId: device, changes: [] }, admin));
    expect(result).toMatchObject({ accepted: [], conflicts: [], rejected: [] });
    expect(await store.listAuditEvents()).toMatchObject([{ action: "iphone_sync_push" }]);
  });

  it("commits an ordinary edit and its audit when only the hold and summary inserts fail", async () => {
    const cases = await seed(6);
    const addition = newUpsert();
    const service = new CDLCaseSyncService(store, 100, 1048576);
    await pool.query(`ALTER TABLE audit_events ADD CONSTRAINT synthetic_metadata_unavailable
      CHECK (action NOT IN ('iphone_sync_archive_held', 'iphone_sync_push'))`);
    const warn = vi.spyOn(console, "warn");
    try {
      const result = await service.push({ clientId: device, changes: [...cases.map(archive), addition] }, admin);
      expect(result.rejected.map(row => row.error)).toEqual(Array(6).fill("bulk_archive_held"));
      expect(result.accepted).toMatchObject([{ stableId: addition.stableId, status: "inserted" }]);
      expect(await store.listAuditEvents(addition.stableId)).toMatchObject([{ action: "create" }]);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
      await pool.query("ALTER TABLE audit_events DROP CONSTRAINT synthetic_metadata_unavailable");
    }
  });

  it("keeps unrelated mixed pushes moving while an archive is row-locked and holds only destructive work on timeout", async () => {
    const [blocked, independent] = await seed(2);
    const locker = await pool.connect();
    const service = new CDLCaseSyncService(store, 100, 1048576);
    const sameBatchEdit = newUpsert();
    const otherEdit = newUpsert();
    let pending: ReturnType<typeof service.push> | undefined;
    try {
      await locker.query("BEGIN");
      const { rows: [lock] } = await locker.query(
        "SELECT pg_backend_pid() AS pid FROM cdl_cases WHERE stable_id = $1 FOR UPDATE", [blocked.record.id]);
      pending = service.push({ clientId: device, changes: [sameBatchEdit, archive(blocked)] }, admin);
      const waiters = () => pool.query(
        "SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))", [lock.pid]);
      await vi.waitFor(async () => expect((await waiters()).rowCount).toBe(1), { timeout: 2000, interval: 20 });
      const other = await service.push({ clientId: "other-phone", changes: [archive(independent), otherEdit] },
        { ...admin, id: "other-admin" });
      expect(other.accepted.map(row => row.stableId)).toEqual([independent.record.id, otherEdit.stableId]);
      expect((await waiters()).rowCount).toBe(1);

      const result = await pending;
      expect(result.accepted.map(row => row.stableId)).toEqual([sameBatchEdit.stableId]);
      expect(result.rejected).toMatchObject([{ stableId: blocked.record.id, error: "bulk_archive_held" }]);
      expect((await store.getCase(blocked.record.id))?.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
      expect(await store.listAuditEvents(blocked.record.id)).toEqual([]);
      expect((await store.listAuditEvents()).filter(e => e.action === "iphone_sync_archive_held"))
        .toMatchObject([{ actorId: admin.id, changedFields: ["held:1"] }]);
    } finally {
      await locker.query("ROLLBACK");
      locker.release();
      await pending;
    }
  }, 12000);

  it("returns a retryable case push error before writing any item when the actor admission lock times out", async () => {
    const [row] = await seed(1);
    const addition = newUpsert();
    const app = buildApp({ config: testConfig({ databaseUrl: target, iphoneBidirectionalSyncEnabled: true }) });
    const post = () => app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push",
      headers: { "x-dev-user": admin.id, "x-dev-role": "admin" },
      payload: { clientId: device, changes: [addition, archive(row)] } });
    try {
      await withAdmissionLock("actor:" + admin.id, async () => {
        const failed = await post();
        expect(failed.statusCode).toBe(500);
        expect(failed.json()).toMatchObject({ error: "internal_server_error", failureCode: "cdl_sync_push_failed" });
        expect((await store.getCase(row.record.id))?.sync).toMatchObject({ deletedAt: null, syncVersion: 1 });
        expect(await store.getCase(addition.stableId)).toBeNull();
        expect((await pool.query("SELECT 1 FROM iphone_archive_admissions")).rowCount).toBe(0);
        expect(await store.listAuditEvents()).toEqual([]);
      });
      const retry = await post();
      expect(retry.statusCode).toBe(200);
      expect(retry.json()).toMatchObject({ accepted: [{ status: "inserted" }, { status: "archived" }], rejected: [] });
    } finally {
      await app.close();
    }
  }, 12000);

  it("retries the whole patient push on device admission lock timeout and still holds over-limit markers", async () => {
    const markers = Array.from({ length: 6 }, () => {
      const item = structuredClone(deviceRecords.patient);
      item.record.id = item.sync.stableId = randomUUID();
      return item;
    });
    const ordinary = { ...deviceRecords.patient, sync: { ...deviceRecords.patient.sync, deletedAt: null } };
    const app = buildApp({ config: testConfig({ databaseUrl: target, patientSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const post = (patients: unknown[]) => app.inject({ method: "POST", url: "/v1/sync/patients/push",
      headers: { "x-dev-user": admin.id, "x-dev-role": "admin" }, payload: { patients } });
    const batch = [ordinary, markers[0]];
    try {
      await withAdmissionLock("device:" + markers[0].sync.sourceDeviceId, async () => {
        const failed = await post(batch);
        expect(failed.statusCode).toBe(500);
        expect(failed.json()).toMatchObject({ error: "internal_server_error", failureCode: "unexpected_error" });
        expect(await store.listPatients(true)).toEqual([]);
        expect((await pool.query("SELECT 1 FROM iphone_archive_admissions")).rowCount).toBe(0);
        expect(await store.listAuditEvents()).toEqual([]);
      });
      const retry = await post(batch);
      expect(retry.statusCode).toBe(200);
      expect(retry.json()).toMatchObject({ upserted: 2, rejected: [] });
      const overLimit = await post(markers);
      expect(overLimit.statusCode).toBe(200);
      expect(overLimit.json()).toMatchObject({ upserted: 0,
        rejected: markers.map(item => ({ stableId: item.record.id, error: "bulk_archive_held" })) });
    } finally {
      await app.close();
    }
  }, 12000);

  it("rolls back a statement timeout while inserting reservations and leaves the case push retryable", async () => {
    const [row] = await seed(1);
    const addition = newUpsert();
    const app = buildApp({ config: testConfig({ databaseUrl: target, iphoneBidirectionalSyncEnabled: true }) });
    try {
      await pool.query(`CREATE FUNCTION stall_admission() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_sleep(10); RETURN NULL; END $$`);
      await pool.query("CREATE TRIGGER stall AFTER INSERT ON iphone_archive_admissions FOR EACH STATEMENT EXECUTE FUNCTION stall_admission()");
      const failed = await app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push",
        headers: { "x-dev-user": admin.id, "x-dev-role": "admin" },
        payload: { clientId: device, changes: [addition, archive(row)] } });
      expect(failed.statusCode).toBe(500);
      expect(failed.json()).toMatchObject({ error: "internal_server_error", failureCode: "cdl_sync_push_failed" });
      expect((await pool.query("SELECT 1 FROM iphone_archive_admissions")).rowCount).toBe(0);
      expect(await store.getCase(addition.stableId)).toBeNull();
      expect((await store.getCase(row.record.id))?.sync.deletedAt).toBeNull();
      expect(await store.listAuditEvents()).toEqual([]);
    } finally {
      await pool.query("DROP FUNCTION IF EXISTS stall_admission() CASCADE");
      await app.close();
    }
  }, 12000);

  it.each(["actor", "client"])("serializes admissions that share only the %s counter", async shared => {
    const rows = await seed(6);
    const other = shared === "actor" ? admin : { ...admin, id: "other-admin" };
    const otherPhone = shared === "client" ? device : "other-phone";
    const results = await Promise.all([push(rows.slice(0, 3)), push(rows.slice(3), otherPhone, other)]);
    expect(results.map(result => result.accepted.length).sort()).toEqual([0, 3]);
    expect(results.flatMap(result => result.rejected.map(item => item.error))).toEqual(Array(3).fill("bulk_archive_held"));
  });

  it("skips repeated maintenance ticks before 053 and resumes on the same timer after migration", async () => {
    const older = await createClinicTestDatabase(databaseUrl!);
    const olderPool = clinicTestPool(older.url);
    const olderStore = new PostgresCaseStore(older.url, olderPool);
    const interval = vi.spyOn(globalThis, "setInterval");
    const onError = vi.fn();
    try {
      await withMigrationSubsetDirectory(52, migrationsDir =>
        runMigrations(older.url, { migrationsDir, createPool: clinicTestPool }));
      olderStore.startArchiveAdmissionMaintenance(onError);
      const tick = interval.mock.calls.find(([, ms]) => ms === 15 * 60_000)![0] as () => Promise<void>;
      await tick();
      await tick();
      expect(onError).not.toHaveBeenCalled();
      await runMigrations(older.url, { createPool: clinicTestPool });
      await olderPool.query("INSERT INTO iphone_archive_admissions VALUES ('actor:old', 'old', now() - interval '2 days')");
      await tick();
      expect((await olderPool.query("SELECT item FROM iphone_archive_admissions")).rows).toEqual([]);
      expect(onError).not.toHaveBeenCalled();
    } finally {
      interval.mockRestore();
      try { await olderStore.close(); }
      finally { await older.drop(); }
    }
  }, 60000);

  it("prunes expired admissions on admission and on the maintenance tick with no phone traffic", async () => {
    const expire = () => pool.query(`INSERT INTO iphone_archive_admissions VALUES
      ('actor:expired', 'old', now() - interval '25 hours')`);
    const evidence = async () => (await pool.query(
      "SELECT item FROM iphone_archive_admissions WHERE scope IN ('actor:expired', 'actor:recent') ORDER BY item"
    )).rows;
    await expire();
    await pool.query("INSERT INTO iphone_archive_admissions VALUES ('actor:recent', 'keep', now() - interval '23 hours')");
    await push(await seed(1));
    expect(await evidence()).toEqual([{ item: "keep" }]);
    await expire();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const app = buildApp({ config: testConfig({ databaseUrl: target }) });
    try {
      await app.ready();
      await vi.advanceTimersByTimeAsync(15 * 60_000);
      await vi.waitFor(async () => expect(await evidence()).toEqual([{ item: "keep" }]));
    } finally {
      await app.close();
      vi.useRealTimers();
    }
  });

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
    const path = join(process.cwd(), ".be29-" + randomUUID() + ".json");
    await writeFile(path, JSON.stringify(ids), { flag: "wx" });
    try { await run(path); } finally { await unlink(path); }
  }

  function cli(...args: string[]) {
    return exec(process.execPath, ["--import", "tsx", "src/admin/restoreBulkArchive.ts",
      "--from", start, "--to", end, ...args], { env: { ...process.env, DATABASE_URL: target } });
  }

  async function cliReport(status: 0 | 1, ...args: string[]) {
    const result = await cli(...args).then(value => ({ ...value, code: 0 }), error => error);
    expect(result.code).toBe(status);
    expect(result.stderr).toBe("");
    return JSON.parse(result.stdout);
  }

  const filters = { from: start, to: end, actor: admin.id };

  it("exports only clean UUIDs, restores a reviewed subset, and skips an already restored case on rerun", async () => {
    const [clean, second, legacy, edited, competing, otherActor, otherDevice, outside, noAudit] =
      (await seed(9)).map(row => row.record.id);
    for (const id of [clean, second, edited, competing]) await archivedAt(id, admin.id, tags);
    await event(clean, "iphone_sync_pull", end);
    await archivedAt(legacy, admin.id, ["deletedAt"]);
    await event(competing, "soft_delete", start);
    await event(edited, "iphone_sync_conflict", "2026-11-30T13:00:00Z");
    await archivedAt(otherActor, "synthetic-other-actor", tags);
    await archivedAt(otherDevice, admin.id, [...tags.slice(0, 3), "clientId:other-device"]);
    await archivedAt(outside, admin.id, tags, end);
    await pool.query("UPDATE cdl_cases SET deleted_at = $2 WHERE stable_id = $1", [noAudit, start]);

    const path = join(process.cwd(), ".be29-" + randomUUID() + ".json");
    const args = ["--actor", admin.id];
    try {
      const output = await cliReport(0, ...args, "--out", path);
      expect(output).toEqual({
        counts: { version_evidence_ok: 3, legacy_no_version_evidence: 1, ambiguous: 1, edited_after_archive: 1, unmatched_tombstone: 2 },
        ids: { version_evidence_ok: [clean, second, otherDevice].sort(), legacy_no_version_evidence: [legacy],
          ambiguous: [competing], edited_after_archive: [edited], unmatched_tombstone: [otherActor, noAudit].sort() }
      });
      expect(JSON.parse(await readFile(path, "utf8"))).toEqual(output.ids.version_evidence_ok);
      expect((await cliReport(0, ...args, "--device", device)).ids.version_evidence_ok).toEqual([clean, second].sort());
      expect(await store.listCases()).toHaveLength(0);
      await writeFile(path, JSON.stringify([clean]));
      // Repeating discovery must not overwrite the operator's reviewed subset.
      await expect(cli(...args, "--out", path)).rejects.toMatchObject({ code: 1 });
      expect(JSON.parse(await readFile(path, "utf8"))).toEqual([clean]);
      await expect(cli(...args, "--apply")).rejects.toMatchObject({ code: 2 });
      const apply = [...args, "--ids-file", path, "--apply"];
      expect(await cliReport(0, ...apply)).toMatchObject({ requested: 1, restored: 1, skipped: 0 });
      expect(await cliReport(1, ...apply)).toMatchObject({ requested: 1, restored: 0, skipped: 1,
        skippedIds: [{ id: clean, reason: "not_tombstoned" }] });
      expect((await store.listCases()).map(row => row.record.id)).toEqual([clean]);
      expect((await store.getCase(clean))?.sync).toMatchObject({ syncVersion: 3, deletedAt: null });
      expect((await pool.query("SELECT actor_id, changed_fields FROM audit_events WHERE action = 'soft_restore'")).rows)
        .toEqual([{ actor_id: "admin-bulk-archive-restore", changed_fields: ["deletedAt"] }]);
    } finally { await rm(path, { force: true }); }
  }, 30000);

  it.each([true, false])("skips the tombstone while its same-actor edit audit is delayed (legacy=%s)", async legacy => {
    const [row] = await seed(1);
    const id = row.record.id;
    const service = new CDLCaseService(store);
    const tombstone = (await service.archiveCaseFromIPhone(id, 1, admin, device))!;
    const time = Date.parse(tombstone.sync.deletedAt!);
    const options = { from: new Date(time - 1000).toISOString(), to: new Date(time + 1000).toISOString(), actor: admin.id };
    if (legacy) await pool.query("UPDATE audit_events SET changed_fields = ARRAY['deletedAt'] WHERE record_id = $1", [id]);
    else expect((await discoverBulkArchive(pool, options)).ids.version_evidence_ok).toEqual([id]);
    const addAudit = store.addAuditEvent.bind(store);
    const hook = vi.spyOn(store, "addAuditEvent").mockImplementationOnce(async audit => {
      expect((await store.getCase(id))?.sync).toMatchObject({ syncVersion: 3, updatedAt: tombstone.sync.deletedAt });
      const reason = legacy ? "legacy_no_version_evidence" : "edited_after_archive";
      expect((await discoverBulkArchive(pool, options)).ids[reason]).toEqual([id]);
      expect(await applyBulkArchive(pool, { ...options, ids: [id] })).toMatchObject({ skipped: 1, restored: 0, skippedIds: [{ id, reason }] });
      await addAudit(audit);
    });
    try {
      tombstone.sync.baseSyncVersion = 2;
      tombstone.record.labName = "Fictional edited lab";
      expect((await service.batchSync([tombstone], admin)).accepted).toHaveLength(1);
      expect(hook).toHaveBeenCalledOnce();
      expect((await store.getCase(id))?.sync.deletedAt).toBeTruthy();
      expect((await store.listAuditEvents(id)).filter(e => e.action === "soft_restore")).toEqual([]);
    } finally { hook.mockRestore(); }
  });

  it("skips a later intentional archive even when the delayed phone audit arrives just after it", async () => {
    const [row] = await seed(1);
    const id = row.record.id;
    await event(id, "soft_delete", "2026-11-30T11:59:00Z");
    await event(id, "soft_restore", "2026-11-30T11:59:30Z");
    await archivedAt(id, admin.id, ["deletedAt"], start, 1);
    await pool.query("UPDATE cdl_cases SET base_sync_version = 3, sync_version = 4 WHERE stable_id = $1", [id]);
    await event(id, "soft_delete", start);
    expect((await discoverBulkArchive(pool, filters)).ids.ambiguous).toEqual([id]);
    expect(await applyBulkArchive(pool, { ...filters, ids: [id] })).toMatchObject({
      restored: 0, skipped: 1, skippedIds: [{ id, reason: "ambiguous" }]
    });
    expect((await store.getCase(id))?.sync).toMatchObject({ syncVersion: 4, deletedAt: new Date(start).toISOString() });
  });

  it("skips remaining legacy cases after a partial manual restore, even with their reviewed IDs", async () => {
    const [first, remaining] = (await seed(2)).map(row => row.record.id);
    for (const id of [first, remaining]) await archivedAt(id, admin.id, ["deletedAt"]);
    await new CDLCaseService(store).unarchiveCase(first, 2, admin);
    const args = ["--actor", admin.id, "--apply"];
    await expect(cli(...args)).rejects.toMatchObject({ code: 2, stderr: expect.stringContaining("--apply requires --ids-file") });
    await withIdsFile([first, remaining], async file => {
      expect(await cliReport(1, ...args, "--ids-file", file)).toMatchObject({ restored: 0, skipped: 2, skippedIds: [
        { id: first, reason: "not_tombstoned" }, { id: remaining, reason: "legacy_no_version_evidence" }
      ] });
    });
    expect((await store.listCases()).map(row => row.record.id)).toEqual([first]);
  }, 20000);

  it("classifies a competing pre-archive transition committed while apply waits for the audit lock", async () => {
    const [row] = await seed(1);
    const id = row.record.id;
    await archivedAt(id, admin.id, tags);
    expect((await discoverBulkArchive(pool, filters)).ids.version_evidence_ok).toEqual([id]);
    const writer = await pool.connect();
    let applying: ReturnType<typeof applyBulkArchive> | undefined;
    try {
      await writer.query("BEGIN");
      await writer.query("INSERT INTO audit_events VALUES ($1, $2, 'admin', 'soft_restore', $3, 'web', $4, '{}')",
        [randomUUID(), "different-actor", id, "2026-11-30T11:59:59Z"]);
      applying = applyBulkArchive(pool, { ...filters, ids: [id] });
      await vi.waitFor(async () => {
        const waiting = await pool.query("SELECT 1 FROM pg_locks WHERE relation = 'audit_events'::regclass AND database = " +
          "(SELECT oid FROM pg_database WHERE datname = current_database()) AND mode = 'ShareRowExclusiveLock' AND NOT granted");
        expect(waiting.rowCount).toBe(1);
      }, { timeout: 2000, interval: 20 });
      await writer.query("COMMIT");
      expect(await applying).toMatchObject({ restored: 0, skipped: 1, skippedIds: [{ id, reason: "ambiguous" }] });
      expect((await store.getCase(id))?.sync.syncVersion).toBe(2);
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
      await applying;
    }
  });

  it("checks each listed ID independently against the window, filters, and tagged evidence", async () => {
    const [clean, outside, other, malformed, sameTime, lateLegacy] = (await seed(6)).map(row => row.record.id);
    await archivedAt(clean, admin.id, tags);
    await archivedAt(outside, admin.id, tags, end);
    await archivedAt(other, "different-actor", tags);
    await archivedAt(malformed, admin.id, ["deletedAt", "baseSyncVersion:0", ...tags.slice(2)]);
    await archivedAt(sameTime, admin.id, tags);
    await event(sameTime, "update", start);
    await archivedAt(lateLegacy, admin.id, ["deletedAt"], "2026-11-30T12:09:59Z", 2);
    const missing = randomUUID();
    const ids = [missing, outside, other, malformed, sameTime, lateLegacy, clean];
    await withIdsFile(ids, async file => {
      expect(await cliReport(1, "--actor", admin.id, "--ids-file", file, "--apply")).toMatchObject({
        restored: 1, skipped: 6, skippedIds: [
          { id: missing, reason: "not_found" }, { id: outside, reason: "outside_window" },
          { id: other, reason: "unmatched_tombstone" }, { id: malformed, reason: "unmatched_tombstone" },
          { id: sameTime, reason: "edited_after_archive" }, { id: lateLegacy, reason: "legacy_no_version_evidence" }
        ]
      });
    });
    expect((await store.listCases()).map(row => row.record.id)).toEqual([clean]);
  }, 20000);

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
      expect(await applyBulkArchive(pool, { ...filters, ids }))
        .toMatchObject({ requested: 2, restored: 1, timedOut: 1, skipped: 1, conflicts: 0,
          skippedIds: [{ id: ids[0], reason: "timeout" }] });
      expect((await store.listCases()).map(row => row.record.id)).toEqual([ids[1]]);
      expect((await store.listAuditEvents()).filter(a => a.action === "soft_restore").map(a => a.recordId)).toEqual([ids[1]]);
    } finally { hook.mockRestore(); }
  }, 20000);

  it("skips a locked row and restores it on a later run", async () => {
    const [row] = await seed(1);
    const id = row.record.id;
    await archivedAt(id, admin.id, tags);
    const writer = await pool.connect();
    const options = { ...filters, ids: [id] };
    try {
      await writer.query("BEGIN");
      await writer.query("SELECT stable_id FROM cdl_cases WHERE stable_id = $1 FOR UPDATE", [id]);
      expect(await applyBulkArchive(pool, options)).toMatchObject({ restored: 0, skipped: 1, conflicts: 1,
        skippedIds: [{ id, reason: "conflict" }] });
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
    }
    expect(await applyBulkArchive(pool, options)).toMatchObject({ restored: 1, skipped: 0, conflicts: 0 });
  });

  it("exits non-zero when every reviewed ID times out", async () => {
    const [row] = await seed(1);
    const id = row.record.id;
    await archivedAt(id, admin.id, tags);
    const writer = await pool.connect();
    try {
      await writer.query("BEGIN");
      await writer.query("LOCK TABLE audit_events IN ROW EXCLUSIVE MODE");
      await withIdsFile([id], async file => {
        expect(await cliReport(1, "--actor", admin.id, "--apply", "--ids-file", file)).toMatchObject({
          requested: 1, restored: 0, skipped: 1, timedOut: 1, skippedIds: [{ id, reason: "timeout" }]
        });
      });
    } finally {
      await writer.query("ROLLBACK");
      writer.release();
    }
    expect((await store.getCase(id))?.sync.syncVersion).toBe(2);
    expect((await store.listAuditEvents(id)).filter(e => e.action === "soft_restore")).toEqual([]);
  }, 20000);
});
