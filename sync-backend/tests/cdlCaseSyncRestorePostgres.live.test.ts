import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runRebaselineSyncFeedAfterRestore } from "../src/admin/rebaselineSyncFeedAfterRestore";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import type { IPhoneSyncPullResponse } from "../src/services/cdlCaseSyncService";
import { setFixtureSyncXid } from "./helpers/setFixtureSyncXid";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const [active, archiveFixture, incoming] = syntheticSeedCases;
const archived = {
  ...archiveFixture,
  sync: { ...archiveFixture.sync, deletedAt: archiveFixture.sync.updatedAt }
};
const headers = (role: "viewer" | "operator" | "admin") => ({
  "x-dev-role": role,
  "x-dev-user": `synthetic-restore-${role}`
});
const clientId = "synthetic-restore-phone";
const confirmation = ["--confirm-writes-paused"];
const futureXid = "18446744073709551615";

function cursor(xid: string, stableId = active.sync.stableId): string {
  return Buffer.from(JSON.stringify({ v: 3, xid, stableId })).toString("base64url");
}

describe.skipIf(!databaseUrl)("PostgreSQL case feed after restore", () => {
  const database = "ccm_restore_test_" + randomUUID().replace(/-/gu, "");
  let bootstrap: Client | undefined;
  let created = false;
  let testUrl: string;
  let pool: Pool;
  let store: PostgresCaseStore;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = `/${database}`;
    testUrl = url.href;
    await runMigrations(testUrl);
    pool = new Pool({ connectionString: testUrl, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    pool.on("error", () => {});
    store = new PostgresCaseStore(testUrl, pool);
    await store.saveCase(active);
    await store.saveCase(archived);
    app = buildApp({ config: testConfig({ iphoneBidirectionalSyncEnabled: true }), store });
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

  const pull = (sinceCursor?: string | null) => app.inject({
    method: "POST", url: "/v1/sync/cdl-cases/pull", headers: headers("viewer"),
    payload: { clientId, sinceCursor, limit: 1 }
  });

  const push = (baseFeedEpoch: string, baseCursor: string) => app.inject({
    method: "POST", url: "/v1/sync/cdl-cases/push", headers: headers("operator"),
    payload: {
      clientId, baseFeedEpoch, baseCursor,
      changes: [{
        stableId: incoming.sync.stableId, operation: "upsert", baseSyncVersion: 0,
        clientUpdatedAt: incoming.sync.updatedAt, case: incoming
      }]
    }
  });

  const status = (role: "viewer" | "operator" | "admin" = "admin") => app.inject({
    method: "GET", url: "/v1/sync/cdl-cases/feed-status", headers: headers(role)
  });

  it("resets a PITR cursor ahead of xmax and returns a deterministic code for an unknown position", async () => {
    const { snapshotXmax, feedEpoch } = await store.syncFeedStatus();
    const ahead = cursor((BigInt(snapshotXmax) + 1_000_000n).toString());
    const reset = await pull(ahead);
    expect(reset.statusCode).toBe(410);
    expect(reset.json()).toEqual({ error: "cursor_reset", feedEpoch });

    const unknown = await pull(cursor("0", randomUUID()));
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toEqual({ error: "unknown_cursor" });
  });

  async function waitForVisibleFeed() {
    // Other live suites share the cluster. Give an older xid time to leave the feed fence.
    await vi.waitFor(async () => {
      expect((await store.readCaseSyncPage({ limit: 2 })).rows).toHaveLength(2);
    }, { timeout: 8_000 });
  }

  it("publishes one logical restore epoch and releases a waiting stale push with 410", async () => {
    await waitForVisibleFeed();
    const before = await pull();
    expect(before.statusCode).toBe(200);
    const { feedEpoch: oldEpoch, nextCursor: oldCursor } = before.json<IPhoneSyncPullResponse>();
    expect(oldCursor).toEqual(expect.any(String));

    // Simulate a logical restore whose stored xids are ahead of the target cluster.
    await setFixtureSyncXid(pool, [active.sync.stableId, archived.sync.stableId], futureXid);
    for (const role of ["viewer", "operator"] as const) {
      expect((await status(role)).statusCode).toBe(403);
    }
    const preflight = await status();
    expect(preflight.statusCode).toBe(200);
    expect(preflight.headers["cache-control"]).toBe("private, no-store");
    expect(preflight.json()).toEqual({
      feedEpoch: oldEpoch, generation: "1", hasFutureRows: true,
      counts: { activeRows: 1, tombstoneRows: 1, futureRows: 2 }
    });
    const hidden = await pull();
    expect(hidden.statusCode).toBe(200);
    expect(hidden.json()).toMatchObject({ cases: [], tombstones: [], hasMore: false });

    const env = { DATABASE_URL: testUrl };
    const output = { stdout: { write: vi.fn(() => true) }, stderr: { write: vi.fn(() => true) } };
    await expect(runRebaselineSyncFeedAfterRestore([], env, output)).resolves.toBe(1);
    expect(output.stderr.write).toHaveBeenCalledWith("restore_rebaseline_confirmation_required\n");
    expect((await status()).json()).toEqual(preflight.json());

    // Block the publisher's epoch INSERT while allowing the push preflight epoch read.
    const auditIdsBefore = (await store.listAuditEvents()).map(event => event.id).sort();
    const gate = await pool.connect();
    let publishing: Promise<number> | undefined;
    let waitingPush: ReturnType<typeof push> | undefined;
    let newEpoch: string;
    try {
      await gate.query("BEGIN");
      await gate.query("LOCK TABLE sync_feed_epochs IN SHARE MODE");
      const { rows: [{ pid: gatePid }] } = await gate.query("SELECT pg_backend_pid() AS pid");
      publishing = runRebaselineSyncFeedAfterRestore(confirmation, env, output);
      let publisherPid: number | undefined;
      await vi.waitFor(async () => {
        const { rows } = await pool.query(`
          SELECT pid FROM pg_locks
          WHERE relation = 'sync_feed_epochs'::regclass AND mode = 'RowExclusiveLock' AND NOT granted
            AND $1::integer = ANY(pg_blocking_pids(pid))
        `, [gatePid]);
        expect(rows).toHaveLength(1);
        publisherPid = rows[0].pid;
      }, { timeout: 5_000 });

      waitingPush = push(oldEpoch, oldCursor!);
      void waitingPush.catch(() => {});
      await vi.waitFor(async () => {
        const { rows } = await pool.query(`
          SELECT EXISTS (
            SELECT FROM pg_locks
            WHERE relation = 'cdl_cases'::regclass AND mode = 'RowExclusiveLock' AND NOT granted
              AND $1::integer = ANY(pg_blocking_pids(pid))
          ) AS waiting
        `, [publisherPid]);
        expect(rows).toEqual([{ waiting: true }]);
      }, { timeout: 5_000 });
      await gate.query("COMMIT");
      expect(await publishing).toBe(0);
      expect(output.stdout.write.mock.calls).toEqual([[
        '{"status":"restore_rebaseline_complete","restampedRows":2,"epochsPublished":1}\n'
      ]]);

      ({ feedEpoch: newEpoch } = await store.readSyncFeedEpoch());
      expect(newEpoch).not.toBe(oldEpoch);
      const blocked = await waitingPush;
      expect(blocked.statusCode).toBe(410);
      expect(blocked.json()).toEqual({ error: "cursor_reset", feedEpoch: newEpoch });
    } finally {
      try {
        await gate.query("ROLLBACK");
      } finally {
        gate.release();
        await Promise.allSettled([publishing, waitingPush]);
      }
    }

    const preflightXid = JSON.parse(Buffer.from(oldCursor!, "base64url").toString("utf8")).xid;
    expect(BigInt(preflightXid)).toBeLessThan(BigInt((await store.syncFeedStatus()).snapshotXmax));
    const stale = await push(oldEpoch, oldCursor!);
    expect(stale.statusCode).toBe(410);
    expect(stale.json()).toEqual({ error: "cursor_reset", feedEpoch: newEpoch });
    expect(await store.getCase(incoming.sync.stableId)).toBeNull();
    expect((await store.listAuditEvents()).map(event => event.id).sort()).toEqual(auditIdsBefore);
    const restamp = await pool.query("SELECT DISTINCT sync_xid::text AS xid FROM cdl_cases");
    expect(restamp.rows).toEqual([{ xid: expect.any(String) }]);
    expect(restamp.rows[0].xid).not.toBe(futureXid);
    expect((await pool.query("SELECT generation, reason FROM sync_feed_epochs ORDER BY generation")).rows).toEqual([
      { generation: "1", reason: "initial" }, { generation: "2", reason: "restore_rebaseline" }
    ]);
    expect((await status()).json()).toEqual({
      feedEpoch: newEpoch, generation: "2", hasFutureRows: false,
      counts: { activeRows: 1, tombstoneRows: 1, futureRows: 0 }
    });

    const reset = await pull(cursor(futureXid));
    expect(reset.statusCode).toBe(410);
    expect(reset.json()).toEqual({ error: "cursor_reset", feedEpoch: newEpoch });

    await waitForVisibleFeed();
    const retainedPosition = await pull(oldCursor);
    expect(retainedPosition.statusCode).toBe(200);
    expect(retainedPosition.json()).toMatchObject({ feedEpoch: newEpoch });

    const first = (await pull()).json<IPhoneSyncPullResponse>();
    expect(first).toMatchObject({ hasMore: true, feedEpoch: newEpoch, nextCursor: expect.any(String) });
    const second = (await pull(first.nextCursor)).json<IPhoneSyncPullResponse>();
    expect(second).toMatchObject({ hasMore: false, feedEpoch: newEpoch, nextCursor: expect.any(String) });
    expect([...first.cases, ...second.cases].map(item => item.sync.stableId)).toEqual([active.sync.stableId]);
    expect([...first.tombstones, ...second.tombstones]).toEqual([{
      stableId: archived.sync.stableId, syncVersion: archived.sync.syncVersion,
      updatedAt: archived.sync.updatedAt, deletedAt: archived.sync.deletedAt
    }]);
    expect((await pull(second.nextCursor)).json()).toMatchObject({
      cases: [], tombstones: [], hasMore: false, nextCursor: second.nextCursor
    });
  }, 30_000);
});
