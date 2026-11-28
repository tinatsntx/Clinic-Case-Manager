import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import type { DeviceRecordConflict, DeviceRecordEnvelope, DeviceRecordPushResult } from "../src/db/types";
import { deviceRecords, pushActor, pushCases } from "./fixtures/deviceRecordPush";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const patientId = deviceRecords.patient.sync.stableId;

describe.skipIf(!databaseUrl)("PostgreSQL device-record push store", () => {
  const database = "ccm_push_test_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let testUrl: string;
  let pool: Pool;
  let store: PostgresCaseStore;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    bootstrap.on("error", () => {});
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;

    url.pathname = `/${database}`;
    testUrl = url.href;
    await runMigrations(testUrl);
    pool = new Pool({ connectionString: testUrl, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    pool.on("error", () => {});
    pool.on("connect", (client) => client.on("error", () => {}));
    store = new PostgresCaseStore(testUrl, pool);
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
    await pool.query("TRUNCATE patients, task_items, clinic_staff_links, doctor_contacts, operational_assets, audit_events");
  });

  function save(displayKey: string, baseSyncVersion: number, actor: { id: string; role: "operator" } = pushActor) {
    const patient = deviceRecords.patient;
    return store.applyDeviceRecordPushWrite({
      ...patient,
      record: { ...patient.record, displayKey },
      sync: { ...patient.sync, baseSyncVersion }
    }, actor);
  }

  const patientConflict: DeviceRecordConflict = {
    code: "sync_conflict", conflictingFields: ["displayKey"], serverSyncVersion: 1,
    clientBaseSyncVersion: 0, resolutionRequired: true
  };

  it.each([0, 1])("leaves one winner and one new audit in a race from version %i", async (base) => {
    if (base === 1) {
      await save("FICTIONAL S 1234", 0);
      await pool.query("TRUNCATE audit_events");
    }
    const blocker = await pool.connect();
    let saves: Promise<PromiseSettledResult<DeviceRecordPushResult>[]> | undefined;

    try {
      await blocker.query("BEGIN");
      if (base === 1) {
        await blocker.query("SELECT stable_id FROM patients WHERE stable_id = $1 FOR UPDATE", [patientId]);
      } else {
        await blocker.query("LOCK TABLE patients IN SHARE MODE");
      }

      saves = Promise.allSettled([save("FICTIONAL T 1234", base), save("FICTIONAL U 1234", base)]);
      await expect.poll(async () => {
        const { rows } = await pool.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting
          FROM pg_stat_activity
          WHERE datname = current_database() AND state = 'active'
            AND wait_event_type = 'Lock' AND query LIKE 'WITH current_row AS MATERIALIZED (%'
        `);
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

    expect(await saves).toEqual(expect.arrayContaining([
      { status: "fulfilled", value: { status: "upserted", syncVersion: base + 1 } },
      { status: "fulfilled", value: { status: "sync_conflict" } }
    ]));
    const saved = await store.getPatient(patientId);
    expect(saved?.sync).toMatchObject({ syncVersion: base + 1, updatedByUserId: pushActor.id, deletedAt: null });
    expect(["FICTIONAL T 1234", "FICTIONAL U 1234"]).toContain(saved?.record.displayKey);
    expect(await store.listAuditEvents(patientId)).toEqual([expect.objectContaining({
      action: "patient_iphone_push", actorId: pushActor.id, role: pushActor.role, sourceClient: "iphone",
      timestamp: saved?.sync.updatedAt, changedFields: base === 0 ? ["last4", "riskLevel", "displayKey"] : ["displayKey"]
    })]);
  }, 20_000);

  it.each(pushCases)("compares projected fields and preserves server deletion in $table", async ({ envelope, table, field, value, action }) => {
    const id = envelope.sync.stableId;
    const apply = (baseSyncVersion: number | null, record = envelope.record) =>
      store.applyDeviceRecordPushWrite({
        ...envelope, record, sync: { ...envelope.sync, baseSyncVersion }
      } as DeviceRecordEnvelope, pushActor);

    expect(await apply(2)).toEqual({ status: "unknown_base_version" });
    expect(await apply(null)).toEqual({ status: "upserted", syncVersion: 1 });
    expect(await apply(0)).toEqual({ status: "sync_conflict" });
    expect(await apply(1)).toEqual({ status: "unchanged", syncVersion: 1 });
    expect(await store.listAuditEvents(id)).toHaveLength(1);
    expect(await apply(1, { ...envelope.record, [field]: value })).toEqual({ status: "upserted", syncVersion: 2 });

    const conflict = { ...patientConflict, conflictingFields: [field], serverSyncVersion: 2 };
    expect(await store.setDeviceRecordConflict(envelope.recordType, id, { ...conflict, serverSyncVersion: 1 }, pushActor)).toBe(false);
    expect(await store.setDeviceRecordConflict(envelope.recordType, id, conflict, pushActor)).toBe(true);
    const readRow = async () => (await pool.query(`SELECT * FROM ${table} WHERE stable_id = $1`, [id])).rows[0];
    expect(await readRow()).toMatchObject({ sync_version: 2, conflict_metadata: conflict });

    await pool.query(`UPDATE ${table} SET deleted_at = updated_at WHERE stable_id = $1`, [id]);
    const tombstone = await readRow();
    expect(tombstone.deleted_at).toBeInstanceOf(Date);
    expect(await apply(2)).toEqual({ status: "backend_deleted" });
    expect(await readRow()).toEqual(tombstone);
    const audits = await store.listAuditEvents(id);
    expect(audits).toHaveLength(3);
    expect(audits).toContainEqual(expect.objectContaining({ action: `${action}_iphone_push`, changedFields: [field] }));
    expect(audits).toContainEqual(expect.objectContaining({ action: `${action}_iphone_conflict`, changedFields: [field] }));

    if (envelope.recordType === "doctorContact") {
      expect(await store.getDoctorContact(id)).toMatchObject({ record: { [field]: value }, sync: { syncVersion: 2 } });
    }
    if (envelope.recordType === "operationalAsset") {
      expect(await store.getOperationalAsset(id)).toMatchObject({ record: { [field]: value }, sync: { syncVersion: 2 } });
    }
  });

  it("rolls back the record write or conflict when its audit insert fails", async () => {
    const denied = { ...pushActor, id: "synthetic-denied-operator" };
    await pool.query(`ALTER TABLE audit_events ADD CONSTRAINT device_record_test_reject_audit
      CHECK (actor_id <> 'synthetic-denied-operator')`);
    const error = { code: "23514", constraint: "device_record_test_reject_audit" };
    try {
      await expect(save("FICTIONAL R 1234", 0, denied)).rejects.toMatchObject(error);
      expect(await store.getPatient(patientId)).toBeNull();
      expect(await store.listAuditEvents(patientId)).toEqual([]);

      await save("FICTIONAL S 1234", 0);
      const before = await store.getPatient(patientId);
      const beforeAudit = await store.listAuditEvents(patientId);
      await expect(save("FICTIONAL T 1234", 1, denied)).rejects.toMatchObject(error);
      await expect(store.setDeviceRecordConflict("patient", patientId, patientConflict, denied)).rejects.toMatchObject(error);
      expect(await store.getPatient(patientId)).toEqual(before);
      expect(await store.listAuditEvents(patientId)).toEqual(beforeAudit);
    } finally {
      await pool.query("ALTER TABLE audit_events DROP CONSTRAINT device_record_test_reject_audit");
    }
  });

  it("replays 050 twice without replacing the validated CHECK or changing existing audits", async () => {
    await save("FICTIONAL S 1234", 0);
    const beforeAudit = await store.listAuditEvents(patientId);
    const sql = await readFile("src/db/migrations/050_device_record_push_audit_actions.sql", "utf8");
    const readConstraint = async () => (await pool.query(`
      SELECT oid, convalidated FROM pg_catalog.pg_constraint
      WHERE conrelid = 'audit_events'::regclass AND conname = 'audit_events_action_check'
    `)).rows;
    const constraint = await readConstraint();
    expect(constraint).toEqual([{ oid: expect.any(Number), convalidated: true }]);

    const replay = await pool.connect();
    try {
      for (let i = 0; i < 2; i++) {
        await replay.query("BEGIN");
        await replay.query(sql);
        await replay.query("COMMIT");
      }
    } finally {
      await replay.query("ROLLBACK").finally(() => replay.release());
    }

    expect(await readConstraint()).toEqual(constraint);
    expect(await store.listAuditEvents(patientId)).toEqual(beforeAudit);
  });
});
