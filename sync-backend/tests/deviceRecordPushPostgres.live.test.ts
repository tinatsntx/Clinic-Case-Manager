import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { DeviceRecordPushService } from "../src/services/deviceRecordPushService";
import type { Actor } from "../src/types";
import type { PatientEnvelope } from "../src/validation/patient";
import type { TaskItemEnvelope } from "../src/validation/taskItem";
import { deviceRecords, pushActor } from "./fixtures/deviceRecordPush";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const patient: PatientEnvelope = deviceRecords.patient;
const task: TaskItemEnvelope = deviceRecords.taskItem;
const stableId = patient.sync.stableId;
const phoneB = { ...pushActor, id: "synthetic-racing-phone" };

describe.skipIf(!databaseUrl)("PostgreSQL version-checked pushes", () => {
  const database = "ccm_push_service_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let pool: Pool;
  let store: PostgresCaseStore;
  let service: DeviceRecordPushService;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    const timeouts = { connectionTimeoutMillis: 5_000, statement_timeout: 15_000 };
    bootstrap = new Client({ connectionString: url.href, ...timeouts });
    bootstrap.on("error", () => {});
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;

    url.pathname = `/${database}`;
    // Bound the migration runner's own pool so a stalled connection cannot outlive the hook.
    await runMigrations(url.href, {
      createPool: (target) => {
        const migrationPool = new Pool({
          connectionString: target, max: 1, connectionTimeoutMillis: 5_000, statement_timeout: 30_000, query_timeout: 30_000
        });
        migrationPool.on("error", () => {});
        migrationPool.on("connect", (client) => client.on("error", () => {}));
        return migrationPool as never;
      }
    });
    pool = new Pool({ connectionString: url.href, ...timeouts });
    pool.on("error", () => {});
    pool.on("connect", (client) => client.on("error", () => {}));
    store = new PostgresCaseStore(url.href, pool);
    service = new DeviceRecordPushService(store);
  }, 60_000);

  afterAll(async () => {
    try {
      await pool?.end();
    } finally {
      try {
        if (created) {
          try {
            await bootstrap!.query(`DROP DATABASE ${database}`);
          } catch (error) {
            if ((error as { code?: string }).code !== "55006") throw error;
            await bootstrap!.query(`DROP DATABASE ${database} WITH (FORCE)`);
          }
        }
      } finally {
        await bootstrap?.end();
      }
    }
  });

  beforeEach(async () => {
    await pool.query("TRUNCATE patients, task_items, cdl_cases, audit_events, iphone_archive_admissions CASCADE");
  });

  function pushPatient(displayKey: string, baseSyncVersion: number, actor: Pick<Actor, "id" | "role"> = pushActor) {
    return service.push([{
      ...patient,
      record: { ...patient.record, displayKey },
      sync: { ...patient.sync, baseSyncVersion }
    }], actor, (id) => store.getPatient(id));
  }

  function pushTask(status: TaskItemEnvelope["record"]["status"], baseSyncVersion: number, actor: Pick<Actor, "id" | "role"> = pushActor) {
    return service.push([{
      ...task,
      record: { ...task.record, status },
      sync: { ...task.sync, baseSyncVersion }
    }], actor, (id) => store.getTaskItem(id));
  }

  async function race<T>(
    lock: string,
    id: string,
    waitingQuery: string,
    start: () => readonly [Promise<T>, Promise<T>]
  ): Promise<T[]> {
    const blocker = await pool.connect();
    let saves: Promise<PromiseSettledResult<T>[]> | undefined;
    try {
      await blocker.query("BEGIN");
      await blocker.query(lock, [id]);
      saves = Promise.allSettled(start());
      await expect.poll(async () => {
        const { rows } = await pool.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND state = 'active' AND wait_event_type = 'Lock'
            AND query LIKE $1
        `, [waitingQuery]);
        return rows[0].waiting;
      }, { timeout: 5_000 }).toBe(2);
    } finally {
      try {
        await blocker.query("ROLLBACK");
      } finally {
        blocker.release();
        await saves;
      }
    }
    return (await saves!).map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
  }

  it.each([
    {
      table: "patients", prefix: "patient", field: "displayKey",
      seed: () => pushPatient(patient.record.displayKey, 0),
      edits: () => [pushPatient("FICTIONAL A 1234", 1), pushPatient("FICTIONAL B 1234", 1, phoneB)] as const,
      read: () => store.getPatient(stableId),
      values: ["FICTIONAL A 1234", "FICTIONAL B 1234"]
    },
    {
      table: "task_items", prefix: "task_item", field: "status",
      seed: () => pushTask("pending", 0),
      edits: () => [pushTask("completed", 1), pushTask("canceled", 1, phoneB)] as const,
      read: () => store.getTaskItem(stableId),
      values: ["completed", "canceled"]
    }
  ])("accepts one racer and persists the other racer's conflict for $table", async ({ table, prefix, field, seed, edits, read, values }) => {
    expect((await seed()).upserted).toBe(1);
    const results = await race(
      `SELECT stable_id FROM ${table} WHERE stable_id = $1 FOR UPDATE`,
      stableId,
      "WITH current_row AS MATERIALIZED (%",
      edits
    );
    const winner = results.findIndex(({ upserted }) => upserted === 1);
    expect(winner).toBeGreaterThanOrEqual(0);
    const conflict = {
      code: "sync_conflict", serverSyncVersion: 2, clientBaseSyncVersion: 1, conflictingFields: [field]
    };
    expect(results[winner]).toEqual({
      upserted: 1, accepted: [{ stableId, syncVersion: 2, status: "upserted" }], conflicts: [], rejected: []
    });
    expect(results[1 - winner]).toEqual({
      upserted: 0, accepted: [], conflicts: [{ stableId, ...conflict }], rejected: []
    });
    const actors = [pushActor.id, phoneB.id];
    expect(await read()).toMatchObject({
      record: { [field]: values[winner] },
      sync: { syncVersion: 2, updatedByUserId: actors[winner], deletedAt: null,
        conflict: { ...conflict, resolutionRequired: true } }
    });
    const audits = await store.listAuditEvents(stableId);
    expect(audits).toHaveLength(3);
    expect(audits).toContainEqual(expect.objectContaining({
      action: `${prefix}_iphone_push`, actorId: actors[winner], changedFields: [field]
    }));
    expect(audits).toContainEqual(expect.objectContaining({
      action: `${prefix}_iphone_conflict`, actorId: actors[1 - winner], changedFields: [field]
    }));
  }, 20_000);

  it("rolls back insert, update and conflict metadata if the corresponding audit fails", async () => {
    const denied = { ...pushActor, id: "synthetic-denied-operator" };
    await pool.query(`ALTER TABLE audit_events ADD CONSTRAINT device_record_service_reject_audit
      CHECK (actor_id <> 'synthetic-denied-operator')`);
    try {
      const auditFailure = { code: "23514", constraint: "device_record_service_reject_audit" };
      await expect(pushPatient("FICTIONAL A 1234", 0, denied)).rejects.toMatchObject(auditFailure);
      expect(await store.getPatient(stableId)).toBeNull();
      expect(await store.listAuditEvents(stableId)).toEqual([]);

      expect((await pushPatient(patient.record.displayKey, 0)).upserted).toBe(1);
      const before = await store.getPatient(stableId);
      const audit = await store.listAuditEvents(stableId);
      await expect(pushPatient("FICTIONAL A 1234", 1, denied)).rejects.toMatchObject(auditFailure);
      await expect(pushPatient("FICTIONAL B 1234", 0, denied)).rejects.toMatchObject(auditFailure);
      expect(await store.getPatient(stableId)).toEqual(before);
      expect(await store.listAuditEvents(stableId)).toEqual(audit);
    } finally {
      await pool.query("ALTER TABLE audit_events DROP CONSTRAINT device_record_service_reject_audit");
    }
  });

  it("accepts one CDL case edit and conflicts the other from the same base", async () => {
    const original = syntheticSeedCases[0];
    const id = original.sync.stableId;
    await store.saveCase(original);
    const cdl = new CDLCaseSyncService(store, 50, 64_000);
    const epoch = await store.readSyncFeedEpoch();
    const products = ["Fictional product from phone A", "Fictional product from phone B"];
    function pushCase(product: string, actor: Pick<Actor, "id" | "role">) {
      return cdl.push({
        clientId: actor.id,
        baseFeedEpoch: epoch.feedEpoch,
        changes: [{
          stableId: id, operation: "upsert", baseSyncVersion: 1, clientUpdatedAt: original.sync.updatedAt,
          case: {
            ...original,
            record: { ...original.record, product },
            sync: { ...original.sync, updateSource: "iphone", baseSyncVersion: 1 }
          }
        }]
      }, { ...actor, authMode: "dev" });
    }
    const results = await race(
      "SELECT stable_id FROM cdl_cases WHERE stable_id = $1 FOR UPDATE",
      id,
      "UPDATE cdl_cases SET%",
      () => [pushCase(products[0], pushActor), pushCase(products[1], phoneB)]
    );
    const winner = results.findIndex(({ accepted }) => accepted.length === 1);
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(results[winner].accepted).toMatchObject([{ stableId: id, status: "updated", syncVersion: 2 }]);
    expect(results[1 - winner]).toMatchObject({
      accepted: [], rejected: [], conflicts: [{ stableId: id, serverSyncVersion: 2, clientBaseSyncVersion: 1 }]
    });
    expect(await store.getCase(id)).toMatchObject({ record: { product: products[winner] }, sync: { syncVersion: 2 } });
  }, 20_000);
});
