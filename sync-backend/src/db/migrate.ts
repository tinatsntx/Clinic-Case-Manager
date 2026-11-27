import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { loadConfig } from "../config";
import { tokenizeMigrationSql } from "./migrationSql";

interface MigrationQueryResult {
  rows?: unknown[];
}

interface MigrationErrorEmitter {
  on?(event: "error", listener: () => void): unknown;
}

interface MigrationClient extends MigrationErrorEmitter {
  query(sql: string, values?: unknown[]): Promise<MigrationQueryResult>;
  release(destroy?: boolean): void;
}

interface MigrationPool extends MigrationErrorEmitter {
  connect(): Promise<MigrationClient>;
  end(): Promise<void>;
}

interface MigrationRunnerOptions {
  migrationsDir?: string;
  createPool?: (databaseUrl: string) => MigrationPool;
}

interface MigrationFile {
  version: number;
  filename: string;
  sql: string;
  checksum: string;
  noTransaction: boolean;
}

interface MigrationLedgerRow {
  version: number;
  filename: string;
  checksum: string;
}

type LedgerMismatchLabel =
  | "invalid_ledger_schema"
  | "invalid_ledger_row"
  | "duplicate_version"
  | "ledger_gap"
  | "missing_from_release"
  | "filename_mismatch"
  | "checksum_mismatch";

class MigrationLedgerMismatch extends Error {
  constructor(
    readonly label: LedgerMismatchLabel,
    message: string,
    readonly matched = 0
  ) {
    super(message);
  }
}

interface MigrationLedgerVerification {
  matched: number;
  pending: number;
  mismatch?: LedgerMismatchLabel | "invalid_release" | "verification_failed";
}

const MIGRATION_FILENAME = /^(\d{3})_[a-z0-9_]+\.sql$/u;
const MIGRATION_LOCK_SQL =
  "SELECT pg_advisory_lock(hashtext('clinic-case-manager'), hashtext('schema-migrations'))";
const MIGRATION_UNLOCK_SQL =
  "SELECT pg_advisory_unlock(hashtext('clinic-case-manager'), hashtext('schema-migrations'))";
const READ_MIGRATION_LEDGER_SQL = `
SELECT version, filename, checksum_sha256
FROM public.ccm_schema_migrations
ORDER BY version ASC
`;
const INSERT_MIGRATION_LEDGER_SQL = `
INSERT INTO public.ccm_schema_migrations (version, filename, checksum_sha256)
VALUES ($1, $2, $3)
`;
const VALIDATE_MIGRATION_LEDGER_SQL = `
SELECT
  (
    COUNT(*) FILTER (
      WHERE column_name = 'version' AND data_type = 'integer' AND is_nullable = 'NO'
    ) = 1
    AND COUNT(*) FILTER (
      WHERE column_name = 'filename' AND data_type = 'text' AND is_nullable = 'NO'
    ) = 1
    AND COUNT(*) FILTER (
      WHERE column_name = 'checksum_sha256' AND data_type = 'text' AND is_nullable = 'NO'
    ) = 1
    AND COUNT(*) FILTER (
      WHERE column_name = 'applied_at' AND data_type = 'timestamp with time zone' AND is_nullable = 'NO'
    ) = 1
    AND COUNT(*) = 4
  ) AS columns_valid,
  (
    SELECT COUNT(*) = 5
    FROM pg_catalog.pg_constraint constraint_record
    WHERE constraint_record.conrelid = 'public.ccm_schema_migrations'::regclass
      AND constraint_record.conname IN (
        'ccm_schema_migrations_pkey',
        'ccm_schema_migrations_version_positive',
        'ccm_schema_migrations_filename_key',
        'ccm_schema_migrations_filename_format',
        'ccm_schema_migrations_checksum_format'
      )
  ) AS constraints_valid,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger trigger_record
    WHERE trigger_record.tgrelid = 'public.ccm_schema_migrations'::regclass
      AND trigger_record.tgname = 'ccm_schema_migrations_append_only'
      AND trigger_record.tgenabled = 'O'
      AND NOT trigger_record.tgisinternal
      AND trigger_record.tgfoid = 'public.ccm_block_schema_migration_mutation()'::regprocedure
      AND trigger_record.tgtype = 27
  ) AS mutation_trigger_valid,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger trigger_record
    WHERE trigger_record.tgrelid = 'public.ccm_schema_migrations'::regclass
      AND trigger_record.tgname = 'ccm_schema_migrations_truncate_guard'
      AND trigger_record.tgenabled = 'O'
      AND NOT trigger_record.tgisinternal
      AND trigger_record.tgfoid = 'public.ccm_block_schema_migration_mutation()'::regprocedure
      AND trigger_record.tgtype = 34
  ) AS truncate_trigger_valid
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'ccm_schema_migrations'
`;
const BOOTSTRAP_MIGRATION_LEDGER_SQL = `
CREATE TABLE IF NOT EXISTS public.ccm_schema_migrations (
  version integer NOT NULL,
  filename text NOT NULL,
  checksum_sha256 text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ccm_schema_migrations_pkey PRIMARY KEY (version),
  CONSTRAINT ccm_schema_migrations_version_positive CHECK (version >= 1),
  CONSTRAINT ccm_schema_migrations_filename_key UNIQUE (filename),
  CONSTRAINT ccm_schema_migrations_filename_format
    CHECK (filename ~ '^[0-9]{3}_[a-z0-9_]+\\.sql$'),
  CONSTRAINT ccm_schema_migrations_checksum_format
    CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$')
);

CREATE OR REPLACE FUNCTION public.ccm_block_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $ccm_migrations$
BEGIN
  RAISE EXCEPTION 'Schema migration receipts are append-only.'
    USING ERRCODE = '55000';
END
$ccm_migrations$;

DO $ccm_migration_trigger$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.ccm_schema_migrations'::regclass
      AND tgname = 'ccm_schema_migrations_append_only'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER ccm_schema_migrations_append_only
      BEFORE UPDATE OR DELETE ON public.ccm_schema_migrations
      FOR EACH ROW
      EXECUTE FUNCTION public.ccm_block_schema_migration_mutation();
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.ccm_schema_migrations'::regclass
      AND tgname = 'ccm_schema_migrations_truncate_guard'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER ccm_schema_migrations_truncate_guard
      BEFORE TRUNCATE ON public.ccm_schema_migrations
      FOR EACH STATEMENT
      EXECUTE FUNCTION public.ccm_block_schema_migration_mutation();
  END IF;
END
$ccm_migration_trigger$;
`;

function normalizedMigrationSql(source: string): string {
  return source.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
}

function loadMigrationFiles(migrationsDir: string): MigrationFile[] {
  const versions = new Set<number>();
  const migrations = fs
    .readdirSync(migrationsDir)
    .filter((filename) => filename.endsWith(".sql"))
    .map((filename) => {
      const match = MIGRATION_FILENAME.exec(filename);
      if (!match) throw new Error(`Invalid migration filename: ${filename}`);

      const version = Number(match[1]);
      if (!Number.isSafeInteger(version) || version < 1 || versions.has(version)) {
        throw new Error(`Duplicate or invalid migration version: ${match[1]}`);
      }
      versions.add(version);

      const sql = normalizedMigrationSql(fs.readFileSync(path.join(migrationsDir, filename), "utf8"));
      const noTransaction = sql.split("\n", 1)[0] === "-- ccm:no-transaction";
      if (noTransaction && tokenizeMigrationSql(sql)?.length !== 1) {
        throw new Error(`Non-transactional migration ${filename} must contain exactly one SQL statement with unambiguous, complete quoting.`);
      }
      return {
        version,
        filename,
        sql,
        noTransaction,
        checksum: createHash("sha256").update(sql, "utf8").digest("hex")
      };
    })
    .sort((left, right) => left.version - right.version);

  migrations.forEach((migration, index) => {
    const expectedVersion = index + 1;
    if (migration.version !== expectedVersion) {
      throw new Error(`Migration sequence is missing version ${String(expectedVersion).padStart(3, "0")}.`);
    }
  });
  if (migrations.length === 0) {
    throw new Error("No migration files were found.");
  }
  return migrations;
}

function parseMigrationLedger(rows: unknown[]): MigrationLedgerRow[] {
  return rows.map((value) => {
    if (!value || typeof value !== "object") {
      throw new MigrationLedgerMismatch("invalid_ledger_row", "Migration ledger contains an invalid row.");
    }
    const row = value as Record<string, unknown>;
    const version = typeof row.version === "number" ? row.version : Number(row.version);
    const filename = row.filename;
    const checksum = row.checksum_sha256;
    if (
      !Number.isSafeInteger(version) ||
      version < 1 ||
      typeof filename !== "string" ||
      !MIGRATION_FILENAME.test(filename) ||
      typeof checksum !== "string" ||
      !/^[0-9a-f]{64}$/u.test(checksum)
    ) {
      throw new MigrationLedgerMismatch("invalid_ledger_row", "Migration ledger contains an invalid row.");
    }
    return { version, filename, checksum };
  });
}

function verifyMigrationLedger(migrations: MigrationFile[], ledger: MigrationLedgerRow[]): Set<number> {
  const migrationsByVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const appliedVersions = new Set<number>();

  const orderedLedger = [...ledger].sort((left, right) => left.version - right.version);
  for (const [index, receipt] of orderedLedger.entries()) {
    if (appliedVersions.has(receipt.version)) {
      throw new MigrationLedgerMismatch("duplicate_version", `Migration ledger contains duplicate version ${receipt.version}.`, index);
    }
    const expectedVersion = index + 1;
    if (receipt.version !== expectedVersion) {
      throw new MigrationLedgerMismatch("ledger_gap", `Migration ledger is missing version ${String(expectedVersion).padStart(3, "0")}.`, index);
    }
    appliedVersions.add(receipt.version);

    const migration = migrationsByVersion.get(receipt.version);
    if (!migration) {
      throw new MigrationLedgerMismatch("missing_from_release", `Applied migration ${receipt.filename} is missing from this release.`, index);
    }
    if (migration.filename !== receipt.filename) {
      throw new MigrationLedgerMismatch(
        "filename_mismatch",
        `Migration version ${receipt.version} was renamed from ${receipt.filename} to ${migration.filename}.`,
        index
      );
    }
    if (migration.checksum !== receipt.checksum) {
      throw new MigrationLedgerMismatch("checksum_mismatch", `Applied migration ${receipt.filename} has changed.`, index);
    }
  }

  return appliedVersions;
}

async function rollback(client: MigrationClient): Promise<void> {
  await client.query("ROLLBACK").catch(() => undefined);
}

function validateMigrationLedgerSchema(result: MigrationQueryResult): void {
  if (result.rows?.length !== 1 || !result.rows[0] || typeof result.rows[0] !== "object") {
    throw new MigrationLedgerMismatch("invalid_ledger_schema", "Database migration ledger schema is invalid.");
  }
  const row = result.rows[0] as Record<string, unknown>;
  if (
    row.columns_valid !== true ||
    row.constraints_valid !== true ||
    row.mutation_trigger_valid !== true ||
    row.truncate_trigger_valid !== true
  ) {
    throw new MigrationLedgerMismatch("invalid_ledger_schema", "Database migration ledger schema is invalid.");
  }
}

export async function runMigrations(
  databaseUrl: string,
  options: MigrationRunnerOptions = {}
): Promise<void> {
  const migrationsDir = options.migrationsDir ?? path.join(__dirname, "migrations");
  const migrations = loadMigrationFiles(migrationsDir);
  const pool = options.createPool?.(databaseUrl) ?? new Pool({ connectionString: databaseUrl });

  let client: MigrationClient | undefined;
  let lockAcquired = false;
  let migrationFailure: unknown;
  try {
    try {
      client = await pool.connect();
    } catch (error) {
      throw new Error("Database migration connection failed.", { cause: error });
    }
    try {
      await client.query(MIGRATION_LOCK_SQL);
    } catch (error) {
      throw new Error("Database migration lock acquisition failed.", { cause: error });
    }
    lockAcquired = true;

    try {
      await client.query("BEGIN");
      await client.query(BOOTSTRAP_MIGRATION_LEDGER_SQL);
      await client.query("COMMIT");
    } catch (error) {
      await rollback(client);
      throw new Error("Database migration ledger bootstrap failed.", { cause: error });
    }

    try {
      validateMigrationLedgerSchema(await client.query(VALIDATE_MIGRATION_LEDGER_SQL));
    } catch (error) {
      if (error instanceof MigrationLedgerMismatch) {
        throw error;
      }
      throw new Error("Database migration ledger validation failed.", { cause: error });
    }

    let ledgerResult: MigrationQueryResult;
    try {
      ledgerResult = await client.query(READ_MIGRATION_LEDGER_SQL);
    } catch (error) {
      throw new Error("Database migration ledger read failed.", { cause: error });
    }
    const appliedVersions = verifyMigrationLedger(
      migrations,
      parseMigrationLedger(ledgerResult.rows ?? [])
    );

    for (const migration of migrations) {
      if (appliedVersions.has(migration.version)) continue;

      try {
        if (!migration.noTransaction) await client.query("BEGIN");
        await client.query(migration.sql);
        await client.query(INSERT_MIGRATION_LEDGER_SQL, [
          migration.version,
          migration.filename,
          migration.checksum
        ]);
        if (!migration.noTransaction) await client.query("COMMIT");
      } catch (error) {
        if (!migration.noTransaction) await rollback(client);
        throw new Error(`Migration ${migration.filename} failed.`, { cause: error });
      }
    }
  } catch (error) {
    migrationFailure = error;
    throw error;
  } finally {
    let cleanupFailure: unknown;
    if (client) {
      if (lockAcquired) {
        try {
          await client.query(MIGRATION_UNLOCK_SQL);
        } catch (error) {
          cleanupFailure = error;
        }
      }
      try {
        client.release();
      } catch (error) {
        cleanupFailure = error;
      }
    }
    try {
      await pool.end();
    } catch (error) {
      cleanupFailure ??= error;
    }
    if (!migrationFailure && cleanupFailure) {
      throw new Error("Database migration cleanup failed.", { cause: cleanupFailure });
    }
  }
}

export async function verifyMigrationLedgerReadOnly(
  databaseUrl: string,
  options: MigrationRunnerOptions = {}
): Promise<MigrationLedgerVerification> {
  let migrations: MigrationFile[];
  try {
    migrations = loadMigrationFiles(options.migrationsDir ?? path.join(__dirname, "migrations"));
  } catch {
    return { matched: 0, pending: 0, mismatch: "invalid_release" };
  }

  let pending = 0;
  try {
    const pool = options.createPool?.(databaseUrl) ?? new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 10_000,
      query_timeout: 20_000,
      statement_timeout: 15_000,
      lock_timeout: 2_000,
      idle_in_transaction_session_timeout: 30_000,
      keepAlive: true
    });
    let connectionFailed = false;
    const recordConnectionFailure = () => { connectionFailed = true; };
    try {
      pool.on?.("error", recordConnectionFailure);
      const client: MigrationClient = await pool.connect();
      // pg rejects pending queries and emits an error on a disconnected client.
      client.on?.("error", recordConnectionFailure);
      let transactionClosed = false;
      try {
        await client.query("BEGIN READ ONLY");
        validateMigrationLedgerSchema(await client.query(VALIDATE_MIGRATION_LEDGER_SQL));
        const rows = await client.query(READ_MIGRATION_LEDGER_SQL);
        const ledger = parseMigrationLedger(rows.rows ?? []);
        const recordedVersions = new Set(ledger.map((receipt) => receipt.version));
        pending = migrations.filter((migration) => !recordedVersions.has(migration.version)).length;
        const matched = verifyMigrationLedger(migrations, ledger).size;
        await client.query("COMMIT");
        transactionClosed = true;
        return { matched, pending };
      } catch (error) {
        if (error instanceof MigrationLedgerMismatch) {
          await client.query("ROLLBACK");
          transactionClosed = true;
        }
        throw error;
      } finally {
        // Destroy a failed connection to abort its read transaction without another query.
        client.release(!transactionClosed);
      }
    } finally {
      await pool.end();
      if (connectionFailed) throw new Error("Ledger verification connection failed.");
    }
  } catch (error) {
    if (error instanceof MigrationLedgerMismatch) {
      return { matched: error.matched, pending, mismatch: error.label };
    }
    return { matched: 0, pending: 0, mismatch: "verification_failed" };
  }
}

// CLI entry (`npm run migrate`, `node dist/db/migrate.js`). dotenv is loaded HERE, not at module
// scope, so importing runMigrations (src/server.ts, scripts/improvement-analysis-proof-server.ts,
// tests) never reads a working-directory .env as a side effect. src/server.ts loads dotenv itself.
// `dotenv/config` keeps the exact previous behavior, including DOTENV_CONFIG_* options.
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 0 || process.env.npm_config_verify !== undefined) {
    console.error("Usage: npm run migrate. For a read-only check, use npm run migrate:verify.");
    process.exitCode = 1;
  } else {
    require("dotenv/config");
    const config = loadConfig();
    if (!config.databaseUrl) {
      throw new Error("DATABASE_URL is required to run migrations.");
    }
    runMigrations(config.databaseUrl).catch((error) => {
      console.error(error instanceof Error ? error.message : "Migration failed.");
      process.exit(1);
    });
  }
}
