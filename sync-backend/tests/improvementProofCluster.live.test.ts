// LIVE tests on the proof's own disposable PostgreSQL cluster. SYNTHETIC DATA ONLY.
// They run only when IMPROVEMENT_PROOF_PG_BIN names a directory holding initdb, pg_ctl, and
// postgres (locally: the embedded-postgres native bin); otherwise every test is skipped. Each run
// starts a fresh cluster in a private mkdtemp directory (no TCP, socket in that directory only) and
// removes it afterwards. Nothing here connects to any other database.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdtempSync, chmodSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  builtinImprovementConfig,
  improvementEventBatchSchemaVersion,
  improvementEventSchemaVersion,
  improvementSchemaVersion,
  maxClientTimestampLength,
  type ImprovementCandidateInput,
  type ImprovementEventInput,
  type ImprovementReleaseInput,
  type ImprovementSafetySignal
} from "../src/platform/improvementContracts";
import { planImprovementAnalysis } from "../src/platform/improvementAnalysisRun";
import type { ImprovementAccountScope } from "../src/platform/improvementStore";
import { improvementEventFingerprint, PostgresImprovementStore } from "../src/platform/postgresImprovementStore";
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

  const liveEventBase = {
    schemaVersion: improvementEventSchemaVersion,
    appSurface: "web",
    workflow: "case_management",
    stage: "capture",
    eventType: "workflow_started",
    appVersion: "0.1.0",
    buildVersion: "1",
    configurationVersion: "builtin.v1"
  } as const;
  const liveDayMs = 86_400_000;
  const accountEventState = async (accountId: string) =>
    (
      await pool.query(
        `SELECT
           (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1)::int AS raw_events,
           (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND expires_at > CURRENT_TIMESTAMP)::int AS raw_retained,
           (SELECT COUNT(*) FROM improvement_event_replay_keys WHERE account_id = $1)::int AS replay_keys,
           (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1)::int AS aggregates,
           (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1 AND expires_on <= CURRENT_DATE)::int AS expired_aggregates`,
        [accountId]
      )
    ).rows[0];

  it("age-rejects 400-day-old and year-0001 events per item (no row, key, or aggregate) and keeps the fresh one; PostgreSQL itself rejects year 0000", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-aggregate", membershipRole: "operator", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const fresh = { ...liveEventBase, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: new Date(Date.now() - 60_000).toISOString() };
    const result = await store.appendEvents(scope, "d".repeat(64), [
      { ...liveEventBase, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: new Date(Date.now() - 400 * liveDayMs).toISOString() },
      { ...liveEventBase, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: "0001-01-01T00:00:00Z" },
      fresh
    ] as ImprovementEventInput[]);
    // 202-shaped receipt: the two too-old events are acknowledged (duplicates) so the batch sums.
    expect(result).toMatchObject({ accepted: 1, duplicates: 2 });
    expect(await accountEventState(accountId)).toEqual({ raw_events: 1, raw_retained: 1, replay_keys: 1, aggregates: 1, expired_aggregates: 0 });
    const stored = await pool.query("SELECT event_id FROM improvement_events WHERE account_id = $1", [accountId]);
    expect(stored.rows.map((row) => row.event_id)).toEqual([fresh.eventId]);
    // Year 0001 is still representable (the schema bound); only the capture-age cap rejects it.
    expect((await pool.query("SELECT '0001-01-01T00:00:00Z'::timestamptz IS NOT NULL AS ok")).rows[0].ok).toBe(true);
    await expect(pool.query("SELECT '0000-01-01T00:00:00Z'::timestamptz")).rejects.toThrow(/out of range/u);
    await expect(pool.query("SELECT '2026-01-01T00:00:00+16:00'::timestamptz")).rejects.toThrow(/out of range/u);
    expect((await pool.query("SELECT '2026-01-01T00:00:00+15:59'::timestamptz IS NOT NULL AS ok")).rows[0].ok).toBe(true);
  }, 60_000);

  it("applies the 180-day capture-age cap on real PostgreSQL: ~95 days and exactly 180 days stored, 180 days + 1 s rejected, replay still rejected", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-capture-age", membershipRole: "operator", synthetic: true };
    // Pin the capture-age clock so the exact boundary is deterministic; receipt time stays PostgreSQL's.
    const pinnedNow = Date.now();
    const store = new PostgresImprovementStore(pool as never, () => pinnedNow);
    const at = (ageMs: number) => ({ ...liveEventBase, eventId: randomUUID(), workflowRunId: randomUUID(), occurredAt: new Date(pinnedNow - ageMs).toISOString() });
    const ninetyFive = at(95 * liveDayMs);
    const boundary = at(180 * liveDayMs);
    const pastBoundary = at(180 * liveDayMs + 1_000);
    const fresh = at(60_000);
    const batch = [ninetyFive, pastBoundary, boundary, fresh] as ImprovementEventInput[];
    const result = await store.appendEvents(scope, "e".repeat(64), batch);
    expect(result).toMatchObject({ accepted: 3, duplicates: 1 });
    expect(result.accepted + result.duplicates).toBe(batch.length);
    const stored = await pool.query(
      "SELECT event_id, expires_at > received_at + INTERVAL '89 days' AS receipt_anchored FROM improvement_events WHERE account_id = $1",
      [accountId]
    );
    expect(new Set(stored.rows.map((row) => row.event_id))).toEqual(new Set([ninetyFive.eventId, boundary.eventId, fresh.eventId]));
    // Receipt-anchored expiry (migration 041) is unchanged for the ~95-day-old event.
    expect(stored.rows.every((row) => row.receipt_anchored === true)).toBe(true);
    const keys = await pool.query("SELECT event_id FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2", [accountId, pastBoundary.eventId]);
    expect(keys.rows).toEqual([]);

    // A replay of the age-rejected event is age-rejected again; a later valid event in the same batch stores.
    const later = at(1_000);
    expect(await store.appendEvents(scope, "e".repeat(64), [pastBoundary, later] as ImprovementEventInput[])).toMatchObject({ accepted: 1, duplicates: 1 });
    expect(await accountEventState(accountId)).toMatchObject({ raw_events: 4, replay_keys: 4 });
    const rejectedRow = await pool.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1 AND event_id = $2", [accountId, pastBoundary.eventId]);
    expect(rejectedRow.rows[0].rows).toBe(0);
  }, 60_000);

  it("keeps and analyzes a ~120-day-old delivered backlog on real PostgreSQL (counted as baseline evidence)", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-kept-analyzed", membershipRole: "owner", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const oldOccurredAt = new Date(Date.now() - 120 * liveDayMs).toISOString();
    const events: ImprovementEventInput[] = [];
    const add = (eventType: ImprovementEventInput["eventType"], run: number, stage: ImprovementEventInput["stage"]) =>
      events.push({
        ...liveEventBase,
        eventId: randomUUID(),
        workflowRunId: `${String(run).padStart(8, "0")}-0000-4000-8000-${accountId.slice(-12)}`,
        occurredAt: oldOccurredAt,
        stage,
        eventType
      } as ImprovementEventInput);
    for (let run = 0; run < 130; run += 1) add("workflow_started", run, "capture");
    for (let run = 0; run < 110; run += 1) add("workflow_completed", run, "human_check");
    for (let run = 0; run < 20; run += 1) add("sync_succeeded", run, "transport");
    for (let index = 0; index < events.length; index += 100) {
      const slice = events.slice(index, index + 100);
      expect(await store.appendEvents(scope, "f".repeat(64), slice)).toMatchObject({ accepted: slice.length, duplicates: 0 });
    }
    // Kept: receipt-anchored expiry, so the server's own retention statement deletes none of them.
    await store.runMaintenance();
    expect(await accountEventState(accountId)).toMatchObject({ raw_events: 260, raw_retained: 260 });

    // Analyzed: the real snapshot SQL counts every old run as builtin.v1 baseline evidence. (A
    // mutation that adds an occurred_at 90-day bound to the snapshot SQL makes these counts 0.)
    const snapshot = await store.withExclusiveAnalysisRun(scope, (session) => session.getOpportunitySnapshot());
    const baseline = snapshot.rows.find((row) => row.configurationVersion === "builtin.v1");
    expect(baseline).toMatchObject({
      startedWorkflows: 130,
      completedWorkflows: 110,
      successfulOperations: 20,
      inconsistentWorkflows: 0,
      excludedUnverifiedWorkflows: 0,
      servedReleaseStartedAt: null
    });
    expect(Date.parse(baseline!.lastEventAt!)).toBe(Date.parse(oldOccurredAt));
    // The plan sees the opportunity from the old runs (then holds it: the newest evidence is old).
    const plan = planImprovementAnalysis(scope, snapshot, new Date());
    expect(plan).toMatchObject({
      kind: "hold",
      result: { status: "stale_evidence_hold", opportunity: { status: "opportunity", selectedProblem: "low_completion" } }
    });
  }, 60_000);

  // Migration 042 cutover (upgrade path): a separate scratch database in this same disposable cluster
  // is migrated through 041 only (the schema a pre-042 server runs on), seeded the way the deployed
  // bd83734 store writes (raw row + occurred-day aggregate in one transaction, expires_at =
  // occurred_at + 90 days), then the full migration set (including 042) is applied.
  const migrationsRoot = resolve(backendRoot, "src", "db", "migrations");
  // The full set grows past 042 (043 adds an audit action), so after migrateAll() the ledger is at the
  // newest migration on disk, not a hardcoded 042 (migrateAll() applies 042 and everything after it).
  const latestMigrationVersion = Math.max(
    ...readdirSync(migrationsRoot).filter((entry) => /^\d{3}_.+\.sql$/u.test(entry)).map((entry) => Number(entry.slice(0, 3)))
  );
  async function scratchDatabaseThrough041(name: string) {
    await pool.query(`CREATE DATABASE ${name}`);
    const url = cluster.databaseUrl.replace(`/${encodeURIComponent(cluster.database)}?`, `/${name}?`);
    expect(url).not.toBe(cluster.databaseUrl);
    const through041 = mkdtempSync(join(tmpdir(), "ccm-improvement-042-upgrade-"));
    try {
      for (const file of readdirSync(migrationsRoot).filter((entry) => /^\d{3}_.+\.sql$/u.test(entry) && Number(entry.slice(0, 3)) <= 41)) {
        copyFileSync(join(migrationsRoot, file), join(through041, file));
      }
      await runMigrations(url, { migrationsDir: through041, createPool: (target) => new Pool({ connectionString: target, max: 1 }) as never });
    } finally {
      rmSync(through041, { recursive: true, force: true });
    }
    const db = new Pool({ connectionString: url, max: 2 });
    const migrateAll = () => runMigrations(url, { createPool: (target) => new Pool({ connectionString: target, max: 1 }) as never });
    const state = async () =>
      (
        await db.query(
          `SELECT to_regclass('public.improvement_event_replay_keys') IS NOT NULL AS key_table,
                  (SELECT MAX(version) FROM public.ccm_schema_migrations)::int AS ledger_version,
                  (SELECT COUNT(*) FROM improvement_events)::int AS raw_rows,
                  (SELECT COALESCE(SUM(event_count), 0) FROM improvement_daily_aggregates)::int AS aggregate_count`
        )
      ).rows[0];
    return { db, migrateAll, state, drop: async () => { await db.end(); await pool.query(`DROP DATABASE ${name}`); } };
  }
  function bd83734Event(occurredAt: string, eventType = "workflow_started"): ImprovementEventInput {
    return {
      schemaVersion: improvementEventSchemaVersion,
      eventId: randomUUID(),
      workflowRunId: randomUUID(),
      occurredAt,
      appSurface: "web",
      workflow: "case_management",
      stage: "capture",
      eventType,
      appVersion: "0.1.0",
      buildVersion: "1",
      configurationVersion: "builtin.v1"
    } as ImprovementEventInput;
  }
  /** The deployed bd83734 ingest for one event: raw row (occurred + 90 days) and its aggregate. */
  async function bd83734Ingest(db: Pool, accountId: string, event: ImprovementEventInput) {
    await db.query(
      `INSERT INTO improvement_events (
         account_id, account_kind, synthetic, event_id, workflow_run_id, schema_version, occurred_at, expires_at,
         contributor_hash, role_class, app_surface, workflow, stage, event_type, app_version, build_version,
         configuration_version, event_fingerprint
       ) VALUES ($1, 'demo', TRUE, $2, $3, $4, $5, $5::timestamptz + INTERVAL '90 days', $6, 'operator',
                 $7, $8, $9, $10, $11, $12, $13, $14)`,
      [accountId, event.eventId, event.workflowRunId, event.schemaVersion, event.occurredAt, "c".repeat(64),
       event.appSurface, event.workflow, event.stage, event.eventType, event.appVersion, event.buildVersion,
       event.configurationVersion, improvementEventFingerprint(event)]
    );
    await db.query(
      `INSERT INTO improvement_daily_aggregates (
         account_id, account_kind, synthetic, aggregate_day, app_surface, workflow, stage,
         event_type, role_class, outcome_code, error_code, event_count, last_event_at
       ) VALUES ($1, 'demo', TRUE, $2::timestamptz::date, $3, $4, $5, $6, 'operator', 'not_measured', 'none', 1, $2)
       ON CONFLICT (account_id, aggregate_day, app_surface, workflow, stage, event_type, role_class, outcome_code, error_code)
       DO UPDATE SET event_count = improvement_daily_aggregates.event_count + EXCLUDED.event_count`,
      [accountId, event.occurredAt, event.appSurface, event.workflow, event.stage, event.eventType]
    );
  }
  async function scratchAccount(db: Pool) {
    const accountId = randomUUID();
    await db.query(
      `INSERT INTO caseproof_accounts (id, kind, display_name, environment, synthetic, status, created_at, updated_at)
       VALUES ($1, 'demo', $2, 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [accountId, proofAccountDisplayNames[0]]
    );
    return accountId;
  }

  it("042 on a first switch-on (both improvement tables empty) applies and backfills nothing", async () => {
    const scratch = await scratchDatabaseThrough041("ccm_proof_042_empty");
    try {
      expect(await scratch.state()).toEqual({ key_table: false, ledger_version: 41, raw_rows: 0, aggregate_count: 0 });
      await scratch.migrateAll();
      expect(await scratch.state()).toEqual({ key_table: true, ledger_version: latestMigrationVersion, raw_rows: 0, aggregate_count: 0 });
      expect((await scratch.db.query("SELECT COUNT(*)::int AS keys FROM improvement_event_replay_keys")).rows[0].keys).toBe(0);
    } finally {
      await scratch.drop();
    }
  }, 120_000);

  it("042 refuses a retained aggregate whose raw row was already pruned (rolled back, nothing left), then applies once those rows are retired", async () => {
    const scratch = await scratchDatabaseThrough041("ccm_proof_042_upgrade");
    try {
      const accountId = await scratchAccount(scratch.db);
      const day = 86_400_000;
      // Day A (30 days ago): two events counted into ONE aggregate row; one raw row retained, the
      // other pruned already (as if its receipt were older). Day B (100 days ago): its only raw row
      // was pruned by the pre-042 90-day retention while its 13-month aggregate survives.
      // Day C (14 months ago): an EXPIRED aggregate with no raw rows: never written again, ignored.
      const dayA = new Date(Date.now() - 30 * day).toISOString();
      const retained = bd83734Event(dayA);
      const prunedSameDay = bd83734Event(dayA);
      const prunedDayB = bd83734Event(new Date(Date.now() - 100 * day).toISOString(), "workflow_completed");
      for (const event of [retained, prunedSameDay, prunedDayB]) await bd83734Ingest(scratch.db, accountId, event);
      await scratch.db.query(
        `INSERT INTO improvement_daily_aggregates (
           account_id, account_kind, synthetic, aggregate_day, app_surface, workflow, stage,
           event_type, role_class, outcome_code, error_code, event_count, last_event_at
         ) VALUES ($1, 'demo', TRUE, (CURRENT_DATE - INTERVAL '14 months')::date, 'web', 'case_management', 'capture',
                   'workflow_abandoned', 'operator', 'not_measured', 'none', 5, CURRENT_TIMESTAMP - INTERVAL '14 months')`,
        [accountId]
      );
      await scratch.db.query("DELETE FROM improvement_events WHERE account_id = $1 AND event_id = ANY($2::uuid[])", [
        accountId,
        [prunedSameDay.eventId, prunedDayB.eventId]
      ]);
      const before = await scratch.state();
      expect(before).toEqual({ key_table: false, ledger_version: 41, raw_rows: 1, aggregate_count: 8 });

      // Refused: two retained aggregate rows (day A short by one, day B with no raw rows) are
      // uncovered. The message is a row count only: no account, event, or day.
      const failure = await scratch.migrateAll().then(
        () => null,
        (error: unknown) => error as Error & { cause?: Error & { code?: string; hint?: string } }
      );
      expect(failure?.message).toBe("Migration 042_improvement_event_replay_keys.sql failed.");
      const refusal = failure?.cause;
      expect(refusal?.hint).toBe('See docs/bounded-continuous-improvement.md, "Migration 042 cutover".');
      expect(refusal?.message).toMatch(
        /^migration 042 refused: 2 retained improvement daily aggregate row\(s\) count events whose raw rows were already pruned, so their replay keys cannot be recovered$/u
      );
      expect(refusal?.code).toBe("23514");
      for (const identifier of [accountId, retained.eventId, prunedSameDay.eventId, prunedDayB.eventId, dayA.slice(0, 10)]) {
        expect(refusal?.message).not.toContain(identifier);
      }
      // The whole migration rolled back: no key table, ledger still at 041, rows untouched.
      expect(await scratch.state()).toEqual(before);

      // Control (why it refuses): had 042 applied, a late retry of the pruned day-B event would find
      // neither a raw row nor a key and be counted a second time. Retiring the uncovered aggregate
      // rows (an operator decision; synthetic scratch DB only) makes coverage exact; the expired day-C
      // row does not block. 042 then applies and backfills the one recoverable key.
      await scratch.db.query(
        "DELETE FROM improvement_daily_aggregates WHERE account_id = $1 AND expires_on > CURRENT_DATE AND event_type = 'workflow_completed'",
        [accountId]
      );
      await scratch.db.query(
        "UPDATE improvement_daily_aggregates SET event_count = 1 WHERE account_id = $1 AND aggregate_day = $2::timestamptz::date",
        [accountId, dayA]
      );
      await scratch.migrateAll();
      expect(await scratch.state()).toEqual({ key_table: true, ledger_version: latestMigrationVersion, raw_rows: 1, aggregate_count: 6 });
      const keys = await scratch.db.query(
        `SELECT key.event_id::text, key.raw_expires_at = event.expires_at AS raw_matches,
                key.aggregate_expires_on = (event.occurred_at::date + INTERVAL '13 months')::date AS aggregate_matches
         FROM improvement_event_replay_keys key
         JOIN improvement_events event USING (account_id, event_id)`
      );
      expect(keys.rows).toEqual([{ event_id: retained.eventId, raw_matches: true, aggregate_matches: true }]);

      // After cutover the backfilled key makes a retry of the retained event a duplicate.
      const store = new PostgresImprovementStore(scratch.db as never);
      const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-042", membershipRole: "operator", synthetic: true };
      // (The ingest-path prune also removes the expired day-C aggregate, leaving only day A.)
      expect(await store.appendEvents(scope, "c".repeat(64), [retained])).toEqual({ accepted: 0, duplicates: 1, expiredPruned: 0 });
      expect(await scratch.state()).toEqual({ key_table: true, ledger_version: latestMigrationVersion, raw_rows: 1, aggregate_count: 1 });
      const dayACount = await scratch.db.query(
        "SELECT event_count::int FROM improvement_daily_aggregates WHERE account_id = $1 AND aggregate_day = $2::timestamptz::date",
        [accountId, dayA]
      );
      expect(dayACount.rows).toEqual([{ event_count: 1 }]);
    } finally {
      await scratch.drop();
    }
  }, 120_000);

  it("rolling upgrade near expiry: a legacy writer's post-042 row pruned by the legacy DELETE double counts its retry; pruned by 042-aware retention it is a duplicate", async () => {
    const scratch = await scratchDatabaseThrough041("ccm_proof_042_rolling");
    try {
      // INTERVAL '90 days' is calendar days in the session time zone: across a DST change it is an
      // hour off from bd83734's 90 * 86_400_000 ms window. UTC (as on a hosted Postgres) keeps the
      // near-expiry event both inside the legacy window and a few seconds from its legacy expiry.
      await pool.query("ALTER DATABASE ccm_proof_042_rolling SET timezone TO 'UTC'");
      const accountId = await scratchAccount(scratch.db);
      const store = new PostgresImprovementStore(scratch.db as never);
      const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-042-rolling", membershipRole: "operator", synthetic: true };
      // Just inside bd83734's 90-day ingest window (it rejects occurredAt <= now - 90 days), so the
      // legacy expires_at (occurred_at + 90 days) passes a few seconds later.
      const nearExpiry = (eventType: string) => bd83734Event(new Date(Date.now() - 90 * 86_400_000 + 3_000).toISOString(), eventType);
      const state = async (event: ImprovementEventInput) =>
        (
          await scratch.db.query(
            `SELECT
               (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND event_id = $2)::int AS raw_rows,
               (SELECT COUNT(*) FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2)::int AS replay_keys,
               (SELECT COALESCE(SUM(event_count), 0) FROM improvement_daily_aggregates
                  WHERE account_id = $1 AND aggregate_day = $3::timestamptz::date AND event_type = $4)::int AS day_count`,
            [accountId, event.eventId, event.occurredAt, event.eventType]
          )
        ).rows[0];
      const waitUntilRawExpired = async (events: ImprovementEventInput[]) => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
          const pending = await scratch.db.query(
            "SELECT COUNT(*)::int AS pending FROM improvement_events WHERE account_id = $1 AND event_id = ANY($2::uuid[]) AND expires_at > CURRENT_TIMESTAMP",
            [accountId, events.map((event) => event.eventId)]
          );
          if (pending.rows[0].pending === 0) return;
          await new Promise((resolveWait) => setTimeout(resolveWait, 100));
        }
        throw new Error("synthetic near-expiry rows never expired");
      };

      // Prior collection: a legacy writer accepted P before the cutover. 042's cutover check passes
      // (P's raw row covers its aggregate) and the backfill gives P a key.
      const beforeCutover = nearExpiry("workflow_started");
      await bd83734Ingest(scratch.db, accountId, beforeCutover);
      await scratch.migrateAll();
      expect((await scratch.state()).ledger_version).toBe(latestMigrationVersion);
      expect(await state(beforeCutover)).toEqual({ raw_rows: 1, replay_keys: 1, day_count: 1 });

      // Rolling upgrade (legacy NOT drained): an old instance still serving after the backfill
      // snapshot accepts L, just inside its window. L has no key.
      const afterSnapshot = nearExpiry("workflow_completed");
      await bd83734Ingest(scratch.db, accountId, afterSnapshot);
      // Drained comparison: D is the same kind of keyless post-snapshot row, but it is pruned by
      // the 042-aware retention below, never by a legacy DELETE.
      const drained = nearExpiry("workflow_abandoned");
      await bd83734Ingest(scratch.db, accountId, drained);
      expect(await state(afterSnapshot)).toEqual({ raw_rows: 1, replay_keys: 0, day_count: 1 });
      expect(await state(drained)).toEqual({ raw_rows: 1, replay_keys: 0, day_count: 1 });

      await waitUntilRawExpired([beforeCutover, afterSnapshot]);
      // The old instance's next maintenance pass prunes P and L with bd83734's raw-event retention
      // statement (DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP), which saves
      // no replay key; restricted here to P and L so D stays for the drained comparison. L leaves
      // neither a raw row nor a key, while its 13-month aggregate is retained.
      await scratch.db.query(
        "DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP AND account_id = $1 AND event_id = ANY($2::uuid[])",
        [accountId, [beforeCutover.eventId, afterSnapshot.eventId]]
      );
      expect(await state(beforeCutover)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });
      expect(await state(afterSnapshot)).toEqual({ raw_rows: 0, replay_keys: 0, day_count: 1 });

      // The retry of the backfilled P through the new server is a duplicate (its key predates the
      // legacy prune). The retry of L is accepted again and the retained aggregate counts it twice:
      // the race the "Rolling deploys" drain-first rule exists for. (expiredPruned is not pinned:
      // the new ingest's own account-scoped retention may already prune D here, with carry-over.)
      expect(await store.appendEvents(scope, "c".repeat(64), [beforeCutover])).toMatchObject({ accepted: 0, duplicates: 1 });
      expect(await state(beforeCutover)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });
      expect(await store.appendEvents(scope, "c".repeat(64), [afterSnapshot])).toMatchObject({ accepted: 1, duplicates: 0 });
      expect(await state(afterSnapshot)).toEqual({ raw_rows: 1, replay_keys: 1, day_count: 2 });

      // Legacy drained: only 042-aware retention (scheduled maintenance, or the ingest-path prune
      // above) prunes D, carrying its key over, so the late retry is a duplicate and the aggregate
      // is unchanged.
      await waitUntilRawExpired([drained]);
      await store.runMaintenance();
      expect(await state(drained)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });
      expect(await store.appendEvents(scope, "c".repeat(64), [drained])).toEqual({ accepted: 0, duplicates: 1, expiredPruned: 0 });
      expect(await state(drained)).toEqual({ raw_rows: 0, replay_keys: 1, day_count: 1 });
    } finally {
      await scratch.drop();
    }
  }, 120_000);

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

  /**
   * A synthetic runtime-releasable candidate created through the store's createCandidate, on its own
   * frozen synthetic dataset and passing evaluation receipt (inserted directly: no code path produces
   * one today).
   */
  async function createReleasableCandidate(
    store: PostgresImprovementStore,
    scope: ImprovementAccountScope,
    candidateConfigVersion: string,
    expiresAt: string
  ): Promise<ImprovementCandidateInput> {
    const datasetId = randomUUID();
    const receiptId = randomUUID();
    await pool.query(
      `INSERT INTO improvement_evaluation_datasets (account_id, account_kind, synthetic, dataset_id, dataset_version, data_posture, fixture_count, status)
       VALUES ($1, 'demo', TRUE, $2, $3, 'synthetic', 1, 'frozen')`,
      [scope.accountId, datasetId, `synthetic-proof-${datasetId.slice(0, 8)}`]
    );
    await pool.query(
      `INSERT INTO improvement_evaluation_receipts (
         account_id, account_kind, synthetic, receipt_id, dataset_id, baseline_version, candidate_version, target_metric,
         baseline_metric_basis_points, candidate_metric_basis_points, sample_count, hard_gate_status, data_quality_status,
         correction_regression_status, rework_regression_status, error_regression_status, abandonment_regression_status
       ) VALUES ($1, 'demo', TRUE, $2, $3, 'builtin.v1', $4, 'completion_rate', 8000, 8500, 120,
                 'passed', 'clear', 'clear', 'clear', 'clear', 'clear')`,
      [scope.accountId, receiptId, datasetId, candidateConfigVersion]
    );
    const candidate: ImprovementCandidateInput = {
      schemaVersion: improvementSchemaVersion,
      candidateId: randomUUID(),
      evaluationReceiptId: receiptId,
      observedProblemCode: "low_completion",
      hypothesisCode: "simplify_layout",
      changeKind: "runtime_configuration",
      targetMetric: "completion_rate",
      riskClass: "nonclinical_runtime",
      baselineConfigVersion: "builtin.v1",
      candidateConfigVersion,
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
      sampleCount: 120,
      hardGateStatus: "passed",
      dataQualityStatus: "clear",
      correctionRegressionStatus: "clear",
      reworkRegressionStatus: "clear",
      errorRegressionStatus: "clear",
      abandonmentRegressionStatus: "clear",
      expiresAt
    };
    expect(await store.createCandidate(scope, candidate)).toEqual({ status: "created", revision: 1 });
    return candidate;
  }

  function liveRelease(
    candidateId: string,
    stage: ImprovementReleaseInput["stage"],
    releaseId: string,
    expiresAt: string
  ): ImprovementReleaseInput {
    return { schemaVersion: improvementSchemaVersion, releaseId, candidateId, stage, expectedCandidateRevision: 1, expiresAt };
  }

  /** A contributor hash in canary bucket 0, so a percent_10 release includes it. */
  const bucketZeroContributor = "0".repeat(64);

  it("saves a safety signal together with the automatic rollback of the served release, then serves builtin.v1", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-safety-signal", membershipRole: "owner", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const configVersion = "synthetic-proof-signal.v1";
    const candidate = await createReleasableCandidate(store, scope, configVersion, new Date(Date.now() + 60 * liveDayMs).toISOString());
    const releaseExpiresAt = new Date(Date.now() + 30 * liveDayMs).toISOString();
    const syntheticReleaseId = randomUUID();
    const canaryReleaseId = randomUUID();
    expect(await store.createRelease(scope, liveRelease(candidate.candidateId, "synthetic", syntheticReleaseId, releaseExpiresAt))).toEqual({
      status: "created",
      revision: 1
    });
    // Synthetic rows in this disposable cluster only: the synthetic stage started 15 days ago, so
    // the 14-day gate lets percent_10 (a served stage) follow through the store's own path.
    await pool.query(
      "UPDATE improvement_releases SET stage_started_at = stage_started_at - INTERVAL '15 days' WHERE account_id = $1 AND release_id = $2",
      [accountId, syntheticReleaseId]
    );
    expect(await store.createRelease(scope, liveRelease(candidate.candidateId, "percent_10", canaryReleaseId, releaseExpiresAt))).toEqual({
      status: "created",
      revision: 1
    });
    expect(await store.getConfig(scope, bucketZeroContributor)).toMatchObject({
      configVersion,
      source: "release",
      activeReleaseId: canaryReleaseId
    });

    // Control: the pre-fix statement (unqualified `revision` while improvement_candidates, which
    // also has a revision column, is joined via FROM) fails at parse time on real PostgreSQL.
    const control = await pool.connect();
    try {
      await control.query("BEGIN");
      await expect(
        control.query(
          `UPDATE improvement_releases release
           SET status = 'rolled_back', revision = revision + 1, updated_at = CURRENT_TIMESTAMP
           FROM improvement_candidates candidate
           WHERE release.account_id = $1 AND release.config_version = $2 AND release.status = 'active'
             AND candidate.account_id = release.account_id AND candidate.candidate_id = release.candidate_id
           RETURNING release.release_id, candidate.rollback_config_version`,
          [accountId, configVersion]
        )
      ).rejects.toMatchObject({ code: "42702" });
    } finally {
      await control.query("ROLLBACK");
      control.release();
    }

    const signal: ImprovementSafetySignal = {
      schemaVersion: "ccm.improvementSafetySignal.v1",
      signalId: randomUUID(),
      occurredAt: new Date(Date.now() - 1_000).toISOString(),
      configurationVersion: configVersion,
      signalType: "error_regression_detected",
      evaluatorVersion: "synthetic-proof-evaluator.v1"
    };
    expect(await store.recordSafetySignal(scope, signal)).toEqual({ status: "created", revision: 1 });

    // Both writes committed: the signal row and the automatic rollback.
    const signals = await pool.query(
      "SELECT signal_id::text, configuration_version, signal_type, created_at FROM improvement_safety_signals WHERE account_id = $1",
      [accountId]
    );
    expect(signals.rows).toEqual([
      { signal_id: signal.signalId, configuration_version: configVersion, signal_type: "error_regression_detected", created_at: expect.any(Date) }
    ]);
    const releases = await pool.query(
      `SELECT release_id::text, stage, status, revision, updated_at
       FROM improvement_releases WHERE account_id = $1 ORDER BY stage_started_at ASC`,
      [accountId]
    );
    expect(releases.rows).toEqual([
      { release_id: syntheticReleaseId, stage: "synthetic", status: "superseded", revision: 1, updated_at: expect.any(Date) },
      { release_id: canaryReleaseId, stage: "percent_10", status: "rolled_back", revision: 2, updated_at: expect.any(Date) }
    ]);
    // updated_at is statement time, later than the signal row's transaction-start created_at.
    expect((await pool.query("SELECT (r.updated_at > s.created_at) AS after_tx_start FROM improvement_releases r JOIN improvement_safety_signals s ON s.account_id = r.account_id WHERE r.account_id = $1 AND r.release_id = $2", [accountId, canaryReleaseId])).rows[0].after_tx_start).toBe(true);
    const rollbacks = await pool.query(
      `SELECT release_id::text, target_config_version, reason_code, automatic, trigger_event_id::text
       FROM improvement_rollbacks WHERE account_id = $1`,
      [accountId]
    );
    expect(rollbacks.rows).toEqual([
      {
        release_id: canaryReleaseId,
        target_config_version: "builtin.v1",
        reason_code: "error_regression",
        automatic: true,
        trigger_event_id: signal.signalId
      }
    ]);
    expect(await store.getConfig(scope, bucketZeroContributor)).toEqual(builtinImprovementConfig);
    expect(builtinImprovementConfig).toMatchObject({ configVersion: "builtin.v1", source: "builtin", activeReleaseId: null });

    // With no release active any more: a later signal on the version records cleanly with no
    // further rollback, and a replay of the first is idempotent.
    const later: ImprovementSafetySignal = { ...signal, signalId: randomUUID(), signalType: "rework_regression_detected" };
    expect(await store.recordSafetySignal(scope, later)).toEqual({ status: "created", revision: 1 });
    expect(await store.recordSafetySignal(scope, signal)).toEqual({ status: "idempotent_existing", revision: null });
    expect((await pool.query("SELECT COUNT(*)::int AS signals FROM improvement_safety_signals WHERE account_id = $1", [accountId])).rows[0].signals).toBe(2);
    expect((await pool.query("SELECT COUNT(*)::int AS rollbacks FROM improvement_rollbacks WHERE account_id = $1", [accountId])).rows[0].rollbacks).toBe(1);
  }, 60_000);

  it("records a safety signal when no release exists at all (no 42702 parse failure, no rollback)", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-signal-no-release", membershipRole: "owner", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const signal: ImprovementSafetySignal = {
      schemaVersion: "ccm.improvementSafetySignal.v1",
      signalId: randomUUID(),
      occurredAt: new Date(Date.now() - 1_000).toISOString(),
      configurationVersion: "synthetic-proof-unreleased.v1",
      signalType: "data_ambiguity_detected",
      evaluatorVersion: "synthetic-proof-evaluator.v1"
    };
    expect(await store.recordSafetySignal(scope, signal)).toEqual({ status: "created", revision: 1 });
    const state = (
      await pool.query(
        `SELECT
           (SELECT COUNT(*) FROM improvement_safety_signals WHERE account_id = $1 AND signal_id = $2)::int AS signals,
           (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1)::int AS releases,
           (SELECT COUNT(*) FROM improvement_rollbacks WHERE account_id = $1)::int AS rollbacks`,
        [accountId, signal.signalId]
      )
    ).rows[0];
    expect(state).toEqual({ signals: 1, releases: 0, rollbacks: 0 });
  }, 60_000);

  it("refuses a release that would outlive its candidate on real PostgreSQL, allowing expiresAt <= the candidate's", async () => {
    const accountId = randomUUID();
    await insertProofAccount(accountId);
    const scope: ImprovementAccountScope = { accountId, accountKind: "demo", userId: "synthetic-proof-release-expiry", membershipRole: "owner", synthetic: true };
    const store = new PostgresImprovementStore(pool as never);
    const candidateExpiresAt = new Date(Date.now() + 30 * liveDayMs);
    const at = (offsetMs: number) => new Date(candidateExpiresAt.getTime() + offsetMs).toISOString();
    const releaseRows = async (candidateId: string) =>
      (
        await pool.query(
          "SELECT release_id::text, stage, status, revision, expires_at FROM improvement_releases WHERE account_id = $1 AND candidate_id = $2",
          [accountId, candidateId]
        )
      ).rows;
    const candidateState = async (candidateId: string) =>
      (await pool.query("SELECT status, revision FROM improvement_candidates WHERE account_id = $1 AND candidate_id = $2", [accountId, candidateId]))
        .rows[0];

    const exact = await createReleasableCandidate(store, scope, "synthetic-proof-expiry-exact.v1", candidateExpiresAt.toISOString());
    for (const offsetMs of [1, liveDayMs]) {
      expect(await store.createRelease(scope, liveRelease(exact.candidateId, "synthetic", randomUUID(), at(offsetMs))), `+${offsetMs} ms`).toEqual({
        status: "blocked",
        revision: null
      });
    }
    // No release row inserted, and the candidate is left untouched.
    expect(await releaseRows(exact.candidateId)).toEqual([]);
    expect(await candidateState(exact.candidateId)).toEqual({ status: "evaluated", revision: 1 });

    const exactReleaseId = randomUUID();
    expect(await store.createRelease(scope, liveRelease(exact.candidateId, "synthetic", exactReleaseId, at(0)))).toEqual({
      status: "created",
      revision: 1
    });
    expect(await releaseRows(exact.candidateId)).toEqual([
      { release_id: exactReleaseId, stage: "synthetic", status: "active", revision: 1, expires_at: candidateExpiresAt }
    ]);
    expect(await candidateState(exact.candidateId)).toEqual({ status: "released", revision: 1 });

    const earlier = await createReleasableCandidate(store, scope, "synthetic-proof-expiry-earlier.v1", candidateExpiresAt.toISOString());
    const earlierReleaseId = randomUUID();
    expect(await store.createRelease(scope, liveRelease(earlier.candidateId, "synthetic", earlierReleaseId, at(-1)))).toEqual({
      status: "created",
      revision: 1
    });
    expect(await releaseRows(earlier.candidateId)).toEqual([
      { release_id: earlierReleaseId, stage: "synthetic", status: "active", revision: 1, expires_at: new Date(at(-1)) }
    ]);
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
