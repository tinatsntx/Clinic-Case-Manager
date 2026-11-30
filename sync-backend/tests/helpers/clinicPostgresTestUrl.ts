import { randomUUID } from "node:crypto";
import { Client, Pool } from "pg";

export function clinicPostgresTestUrl(value: string): URL {
  const target = new URL(value);
  if (!["postgres:", "postgresql:"].includes(target.protocol) ||
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !/^\/ccm_(clinic_ci|[a-z0-9_]+_test)$/u.test(target.pathname) || target.search || target.hash) {
    throw new Error("Rehearsal requires a loopback CCM test database URL.");
  }
  return target;
}

export function clinicTestPool(connectionString: string) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 30000 });
  pool.on("error", () => {});
  pool.on("connect", client => client.on("error", () => {}));
  return pool;
}

export async function createClinicTestDatabase(bootstrapUrl: string) {
  const url = clinicPostgresTestUrl(bootstrapUrl);
  const database = "ccm_" + randomUUID().replaceAll("-", "") + "_test";
  const bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  bootstrap.on("error", () => {});
  try {
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
  } catch (error) {
    await bootstrap.end();
    throw error;
  }
  url.pathname = "/" + database;
  return {
    url: url.href,
    async drop() {
      try {
        try {
          await bootstrap.query(`DROP DATABASE ${database}`);
        } catch (error) {
          if ((error as { code?: string }).code !== "55006") throw error;
          await bootstrap.query(`DROP DATABASE ${database} WITH (FORCE)`);
        }
      } finally {
        await bootstrap.end();
      }
    }
  };
}
