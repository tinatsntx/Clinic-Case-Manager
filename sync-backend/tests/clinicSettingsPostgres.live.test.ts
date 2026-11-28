import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import type { ClinicSettingsRecord } from "../src/db/types";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const actor = { id: "synthetic-settings-admin", role: "admin" } as const;
const labs = ["Fictional Dental Lab"];

describe.skipIf(!databaseUrl)("PostgreSQL clinic settings", () => {
  const database = "ccm_settings_test_" + randomUUID().replaceAll("-", "");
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
    await pool.query("TRUNCATE clinic_settings, audit_events");
  });

  function save(value: string[], expectedVersion: number, editor: { id: string; role: "admin" } = actor) {
    return store.saveClinicSettings({ section: "labs", value }, expectedVersion, editor);
  }

  function audits() {
    return store.listAuditEvents(undefined, { action: "clinic_settings_update" });
  }

  it.each([0, 1])("leaves one winner and one new audit in a race from version %i", async (base) => {
    if (base === 1) {
      await save(["Starter Fictional Lab"], 0);
      await pool.query("TRUNCATE audit_events");
    }
    const blocker = await pool.connect();
    let saves: Promise<PromiseSettledResult<ClinicSettingsRecord | null>[]> | undefined;
    try {
      await blocker.query("BEGIN");
      if (base === 1) {
        await blocker.query("SELECT 1 FROM clinic_settings WHERE section = 'labs' FOR UPDATE");
      } else {
        await blocker.query("LOCK TABLE clinic_settings IN SHARE MODE");
      }

      saves = Promise.allSettled([save(labs, base), save(["Second Fictional Lab"], base)]);
      await expect.poll(async () => {
        const { rows } = await pool.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting
          FROM pg_stat_activity
          WHERE datname = current_database() AND state = 'active'
            AND wait_event_type = 'Lock' AND query LIKE 'WITH updated AS (%'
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

    const results = await saves!;
    const winner = expect.objectContaining({ version: base + 1, updatedBy: actor.id });
    expect(results).toEqual(expect.arrayContaining([
      { status: "fulfilled", value: winner },
      { status: "fulfilled", value: null }
    ]));
    const saved = await store.getClinicSettings("labs");
    expect(results).toContainEqual({ status: "fulfilled", value: saved });
    expect(await audits()).toEqual([expect.objectContaining({
      actorId: actor.id,
      role: actor.role,
      sourceClient: "web",
      timestamp: saved.updatedAt,
      changedFields: ["value"]
    })]);
  }, 20_000);

  it.each([0, 1])("rolls back a save from version %i when its audit insert fails", async (base) => {
    if (base === 1) await save(labs, 0);
    const before = await store.getClinicSettings("labs");
    const beforeAudit = await audits();
    await pool.query(`ALTER TABLE audit_events ADD CONSTRAINT clinic_settings_test_reject_audit
      CHECK (actor_id <> 'synthetic-denied-admin')`);
    try {
      await expect(save(["Changed Fictional Lab"], base, { ...actor, id: "synthetic-denied-admin" })).rejects
        .toMatchObject({ code: "23514", constraint: "clinic_settings_test_reject_audit" });
      expect(await store.getClinicSettings("labs")).toEqual(before);
      expect(await audits()).toEqual(beforeAudit);
    } finally {
      await pool.query("ALTER TABLE audit_events DROP CONSTRAINT clinic_settings_test_reject_audit");
    }
  });

  it("replays 049 twice while retaining the setting, audit event and validated CHECK", async () => {
    const saved = await save(labs, 0);
    const beforeAudit = await audits();
    const sql = await readFile("src/db/migrations/049_clinic_settings.sql", "utf8");
    const readConstraint = async () => (await pool.query(`
      SELECT oid, convalidated FROM pg_catalog.pg_constraint
      WHERE conrelid = 'audit_events'::regclass AND conname = 'audit_events_action_check'
    `)).rows;
    const constraint = await readConstraint();
    expect(constraint).toEqual([{ oid: expect.any(Number), convalidated: true }]);

    for (let replay = 0; replay < 2; replay++) {
      await pool.query(`BEGIN;\n${sql}\nCOMMIT;`);
    }

    expect(await readConstraint()).toEqual(constraint);
    expect(await store.getClinicSettings("labs")).toEqual(saved);
    expect(await audits()).toEqual(beforeAudit);
  });
});
