import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const actor = { id: "synthetic-feed-operator", role: "operator", authMode: "dev" } as const;
const clientId = "synthetic-feed-phone";

function insertChange(item: (typeof syntheticSeedCases)[number]) {
  return {
    stableId: item.sync.stableId, operation: "upsert", baseSyncVersion: 0,
    clientUpdatedAt: item.sync.updatedAt, case: item
  };
}

describe.skipIf(!databaseUrl)("PostgreSQL case sync feed epoch and xmax", () => {
  const database = "ccm_feed_test_" + randomUUID().replace(/-/gu, "");
  let bootstrap: Client | undefined;
  let created = false;
  let pool: Pool;
  let store: PostgresCaseStore;
  let service: CDLCaseSyncService;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = `/${database}`;
    await runMigrations(url.href);
    await runMigrations(url.href);
    pool = new Pool({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    store = new PostgresCaseStore(url.href, pool);
    service = new CDLCaseSyncService(store, 100, 1_048_576);
  }, 60_000);

  afterAll(async () => {
    try {
      await pool?.end();
    } finally {
      try {
        if (created) await bootstrap!.query(`DROP DATABASE ${database} WITH (FORCE)`);
      } finally {
        await bootstrap?.end();
      }
    }
  });

  it("detects a future row and rejects its cursor without assigning a read xid", async () => {
    const initial = await store.readSyncFeedEpoch();
    expect(initial).toEqual({ feedEpoch: expect.any(String), reason: "initial" });
    expect((await pool.query("SELECT reason FROM sync_feed_epochs")).rows).toEqual([{ reason: "initial" }]);
    const [existing, incoming] = syntheticSeedCases;
    await store.saveCase(existing);
    expect(await store.syncFeedStatus()).toMatchObject({ ...initial, hasFutureRows: false });

    const futureXid = "18446744073709551615";
    await pool.query("UPDATE cdl_cases SET sync_xid = $1::xid8 WHERE stable_id = $2", [futureXid, existing.sync.stableId]);
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const connectedStore = new PostgresCaseStore("postgresql://unused", {
        query: (sql, values) => connection.query(sql, values),
        end: async () => {}
      });
      const status = await connectedStore.syncFeedStatus();
      expect(status).toMatchObject({ ...initial, hasFutureRows: true });
      expect(BigInt(status.snapshotXmax)).toBeLessThan(BigInt(futureXid));
      expect(await connectedStore.readCaseSyncPage({ limit: 1 })).toMatchObject({
        rows: [], feedEpoch: initial.feedEpoch, hasWaiting: true
      });
      expect((await connection.query("SELECT pg_current_xact_id_if_assigned() AS xid")).rows).toEqual([{ xid: null }]);
    } finally {
      await connection.query("ROLLBACK");
      connection.release();
    }

    const baseCursor = Buffer.from(JSON.stringify({ v: 3, xid: futureXid, stableId: existing.sync.stableId })).toString("base64url");
    const reset = { statusCode: 410, code: "cursor_reset", feedEpoch: initial.feedEpoch };
    await expect(service.pull({ clientId, sinceCursor: baseCursor }, actor)).rejects.toMatchObject(reset);
    await expect(service.push({
      clientId, baseCursor, baseFeedEpoch: initial.feedEpoch, changes: [insertChange(incoming)]
    }, actor)).rejects.toMatchObject(reset);
    expect(await store.getCase(incoming.sync.stableId)).toBeNull();
    expect(await store.listAuditEvents()).toEqual([]);

    await pool.query("UPDATE cdl_cases SET sync_xid = pg_current_xact_id() WHERE stable_id = $1", [existing.sync.stableId]);
    expect(await store.syncFeedStatus()).toMatchObject({ ...initial, hasFutureRows: false });
  });

  it("accepts old phones initially and validates a waiting push against the published epoch", async () => {
    const initial = await store.readSyncFeedEpoch();
    const [, oldPhoneCase, stalePhoneCase] = syntheticSeedCases;
    await expect(service.push({ clientId, changes: [insertChange(oldPhoneCase)] }, actor)).resolves.toMatchObject({
      feedEpoch: initial.feedEpoch, accepted: [{ status: "inserted" }]
    });
    const publisher = await pool.connect();
    let waitingPush: ReturnType<typeof service.push> | undefined;
    try {
      await publisher.query("BEGIN");
      await publisher.query("LOCK TABLE cdl_cases IN SHARE ROW EXCLUSIVE MODE");
      await publisher.query("UPDATE cdl_cases SET sync_xid = pg_current_xact_id()");
      const publication = await publisher.query("INSERT INTO sync_feed_epochs (reason) VALUES ('restore_rebaseline') RETURNING feed_epoch");
      const feedEpoch = publication.rows[0].feed_epoch;
      const { rows: [{ pid }] } = await publisher.query("SELECT pg_backend_pid() AS pid");
      waitingPush = service.push({ clientId, baseFeedEpoch: initial.feedEpoch, changes: [insertChange(stalePhoneCase)] }, actor);
      // Register a rejection handler while checking the lock wait.
      const rejected = expect(waitingPush).rejects.toMatchObject({ statusCode: 410, code: "cursor_reset", feedEpoch });
      void rejected.catch(() => {});

      await vi.waitFor(async () => {
        const { rows } = await pool.query(
          "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND relation = 'cdl_cases'::regclass AND $1::integer = ANY(pg_blocking_pids(pid))) AS waiting",
          [pid]
        );
        expect(rows).toEqual([{ waiting: true }]);
      }, { timeout: 5_000 });
      await publisher.query("COMMIT");
      await rejected;

      for (const sql of [
        "UPDATE sync_feed_epochs SET reason = reason",
        "DELETE FROM sync_feed_epochs",
        "TRUNCATE sync_feed_epochs"
      ]) {
        await expect(pool.query(sql)).rejects.toMatchObject({ code: "55000" });
      }

      await expect(service.push({ clientId, changes: [] }, actor)).rejects.toMatchObject({ statusCode: 410, feedEpoch });
      expect(service.syncFeedMetrics()).toEqual({ cdl_sync_epochless_push_rejections_total: 1 });
      expect(await store.getCase(stalePhoneCase.sync.stableId)).toBeNull();
      expect(await store.readSyncFeedEpoch()).toEqual({ feedEpoch, reason: "restore_rebaseline" });
      const pull = await service.pull({ clientId }, actor);
      expect(pull.feedEpoch).toBe(feedEpoch);
      await expect(service.push({
        clientId, baseFeedEpoch: feedEpoch, baseCursor: pull.nextCursor, changes: [insertChange(stalePhoneCase)]
      }, actor)).resolves.toMatchObject({ feedEpoch, accepted: [{ status: "inserted" }] });
    } finally {
      await publisher.query("ROLLBACK");
      publisher.release();
      await waitingPush?.catch(() => {});
    }
  }, 15_000);
});
