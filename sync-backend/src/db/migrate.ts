import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { loadConfig } from "../config";

interface MigrationClient {
  query(sql: string): Promise<unknown>;
  release(): void;
}

interface MigrationPool {
  connect(): Promise<MigrationClient>;
  end(): Promise<void>;
}

interface MigrationRunnerOptions {
  migrationsDir?: string;
  createPool?: (databaseUrl: string) => MigrationPool;
}

export async function runMigrations(
  databaseUrl: string,
  options: MigrationRunnerOptions = {}
): Promise<void> {
  const pool = options.createPool?.(databaseUrl) ?? new Pool({ connectionString: databaseUrl });
  const migrationsDir = options.migrationsDir ?? path.join(__dirname, "migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  let client: MigrationClient | undefined;
  try {
    client = await pool.connect();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
    }
  } finally {
    client?.release();
    await pool.end();
  }
}

if (require.main === module) {
  const config = loadConfig();
  if (!config.databaseUrl) {
    throw new Error("DATABASE_URL is required to run migrations.");
  }
  runMigrations(config.databaseUrl).catch((error) => {
    console.error(error instanceof Error ? error.message : "Migration failed.");
    process.exit(1);
  });
}
