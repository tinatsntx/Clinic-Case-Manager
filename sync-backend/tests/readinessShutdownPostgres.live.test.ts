import { randomUUID } from "node:crypto";
import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import * as migrate from "../src/db/migrate";
import { createPostgresPool } from "../src/db/pool";
import { exerciseShutdown } from "./helpers/exerciseShutdown";
import { releaseMigrationsDir, withMigrationSubsetDirectory } from "./helpers/migrationSubsetDirectory";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;

it.skipIf(!databaseUrl)("checks PostgreSQL connectivity and the release ledger, then drains an active request", async () => {
  const target = new URL(databaseUrl!);
  if (!["postgres:", "postgresql:"].includes(target.protocol) ||
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !/^\/ccm_(clinic_ci|[a-z0-9_]+_test)$/u.test(target.pathname) || target.search || target.hash) {
    throw new Error("Readiness rehearsal requires a loopback CCM test database URL.");
  }

  const bootstrap = new Pool({ connectionString: target.href, connectionTimeoutMillis: 5_000 });
  bootstrap.on("error", () => {});
  const database = `ccm_readiness_test_${randomUUID().replaceAll("-", "")}`;
  target.pathname = `/${database}`;
  const url = target.href;

  async function readiness(migrationsDir?: string) {
    const createVerifier = migrate.createReadOnlyMigrationLedgerVerifier;
    const manifest = vi.spyOn(migrate, "createReadOnlyMigrationLedgerVerifier")
      .mockImplementationOnce((_directory, options) => createVerifier(migrationsDir, options));
    const app = (() => {
      try {
        return buildApp({ config: testConfig({ databaseUrl: url }) });
      } finally {
        manifest.mockRestore();
      }
    })();
    try {
      const response = await app.inject("/ready");
      expect((await app.inject("/health")).statusCode).toBe(200);
      return { status: response.statusCode, body: response.json() };
    } finally {
      await app.close();
    }
  }

  async function exerciseCheckedOutDisconnect() {
    const log = vi.fn();
    const pool = createPostgresPool({ connectionString: url, connectionTimeoutMillis: 5_000 }, log);
    pool.on("error", () => {});
    try {
      const client = await pool.connect();
      try {
        const { rows: [{ pid }] } = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        const outcome = client.query("SELECT pg_sleep(30)").catch((error: unknown) => error);
        await vi.waitFor(async () => {
          const active = await bootstrap.query(
            "SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND state = 'active' AND wait_event = 'PgSleep'",
            [pid]
          );
          expect(active.rowCount).toBe(1);
        }, { timeout: 5_000 });
        const terminated = await bootstrap.query("SELECT pg_terminate_backend($1) AS terminated", [pid]);
        expect(terminated.rows).toEqual([{ terminated: true }]);
        expect(await outcome).toBeInstanceOf(Error);
        const clientFailure = {
          component: "database", operation: "pool", failureCode: "database_client_error"
        };
        await vi.waitFor(() => expect(log).toHaveBeenCalledWith(clientFailure), { timeout: 5_000 });
        for (const call of log.mock.calls) expect(call).toEqual([clientFailure]);
      } finally {
        client.release(true);
      }
      expect((await pool.query("SELECT 1")).rowCount).toBe(1);
    } finally {
      await pool.end();
    }
  }

  try {
    expect(await readiness()).toEqual({ status: 503, body: { ok: false, failureCode: "database_unavailable" } });
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    try {
      const lastVersion = Math.max(...readdirSync(releaseMigrationsDir)
        .filter((filename) => filename.endsWith(".sql"))
        .map((filename) => Number(filename.slice(0, 3))));
      await withMigrationSubsetDirectory(lastVersion - 1, (migrationsDir) => migrate.runMigrations(url, { migrationsDir }));
      expect(await readiness()).toEqual({ status: 503, body: { ok: false, failureCode: "schema_behind" } });

      await migrate.runMigrations(url);
      expect(await readiness()).toEqual({ status: 200, body: { ok: true } });

      await withMigrationSubsetDirectory(lastVersion - 1, async (migrationsDir) => {
        expect(await readiness(migrationsDir)).toEqual({ status: 200, body: { ok: true, detail: "schema_ahead" } });
        expect(await migrate.verifyMigrationLedgerReadOnly(url, { migrationsDir })).toMatchObject({
          matched: lastVersion - 1, pending: 0, mismatch: "missing_from_release"
        });
        const firstMigration = readdirSync(migrationsDir).find((filename) => /^001_/u.test(filename))!;
        appendFileSync(join(migrationsDir, firstMigration), "\n-- synthetic checksum mismatch\n");
        expect(await readiness(migrationsDir)).toEqual({ status: 503, body: { ok: false, failureCode: "schema_mismatch" } });
      });
      await withMigrationSubsetDirectory(0, async (migrationsDir) => {
        expect(await readiness(migrationsDir)).toEqual({
          status: 503, body: { ok: false, failureCode: "release_manifest_invalid" }
        });
      });

      await exerciseCheckedOutDisconnect();
      await exerciseShutdown("SIGTERM", url);

      // A terminated backend can stay listed in pg_stat_activity briefly while it exits.
      await vi.waitFor(async () => {
        const sessions = await bootstrap.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = $1", [database]);
        expect(sessions.rows).toEqual([{ count: 0 }]);
      }, { timeout: 5_000, interval: 100 });
    } finally {
      try {
        await bootstrap.query(`DROP DATABASE ${database}`);
      } catch (error) {
        if ((error as { code?: string }).code !== "55006") throw error;
        await bootstrap.query(`DROP DATABASE ${database} WITH (FORCE)`);
      }
    }
  } finally {
    await bootstrap.end();
  }
}, 60_000);
