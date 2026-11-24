// LIVE tests on the proof's own disposable PostgreSQL cluster. SYNTHETIC DATA ONLY.
// They run only when IMPROVEMENT_PROOF_PG_BIN names a directory holding initdb, pg_ctl, and
// postgres (locally: the embedded-postgres native bin); otherwise every test is skipped. Each run
// starts a fresh cluster in a private mkdtemp directory (no TCP, socket in that directory only) and
// removes it afterwards. Nothing here connects to any other database.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, chmodSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { connect as netConnect, createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import type { CaseProofAccountMembershipRecord, CaseProofAccountStore } from "../src/platform/caseProofAccountStoreContract";
import {
  improvementEventBatchSchemaVersion,
  improvementEventSchemaVersion,
  improvementSchemaVersion,
  maxClientTimestampLength,
  type ImprovementEventInput
} from "../src/platform/improvementContracts";
import { planImprovementAnalysis } from "../src/platform/improvementAnalysisRun";
import type { ImprovementAccountScope } from "../src/platform/improvementStore";
import { PostgresImprovementStore } from "../src/platform/postgresImprovementStore";
// @ts-expect-error -- plain .mjs dev-only proof cluster helper without type declarations
import { processAlive, startProofCluster } from "../scripts/improvement-proof-cluster.mjs";
import {
  checkProofDatabaseContent,
  guardEnvironment,
  proofAccountDisplayNames,
  proofDatabaseStructureSql
  // @ts-expect-error -- plain .mjs dev-only proof guard without type declarations
} from "../scripts/improvement-proof-db-guard.mjs";

const pgBin = process.env.IMPROVEMENT_PROOF_PG_BIN ?? "";
const live = pgBin !== "" && existsSync("/proc/net/unix");
const backendRoot = resolve(__dirname, "..");
const tsxBin = join(backendRoot, "node_modules", ".bin", "tsx");
const hashSecret = "synthetic-improvement-hash-secret-for-tests";

interface ProofCluster {
  root: string;
  dataDir: string;
  socketDir: string;
  port: string;
  user: string;
  database: string;
  databaseUrl: string;
  postmasterPid: number;
  stop(): Promise<void>;
}

/** A counting Unix-socket server in a fresh private directory; `relayTo` makes it a forwarder. */
async function startSocketServer(prefix: string, socketName: string, relayTo?: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  chmodSync(dir, 0o700);
  let connections = 0;
  const server: Server = createServer((inbound) => {
    connections += 1;
    if (!relayTo) {
      inbound.destroy();
      return;
    }
    const outbound = netConnect(relayTo);
    inbound.pipe(outbound).pipe(inbound);
    inbound.on("error", () => outbound.destroy());
    outbound.on("error", () => inbound.destroy());
  });
  await new Promise<void>((resolveListen) => server.listen(join(dir, socketName), resolveListen));
  return {
    dir,
    connections: () => connections,
    close: async () => {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function socketUrlFor(dir: string, cluster: ProofCluster) {
  const params = new URLSearchParams({ host: dir, port: cluster.port, user: cluster.user });
  return `postgres:///${cluster.database}?${params.toString()}`;
}

describe.runIf(live)("proof's own disposable cluster (live PostgreSQL)", () => {
  let cluster: ProofCluster;
  let pool: Pool;

  beforeAll(async () => {
    cluster = await startProofCluster({ pgBin });
    pool = new Pool({ connectionString: cluster.databaseUrl, max: 4 });
    await runMigrations(cluster.databaseUrl, { createPool: (url) => new Pool({ connectionString: url, max: 1 }) as never });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    const root = cluster?.root;
    await cluster?.stop();
    if (root) expect(existsSync(root)).toBe(false);
  }, 60_000);

  async function insertProofAccount(accountId: string, displayName = proofAccountDisplayNames[0]) {
    await pool.query(
      `INSERT INTO caseproof_accounts (id, kind, display_name, environment, synthetic, status, created_at, updated_at)
       VALUES ($1, 'demo', $2, 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [accountId, displayName]
    );
  }

  it("listens on no TCP address, only on a socket in its fresh private (700) directory", async () => {
    const settings = await pool.query(
      `SELECT current_setting('listen_addresses') AS listen_addresses,
              current_setting('unix_socket_directories') AS socket_dirs,
              inet_server_addr() AS server_addr`
    );
    expect(settings.rows[0]).toEqual({ listen_addresses: "", socket_dirs: cluster.root, server_addr: null });
    expect(lstatSync(cluster.root).mode & 0o777).toBe(0o700);
    expect(cluster.socketDir).toBe(cluster.root);
    const env = {
      IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes",
      DATABASE_URL: cluster.databaseUrl,
      IMPROVEMENT_PROOF_POSTMASTER_PID: String(cluster.postmasterPid)
    };
    expect(guardEnvironment(env)).toBeNull();
  });

  it("refuses a pre-existing forwarding socket that relays to this real cluster, before connecting (guard and launcher)", async () => {
    const relay = await startSocketServer("ccm-improvement-proof-relay-", `.s.PGSQL.${cluster.port}`, join(cluster.socketDir, `.s.PGSQL.${cluster.port}`));
    try {
      // Dressed up as the proof cluster: data/ symlinks to the real data dir (cwd check matches) and
      // the lock file names the real postmaster. Only the socket holder differs.
      spawnSync("ln", ["-s", cluster.dataDir, join(relay.dir, "data")]);
      spawnSync("cp", [join(cluster.socketDir, `.s.PGSQL.${cluster.port}.lock`), join(relay.dir, `.s.PGSQL.${cluster.port}.lock`)]);
      const relayEnv = {
        IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes",
        NODE_ENV: "development",
        DATABASE_URL: socketUrlFor(relay.dir, cluster),
        IMPROVEMENT_PROOF_POSTMASTER_PID: String(cluster.postmasterPid)
      };
      expect(guardEnvironment(relayEnv)).toMatch(/not held by the proof cluster's postmaster pid/u);
      const launched = spawnSync(tsxBin, ["scripts/improvement-analysis-proof-server.ts"], {
        cwd: backendRoot,
        env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? tmpdir(), ...relayEnv, RUN_MIGRATIONS_ON_START: "true", IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: hashSecret, DEV_AUTH_ENABLED: "true" },
        encoding: "utf8",
        timeout: 60_000
      });
      expect(launched.status).toBe(2);
      expect(launched.stdout).not.toContain("IMPROVEMENT_PROOF_LISTENING");
      expect(relay.connections()).toBe(0);
      // Control: the relay really forwards, so skipping the check would have reached a server.
      const control = new Pool({ connectionString: relayEnv.DATABASE_URL, max: 1 });
      expect((await control.query("SELECT current_database() AS db")).rows[0].db).toBe(cluster.database);
      await control.end();
      expect(relay.connections()).toBe(1);
    } finally {
      await relay.close();
    }
  }, 90_000);

  it("never scans a foreign child or foreign partition attached after the catalog check (FROM ONLY probes), and refuses it afterwards", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const trap = await startSocketServer("ccm-improvement-proof-fdw-trap-", ".s.PGSQL.5544");
    const admin = await pool.connect();
    const probe = await pool.connect();
    try {
      const statements: string[] = [];
      let attached = false;
      const client = {
        query: async (sql: string, values?: unknown[]) => {
          statements.push(sql);
          const result = await probe.query(sql, values as unknown[]);
          if (sql === proofDatabaseStructureSql && !attached) {
            attached = true;
            // Between the catalog check and the content probes: a foreign server reaching the trap
            // socket, a foreign table attached as an inheritance child of a populated proof table,
            // and a partitioned table whose partition is foreign.
            await admin.query("CREATE EXTENSION IF NOT EXISTS postgres_fdw");
            await admin.query(
              `CREATE SERVER synthetic_trap FOREIGN DATA WRAPPER postgres_fdw OPTIONS (host '${trap.dir}', port '5544', dbname 'synthetic_remote')`
            );
            await admin.query("CREATE USER MAPPING FOR CURRENT_USER SERVER synthetic_trap");
            await admin.query("CREATE FOREIGN TABLE public.synthetic_late_child () INHERITS (public.caseproof_accounts) SERVER synthetic_trap");
            await admin.query("CREATE TABLE public.synthetic_late_parted (id integer) PARTITION BY LIST (id)");
            await admin.query(
              "CREATE FOREIGN TABLE public.synthetic_late_part PARTITION OF public.synthetic_late_parted FOR VALUES IN (1) SERVER synthetic_trap"
            );
          }
          return result;
        }
      };
      expect(await checkProofDatabaseContent(client)).toMatch(/appeared during the content check/u);
      expect(attached).toBe(true);
      // The partitioned parent created meanwhile was probed (FROM ONLY), and so was the populated
      // caseproof_accounts parent, yet the foreign children were never scanned.
      expect(statements.some((sql) => /FROM ONLY "public"\."synthetic_late_parted"/u.test(sql))).toBe(true);
      expect(statements.some((sql) => /FROM ONLY public\.caseproof_accounts WHERE NOT/u.test(sql))).toBe(true);
      expect(trap.connections()).toBe(0);
      // Control: the same parent scanned WITHOUT ONLY does reach the foreign child (the trap).
      await expect(probe.query("SELECT EXISTS (SELECT 1 FROM public.caseproof_accounts) AS has_rows")).rejects.toThrow();
      expect(trap.connections()).toBeGreaterThan(0);
    } finally {
      await admin.query("DROP TABLE IF EXISTS public.synthetic_late_parted");
      await admin.query("DROP FOREIGN TABLE IF EXISTS public.synthetic_late_child");
      await admin.query("DROP SERVER IF EXISTS synthetic_trap CASCADE");
      await admin.query("DROP EXTENSION IF EXISTS postgres_fdw");
      admin.release();
      probe.release();
      await trap.close();
    }
    expect(await checkProofDatabaseContent(pool)).toBeNull();
  }, 60_000);

  it("returns 409 with no partial writes when the planned dataset version already belongs to a different dataset id", async () => {
    const accountId = randomUUID();
    const actorId = `synthetic-proof-collision-owner-${accountId}`;
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: actorId, membershipRole: "owner", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    // Synthetic baseline: 150 started / 110 completed runs, 20 synced (low completion -> a candidate is planned).
    const now = Date.now();
    const events: ImprovementEventInput[] = [];
    const add = (eventType: ImprovementEventInput["eventType"], run: number, stage: ImprovementEventInput["stage"]) =>
      events.push({
        schemaVersion: improvementEventSchemaVersion,
        eventId: randomUUID(),
        workflowRunId: `${String(run).padStart(8, "0")}-0000-4000-8000-${accountId.slice(-12)}`,
        occurredAt: new Date(now - 60_000).toISOString(),
        appSurface: "web",
        workflow: "case_management",
        stage,
        eventType,
        appVersion: "0.1.0",
        buildVersion: "1",
        configurationVersion: "builtin.v1"
      } as ImprovementEventInput);
    for (let run = 0; run < 150; run += 1) add("workflow_started", run, "capture");
    for (let run = 0; run < 110; run += 1) add("workflow_completed", run, "human_check");
    for (let run = 0; run < 20; run += 1) add("sync_succeeded", run, "transport");
    for (let index = 0; index < events.length; index += 100) await store.appendEvents(scope, "c".repeat(64), events.slice(index, index + 100));

    const snapshot = await store.withExclusiveAnalysisRun(scope, (session) => session.getOpportunitySnapshot());
    const plan = planImprovementAnalysis(scope, snapshot, new Date());
    if (plan.kind !== "record") throw new Error(`synthetic fixture must plan a candidate, got ${JSON.stringify(plan).slice(0, 300)}`);
    const collidingId = randomUUID();
    await pool.query(
      `INSERT INTO improvement_evaluation_datasets (account_id, account_kind, synthetic, dataset_id, dataset_version, data_posture, fixture_count, status)
       VALUES ($1, 'demo', TRUE, $2, $3, 'synthetic', 1, 'frozen')`,
      [accountId, collidingId, plan.record.dataset.datasetVersion]
    );
    const counts = async () =>
      (
        await pool.query(
          `SELECT
             (SELECT COUNT(*) FROM improvement_evaluation_datasets WHERE account_id = $1)::int AS datasets,
             (SELECT COUNT(*) FROM improvement_evaluation_receipts WHERE account_id = $1)::int AS receipts,
             (SELECT COUNT(*) FROM improvement_candidates WHERE account_id = $1)::int AS candidates,
             (SELECT COUNT(*) FROM improvement_workflow_configs WHERE account_id = $1)::int AS configs`,
          [accountId]
        )
      ).rows[0];
    const before = await counts();

    // Control on real PostgreSQL: the previous conflict target raises unique_violation 23505.
    const control = await pool.connect();
    try {
      await control.query("BEGIN");
      await expect(
        control.query(
          `INSERT INTO improvement_evaluation_datasets (account_id, account_kind, synthetic, dataset_id, dataset_version, data_posture, fixture_count, status)
           VALUES ($1, 'demo', TRUE, $2, $3, 'synthetic', 1, 'frozen') ON CONFLICT (account_id, dataset_id) DO NOTHING`,
          [accountId, plan.record.dataset.datasetId, plan.record.dataset.datasetVersion]
        )
      ).rejects.toMatchObject({ code: "23505" });
    } finally {
      await control.query("ROLLBACK");
      control.release();
    }

    const membership: CaseProofAccountMembershipRecord = {
      membershipId: randomUUID(),
      accountId,
      accountKind: "demo",
      userId: actorId,
      role: "owner",
      membershipStatus: "active",
      synthetic: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
      deletedAt: null,
      deleted: false,
      active: true
    };
    const accounts = {
      listMembershipsForUser: async () => [membership],
      getAccountById: async () => null,
      getMembership: async () => null,
      getMembershipForUser: async () => null
    } as unknown as CaseProofAccountStore;
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: store
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/analysis-runs",
        headers: { "x-dev-user": actorId, "x-dev-role": "viewer" },
        payload: { schemaVersion: improvementSchemaVersion }
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "improvement_transition_blocked" });
    } finally {
      await app.close();
    }
    expect(await counts()).toEqual(before);
    expect(before).toMatchObject({ datasets: 1, receipts: 0, candidates: 0 });
  }, 60_000);

  it("keeps a 400-day-old raw event but leaves no expired daily aggregate; PostgreSQL itself rejects year 0000", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-aggregate", membershipRole: "operator", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const base = {
      schemaVersion: improvementEventSchemaVersion,
      appSurface: "web",
      workflow: "case_management",
      stage: "capture",
      eventType: "workflow_started",
      appVersion: "0.1.0",
      buildVersion: "1",
      configurationVersion: "builtin.v1"
    } as const;
    const result = await store.appendEvents(scope, "d".repeat(64), [
      { ...base, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: new Date(Date.now() - 400 * 86_400_000).toISOString() },
      { ...base, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: "0001-01-01T00:00:00Z" },
      { ...base, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: new Date(Date.now() - 60_000).toISOString() }
    ] as ImprovementEventInput[]);
    expect(result).toMatchObject({ accepted: 3, duplicates: 0 });
    const rows = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND expires_at > CURRENT_TIMESTAMP)::int AS raw_retained,
         (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1)::int AS aggregates,
         (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1 AND expires_on <= CURRENT_DATE)::int AS expired_aggregates`,
      [accountId]
    );
    expect(rows.rows[0]).toEqual({ raw_retained: 3, aggregates: 1, expired_aggregates: 0 });
    await expect(pool.query("SELECT '0000-01-01T00:00:00Z'::timestamptz")).rejects.toThrow(/out of range/u);
    await expect(pool.query("SELECT '2026-01-01T00:00:00+16:00'::timestamptz")).rejects.toThrow(/out of range/u);
    expect((await pool.query("SELECT '2026-01-01T00:00:00+15:59'::timestamptz IS NOT NULL AS ok")).rows[0].ok).toBe(true);
  }, 60_000);

  it("acknowledges a retry after raw expiry (202 duplicate) without changing the daily count; control without the key double counts", async () => {
    const accountId = randomUUID();
    const actorId = `synthetic-proof-late-retry-${accountId}`;
    await insertProofAccount(accountId);
    const store = new PostgresImprovementStore(pool as never);
    const membership: CaseProofAccountMembershipRecord = {
      membershipId: randomUUID(),
      accountId,
      accountKind: "demo",
      userId: actorId,
      role: "operator",
      membershipStatus: "active",
      synthetic: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
      deletedAt: null,
      deleted: false,
      active: true
    };
    const accounts = {
      listMembershipsForUser: async () => [membership],
      getAccountById: async () => null,
      getMembership: async () => null,
      getMembershipForUser: async () => null
    } as unknown as CaseProofAccountStore;
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: store
    });
    const headers = { "x-dev-user": actorId, "x-dev-role": "viewer" };
    // Occurred 100 days ago: its occurred-day aggregate is retained for 13 months.
    const occurredAt = new Date(Date.now() - 100 * 86_400_000).toISOString();
    // A retry resends the identical payload: the run id is fixed per event id.
    const runIds = new Map<string, string>();
    const lateEvent = (eventId: string, eventType = "workflow_started") => ({
      schemaVersion: improvementEventSchemaVersion,
      eventId,
      workflowRunId: runIds.get(eventId) ?? runIds.set(eventId, randomUUID()).get(eventId)!,
      occurredAt,
      appSurface: "web",
      workflow: "case_management",
      stage: "capture",
      eventType,
      appVersion: "0.1.0",
      buildVersion: "1",
      configurationVersion: "builtin.v1"
    });
    const post = (events: unknown[]) =>
      app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events }
      });
    const state = async (eventId: string) =>
      (
        await pool.query(
          `SELECT
             (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND event_id = $2)::int AS raw_rows,
             (SELECT COUNT(*) FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2)::int AS replay_keys,
             (SELECT COALESCE(SUM(event_count), 0) FROM improvement_daily_aggregates
                WHERE account_id = $1 AND aggregate_day = $3::timestamptz::date)::int AS day_count`,
          [accountId, eventId, occurredAt]
        )
      ).rows[0];
    // Simulates the receipt having happened 100 days ago (raw row and key together, inside the 041
    // CHECK), then runs the real scheduled maintenance, which deletes the expired raw row.
    const expireRawRow = async (eventId: string) => {
      await pool.query(
        "UPDATE improvement_events SET received_at = occurred_at, expires_at = occurred_at + INTERVAL '90 days' WHERE account_id = $1 AND event_id = $2",
        [accountId, eventId]
      );
      await pool.query(
        "UPDATE improvement_event_replay_keys SET raw_expires_at = $3::timestamptz + INTERVAL '90 days' WHERE account_id = $1 AND event_id = $2",
        [accountId, eventId, occurredAt]
      );
      await store.runMaintenance();
    };
    try {
      const eventId = randomUUID();
      const first = await post([lateEvent(eventId)]);
      expect(first.statusCode).toBe(202);
      expect(first.json()).toMatchObject({ accepted: 1, duplicates: 0 });
      expect(await state(eventId)).toEqual({ raw_rows: 1, replay_keys: 1, day_count: 1 });
      const key = await pool.query(
        `SELECT raw_expires_at = event.expires_at AS raw_matches,
                aggregate_expires_on = (SELECT expires_on FROM improvement_daily_aggregates aggregate
                  WHERE aggregate.account_id = key.account_id AND aggregate.aggregate_day = event.occurred_at::date) AS aggregate_matches
         FROM improvement_event_replay_keys key
         INNER JOIN improvement_events event ON event.account_id = key.account_id AND event.event_id = key.event_id
         WHERE key.account_id = $1 AND key.event_id = $2`,
        [accountId, eventId]
      );
      expect(key.rows[0]).toEqual({ raw_matches: true, aggregate_matches: true });

      await expireRawRow(eventId);
      expect(await state(eventId)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });

      // The late retry is acknowledged as a duplicate; the 13-month aggregate is not incremented.
      const retry = await post([lateEvent(eventId)]);
      expect(retry.statusCode).toBe(202);
      expect(retry.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 0, duplicates: 1, expiredPruned: 0 });
      expect(await state(eventId)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });

      // A different payload under the same event id is still a replay conflict, with no writes.
      const conflict = await post([lateEvent(eventId, "workflow_abandoned")]);
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json()).toEqual({ error: "improvement_event_replay_conflict" });
      expect(await state(eventId)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });

      // Legacy carry-over: a raw row an older server wrote WITHOUT a key gets one when retention
      // deletes it, so its late retry is also a duplicate.
      const legacyId = randomUUID();
      expect((await post([lateEvent(legacyId)])).statusCode).toBe(202);
      await pool.query("DELETE FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2", [accountId, legacyId]);
      expect(await state(legacyId)).toMatchObject({ raw_rows: 1, replay_keys: 0 });
      await expireRawRow(legacyId);
      expect(await state(legacyId)).toMatchObject({ raw_rows: 0, replay_keys: 1 });
      expect((await post([lateEvent(legacyId)])).json()).toMatchObject({ accepted: 0, duplicates: 1 });
      expect(await state(legacyId)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 2 });

      // Control (the pre-042 behavior): with the key gone as well, the same late retry is accepted
      // again and the shared occurred-day aggregate counts it twice.
      await pool.query("DELETE FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2", [accountId, eventId]);
      const unkeyed = await post([lateEvent(eventId)]);
      expect(unkeyed.json()).toMatchObject({ accepted: 1, duplicates: 0 });
      expect(await state(eventId)).toMatchObject({ raw_rows: 1, day_count: 3 });
    } finally {
      await app.close();
    }
  }, 60_000);

  it("rejects a mixed event batch and admin writes whose timestamp exceeds PostgreSQL's parser buffer with 400 and zero rows", async () => {
    const accountId = randomUUID();
    const actorId = `synthetic-proof-timestamp-admin-${accountId}`;
    await insertProofAccount(accountId);
    const overlong = `2000-01-01T00:00:00.${"0".repeat(200)}Z`;
    // Control on real PostgreSQL 16: the literal Zod and Date.parse accept is invalid input here, so
    // an unguarded INSERT would fail and roll the whole batch back as a server error.
    await expect(pool.query("SELECT $1::timestamptz", [overlong])).rejects.toThrow(/invalid input syntax/u);
    const atLimit = `2000-01-01T00:00:00.${"0".repeat(maxClientTimestampLength - 21)}Z`;
    expect((await pool.query("SELECT $1::timestamptz IS NOT NULL AS ok", [atLimit])).rows[0].ok).toBe(true);

    const counts = async () =>
      (
        await pool.query(
          `SELECT
             (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1)::int AS events,
             (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1)::int AS aggregates,
             (SELECT COUNT(*) FROM improvement_candidates WHERE account_id = $1)::int AS candidates,
             (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1)::int AS releases`,
          [accountId]
        )
      ).rows[0];
    const membership: CaseProofAccountMembershipRecord = {
      membershipId: randomUUID(),
      accountId,
      accountKind: "demo",
      userId: actorId,
      role: "admin",
      membershipStatus: "active",
      synthetic: true,
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-20T00:00:00.000Z",
      deletedAt: null,
      deleted: false,
      active: true
    };
    const accounts = {
      listMembershipsForUser: async () => [membership],
      getAccountById: async () => null,
      getMembership: async () => null,
      getMembershipForUser: async () => null
    } as unknown as CaseProofAccountStore;
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: new PostgresImprovementStore(pool as never)
    });
    const headers = { "x-dev-user": actorId, "x-dev-role": "viewer" };
    const event = (occurredAt: string) => ({
      schemaVersion: improvementEventSchemaVersion,
      eventId: randomUUID(),
      workflowRunId: randomUUID(),
      occurredAt,
      appSurface: "web",
      workflow: "case_management",
      stage: "capture",
      eventType: "workflow_started",
      appVersion: "0.1.0",
      buildVersion: "1",
      configurationVersion: "builtin.v1"
    });
    try {
      const valid = event(new Date(Date.now() - 60_000).toISOString());
      const mixed = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [valid, event(overlong)] }
      });
      expect(mixed.statusCode).toBe(400);
      expect(mixed.json()).toEqual({ error: "invalid_improvement_event_batch" });
      expect(await counts()).toEqual({ events: 0, aggregates: 0, candidates: 0, releases: 0 });

      for (const [url, payload, error] of [
        [
          "/v1/improvement/admin/candidates",
          {
            schemaVersion: improvementSchemaVersion,
            candidateId: randomUUID(),
            evaluationReceiptId: randomUUID(),
            observedProblemCode: "low_completion",
            hypothesisCode: "simplify_layout",
            changeKind: "runtime_configuration",
            targetMetric: "completion_rate",
            riskClass: "nonclinical_runtime",
            baselineConfigVersion: "builtin.v1",
            candidateConfigVersion: "candidate.v1",
            rollbackConfigVersion: "builtin.v1",
            proposedConfig: {
              layoutDensity: "compact",
              defaultTab: "cases",
              defaultSort: "updated_desc",
              optionalShortcuts: ["new_case"],
              workflowPresentation: "guided"
            },
            baselineMetricBasisPoints: 8000,
            candidateMetricBasisPoints: 8500,
            sampleCount: 100,
            hardGateStatus: "passed",
            dataQualityStatus: "clear",
            correctionRegressionStatus: "clear",
            reworkRegressionStatus: "clear",
            errorRegressionStatus: "clear",
            abandonmentRegressionStatus: "clear",
            expiresAt: overlong
          },
          "invalid_improvement_candidate"
        ],
        [
          "/v1/improvement/admin/releases",
          {
            schemaVersion: improvementSchemaVersion,
            releaseId: randomUUID(),
            candidateId: randomUUID(),
            stage: "synthetic",
            expectedCandidateRevision: 1,
            expiresAt: "2026-09-20T00:00:00+16:00"
          },
          "invalid_improvement_release"
        ]
      ] as const) {
        const response = await app.inject({ method: "POST", url, headers, payload });
        expect(response.statusCode, url).toBe(400);
        expect(response.json(), url).toEqual({ error });
      }
      expect(await counts()).toEqual({ events: 0, aggregates: 0, candidates: 0, releases: 0 });

      // The same valid event alone is stored, so the 400 above came from the bound, not the fixture.
      const alone = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [valid] }
      });
      expect(alone.statusCode).toBe(202);
      expect(await counts()).toMatchObject({ events: 1, candidates: 0, releases: 0 });
    } finally {
      await app.close();
    }
  }, 60_000);
});

describe.runIf(live)("proof terminated while its real PostgreSQL cluster is starting (live PostgreSQL)", () => {
  it("SIGTERM after a real postmaster is up but before the proof's readiness verification stops it and removes its directory", async () => {
    // initdb and pg_ctl are the real binaries. The server-mode "postgres" wrapper runs the real
    // postmaster as its own child instead of exec'ing it, so postmaster.pid never names the proof's
    // direct child and the proof stays in startProofCluster's readiness wait with a real, ready
    // postmaster and its data directory on disk.
    const realBin = realpathSync(pgBin);
    const bin = mkdtempSync(join(tmpdir(), "ccm-proof-live-bin-"));
    const scratch = realpathSync(mkdtempSync(join(tmpdir(), "ccm-proof-live-signal-")));
    writeFileSync(join(bin, "initdb"), `#!/bin/sh\nexec "${realBin}/initdb" "$@"\n`, { mode: 0o755 });
    writeFileSync(join(bin, "pg_ctl"), `#!/bin/sh\nexec "${realBin}/pg_ctl" "$@"\n`, { mode: 0o755 });
    writeFileSync(
      join(bin, "postgres"),
      `#!/bin/sh\nif [ "$1" = "--single" ]; then exec "${realBin}/postgres" "$@"; fi\n"${realBin}/postgres" "$@" &\nwait\n`,
      { mode: 0o755 }
    );
    const proof = spawn(process.execPath, ["scripts/improvement-analysis-local-proof.mjs"], {
      cwd: backendRoot,
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? tmpdir(), TMPDIR: scratch, IMPROVEMENT_PROOF_PG_BIN: bin },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = "";
    proof.stdout!.on("data", (chunk) => (output += String(chunk)));
    proof.stderr!.on("data", (chunk) => (output += String(chunk)));
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolveExit) =>
      proof.once("exit", (code, signal) => resolveExit({ code, signal }))
    );
    let postmasterPid = 0;
    let root = "";
    try {
      const deadline = Date.now() + 60_000;
      while (postmasterPid === 0) {
        for (const entry of readdirSync(scratch)) {
          try {
            const lines = readFileSync(join(scratch, entry, "data", "postmaster.pid"), "utf8").split("\n");
            if ((lines[7] ?? "").trim() === "ready") {
              postmasterPid = Number(lines[0]);
              root = join(scratch, entry);
            }
          } catch {
            // not written yet
          }
        }
        if (postmasterPid === 0) {
          if (proof.exitCode !== null || Date.now() > deadline) throw new Error(`no ready postmaster: ${output.slice(-600)}`);
          await new Promise((resolveSleep) => setTimeout(resolveSleep, 25));
        }
      }
      expect(processAlive(postmasterPid)).toBe(true);
      expect(output).not.toContain("00 started");

      proof.kill("SIGTERM");
      expect(await exited).toEqual({ code: 143, signal: null });
      const goneBy = Date.now() + 15_000;
      while (processAlive(postmasterPid) && Date.now() < goneBy) await new Promise((resolveSleep) => setTimeout(resolveSleep, 25));
      expect(processAlive(postmasterPid)).toBe(false);
      expect(existsSync(root)).toBe(false);
      expect(readdirSync(scratch)).toEqual([]);
    } finally {
      if (proof.exitCode === null) proof.kill("SIGKILL");
      if (postmasterPid > 0 && processAlive(postmasterPid)) process.kill(postmasterPid, "SIGKILL");
      rmSync(bin, { recursive: true, force: true });
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 120_000);
});
