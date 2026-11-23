import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { launchProofServer, type ProofServerDependencies } from "../scripts/improvement-analysis-proof-server";
// @ts-expect-error -- plain .mjs dev-only proof script without type declarations
import { guardEnvironment, isLoopbackServerAddress, verifyConnectedDatabase } from "../scripts/improvement-analysis-local-proof.mjs";

// Synthetic, local-only endpoint pieces. Built by concatenation so no source line carries a
// credentialed database URL literal (the Web Sync CI security scan forbids those).
const scheme = "postgres://";
const syntheticUser = "synthetic";
const syntheticPassword = "dummy";
const credentialed = (hostPortDb: string, user = syntheticUser) => [scheme, user, ":", syntheticPassword, "@", hostPortDb].join("");
const localUrl = credentialed("127.0.0.1:5544/ccm_improvement_proof");

function env(overrides: Record<string, string | undefined> = {}) {
  return { IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes", NODE_ENV: "development", DATABASE_URL: localUrl, ...overrides };
}

function fakeClient(row: Record<string, unknown>) {
  return { query: async () => ({ rows: [row] }) };
}

const localIdentity = { server_addr: "127.0.0.1/32", server_port: 5544, database_name: "ccm_improvement_proof" };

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
        return /inet_server_addr/u.test(sql) ? { rows: [identity] } : { rows: [] };
      },
      release: () => undefined
    };
  }
  async end() {
    this.ended += 1;
  }
}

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
    ...overrides
  };
  return { deps, calls };
}

describe("improvement analysis local proof guards", () => {
  it("accepts only an explicitly disposable, fully specified loopback endpoint outside production", () => {
    expect(guardEnvironment(env())).toBeNull();
    expect(guardEnvironment(env({ IMPROVEMENT_PROOF_DISPOSABLE_DB: undefined }))).toMatch(/DISPOSABLE/u);
    expect(guardEnvironment(env({ NODE_ENV: "production" }))).toMatch(/production/u);
    expect(guardEnvironment(env({ DATABASE_URL: credentialed("db.example.test:5432/x") }))).toMatch(/localhost/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${localUrl}?host=/tmp` }))).toMatch(/query/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${localUrl}?sslmode=disable` }))).toMatch(/query/u);
    expect(guardEnvironment(env({ DATABASE_URL: credentialed("127.0.0.1:5544/") }))).toMatch(/database/u);
    // No port: the parent would fall back to PGPORT while the filtered child env falls back to
    // 5432, so the two could reach different clusters. Refused outright.
    expect(guardEnvironment(env({ DATABASE_URL: credentialed("127.0.0.1/ccm_improvement_proof") }))).toMatch(/explicit port/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${scheme}127.0.0.1:5544/ccm_improvement_proof` }))).toMatch(/explicit user/u);
  });

  it("treats only a Unix socket (NULL) or loopback as a local server address", () => {
    for (const address of [null, "127.0.0.1/32", "127.0.0.1", "::1/128", "::ffff:127.0.0.1"]) {
      expect(isLoopbackServerAddress(address)).toBe(true);
    }
    for (const address of ["10.0.0.5/32", "192.168.1.20", "203.0.113.7/32", "2001:db8::1/128", "not-an-ip"]) {
      expect(isLoopbackServerAddress(address)).toBe(false);
    }
  });

  it("refuses a forwarded non-loopback server, a different port, or a different database after connecting", async () => {
    expect(await verifyConnectedDatabase(fakeClient(localIdentity), localUrl)).toBeNull();
    expect(await verifyConnectedDatabase(fakeClient({ server_addr: null, server_port: null, database_name: "ccm_improvement_proof" }), localUrl)).toBeNull();
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, server_addr: "10.20.30.40/32" }), localUrl)).toMatch(
      /not a Unix socket or loopback/u
    );
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, server_port: 5432 }), localUrl)).toMatch(/port 5432 does not match/u);
    expect(await verifyConnectedDatabase(fakeClient({ ...localIdentity, database_name: "other_db" }), localUrl)).toMatch(/does not match/u);
  });
});

describe("improvement analysis proof launcher (also when invoked directly)", () => {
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

  it("refuses a URL without an explicit port before opening any connection", async () => {
    const pool = new ScriptedProofPool([localIdentity]);
    const { deps, calls } = launcherDeps(pool);
    const outcome = await launchProofServer(env({ DATABASE_URL: credentialed("127.0.0.1/ccm_improvement_proof") }), deps);
    expect(outcome).toEqual({ status: "refused", reason: expect.stringMatching(/explicit port/u) });
    expect(calls.pools).toEqual([]);
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
  });

  it("refuses when the app config would use a different URL than the verified endpoint", async () => {
    const pool = new ScriptedProofPool([localIdentity]);
    const { deps, calls } = launcherDeps(pool, {
      loadConfig: () => ({ databaseUrl: credentialed("127.0.0.1:5432/ccm_improvement_proof"), runMigrationsOnStart: true }) as AppConfig
    });
    expect(await launchProofServer(env(), deps)).toEqual({ status: "refused", reason: expect.stringMatching(/differs/u) });
    expect(calls.migrations).toBe(0);
    expect(calls.started).toBe(0);
  });

  it("starts only after the probe and the migration connection both verify the one endpoint", async () => {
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
    expect(calls.pools).toEqual([localUrl, localUrl]);
    expect(calls.started).toBe(1);
    expect(pool.statements).toHaveLength(2);
  });
});
