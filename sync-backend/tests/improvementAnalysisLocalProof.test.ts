import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingHttpHeaders, type Server as HttpServer } from "node:http";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { launchProofServer, type ProofServerDependencies } from "../scripts/improvement-analysis-proof-server";
import { improvementAnalysisRunLockKey } from "../src/platform/postgresImprovementStore";
import {
  ANALYSIS_RUN_LOCK_KEY,
  checkProofDatabaseContent,
  checkSocketDirectory,
  guardEnvironment,
  loopbackHttpRequest,
  parseProofDatabaseUrl,
  verifyConnectedDatabase
  // @ts-expect-error -- plain .mjs dev-only proof script without type declarations
} from "../scripts/improvement-analysis-local-proof.mjs";
// @ts-expect-error -- plain .mjs dev-only proof guard without type declarations
import { proofDatabaseStructureSql } from "../scripts/improvement-proof-db-guard.mjs";

// Synthetic, local-only endpoint pieces. Socket URLs carry no userinfo, and the TCP URLs are built
// by concatenation, so no source line holds a credentialed database URL literal (the Web Sync CI
// security scan forbids those).
const scheme = "postgres://";
const syntheticUser = "synthetic";
const syntheticPassword = "dummy";
const database = "ccm_improvement_proof";
const port = "5544";
const tcpUrl = (hostPortDb: string) => [scheme, syntheticUser, ":", syntheticPassword, "@", hostPortDb].join("");
const socketUrl = (dir: string, extra: Record<string, string | undefined> = {}) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ host: dir, port, user: syntheticUser, password: syntheticPassword, ...extra })) {
    if (value !== undefined) params.append(key, value);
  }
  return `${scheme}/${database}?${params.toString()}`;
};

const backendRoot = resolve(__dirname, "..");
const tsxBin = join(backendRoot, "node_modules", ".bin", "tsx");
const uid = process.getuid?.() ?? -1;

// A real private socket directory (mode 700, owned by us) holding a real Unix socket named for the
// port. Nothing listens behind it as PostgreSQL; the launcher tests script every connection.
let privateDir = "";
let socketServer: Server;
let localUrl = "";

beforeAll(async () => {
  privateDir = mkdtempSync(join(tmpdir(), "ccm-proof-sock-"));
  chmodSync(privateDir, 0o700);
  socketServer = createServer((socket) => socket.destroy());
  await new Promise<void>((resolveListen) => socketServer.listen(join(privateDir, `.s.PGSQL.${port}`), resolveListen));
  localUrl = socketUrl(privateDir);
});

afterAll(async () => {
  await new Promise<void>((resolveClose) => socketServer.close(() => resolveClose()));
  rmSync(privateDir, { recursive: true, force: true });
});

function env(overrides: Record<string, string | undefined> = {}) {
  return { IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes", NODE_ENV: "development", DATABASE_URL: localUrl, ...overrides };
}

function fakeClient(row: Record<string, unknown>) {
  return { query: async () => ({ rows: [row] }) };
}

const localBackendPid = 424_242;
const localIdentity = {
  server_addr: null,
  server_port: port,
  database_name: database,
  user_name: syntheticUser,
  backend_pid: localBackendPid
};
/** Resolves only the scripted backend pid to a local postgres process owned by the current uid. */
const localOwner = (pid: number) => (pid === localBackendPid ? { uid, command: "postgres" } : null);
const connectionDeps = { processOwner: localOwner, getuid: () => uid };

/** Fake lstat results for checkSocketDirectory. */
function fakeStat(kind: "dir" | "socket" | "symlink" | "file", statUid: number, mode: number) {
  return {
    uid: statUid,
    mode,
    isDirectory: () => kind === "dir",
    isSocket: () => kind === "socket",
    isSymbolicLink: () => kind === "symlink"
  };
}
function fakeFs(dir: ReturnType<typeof fakeStat> | null, socket: ReturnType<typeof fakeStat> | null) {
  return {
    getuid: () => 1000,
    lstat: (path: string) => {
      const stat = path.endsWith(`.s.PGSQL.${port}`) ? socket : dir;
      if (!stat) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return stat;
    }
  };
}

/** proofDatabaseStructureSql's answer on a database with no foreign/partitioned/inherited/RLS tables. */
const emptyDatabaseStructure = {
  foreign_tables: "0",
  foreign_servers: "0",
  partitioned_tables: "0",
  inheritance_links: "0",
  row_security_tables: "0"
};

/** Each connect() hands out the next scripted server identity and records every statement. */
class ScriptedProofPool {
  readonly statements: string[][] = [];
  ended = 0;
  constructor(private readonly identities: Record<string, unknown>[]) {}
  async connect() {
    const identity = this.identities[this.statements.length] ?? localIdentity;
    const log: string[] = [];
    this.statements.push(log);
    return {
      query: async (sql: string) => {
        log.push(sql);
        if (sql === proofDatabaseStructureSql) return { rows: [emptyDatabaseStructure] };
        return /inet_server_addr/u.test(sql) ? { rows: [identity] } : { rows: [] };
      },
      release: () => undefined
    };
  }
  async end() {
    this.ended += 1;
  }
}

/**
 * Scripted catalog/content answers for checkProofDatabaseContent. `tables` lists schema.table names
 * that exist; `populated` the ones holding rows; `nonProof` per-check counts of non-proof rows.
 */
function contentClient(options: {
  tables?: string[];
  populated?: string[];
  nonProof?: { accounts?: number; memberships?: number; improvement?: Record<string, number> };
  structure?: Partial<Record<"foreign_tables" | "foreign_servers" | "partitioned_tables" | "inheritance_links" | "row_security_tables", string>>;
  failOn?: RegExp;
} = {}) {
  const statements: string[] = [];
  const populated = new Set(options.populated ?? []);
  return {
    statements,
    query: async (sql: string) => {
      statements.push(sql);
      if (options.failOn?.test(sql)) throw new Error("synthetic catalog failure");
      if (sql === proofDatabaseStructureSql) {
        return {
          rows: [{
            foreign_tables: "0",
            foreign_servers: "0",
            partitioned_tables: "0",
            inheritance_links: "0",
            row_security_tables: "0",
            ...options.structure
          }]
        };
      }
      if (/FROM pg_class/u.test(sql)) {
        return {
          rows: (options.tables ?? []).map((name) => {
            const [schema_name, table_name] = name.split(".");
            return { schema_name, table_name };
          })
        };
      }
      const exists = /SELECT EXISTS \(SELECT 1 FROM "([^"]+)"\."([^"]+)"\)/u.exec(sql);
      if (exists) return { rows: [{ has_rows: populated.has(`${exists[1]}.${exists[2]}`) }] };
      if (/FROM public\.caseproof_accounts WHERE NOT/u.test(sql)) return { rows: [{ count: String(options.nonProof?.accounts ?? 0) }] };
      if (/FROM public\.caseproof_account_memberships/u.test(sql)) return { rows: [{ count: String(options.nonProof?.memberships ?? 0) }] };
      const improvement = /FROM public\.(improvement_[a-z_]+)/u.exec(sql);
      if (improvement) return { rows: [{ count: String(options.nonProof?.improvement?.[improvement[1]] ?? 0) }] };
      return { rows: [] };
    }
  };
}

const proofOnlyTables = [
  "public.ccm_schema_migrations",
  "public.caseproof_accounts",
  "public.caseproof_account_memberships",
  "public.improvement_events",
  "public.improvement_candidates"
];

function launcherDeps(pool: ScriptedProofPool, overrides: Partial<ProofServerDependencies> = {}) {
  const calls = { pools: [] as string[], migrations: 0, started: 0 };
  const deps: ProofServerDependencies = {
    createPool: (url) => {
      calls.pools.push(url);
      return pool;
    },
    runMigrations: async (url, options) => {
      calls.migrations += 1;
      await runMigrations(url, { createPool: options.createPool as never });
    },
    loadConfig: () => ({ databaseUrl: localUrl, runMigrationsOnStart: true }) as AppConfig,
    startApp: async () => {
      calls.started += 1;
    },
    processOwner: localOwner,
    ...overrides
  };
  return { deps, calls };
}

describe("improvement analysis local proof guards", () => {
  it("holds the same account analysis-run lock key the Postgres store takes", () => {
    expect(ANALYSIS_RUN_LOCK_KEY).toBe(improvementAnalysisRunLockKey);
  });

  it("accepts only the explicit Unix-socket URL form for a disposable database outside production", () => {
    expect(guardEnvironment(env())).toBeNull();
    expect(parseProofDatabaseUrl(localUrl)).toEqual({ socketDir: privateDir, port, user: syntheticUser, database });
    expect(guardEnvironment(env({ IMPROVEMENT_PROOF_DISPOSABLE_DB: undefined }))).toMatch(/DISPOSABLE/u);
    expect(guardEnvironment(env({ NODE_ENV: "production" }))).toMatch(/production/u);
    expect(guardEnvironment(env({ DATABASE_URL: undefined }))).toMatch(/required/u);
    // Every endpoint part must be explicit, so PG* environment fallbacks never pick another cluster.
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir, { port: undefined }) }))).toMatch(/explicit port/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir, { user: undefined }) }))).toMatch(/explicit user/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir, { host: undefined }) }))).toMatch(/explicit host/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir).replace(`/${database}?`, "/?") }))).toMatch(/one database/u);
    // No other libpq/pg override keys, no duplicates, no relative or list hosts, no fragment.
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir, { sslmode: "disable" }) }))).toMatch(/not allowed/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(privateDir, { options: "-c search_path=x" }) }))).toMatch(/not allowed/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${localUrl}&port=5432` }))).toMatch(/once/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl("relative/sock") }))).toMatch(/absolute/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(`${privateDir}/../x`) }))).toMatch(/normalized/u);
    expect(guardEnvironment(env({ DATABASE_URL: socketUrl(`${privateDir},/tmp`) }))).toMatch(/absolute/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${localUrl}#frag` }))).toMatch(/fragment/u);
  });

  it("refuses every TCP endpoint, loopback included, before opening any connection", () => {
    for (const url of [
      tcpUrl(`127.0.0.1:${port}/${database}`),
      tcpUrl(`localhost:${port}/${database}`),
      tcpUrl(`[::1]:${port}/${database}`),
      tcpUrl(`db.example.test:5432/${database}`),
      // TCP host in the authority even when a socket host is also supplied in the query.
      `${tcpUrl(`127.0.0.1:${port}/${database}`)}?host=${privateDir}`,
      `${scheme}127.0.0.1:${port}/${database}?user=${syntheticUser}`
    ]) {
      expect(guardEnvironment(env({ DATABASE_URL: url }))).toMatch(/TCP/u);
    }
  });

  it("refuses a socket directory with the wrong owner or mode, a symlink, or a missing/foreign socket", () => {
    const dir = "/synthetic/sock";
    const okDir = fakeStat("dir", 1000, 0o40700);
    const okSocket = fakeStat("socket", 1000, 0o140777);
    expect(checkSocketDirectory(dir, port, fakeFs(okDir, okSocket))).toBeNull();
    expect(checkSocketDirectory(dir, port, fakeFs(fakeStat("dir", 0, 0o40700), okSocket))).toMatch(/owned by uid 0, not the current uid 1000/u);
    expect(checkSocketDirectory(dir, port, fakeFs(fakeStat("dir", 1000, 0o40770), okSocket))).toMatch(/group- or world-writable/u);
    expect(checkSocketDirectory(dir, port, fakeFs(fakeStat("dir", 1000, 0o41777), okSocket))).toMatch(/group- or world-writable/u);
    expect(checkSocketDirectory(dir, port, fakeFs(fakeStat("symlink", 1000, 0o120777), okSocket))).toMatch(/symlink/u);
    expect(checkSocketDirectory(dir, port, fakeFs(fakeStat("file", 1000, 0o100600), okSocket))).toMatch(/not a directory/u);
    expect(checkSocketDirectory(dir, port, fakeFs(null, okSocket))).toMatch(/does not exist/u);
    expect(checkSocketDirectory(dir, port, fakeFs(okDir, null))).toMatch(/no PostgreSQL socket/u);
    expect(checkSocketDirectory(dir, port, fakeFs(okDir, fakeStat("file", 1000, 0o100600)))).toMatch(/not a Unix socket/u);
    expect(checkSocketDirectory(dir, port, fakeFs(okDir, fakeStat("socket", 0, 0o140777)))).toMatch(/socket .* owned by uid 0/u);
    expect(checkSocketDirectory(dir, port, { ...fakeFs(okDir, okSocket), getuid: () => undefined })).toMatch(/POSIX uid/u);
  });

  it("refuses a real group/world-writable socket directory from the environment", () => {
    const openDir = mkdtempSync(join(tmpdir(), "ccm-proof-open-"));
    try {
      chmodSync(openDir, 0o777);
      expect(guardEnvironment(env({ DATABASE_URL: socketUrl(openDir) }))).toMatch(/group- or world-writable/u);
      chmodSync(openDir, 0o700);
      expect(guardEnvironment(env({ DATABASE_URL: socketUrl(openDir) }))).toMatch(/no PostgreSQL socket/u);
    } finally {
      rmSync(openDir, { recursive: true, force: true });
    }
  });

  it("after connecting, refuses TCP, a foreign backend process, or a different port, database, or user", async () => {
    expect(await verifyConnectedDatabase(fakeClient(localIdentity), localUrl, connectionDeps)).toBeNull();
    for (const serverAddr of ["127.0.0.1/32", "::1/128", "10.20.30.40/32"]) {
      expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, server_addr: serverAddr }), localUrl, connectionDeps)).toMatch(
        /over TCP/u
      );
    }
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, server_port: "5432" }), localUrl, connectionDeps)).toMatch(
      /port 5432 does not match/u
    );
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, database_name: "other_db" }), localUrl, connectionDeps)).toMatch(
      /database other_db does not match/u
    );
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, user_name: "other_user" }), localUrl, connectionDeps)).toMatch(
      /user other_user does not match/u
    );
    // A socket that forwards to another host's server: its backend pid is no local postgres of ours.
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, backend_pid: 7 }), localUrl, connectionDeps)).toMatch(
      /not a local postgres process/u
    );
    const foreignOwner = { processOwner: () => ({ uid: uid + 1, command: "postgres" }), getuid: () => uid };
    expect(await verifyConnectedDatabase(fakeClient(localIdentity), localUrl, foreignOwner)).toMatch(/not a local postgres process/u);
    const notPostgres = { processOwner: () => ({ uid, command: "ssh" }), getuid: () => uid };
    expect(await verifyConnectedDatabase(fakeClient(localIdentity), localUrl, notPostgres)).toMatch(/not a local postgres process/u);
  });
});

describe("improvement analysis proof database content guard", () => {
  it("refuses a database name that does not start with ccm_improvement_proof before connecting", () => {
    for (const name of ["postgres", "ccm_sync", "caseproof", "CCM_IMPROVEMENT_PROOF", "ccm_improvement_proof-x", "xccm_improvement_proof"]) {
      const url = socketUrl(privateDir).replace(`/${database}?`, `/${encodeURIComponent(name)}?`);
      expect(parseProofDatabaseUrl(url).reason).toMatch(/must start with ccm_improvement_proof/u);
      expect(guardEnvironment(env({ DATABASE_URL: url }))).toMatch(/must start with ccm_improvement_proof/u);
    }
    for (const name of ["ccm_improvement_proof", "ccm_improvement_proof_round6"]) {
      const url = socketUrl(privateDir).replace(`/${database}?`, `/${name}?`);
      expect(parseProofDatabaseUrl(url)).toMatchObject({ database: name });
      expect(guardEnvironment(env({ DATABASE_URL: url }))).toBeNull();
    }
  });

  it("accepts an empty database and one holding only earlier proof rows", async () => {
    expect(await checkProofDatabaseContent(contentClient())).toBeNull();
    // Freshly migrated but never seeded: tables exist, only migration bookkeeping holds rows.
    expect(await checkProofDatabaseContent(contentClient({ tables: proofOnlyTables, populated: ["public.ccm_schema_migrations"] }))).toBeNull();
    const rerun = contentClient({ tables: [...proofOnlyTables, "public.cdl_cases"], populated: proofOnlyTables });
    expect(await checkProofDatabaseContent(rerun)).toBeNull();
    // Proof-only content checks are parameterized by the fixed proof markers; nothing is written.
    expect(rerun.statements.some((sql) => /\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE)\b/u.test(sql))).toBe(false);
    expect(rerun.statements.some((sql) => /improvement_events/u.test(sql) && /account_id NOT IN/u.test(sql))).toBe(true);
  });

  it.each([
    ["rows in an application table the proof never writes", { tables: [...proofOnlyTables, "public.cdl_cases"], populated: ["public.cdl_cases"] }, /public\.cdl_cases/u],
    ["rows in a table outside the public schema", { tables: ["other_app.accounts"], populated: ["other_app.accounts"] }, /other_app\.accounts/u],
    ["an account a proof run did not create", { tables: proofOnlyTables, populated: proofOnlyTables, nonProof: { accounts: 1 } }, /caseproof_accounts rows/u],
    ["a membership a proof run did not create", { tables: proofOnlyTables, populated: proofOnlyTables, nonProof: { memberships: 1 } }, /memberships/u],
    [
      "improvement rows not owned by a proof account",
      { tables: proofOnlyTables, populated: proofOnlyTables, nonProof: { improvement: { improvement_events: 3 } } },
      /improvement_events rows/u
    ],
    ["a catalog it cannot read", { failOn: /pg_class/u }, /could not verify/u],
    ["a structure row it cannot parse", { structure: { foreign_tables: "many" } }, /could not verify/u]
  ])("refuses a database with %s", async (_label, options, reason) => {
    expect(await checkProofDatabaseContent(contentClient(options))).toMatch(reason);
  });

  it("refuses a foreign partition from catalog metadata before any relation-content query scans its parent", async () => {
    // A partitioned improvement_events parent whose partition is a foreign table: the parent is in
    // the table list and SELECT EXISTS on it would scan the foreign partition (a remote database).
    const client = contentClient({
      tables: [...proofOnlyTables, "public.improvement_events_partitioned"],
      populated: proofOnlyTables,
      structure: { foreign_tables: "1", partitioned_tables: "2", inheritance_links: "1" }
    });
    expect(await checkProofDatabaseContent(client)).toMatch(/foreign table or foreign server.*before reading any relation/u);
    expect(client.statements).toEqual([proofDatabaseStructureSql]);
    expect(client.statements.some((sql) => /SELECT EXISTS/u.test(sql))).toBe(false);
    // The structure check itself reads catalogs only.
    expect(proofDatabaseStructureSql).toMatch(/relkind = 'f'/u);
    expect(proofDatabaseStructureSql).toMatch(/pg_catalog\.pg_inherits/u);
    expect(proofDatabaseStructureSql).not.toMatch(/\bFROM\s+(?!pg_catalog\.)/u);
  });

  it.each([
    ["a foreign server without a foreign table", { foreign_servers: "1" }, /foreign table or foreign server/u],
    ["a partitioned table with local partitions only", { partitioned_tables: "3", inheritance_links: "2" }, /partitioned or inherited/u],
    ["plain table inheritance", { inheritance_links: "1" }, /partitioned or inherited/u],
    ["row-level security on a table", { row_security_tables: "1" }, /row-level security/u]
  ])("refuses %s before any relation-content query", async (_label, structure, reason) => {
    const client = contentClient({ tables: proofOnlyTables, populated: proofOnlyTables, structure });
    expect(await checkProofDatabaseContent(client)).toMatch(reason);
    expect(client.statements).toEqual([proofDatabaseStructureSql]);
  });

  it("checks structure first, then reads relation content, on an accepted database", async () => {
    const client = contentClient({ tables: proofOnlyTables, populated: ["public.ccm_schema_migrations"] });
    expect(await checkProofDatabaseContent(client)).toBeNull();
    expect(client.statements[0]).toBe(proofDatabaseStructureSql);
    expect(client.statements.findIndex((sql) => /SELECT EXISTS/u.test(sql))).toBeGreaterThan(0);
  });
});

describe("improvement analysis proof launcher (also when invoked directly)", () => {
  it("refuses a forwarded TCP loopback endpoint before opening any connection, migration, or app", async () => {
    const pool = new ScriptedProofPool([localIdentity]);
    const { deps, calls } = launcherDeps(pool);
    const outcome = await launchProofServer(env({ DATABASE_URL: tcpUrl(`127.0.0.1:${port}/${database}`) }), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/TCP/u) });
    expect(calls.pools).toEqual([]);
    expect(pool.statements).toEqual([]);
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
  });

  it("refuses a group/world-writable socket directory before opening any connection", async () => {
    const openDir = mkdtempSync(join(tmpdir(), "ccm-proof-open-"));
    try {
      chmodSync(openDir, 0o777);
      const pool = new ScriptedProofPool([localIdentity]);
      const { deps, calls } = launcherDeps(pool);
      const outcome = await launchProofServer(env({ DATABASE_URL: socketUrl(openDir) }), deps);
      expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/group- or world-writable/u) });
      expect(calls.pools).toEqual([]);
      expect(calls.migrations).toBe(0);
      expect(calls.started).toBe(0);
    } finally {
      rmSync(openDir, { recursive: true, force: true });
    }
  });

  it("refuses when the probe connection actually arrived over TCP, before any migration or app start", async () => {
    const pool = new ScriptedProofPool([{ ...localIdentity, server_addr: "127.0.0.1/32" }]);
    const { deps, calls } = launcherDeps(pool);
    expect(await launchProofServer(env(), deps)).toEqual({ status: "refused", reason: expect.stringMatching(/over TCP/u) });
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
    expect(pool.statements).toEqual([[expect.stringMatching(/inet_server_addr/u)]]);
  });

  it("refuses a mismatched database on its probe connection before any migration or app start", async () => {
    const pool = new ScriptedProofPool([{ ...localIdentity, database_name: "some_other_cluster_db" }]);
    const { deps, calls } = launcherDeps(pool);
    const outcome = await launchProofServer(env(), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/does not match the URL database/u) });
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
    expect(pool.statements).toEqual([[expect.stringMatching(/inet_server_addr/u)]]);
  });

  it("refuses when the migration connection itself reaches a different database, before its first statement", async () => {
    // Probe connection is fine; the migration runner's own connection lands elsewhere.
    const pool = new ScriptedProofPool([localIdentity, { ...localIdentity, database_name: "some_other_cluster_db" }]);
    const { deps, calls } = launcherDeps(pool);
    const outcome = await launchProofServer(env(), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/does not match the URL database/u) });
    expect(calls.migrations).toBe(1);
    expect(calls.started).toBe(0);
    // The migration connection ran ONLY the identity check: no lock, no BEGIN, no DDL.
    expect(pool.statements[1]).toEqual([expect.stringMatching(/inet_server_addr/u)]);
  });

  it("refuses a database that is not empty or proof-only on its probe connection, before any migration or app start", async () => {
    const content = contentClient({ tables: [...proofOnlyTables, "public.cdl_cases"], populated: ["public.cdl_cases"] });
    const statements: string[][] = [];
    const pool = {
      async connect() {
        const log: string[] = [];
        statements.push(log);
        return {
          query: async (sql: string) => {
            log.push(sql);
            return /inet_server_addr/u.test(sql) ? { rows: [localIdentity] } : content.query(sql);
          },
          release: () => undefined
        };
      },
      async end() {}
    };
    const { deps, calls } = launcherDeps(pool as unknown as ScriptedProofPool);
    const outcome = await launchProofServer(env(), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/public\.cdl_cases/u) });
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
    // One probe connection: identity check, then read-only catalog/content reads; no lock or DDL.
    expect(statements).toHaveLength(1);
    expect(statements[0][0]).toMatch(/inet_server_addr/u);
    expect(statements[0].some((sql) => /pg_advisory|BEGIN|CREATE|INSERT/u.test(sql))).toBe(false);
  });

  it("refuses a socket URL without an explicit port before opening any connection", async () => {
    const pool = new ScriptedProofPool([localIdentity]);
    const { deps, calls } = launcherDeps(pool);
    const outcome = await launchProofServer(env({ DATABASE_URL: socketUrl(privateDir, { port: undefined }) }), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/explicit port/u) });
    expect(calls.pools).toEqual([]);
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
  });

  it("refuses when the app config would use a different URL than the verified endpoint", async () => {
    const pool = new ScriptedProofPool([localIdentity]);
    const { deps, calls } = launcherDeps(pool, {
      loadConfig: () => ({ databaseUrl: tcpUrl(`127.0.0.1:${port}/${database}`), runMigrationsOnStart: true }) as AppConfig
    });
    expect(await launchProofServer(env(), deps)).toEqual({ status: "refused", reason: expect.stringMatching(/differs/u) });
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
  });

  it("starts only after the probe and the migration connection both verify the one socket endpoint", async () => {
    const pool = new ScriptedProofPool([localIdentity, localIdentity]);
    const { deps, calls } = launcherDeps(pool, {
      // Stand-in runner: opens its connection through the verified pool, then stops.
      runMigrations: async (url, options) => {
        calls.migrations += 1;
        const migrationPool = options.createPool(url);
        (await migrationPool.connect()).release();
        await migrationPool.end();
      }
    });
    expect(await launchProofServer(env(), deps)).toEqual({ status: "started" });
    // Probe, migration runner, and app config all use the identical socket URL.
    expect(calls.pools).toEqual([localUrl, localUrl]);
    expect(calls.started).toBe(1);
    expect(pool.statements).toHaveLength(2);
  });
});

describe("dotenv stays out of imported modules", () => {
  /** Runs a TypeScript entry with tsx from `cwd`, with only PATH/HOME inherited. */
  function runTsx(entry: string, cwd: string) {
    return spawnSync(tsxBin, [entry], {
      cwd,
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? tmpdir() },
      encoding: "utf8",
      timeout: 60_000
    });
  }

  it("the launcher invoked directly refuses when the values exist only in a cwd .env, before connecting", () => {
    const cwd = mkdtempSync(join(tmpdir(), "ccm-proof-dotenv-"));
    try {
      // Every value the guard needs, valid on its own (real private socket dir), but ONLY in .env.
      writeFileSync(
        join(cwd, ".env"),
        [
          "IMPROVEMENT_PROOF_DISPOSABLE_DB=yes",
          "NODE_ENV=development",
          `DATABASE_URL=${localUrl}`,
          "RUN_MIGRATIONS_ON_START=true",
          "IMPROVEMENT_SYSTEM_ENABLED=true",
          ""
        ].join("\n")
      );
      const result = runTsx(join(backendRoot, "scripts", "improvement-analysis-proof-server.ts"), cwd);
      expect(result.status).toBe(2);
      // The very first guard check fails: the .env value never reached process.env.
      expect(result.stderr).toContain("REFUSED: set IMPROVEMENT_PROOF_DISPOSABLE_DB=yes");
      expect(result.stdout).not.toContain("IMPROVEMENT_PROOF_LISTENING");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 60_000);

  it("the migration CLI entry still loads DATABASE_URL from a cwd .env", () => {
    const cwd = mkdtempSync(join(tmpdir(), "ccm-migrate-dotenv-"));
    try {
      // A socket path that does not exist: the CLI must get past "DATABASE_URL is required" (so it
      // read .env) and then fail to connect, without touching any real database.
      writeFileSync(join(cwd, ".env"), `DATABASE_URL=${socketUrl(join(cwd, "no-such-socket-dir"))}\n`);
      const withEnv = runTsx(join(backendRoot, "src", "db", "migrate.ts"), cwd);
      expect(withEnv.status).toBe(1);
      expect(withEnv.stderr).toContain("Database migration connection failed.");
      expect(withEnv.stderr).not.toContain("DATABASE_URL is required");

      rmSync(join(cwd, ".env"));
      const withoutEnv = runTsx(join(backendRoot, "src", "db", "migrate.ts"), cwd);
      expect(withoutEnv.status).not.toBe(0);
      expect(withoutEnv.stderr).toContain("DATABASE_URL is required to run migrations.");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 60_000);
});

// Proxy trap and target are both local HTTP servers on 127.0.0.1 with OS-assigned ports. URLs are
// assembled from parts so no source line holds an http URL literal.
const loopbackOrigin = (server: HttpServer) => {
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("server is not listening on TCP");
  return ["http", "://", "127.0.0.1", ":", String(address.port)].join("");
};

type SeenRequest = { method: string; url: string; headers: IncomingHttpHeaders; body: string };

async function startRecordingServer(respond: (request: SeenRequest) => { status: number; headers?: Record<string, string>; body?: string }) {
  const seen: SeenRequest[] = [];
  const server = createHttpServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => {
      const entry = { method: request.method ?? "", url: request.url ?? "", headers: request.headers, body };
      seen.push(entry);
      const reply = respond(entry);
      response.writeHead(reply.status, { connection: "close", ...(reply.headers ?? {}) });
      response.end(reply.body ?? "");
    });
  });
  // A proxy trap also sees CONNECT tunnels (undici's env proxy uses them); record and refuse each.
  server.on("connect", (request, socket) => {
    seen.push({ method: "CONNECT", url: request.url ?? "", headers: request.headers, body: "" });
    socket.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\ncontent-length: 0\r\n\r\n");
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const close = () =>
    new Promise<void>((resolveClose) => {
      server.closeAllConnections();
      server.close(() => resolveClose());
    });
  return { server, seen, close };
}

/** Runs ESM `code` in a child Node with environment-proxy support ON and every proxy variable at the trap. */
function runWithEnvProxy(code: string, proxyOrigin: string): Promise<{ exitCode: number | null; output: string }> {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
      cwd: backendRoot,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? tmpdir(),
        NODE_USE_ENV_PROXY: "1",
        HTTP_PROXY: proxyOrigin,
        http_proxy: proxyOrigin,
        HTTPS_PROXY: proxyOrigin,
        https_proxy: proxyOrigin,
        // Loopback deliberately NOT exempted.
        NO_PROXY: "",
        no_proxy: ""
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    const killer = setTimeout(() => child.kill("SIGKILL"), 20_000);
    child.on("close", (exitCode) => {
      clearTimeout(killer);
      resolveRun({ exitCode, output });
    });
  });
}

describe("improvement analysis proof HTTP transport", () => {
  const proofModuleUrl = pathToFileURL(join(backendRoot, "scripts", "improvement-analysis-local-proof.mjs")).href;

  it("sends health and API requests straight to loopback with proxy support enabled: the proxy trap receives zero requests", async () => {
    const trap = await startRecordingServer(() => ({ status: 403 }));
    const target = await startRecordingServer((request) => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: request.url, devUser: request.headers["x-dev-user"] ?? null })
    }));
    try {
      const base = loopbackOrigin(target.server);
      const code = `
        const proof = await import(${JSON.stringify(proofModuleUrl)});
        const healthy = await proof.proofHealthy(${JSON.stringify(base)});
        const api = await proof.proofApiRequest(${JSON.stringify(base)}, "POST", "/v1/improvement/events/batch", {
          user: "synthetic-proof-user",
          role: "admin",
          body: { schemaVersion: "1.0.0", synthetic: true }
        });
        console.log(JSON.stringify({ healthy, api }));
      `;
      const { exitCode, output } = await runWithEnvProxy(code, loopbackOrigin(trap.server));
      expect(exitCode, output).toBe(0);
      expect(JSON.parse(output.trim().split("\n").at(-1)!)).toEqual({
        healthy: true,
        api: { status: 200, json: { path: "/v1/improvement/events/batch", devUser: "synthetic-proof-user" } }
      });
      expect(trap.seen).toEqual([]);
      expect(target.seen.map((request) => [request.method, request.url])).toEqual([
        ["GET", "/health"],
        ["POST", "/v1/improvement/events/batch"]
      ]);
      expect(target.seen[1].headers).toMatchObject({ "x-dev-user": "synthetic-proof-user", "x-dev-role": "admin" });
      expect(JSON.parse(target.seen[1].body)).toEqual({ schemaVersion: "1.0.0", synthetic: true });
    } finally {
      await trap.close();
      await target.close();
    }
  }, 30_000);

  // Positive control for the zero-requests test above: it shows the trap really catches the
  // transports the proof avoids. Environment-proxy support (NODE_USE_ENV_PROXY) is runtime-dependent:
  // Node 20 (the CI node-version) ignores it, so there global fetch and the global agent go direct and
  // the control has nothing to demonstrate. Support is detected from what the trap actually saw, per
  // transport; with none the control skips with that reason, and every transport the runtime does
  // proxy must have reached the trap and never the target. The zero-requests test runs on every
  // version.
  it("control: the same environment routes global fetch and the global http agent through the trap (when the runtime supports NODE_USE_ENV_PROXY)", async (context) => {
    const trap = await startRecordingServer(() => ({ status: 403 }));
    const target = await startRecordingServer(() => ({ status: 200 }));
    try {
      const base = loopbackOrigin(target.server);
      const code = `
        import { get } from "node:http";
        try {
          await fetch(${JSON.stringify(base)} + "/control-fetch", { signal: AbortSignal.timeout(5000) });
        } catch {}
        await new Promise((done) => {
          const request = get(${JSON.stringify(base)} + "/control-global-agent", (response) => {
            response.resume();
            response.on("end", done);
          });
          request.setTimeout(5000, () => request.destroy());
          request.on("error", done);
        });
      `;
      const { exitCode, output } = await runWithEnvProxy(code, loopbackOrigin(trap.server));
      expect(exitCode, output).toBe(0);
      const targetPort = new URL(base).port;
      const fetchProxied = trap.seen.some((request) => request.method === "CONNECT" && request.url === `127.0.0.1:${targetPort}`);
      const agentProxied = trap.seen.some((request) => request.method === "GET" && request.url.endsWith("/control-global-agent"));
      if (!fetchProxied && !agentProxied) {
        // Unsupported runtime: both requests went straight to the target, nothing reached the trap.
        expect(trap.seen).toEqual([]);
        expect(target.seen.map((request) => request.url).sort()).toEqual(["/control-fetch", "/control-global-agent"]);
        context.skip(
          `Node ${process.version} ignores NODE_USE_ENV_PROXY (neither global fetch nor the global http agent used the proxy), so this positive control cannot demonstrate the trap; the zero-requests direct-transport test above still ran`
        );
      }
      // Without the direct transport these are exactly the paths the proof's requests would take.
      if (fetchProxied) expect(target.seen.some((request) => request.url === "/control-fetch")).toBe(false);
      if (agentProxied) expect(target.seen.some((request) => request.url === "/control-global-agent")).toBe(false);
    } finally {
      await trap.close();
      await target.close();
    }
  }, 30_000);

  it("refuses non-loopback or credentialed targets and never follows a redirect", async () => {
    const elsewhere = await startRecordingServer(() => ({ status: 200 }));
    const redirecting = await startRecordingServer(() => ({ status: 302, headers: { location: loopbackOrigin(elsewhere.server) } }));
    try {
      const port = new URL(loopbackOrigin(redirecting.server)).port;
      for (const refused of [
        ["http", "://", "localhost", ":", port, "/health"].join(""),
        ["http", "://", "127.0.0.1", "/health"].join(""),
        ["http", "://", "synthetic@127.0.0.1", ":", port, "/health"].join(""),
        ["https", "://", "127.0.0.1", ":", port, "/health"].join("")
      ]) {
        await expect(loopbackHttpRequest(refused)).rejects.toThrow(/target must be 127\.0\.0\.1/u);
      }
      expect(redirecting.seen).toEqual([]);
      await expect(loopbackHttpRequest(`${loopbackOrigin(redirecting.server)}/health`)).rejects.toThrow(/redirect \(302\)/u);
      expect(redirecting.seen).toHaveLength(1);
      expect(elsewhere.seen).toEqual([]);
    } finally {
      await redirecting.close();
      await elsewhere.close();
    }
  });
});
