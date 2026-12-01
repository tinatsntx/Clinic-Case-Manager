import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runRebaselineSyncFeedAfterRestore } from "../src/admin/rebaselineSyncFeedAfterRestore";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import type { PendingReviewBatch } from "../src/validation/pendingReview";
import { deviceRecords, pushActor } from "./fixtures/deviceRecordPush";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const feed = "/v1/doctor-contacts";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const timeouts = { connectionTimeoutMillis: 5_000, statement_timeout: 15_000, query_timeout: 16_000 };
const admin = { "x-dev-user": "fictional-admin", "x-dev-role": "admin" };
const phone = { "x-dev-user": pushActor.id, "x-dev-role": pushActor.role };
const token = (encoded: string) => JSON.parse(Buffer.from(encoded, "base64url").toString());

function boundPool(connectionString: string, max = 1) {
  const pool = new Pool({ connectionString, ...timeouts, max });
  pool.on("error", () => {});
  pool.on("connect", (client) => client.on("error", () => {}));
  return pool;
}

describe.skipIf(!databaseUrl)("PostgreSQL doctor contact authority", () => {
  const database = "ccm_contact_authority_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let pool: Pool;
  let store: PostgresCaseStore;
  let app: FastifyInstance;
  let scratchUrl: string;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, ...timeouts });
    bootstrap.on("error", () => {});
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = `/${database}`;
    scratchUrl = url.href;
    await runMigrations(scratchUrl, { createPool: (target) => boundPool(target) as never });
    pool = boundPool(scratchUrl, 4);
    store = new PostgresCaseStore(scratchUrl, pool);
    app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true, doctorContactAuthorityFeedEnabled: true, deviceRecordPushAdvertised: true, pendingReviewSyncEnabled: true }), store });
  }, 60_000);

  afterAll(async () => {
    try {
      if (app) await app.close();
      else await pool?.end();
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
    await pool.query("TRUNCATE clinic_staff_links, doctor_contacts, pending_reviews, audit_events");
  });

  function put(stableId: string, version: number, payload: object) {
    return app.inject({ method: "PUT", url: `${feed}/${stableId}`, headers: { ...admin, "if-match": `"${version}"` }, payload });
  }

  function remove(stableId: string, version: number) {
    return app.inject({ method: "DELETE", url: `${feed}/${stableId}`, headers: { ...admin, "if-match": `"${version}"` } });
  }

  async function read(params = "", expectedStatus = 200) {
    const response = await app.inject({ method: "GET", url: feed + params, headers: phone });
    expect(response.statusCode).toBe(expectedStatus);
    return response.json();
  }

  it("serializes two admin PUTs that overlap behind a held contact lock", async () => {
    expect((await put(id(1), 0, { name: "Dr Original" })).statusCode).toBe(201);
    const blocker = await pool.connect();
    let results: Promise<PromiseSettledResult<Awaited<ReturnType<typeof put>>>[]> | undefined;
    try {
      await blocker.query("BEGIN");
      await blocker.query("SELECT 1 FROM doctor_contacts WHERE stable_id = $1 FOR UPDATE", [id(1)]);
      results = Promise.allSettled([put(id(1), 1, { name: "Dr Alpha" }), put(id(1), 1, { name: "Dr Beta" })]);
      await expect.poll(async () => {
        const { rows } = await pool.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND state = 'active' AND wait_event_type = 'Lock'
            AND query LIKE 'SELECT * FROM doctor_contacts WHERE stable_id = % FOR UPDATE'`);
        return rows[0].waiting;
      }, { timeout: 5_000 }).toBe(2);
    } finally {
      try {
        await blocker.query("ROLLBACK");
      } finally {
        blocker.release();
        await results;
      }
    }
    const responses = (await results!).map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const winner = responses.find(({ statusCode }) => statusCode === 200)!;
    expect(responses.find(({ statusCode }) => statusCode === 409)!.json()).toEqual({
      error: "version_conflict", currentVersion: 2, deleted: false
    });
    expect((await read()).doctorContacts).toEqual([winner.json()]);
    expect((await store.listAuditEvents(id(1))).filter((event) => event.action === "doctor_contact_web_update"))
      .toEqual([expect.objectContaining({ changedFields: ["name"] })]);
  });

  it("converges from a paged snapshot across edits, creates and deletes", async () => {
    await pool.query(`INSERT INTO doctor_contacts
      (stable_id, doctor_display_name, email_to, send_daily_report, created_at, updated_at, update_source)
      SELECT ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
        'Dr Fictional', '', true, now(), now(), 'web'
      FROM generate_series(2, 203) AS n`);
    const first = await read();
    expect(first.doctorContacts).toHaveLength(200);
    expect(first.doctorContacts[0].id).toBe(id(2));
    expect(first.hasMore).toBe(true);
    expect(first.tombstones).toEqual([]);

    const changes = await Promise.all([
      put(id(1), 0, { name: "Late lower ID" }), put(id(202), 1, { name: "Edited before snapshot page 2" }),
      remove(id(2), 1), remove(id(203), 1)
    ]);
    expect(changes.map((change) => change.statusCode)).toEqual([201, 200, 200, 200]);
    const second = await read("?cursor=" + first.nextCursor);
    expect(second).toMatchObject({ doctorContacts: [{ id: id(202), syncVersion: 2 }], tombstones: [], hasMore: false });
    expect(token(second.nextCursor).upper).toBe(token(first.nextCursor).upper);
    const delta = await read("?since=" + second.nextCursor);
    expect(delta.doctorContacts.map((contact: { id: string }) => contact.id)).toEqual([id(1), id(202)]);
    expect(delta.tombstones.map((entry: { stableId: string }) => entry.stableId)).toEqual([id(2), id(203)]);
    const projection = new Map<string, unknown>();
    for (const contact of [...first.doctorContacts, ...second.doctorContacts, ...delta.doctorContacts]) projection.set(contact.id, contact);
    for (const entry of delta.tombstones) projection.delete(entry.stableId);
    const current = await store.readDoctorContactPage({ limit: 300 });
    expect([...projection.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, item]) => item)).toEqual(current.entries);
  });

  it("keeps a delta below an in-flight edit and delivers its latest state after commit", async () => {
    await put(id(1), 0, { name: "Dr Before" });
    await put(id(2), 0, { name: "Dr Also Before" });
    const before = await read();
    const connection = await pool.connect();
    let heldMark: string;
    try {
      await connection.query("BEGIN");
      const { rows } = await connection.query(`UPDATE doctor_contacts SET doctor_display_name = 'Dr After',
        sync_version = sync_version + 1 WHERE stable_id = $1 RETURNING sync_xid::text`, [id(1)]);
      expect((await remove(id(2), 1)).statusCode).toBe(200);
      const held = await read("?since=" + before.nextCursor);
      expect(held).toMatchObject({ doctorContacts: [], tombstones: [], hasMore: false });
      heldMark = held.nextCursor;
      expect(BigInt(token(heldMark).upper)).toBeLessThan(BigInt(rows[0].sync_xid));
      const beginning = await read("?since=0");
      expect(beginning.doctorContacts).toMatchObject([{ id: id(1), name: "Dr Before" }]);
      expect(beginning.tombstones).toEqual([]);
      await connection.query("COMMIT");
    } finally {
      await connection.query("ROLLBACK").finally(() => connection.release());
    }
    const after = await read("?since=" + heldMark!);
    expect(after).toMatchObject({
      doctorContacts: [{ id: id(1), name: "Dr After", syncVersion: 2 }],
      tombstones: [{ stableId: id(2), syncVersion: 2, deletedAt: expect.any(String) }], hasMore: false
    });
  });

  it("keeps legacy GET and report fields compatible through push, admin replace, delete and restore", async () => {
    const original = deviceRecords.doctorContact;
    const stableId = original.sync.stableId;
    const report = { emailCC: "old-cc@example.test", sendDailyReport: false, preferredTimezone: "America/Chicago" };
    const push = (baseSyncVersion: number, record: object) => app.inject({
      method: "POST", url: "/v1/sync/doctor-contacts/push", headers: phone,
      payload: { doctorContacts: [{ ...original, sync: { ...original.sync, baseSyncVersion }, record: { ...original.record, ...record } }] }
    });
    expect((await push(0, report)).json()).toMatchObject({ upserted: 1 });
    await pool.query("UPDATE doctor_contacts SET email_cc_tail = $2 WHERE stable_id = $1",
      [stableId, ["second@example.test", "third@example.test"]]);
    expect((await put(stableId, 1, { name: "Dr Fictional", practice: "Example Clinic", phone: "555-0101" })).json())
      .toMatchObject({ email: null, emailCc: ["old-cc@example.test", "second@example.test", "third@example.test"],
        sendDailyReport: false, preferredTimezone: "America/Chicago" });
    const legacy = await app.inject({ method: "GET", url: "/v1/sync/doctor-contacts", headers: phone });
    // BE-27: the legacy list read also advertises version-checked pushes.
    expect(legacy.json()).toEqual({ pushContract: "version-checked-v1", doctorContacts: [{
      ...original, record: { ...original.record, ...report, emailTo: "", updatedAt: expect.any(String) },
      sync: {
        ...original.sync, syncVersion: 2, baseSyncVersion: 1, updatedAt: expect.any(String),
        deletedAt: null, lastSyncedAt: expect.any(String), updateSource: "web", sourceDeviceId: null,
        updatedByUserId: admin["x-dev-user"]
      }
    }] });
    expect((await push(2, { ...report, emailTo: "" })).statusCode).toBe(400);
    expect((await push(2, { ...report, emailCC: "new-cc@example.test" })).json()).toMatchObject({ upserted: 1 });
    expect((await read()).doctorContacts[0]).toMatchObject({ practice: "Example Clinic", phone: "555-0101",
      emailCc: ["new-cc@example.test", "second@example.test", "third@example.test"] });
    expect((await push(3, { ...report, emailCC: null })).json()).toMatchObject({ upserted: 1 });
    expect((await store.getDoctorContact(stableId))?.record.emailCC).toBe("second@example.test");
    const deleted = await remove(stableId, 4);
    expect(deleted.statusCode).toBe(200);
    expect((await remove(stableId, 5)).json()).toEqual(deleted.json());
    expect((await pullLegacy()).doctorContacts).toEqual([]);
    expect((await put(stableId, 5, { name: "Dr Restored" })).json()).toMatchObject({
      emailCc: ["second@example.test", "third@example.test"], sendDailyReport: false, preferredTimezone: "America/Chicago"
    });
    expect((await store.listAuditEvents(stableId)).filter((event) => event.action === "doctor_contact_web_delete")).toHaveLength(1);

    async function pullLegacy() {
      return (await app.inject({ method: "GET", url: "/v1/sync/doctor-contacts", headers: phone })).json();
    }
  });

  it("rolls back pending-review replacement if its audit fails and audits a successful clear", async () => {
    const deviceId = "fictional-projection-device";
    const capturedAt = "2026-06-10T00:00:00.000Z";
    const batch: PendingReviewBatch = {
      contractVersion: 1, recordType: "pendingReviewProjection", deviceId, capturedAt,
      items: [{ stableId: id(1), conflictingFields: ["status"], serverSyncVersion: 2, clientBaseSyncVersion: 1,
        reason: "local_changes_pending", detectedAt: capturedAt, deviceId }]
    };
    const push = (payload: PendingReviewBatch) => app.inject({
      method: "POST", url: "/v1/sync/pending-reviews/push", headers: phone, payload
    });
    expect((await push(batch)).json()).toEqual({ replaced: true });
    await pool.query(`ALTER TABLE audit_events ADD CONSTRAINT fictional_block_projection_audit
      CHECK (action <> 'iphone_pending_review_push') NOT VALID`);
    try {
      expect((await push({ ...batch, items: [] })).statusCode).toBe(500);
      expect((await store.listPendingReviewProjections())[0].batch.items).toEqual(batch.items);
    } finally {
      await pool.query("ALTER TABLE audit_events DROP CONSTRAINT fictional_block_projection_audit");
    }
    expect((await push({ ...batch, items: [] })).json()).toEqual({ replaced: true });
    expect(await store.listPendingReviewProjections()).toEqual([]);
    const events = await store.listAuditEvents();
    expect(events).toHaveLength(2);
    expect(new Set(events.map((event) => event.recordId)).size).toBe(1);
    for (const event of events) {
      expect(event).toMatchObject({ action: "iphone_pending_review_push", actorId: pushActor.id, role: "operator",
        sourceClient: "iphone", changedFields: ["items"] });
      expect(JSON.stringify(event)).not.toContain(deviceId);
    }
  });

  it("replays 051 twice without changing contact positions, legacy values or tombstones", async () => {
    await put(id(1), 0, { name: "Dr Retained", email: "retained@example.test" });
    await put(id(2), 0, { name: "Dr Removed" });
    await remove(id(2), 1);
    const before = await pool.query("SELECT * FROM doctor_contacts ORDER BY stable_id");
    const sql = await readFile("src/db/migrations/051_doctor_contact_authority.sql", "utf8");
    for (let i = 0; i < 2; i++) await pool.query(`BEGIN;\n${sql}\nCOMMIT;`);
    expect((await pool.query("SELECT * FROM doctor_contacts ORDER BY stable_id")).rows).toEqual(before.rows);
    expect((await read("?since=0")).tombstones).toMatchObject([{ stableId: id(2), syncVersion: 2 }]);
  });

  it("restamps contact rows and invalidates the old checkpoint on a shared epoch change", async () => {
    await put(id(1), 0, { name: "Dr Restored" });
    const before = await read();
    await pool.query(`ALTER TABLE doctor_contacts DISABLE TRIGGER doctor_contacts_stamp_sync_xid;
      UPDATE doctor_contacts SET sync_xid = '18446744073709551600'::xid8;
      ALTER TABLE doctor_contacts ENABLE TRIGGER doctor_contacts_stamp_sync_xid`);
    expect((await read("?since=0")).doctorContacts).toEqual([]);
    const output = { write() {} };
    expect(await runRebaselineSyncFeedAfterRestore(["--confirm-writes-paused"], { DATABASE_URL: scratchUrl },
      { stdout: output, stderr: output })).toBe(0);
    expect(await read("?since=" + before.nextCursor, 410)).toEqual({ error: "cursor_reset" });
    expect((await read("?since=0")).doctorContacts).toMatchObject([{ id: id(1), syncVersion: 1 }]);
  });
});
