import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const migration = "048_cdl_case_sync_xid_update_trigger.sql";
const [fixture] = syntheticSeedCases;
const stableId = fixture.sync.stableId;
const actor = { id: "synthetic-rollback-phone", role: "viewer", authMode: "dev" } as const;

describe.skipIf(!databaseUrl)("PostgreSQL case UPDATE xid stamping", () => {
  const database = "ccm_xid_update_test_" + randomUUID().replaceAll("-", "");
  let bootstrap: Client | undefined;
  let created = false;
  let testUrl: string;
  let pool: Pool;
  let service: CDLCaseSyncService;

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
    const store = new PostgresCaseStore(testUrl, pool);
    await store.saveCase(fixture);
    service = new CDLCaseSyncService(store, 100, 1_048_576);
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

  const pull = (sinceCursor?: string) => service.pull({ clientId: actor.id, sinceCursor }, actor);

  it("delivers an update made by rollback SQL to a phone holding a v3 cursor", async () => {
    const before = await vi.waitFor(async () => {
      // The feed fence is cluster-wide, so another live suite can briefly hold it.
      const result = await pull();
      expect(result.cases.map((item) => item.sync.stableId)).toEqual([stableId]);
      return result;
    }, { timeout: 8_000 });
    const cursor = before.nextCursor!;
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    expect(decoded).toMatchObject({ v: 3, stableId });

    const product = "Synthetic rollback edit";
    const writer = await pool.connect();
    let xid: string;
    try {
      await writer.query("BEGIN");
      const { rows: [updated] } = await writer.query<{ xid: string; transaction_xid: string }>(
        `UPDATE cdl_cases SET product = $1 WHERE stable_id = $2
         RETURNING sync_xid::text AS xid, pg_current_xact_id()::text AS transaction_xid`,
        [product, stableId]
      );
      xid = updated.transaction_xid;
      expect(updated.xid).toBe(xid);
      expect(BigInt(xid)).toBeGreaterThan(BigInt(decoded.xid));
      expect(await pull(cursor)).toMatchObject({ cases: [], tombstones: [], nextCursor: cursor });
      await writer.query("COMMIT");
    } finally {
      writer.release(true);
    }

    const after = await vi.waitFor(async () => {
      const result = await pull(cursor);
      expect(result.cases).toEqual([expect.objectContaining({
        record: expect.objectContaining({ product }),
        sync: expect.objectContaining({ stableId })
      })]);
      return result;
    }, { timeout: 8_000 });
    expect(JSON.parse(Buffer.from(after.nextCursor!, "base64url").toString("utf8"))).toEqual({ v: 3, xid, stableId });
    expect(await pull(after.nextCursor!)).toMatchObject({ cases: [], tombstones: [], nextCursor: after.nextCursor });
  }, 20_000);

  // The trigger overwrites NEW.sync_xid, so this cannot check the store's own stamp;
  // postgresStore.test.ts pins that SQL. It checks current-API writes still land on the writer's xid.
  it("keeps current-API updates on the writer's xid with the trigger installed", async () => {
    const writer = await pool.connect();
    try {
      await writer.query("BEGIN");
      const store = new PostgresCaseStore(testUrl, {
        query: (sql, values) => writer.query(sql, values),
        end: async () => {}
      });
      const current = (await store.getCase(stableId))!;
      await store.saveCase({
        ...current,
        record: { ...current.record, product: "Synthetic current API edit" },
        sync: { ...current.sync, syncVersion: current.sync.syncVersion + 1 }
      }, { expectedSyncVersion: current.sync.syncVersion });
      const { rows } = await writer.query(
        "SELECT sync_xid = pg_current_xact_id() AS matches FROM cdl_cases WHERE stable_id = $1",
        [stableId]
      );
      expect(rows).toEqual([{ matches: true }]);
      await writer.query("COMMIT");
    } finally {
      writer.release(true);
    }
  });

  it("replays 048 twice without restamping existing cases or duplicating the trigger", async () => {
    const sql = await readFile(new URL(`../src/db/migrations/${migration}`, import.meta.url), "utf8");
    const readPosition = () => pool.query("SELECT sync_xid FROM cdl_cases WHERE stable_id = $1", [stableId]);
    const before = await readPosition();
    expect(before.rows).toHaveLength(1);
    await pool.query(sql);
    await pool.query(sql);
    expect((await readPosition()).rows).toEqual(before.rows);
    const { rows } = await pool.query(`
      SELECT tgenabled, tgfoid = 'public.stamp_cdl_case_sync_xid()'::regprocedure AS correct_function
      FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.cdl_cases'::regclass AND tgname = 'cdl_cases_stamp_sync_xid'
    `);
    expect(rows).toEqual([{ tgenabled: "O", correct_function: true }]);
  });
});
