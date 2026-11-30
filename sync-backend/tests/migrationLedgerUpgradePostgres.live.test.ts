import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client, Pool } from "pg";
import { describe, expect, it } from "vitest";
import { runMigrations, verifyMigrationLedgerReadOnly } from "../src/db/migrate";
import { releaseMigrationsDir, withMigrationSubsetDirectory } from "./helpers/migrationSubsetDirectory";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const scenarioTimeout = 60_000;

async function withScenarioDatabase(run: (url: string, client: Client) => Promise<void>): Promise<void> {
  // CI supplies its disposable loopback database. Local rehearsals must likewise use
  // an explicitly named loopback test database and a role with CREATEDB.
  const target = new URL(databaseUrl!);
  if (!["postgres:", "postgresql:"].includes(target.protocol) ||
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !/^\/ccm_(clinic_ci|[a-z0-9_]+_test)$/u.test(target.pathname) || target.search || target.hash) {
    throw new Error("Migration rehearsal requires a loopback CCM test database URL.");
  }

  const database = `ccm_upgrade_test_${randomUUID().replace(/-/gu, "")}`;
  const bootstrap = new Client({
    connectionString: target.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000
  });
  await bootstrap.connect();
  try {
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    try {
      target.pathname = `/${database}`;
      const client = new Client({
        connectionString: target.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000
      });
      try {
        await client.connect();
        await run(target.href, client);
      } finally {
        await client.end();
      }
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
}

function migrateThrough(url: string, version: number, statementTimeout = 15_000) {
  return withMigrationSubsetDirectory(version, (migrationsDir) => runMigrations(url, {
    migrationsDir,
    createPool: (connectionString) => {
      const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000, statement_timeout: statementTimeout, query_timeout: statementTimeout + 1_000 });
      pool.on("error", () => {});
      pool.on("connect", (client) => client.on("error", () => {}));
      return pool;
    }
  }));
}

async function receipts(client: Client) {
  const { rows } = await client.query<{
    version: number; filename: string; checksum_sha256: string; applied_at: string;
  }>(`
    SELECT version, filename, checksum_sha256, applied_at::text AS applied_at
    FROM public.ccm_schema_migrations ORDER BY version
  `);
  return rows;
}

async function feedIndex(client: Client) {
  const { rows } = await client.query(`
    SELECT indisvalid, indisready
    FROM pg_catalog.pg_index
    WHERE indexrelid = to_regclass('public.cdl_cases_sync_feed_idx')
      AND indrelid = 'public.cdl_cases'::regclass
  `);
  return rows;
}

async function seedCase(client: Client) {
  await client.query(`
    INSERT INTO public.cdl_cases (
      stable_id, case_date, direction, status, provider_name, patient_identifier,
      case_type, priority, lab_name, created_at, updated_at, update_source
    ) VALUES ($1, now(), 'Incoming', 'intake', 'Synthetic Provider', 'SYNTHETIC, S0001',
      'Synthetic Case', 'routine', 'Synthetic Lab', now(), now(), 'web')
  `, [randomUUID()]);
}

describe.skipIf(!databaseUrl)("PostgreSQL migration ledger upgrade and adoption", () => {
  it.each([38, 40, 42, 48, 49, 50, 51, 52])("upgrades ledger %i through 053 and preserves existing receipts", async (from) => {
    await withScenarioDatabase(async (url, client) => {
      await migrateThrough(url, from);
      if (from === 38) await seedCase(client);
      if (from === 50) {
        await client.query(`INSERT INTO doctor_contacts
          (stable_id, doctor_display_name, email_to, email_cc, send_daily_report,
           preferred_timezone, created_at, updated_at, update_source)
          VALUES ($1, 'Dr Fictional', 'doctor@example.test', 'report@example.test', false,
                  'America/Chicago', now(), now(), 'iphone')`, [randomUUID()]);
      }
      const before = await receipts(client);

      await migrateThrough(url, 53);
      const after = await receipts(client);
      expect(before).toHaveLength(from);
      expect(after.slice(0, from)).toEqual(before);
      expect(after.slice(from).map(({ version }) => version))
        .toEqual(Array.from({ length: 53 - from }, (_, index) => from + index + 1));
      expect(await feedIndex(client)).toEqual([{ indisvalid: true, indisready: true }]);
      if (from === 38) {
        const { rows } = await client.query("SELECT count(*)::int AS count FROM public.cdl_cases WHERE sync_xid IS NULL");
        expect(rows).toEqual([{ count: 1 }]);
      }
      if (from === 50) {
        const { rows } = await client.query("SELECT email, email_cc, practice, phone, sync_xid FROM doctor_contacts");
        expect(rows).toEqual([{ email: "doctor@example.test", email_cc: "report@example.test", practice: null, phone: null, sync_xid: null }]);
      }
      console.log(`upgrade_${from}_to_53 matched=${after.length} applied=${after.length - before.length}`);
    });
  }, scenarioTimeout);

  it("recovers from a failed concurrent build after dropping the invalid index", async () => {
    await withScenarioDatabase(async (url, client) => {
      await migrateThrough(url, 39);
      await seedCase(client);
      const before = await receipts(client);

      // A row-exclusive writer allows the index catalog entry to be committed, then
      // blocks the concurrent builder's wait for pre-existing writers.
      await client.query("BEGIN");
      try {
        await client.query("LOCK TABLE public.cdl_cases IN ROW EXCLUSIVE MODE");
        await expect(migrateThrough(url, 51, 4_000)).rejects.toMatchObject({ cause: { code: "57014" } });
      } finally {
        await client.query("ROLLBACK");
      }

      expect(await feedIndex(client)).toEqual([{ indisvalid: false, indisready: false }]);
      expect(await receipts(client)).toEqual(before);
      await expect(migrateThrough(url, 51)).rejects.toMatchObject({ cause: { code: "42P07" } });
      expect(await receipts(client)).toEqual(before);

      await client.query("DROP INDEX CONCURRENTLY public.cdl_cases_sync_feed_idx");
      await migrateThrough(url, 51);
      const after = await receipts(client);
      expect(after.slice(0, 39)).toEqual(before);
      expect(after.slice(39).map(({ version }) => version)).toEqual([40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51]);
      expect(await feedIndex(client)).toEqual([{ indisvalid: true, indisready: true }]);
      console.log(`invalid_index_recovery matched=${after.length} applied=${after.length - before.length}`);
    });
  }, scenarioTimeout);

  it.each([
    [45, "audit_events", "audit_events_action_timestamp_id_idx"],
    [46, "cdl_cases", "cdl_cases_archived_page_idx"],
    [47, "cdl_cases", "cdl_cases_active_page_idx"]
  ])("refuses to record %i over an invalid paging index", async (version, table, index) => {
    await withScenarioDatabase(async (url, client) => {
      await migrateThrough(url, version - 1);
      const before = await receipts(client);
      await client.query("BEGIN");
      try {
        await client.query(`LOCK TABLE public.${table} IN ROW EXCLUSIVE MODE`);
        await expect(migrateThrough(url, version, 4_000)).rejects.toMatchObject({ cause: { code: "57014" } });
      } finally {
        await client.query("ROLLBACK");
      }

      const label = String(version).padStart(3, "0");
      await expect(migrateThrough(url, version)).rejects.toMatchObject({
        cause: { message: expect.stringContaining(`Follow the migration ${label} recovery drill`) }
      });
      expect(await receipts(client)).toEqual(before);
      await client.query(`DROP INDEX CONCURRENTLY public.${index}`);
      await migrateThrough(url, version);
      expect((await receipts(client)).slice(0, version - 1)).toEqual(before);
      expect((await receipts(client)).at(-1)?.version).toBe(version);
    });
  }, scenarioTimeout);

  it("rejects a 052 ledger with a release ending at 042", async () => {
    await withScenarioDatabase(async (url, client) => {
      await migrateThrough(url, 52);
      const before = await receipts(client);
      await expect(migrateThrough(url, 42)).rejects.toMatchObject({ label: "missing_from_release", matched: 42 });
      expect(await receipts(client)).toEqual(before);
      console.log("missing_from_release matched=42 applied=0");
    });
  }, scenarioTimeout);

  it("rejects a persisted checksum from a different release", async () => {
    await withScenarioDatabase(async (url, client) => {
      // Generate a conflicting receipt with the real runner and the append-only
      // guards intact by applying a release with a harmless edited SQL comment.
      await withMigrationSubsetDirectory(1, async (migrationsDir) => {
        appendFileSync(join(migrationsDir, "001_init.sql"), "\n-- fictional alternate release\n");
        await runMigrations(url, { migrationsDir });
      });
      const before = await receipts(client);
      await expect(migrateThrough(url, 45)).rejects.toMatchObject({ label: "checksum_mismatch", matched: 0 });
      expect(await verifyMigrationLedgerReadOnly(url)).toMatchObject({ matched: 0, mismatch: "checksum_mismatch" });
      expect(await receipts(client)).toEqual(before);
      console.log("checksum_mismatch matched=0 applied=0");
    });
  }, scenarioTimeout);

  it("migrate:verify reports every current release receipt matched", async () => {
    await withScenarioDatabase(async (url, client) => {
      const count = readdirSync(releaseMigrationsDir).filter((filename) => /^\d{3}_.+\.sql$/u.test(filename)).length;
      await migrateThrough(url, count);
      const before = await receipts(client);
      expect(before).toHaveLength(count);
      const { stdout, stderr } = await promisify(execFile)(
        process.execPath, ["--import", "tsx", "src/db/verifyLedger.ts"],
        { env: { ...process.env, DATABASE_URL: url }, timeout: 20_000 }
      );
      expect(stderr).toBe("");
      expect(stdout.trim()).toMatch(new RegExp(`^matched=${count} pending=0 target=sha256:[0-9a-f]{64}$`, "u"));
      expect(await receipts(client)).toEqual(before);
      console.log(`verify_all_matched matched=${count} pending=0`);
    });
  }, scenarioTimeout);
});
