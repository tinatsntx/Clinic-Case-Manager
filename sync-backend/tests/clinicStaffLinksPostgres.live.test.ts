import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const timeouts = { connectionTimeoutMillis: 5_000, statement_timeout: 15_000, query_timeout: 16_000 };
const route = "/v1/staff-links";
const admin = { "x-dev-user": "fixture-admin-one", "x-dev-role": "admin" };
const otherAdmin = { "x-dev-user": "fixture-admin-two", "x-dev-role": "admin" };
const staff = { "x-dev-user": "fixture-operator", "x-dev-role": "operator" };

function boundPool(connectionString: string, max = 1): Pool {
  const pool = new Pool({ connectionString, ...timeouts, max });
  pool.on("error", () => {});
  pool.on("connect", (client) => client.on("error", () => {}));
  return pool;
}

describe.skipIf(!databaseUrl)("PostgreSQL clinic staff links", () => {
  const database = "ccm_staff_links_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let pool: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, ...timeouts });
    bootstrap.on("error", () => {});
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = `/${database}`;
    await runMigrations(url.href, { createPool: (target) => boundPool(target) });
    pool = boundPool(url.href, 4);
    const store = new PostgresCaseStore(url.href, pool);
    app = buildApp({ config: testConfig({ iphoneBidirectionalSyncEnabled: true, doctorContactSyncEnabled: true, doctorContactAuthorityFeedEnabled: true }), store });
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
    await pool.query("TRUNCATE clinic_staff_links, doctor_contacts, audit_events");
  });

  async function put(loginKey: string, version: number, active: boolean, headers = admin, doctorContactId: string | null = null) {
    return app.inject({
      method: "PUT", url: `${route}/${loginKey}`, headers: { ...headers, "if-match": `"${version}"` },
      payload: { doctorContactId, active }
    });
  }

  async function overlap(first: () => ReturnType<typeof put>, second: () => ReturnType<typeof put>) {
    const blocker = await pool.connect();
    let requests: Promise<PromiseSettledResult<Awaited<ReturnType<typeof put>>>[]> | undefined;
    try {
      await blocker.query("BEGIN");
      await blocker.query("LOCK TABLE clinic_staff_links IN SHARE ROW EXCLUSIVE MODE");
      requests = Promise.allSettled([first(), second()]);
      await expect.poll(async () => {
        const { rows } = await pool.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND state = 'active' AND wait_event_type = 'Lock'
            AND query = 'LOCK TABLE clinic_staff_links IN SHARE ROW EXCLUSIVE MODE'`);
        return rows[0].waiting;
      }, { timeout: 3_000 }).toBe(2);
    } finally {
      try {
        await blocker.query("ROLLBACK");
      } finally {
        blocker.release();
        await requests;
      }
    }
    return (await requests!).map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
  }

  it("gives overlapping conditional PUTs one winner and one audit row", async () => {
    const key = staff["x-dev-user"];
    const responses = await overlap(() => put(key, 0, true), () => put(key, 0, false));
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    const winner = responses.find(({ statusCode }) => statusCode === 201)!;
    expect(responses.find(({ statusCode }) => statusCode === 409)!.json()).toEqual({
      error: "version_conflict", currentVersion: 1
    });
    expect((await app.inject({ url: route, headers: admin })).json()).toEqual({ staffLinks: [winner.json()] });
    const { rows } = await pool.query(`
      SELECT a.action, a.changed_fields FROM audit_events a JOIN clinic_staff_links l ON l.id = a.record_id
      WHERE l.login_key = $1`, [key]);
    const action = winner.json().active ? "staff_link_create" : "staff_link_deactivate";
    expect(rows).toEqual([{ action, changed_fields: ["active"] }]);
  });

  it("keeps an admin active when two admins try to deactivate each other", async () => {
    const responses = await overlap(
      () => put(otherAdmin["x-dev-user"], 0, false),
      () => put(admin["x-dev-user"], 0, false, otherAdmin)
    );
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    expect(responses.find(({ statusCode }) => statusCode === 409)!.json()).toEqual({ error: "last_active_admin" });
    const status = await Promise.all([admin, otherAdmin].map(async (headers) =>
      (await app.inject({ url: "/v1/me", headers })).statusCode));
    expect(status.sort()).toEqual([200, 403]);
  });

  it("uses the live doctor link and refuses the very next sync requests after deactivation", async () => {
    const doctorContactId = randomUUID();
    const contact = await app.inject({
      method: "PUT", url: `/v1/doctor-contacts/${doctorContactId}`, headers: { ...admin, "if-match": '"0"' },
      payload: { name: "Dr Live Fixture" }
    });
    expect(contact.statusCode).toBe(201);
    const me = () => app.inject({ url: "/v1/me", headers: staff });
    const pull = () => app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: staff, payload: { clientId: "fictional-phone" }
    });
    expect((await me()).json()).not.toHaveProperty("linkedDoctor");
    expect((await pull()).statusCode).toBe(200);
    const key = staff["x-dev-user"];
    expect((await put(key, 0, true, admin, doctorContactId)).statusCode).toBe(201);
    expect((await me()).json().linkedDoctor).toEqual({ doctorContactId, name: "Dr Live Fixture" });
    expect((await put(key, 1, false, admin, doctorContactId)).statusCode).toBe(200);
    const push = await app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push", headers: staff, payload: {} });
    for (const response of [await pull(), await me(), push]) {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "staff_link_inactive" });
    }
  });

  it("replays 052 twice while preserving links, audit rows and the existing audit constraint", async () => {
    const key = staff["x-dev-user"];
    expect((await put(key, 0, false)).statusCode).toBe(201);
    const snapshot = async () => (await pool.query(`
      SELECT l.id, l.login_key, l.active, l.version, a.id AS audit_id, a.action,
        (SELECT oid::text FROM pg_constraint
         WHERE conrelid = 'audit_events'::regclass AND conname = 'audit_events_action_check') AS constraint_oid
      FROM clinic_staff_links l JOIN audit_events a ON a.record_id = l.id`)).rows;
    const before = await snapshot();
    expect(before).toHaveLength(1);
    const sql = await readFile("src/db/migrations/052_clinic_staff_links.sql", "utf8");
    const client = await pool.connect();
    try {
      for (const _ of [1, 2]) {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("COMMIT");
      }
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    expect(await snapshot()).toEqual(before);
    expect((await app.inject({ url: "/v1/me", headers: staff })).statusCode).toBe(403);
  });
});
