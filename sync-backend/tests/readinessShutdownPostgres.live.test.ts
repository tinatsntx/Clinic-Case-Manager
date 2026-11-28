import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { Pool } from "pg";
import { expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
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

  async function readiness() {
    const app = buildApp({ config: testConfig({ databaseUrl: url }) });
    try {
      const response = await app.inject("/ready");
      expect((await app.inject("/health")).statusCode).toBe(200);
      return { status: response.statusCode, body: response.json() };
    } finally {
      await app.close();
    }
  }

  try {
    expect(await readiness()).toEqual({ status: 503, body: { ok: false, failureCode: "database_unavailable" } });
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    try {
      const lastVersion = Math.max(...readdirSync(releaseMigrationsDir)
        .filter((filename) => filename.endsWith(".sql"))
        .map((filename) => Number(filename.slice(0, 3))));
      await withMigrationSubsetDirectory(lastVersion - 1, (migrationsDir) => runMigrations(url, { migrationsDir }));
      expect(await readiness()).toEqual({ status: 503, body: { ok: false, failureCode: "schema_behind" } });

      await runMigrations(url);
      expect(await readiness()).toEqual({ status: 200, body: { ok: true } });
      await exerciseShutdown("SIGTERM", url);

      const sessions = await bootstrap.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = $1", [database]);
      expect(sessions.rows).toEqual([{ count: 0 }]);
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
