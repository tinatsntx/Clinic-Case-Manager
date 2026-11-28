import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import type { AuditEvent } from "../src/types";
import { setFixtureSyncXid } from "./helpers/setFixtureSyncXid";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const actor = { id: "synthetic-feed-operator", role: "operator", authMode: "dev" } as const;
const clientId = "synthetic-feed-phone";

function insertChange(item: (typeof syntheticSeedCases)[number]) {
  return {
    stableId: item.sync.stableId, operation: "upsert", baseSyncVersion: 0,
    clientUpdatedAt: item.sync.updatedAt, case: item
  };
}

function freshCase() {
  const seed = syntheticSeedCases[0];
  const id = randomUUID();
  return { ...seed, record: { ...seed.record, id }, sync: { ...seed.sync, stableId: id } };
}

async function publishEpoch(publisher: PoolClient): Promise<string> {
  await publisher.query("LOCK TABLE cdl_cases IN SHARE ROW EXCLUSIVE MODE");
  await publisher.query("UPDATE cdl_cases SET sync_xid = pg_current_xact_id()");
  const { rows: [publication] } = await publisher.query(
    "INSERT INTO sync_feed_epochs (reason) VALUES ('restore_rebaseline') RETURNING feed_epoch"
  );
  return publication.feed_epoch;
}

describe.skipIf(!databaseUrl)("PostgreSQL case sync feed epoch and xmax", () => {
  const database = "ccm_feed_test_" + randomUUID().replace(/-/gu, "");
  let bootstrap: Client | undefined;
  const runtimeRole = database + "_runtime";
  let created = false;
  let roleCreated = false;
  let testUrl: string;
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
    testUrl = url.href;
    await runMigrations(testUrl);
    await runMigrations(testUrl);
    pool = new Pool({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    // Teardown terminates any connection still open on the disposable database; that is expected.
    pool.on("error", () => {});
    store = new PostgresCaseStore(url.href, pool);
    service = new CDLCaseSyncService(store, 100, 1_048_576);
  }, 60_000);

  afterAll(async () => {
    try {
      await pool?.end();
    } finally {
      try {
        if (created) {
          try {
            // Plain DROP first, so no live connection is terminated when the pools closed cleanly.
            await bootstrap!.query(`DROP DATABASE ${database}`);
          } catch (error) {
            if ((error as { code?: string }).code !== "55006") throw error;
            await bootstrap!.query(`DROP DATABASE ${database} WITH (FORCE)`);
          }
        }
      } finally {
        try {
          if (roleCreated) await bootstrap!.query(`DROP ROLE ${runtimeRole}`);
        } finally {
          await bootstrap?.end();
        }
      }
    }
  });

  it("replays the raw migration and preserves the initial epoch and append-only trigger", async () => {
    const selectEpochs = "SELECT generation, feed_epoch, reason FROM sync_feed_epochs ORDER BY generation";
    const before = (await pool.query(selectEpochs)).rows;
    expect(before).toEqual([{ generation: "1", feed_epoch: expect.any(String), reason: "initial" }]);

    const sql = await readFile(new URL("../src/db/migrations/044_sync_feed_epoch.sql", import.meta.url), "utf8");
    await pool.query(sql);
    expect((await pool.query(selectEpochs)).rows).toEqual(before);

    for (const mutation of [
      "UPDATE sync_feed_epochs SET reason = reason",
      "DELETE FROM sync_feed_epochs",
      "TRUNCATE sync_feed_epochs"
    ]) {
      await expect(pool.query(mutation)).rejects.toMatchObject({ code: "55000" });
    }
    expect((await pool.query(selectEpochs)).rows).toEqual(before);
  });

  it("detects a future row and rejects its cursor without assigning a read xid", async () => {
    const initial = await store.readSyncFeedEpoch();
    expect(initial).toEqual({ feedEpoch: expect.any(String), reason: "initial" });
    expect((await pool.query("SELECT reason FROM sync_feed_epochs")).rows).toEqual([{ reason: "initial" }]);
    const [existing, incoming] = syntheticSeedCases;
    await store.saveCase(existing);
    expect(await store.syncFeedStatus()).toMatchObject({ ...initial, hasFutureRows: false });

    const futureXid = "18446744073709551615";
    await setFixtureSyncXid(pool, [existing.sync.stableId], futureXid);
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
      const feedEpoch = await publishEpoch(publisher);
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

  it("completes opposite-order pushes without a deadlock after both first writes", async () => {
    const [a, b] = [freshCase(), freshCase()];
    await store.saveCase(a);
    await store.saveCase(b);
    const { feedEpoch } = await store.readSyncFeedEpoch();
    let firstWrites = 0;
    class OpposingPushStore extends PostgresCaseStore {
      private synchronized = false;

      override async addAuditEvent(event: AuditEvent): Promise<void> {
        await super.addAuditEvent(event);
        if (event.action === "update" && !this.synchronized) {
          this.synchronized = true;
          firstWrites += 1;
          // Hold the first write open until the other connection owns the other row.
          await vi.waitFor(() => expect(firstWrites).toBe(2), { timeout: 5_000 });
        }
      }
    }
    const phones = [new OpposingPushStore(testUrl, pool), new OpposingPushStore(testUrl, pool)];
    const results = await Promise.allSettled(phones.map(async (phone, index) => {
      const service = new CDLCaseSyncService(phone, 100, 1_048_576);
      const cases = index === 0 ? [a, b] : [b, a];
      const changes = cases.map(item => ({
        ...insertChange(item),
        baseSyncVersion: item.sync.syncVersion,
        case: { ...item, record: { ...item.record, product: `Synthetic phone edit ${index}` } }
      }));
      return service.push({ clientId: `${clientId}-${index}`, baseFeedEpoch: feedEpoch, changes }, actor);
    }));

    for (const [index, settled] of results.entries()) {
      if (settled.status === "rejected") throw settled.reason;
      const result = settled.value;
      const [first, second] = index === 0 ? [a, b] : [b, a];
      expect(result).toMatchObject({
        feedEpoch,
        accepted: [{ stableId: first.sync.stableId, status: "updated" }],
        conflicts: [{ stableId: second.sync.stableId, serverSyncVersion: second.sync.syncVersion + 1 }],
        rejected: []
      });
    }
  }, 15_000);

  it("pushes as a restricted runtime role with SELECT-only epoch access", async () => {
    await pool.query(`CREATE ROLE ${runtimeRole} NOLOGIN`);
    roleCreated = true;
    await pool.query(`GRANT CONNECT ON DATABASE ${database} TO ${runtimeRole}`);
    await pool.query(`GRANT USAGE ON SCHEMA public TO ${runtimeRole}`);
    await pool.query(`GRANT SELECT, INSERT, UPDATE ON cdl_cases TO ${runtimeRole}`);
    await pool.query(`GRANT SELECT, INSERT ON audit_events TO ${runtimeRole}`);
    await pool.query(`GRANT SELECT ON sync_feed_epochs TO ${runtimeRole}`);

    const runtime = new Pool({
      connectionString: testUrl,
      options: `-c role=${runtimeRole}`,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000
    });
    runtime.on("error", () => {});
    const item = freshCase();
    try {
      expect((await runtime.query(`
        SELECT current_user AS role, has_table_privilege('sync_feed_epochs', 'SELECT') AS can_read,
          has_table_privilege('sync_feed_epochs', 'INSERT, UPDATE, DELETE, TRUNCATE') AS can_mutate
      `)).rows).toEqual([{ role: runtimeRole, can_read: true, can_mutate: false }]);
      const { feedEpoch } = await store.readSyncFeedEpoch();
      const runtimeStore = new PostgresCaseStore(testUrl, runtime);
      const runtimeService = new CDLCaseSyncService(runtimeStore, 100, 1_048_576);
      await expect(runtimeService.push({
        clientId, baseFeedEpoch: feedEpoch, changes: [insertChange(item)]
      }, actor)).resolves.toMatchObject({ accepted: [{ stableId: item.sync.stableId, status: "inserted" }] });
      expect(await store.listAuditEvents(item.sync.stableId)).toMatchObject([{ action: "create" }]);
    } finally {
      await runtime.end();
    }
  }, 15_000);

  it("preserves committed writes and leaves remaining items unprocessed after a mid-batch publication", async () => {
    const [first, second, third] = [freshCase(), freshCase(), freshCase()];
    const { feedEpoch: baseFeedEpoch } = await store.readSyncFeedEpoch();
    let publishedEpoch: string | undefined;
    const interruptedStore = new class extends PostgresCaseStore {
      override async withSyncFeedItemTransaction<T>(stableId: string | null, write: () => Promise<T>): Promise<T> {
        const result = await super.withSyncFeedItemTransaction(stableId, write);
        if (stableId === first.sync.stableId) {
          const publisher = await pool.connect();
          try {
            await publisher.query("BEGIN");
            publishedEpoch = await publishEpoch(publisher);
            await publisher.query("COMMIT");
          } finally {
            await publisher.query("ROLLBACK");
            publisher.release();
          }
        }
        return result;
      }
    }(testUrl, pool);
    const interruptedService = new CDLCaseSyncService(interruptedStore, 100, 1_048_576);
    const result = await interruptedService.push({
      clientId, baseFeedEpoch, changes: [first, second, third].map(insertChange)
    }, actor);
    expect(publishedEpoch).toEqual(expect.any(String));
    expect(result).toMatchObject({
      feedEpoch: publishedEpoch,
      nextCursor: null,
      accepted: [{ stableId: first.sync.stableId, status: "inserted" }],
      conflicts: [],
      rejected: [],
      unprocessed: [second, third].map(item => ({
        stableId: item.sync.stableId, operation: "upsert", reason: "feed_epoch_changed"
      }))
    });
    expect(await store.getCase(first.sync.stableId)).not.toBeNull();
    expect(await store.listAuditEvents(first.sync.stableId)).toMatchObject([{ action: "create" }]);
    for (const pending of [second, third]) {
      expect(await store.getCase(pending.sync.stableId)).toBeNull();
      expect(await store.listAuditEvents(pending.sync.stableId)).toEqual([]);
    }
  }, 15_000);
});
