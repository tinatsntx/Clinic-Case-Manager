import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { executeMigrationFiles, transactionalMigrationSql } from "../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs";

const container = "0123456789abcdef0123456789abcdef";
const database = "caseproof_synthetic_upgrade_rehearsal";
const indexFile = "040_cdl_case_sync_feed_index.sql";
const indexSql = readFileSync(resolve("src/db/migrations", indexFile), "utf8").replace(/\r\n?/gu, "\n");
const indexDefinition = "CREATE INDEX cdl_cases_sync_feed_idx ON public.cdl_cases USING btree (COALESCE(sync_xid, '0'::xid8), stable_id)";
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function recordingExecutor(stdout = "") {
  return vi.fn(async (_args: string[], _input = "") => ({ code: 0, stdout, stderr: "" }));
}

async function executeFixture(sql: string, replay = false, filename = "001_fixture.sql", executor = recordingExecutor()) {
  await executeMigrationFiles(executor, container, database, [filename], {
    replay, readMigrationFile: async () => sql
  });
  return executor;
}

function realRunnerFixture(sql: string) {
  const migrationsDir = mkdtempSync(join(tmpdir(), "ccm-rehearsal-parity-"));
  directories.push(migrationsDir);
  writeFileSync(join(migrationsDir, "001_fixture.sql"), sql);
  const query = vi.fn(async (statement: string) => ({ rows: statement.includes("AS columns_valid")
    ? [{ columns_valid: true, constraints_valid: true, mutation_trigger_valid: true, truncate_trigger_valid: true }]
    : [] }));
  const createPool = vi.fn(() => ({ connect: async () => ({ query, release: vi.fn() }), end: async () => undefined }));
  return { query, createPool, run: () => runMigrations("postgresql://synthetic-unused", { migrationsDir, createPool }) };
}

describe("synthetic migration execution and replay", () => {
  it("executes actual 040 without BEGIN and preserves transactional raw execution and replay for unmarked files", async () => {
    const executor = recordingExecutor();
    const files = { "039_normal.sql": "SELECT 39; SELECT 40;", [indexFile]: indexSql };
    await executeMigrationFiles(executor, container, database, Object.keys(files), {
      readMigrationFile: async (name: keyof typeof files) => files[name]
    });
    expect(executor.mock.calls.map(([, sql]) => sql)).toEqual([
      transactionalMigrationSql(files["039_normal.sql"]), indexSql
    ]);
    expect(executor.mock.calls[1][1]).not.toMatch(/^BEGIN;/u);
    expect(executor.mock.calls[1][0]).toEqual(expect.arrayContaining([container, database]));
    await executeFixture(files["039_normal.sql"], true, "039_normal.sql", executor);
    expect(executor.mock.calls[2][1]).toBe(transactionalMigrationSql(files["039_normal.sql"]));
  });

  it("verifies valid, ready, exact 040 index definition on replay instead of rerunning CREATE INDEX", async () => {
    const executor = await executeFixture(indexSql, true, indexFile, recordingExecutor("t\n"));
    expect(executor).toHaveBeenCalledOnce();
    const sql = executor.mock.calls[0][1];
    expect(sql).toContain("FROM pg_catalog.pg_index");
    expect(sql).toContain("indexrelid = to_regclass('public.cdl_cases_sync_feed_idx')");
    expect(sql).toContain("indrelid = to_regclass('public.cdl_cases')");
    expect(sql).toContain("AND indisvalid AND indisready");
    expect(sql).toContain("pg_catalog.pg_get_indexdef(indexrelid) =");
    expect(sql).toContain(`'${indexDefinition.replace(/'/gu, "''")}'`);
    expect(sql).not.toContain("CREATE INDEX CONCURRENTLY");
    expect(sql).not.toContain("IF NOT EXISTS");
  });

  it.each([
    ["missing", false, true, true, indexDefinition],
    ["invalid", true, false, true, indexDefinition],
    ["not ready", true, true, false, indexDefinition],
    ["wrong definition", true, true, true, indexDefinition.replace("stable_id", "id")]
  ])("fails replay for an index that is %s", async (_label, exists, valid, ready, definition) => {
    const executor = recordingExecutor(exists && valid && ready && definition === indexDefinition ? "t\n" : "f\n");
    await expect(executeFixture(indexSql, true, indexFile, executor))
      .rejects.toThrow(`synthetic_migration_replay_index_mismatch:${indexFile}`);
    expect(executor).toHaveBeenCalledOnce();
    expect(executor.mock.calls[0][1]).not.toContain("CREATE INDEX CONCURRENTLY");
  });

  it.each(["", "true\n", "t\nf\n"])("fails closed on unexpected verification output %j", async (stdout) => {
    await expect(executeFixture(indexSql, true, indexFile, recordingExecutor(stdout)))
      .rejects.toThrow("synthetic_migration_replay_index_mismatch");
  });

  it.each([
    ["041_other.sql", indexSql],
    [indexFile, indexSql.replace("stable_id", "id")],
    [indexFile, "-- ccm:no-transaction\nSELECT 1;"]
  ])("rejects unsupported marked replay %s", async (filename, sql) => {
    const executor = recordingExecutor("t\n");
    await expect(executeFixture(sql, true, filename, executor)).rejects.toThrow("synthetic_migration_replay_unsupported");
    expect(executor).not.toHaveBeenCalled();
  });
});

describe("rehearsal parser parity with the production runner", () => {
  const validBodies = [
    "SELECT 1", "SELECT 1; -- trailing ; comment", "/* nested /* ; */ ; */ SELECT 1; /* ; */",
    "SELECT 'it''s; quoted';", 'SELECT "semi;colon", "doubled"";quote" FROM sample;',
    "SELECT E'escaped\\';still one';", "DO $$ BEGIN PERFORM 1; PERFORM 2; END $$;",
    "DO $body$ BEGIN PERFORM $$nested;$$; END $body$;", "SELECT $étiquette$literal;$étiquette$;", "; SELECT 1; ;"
  ];
  const invalidBodies = [
    "", "SELECT 1; SELECT 2;", "SELECT 1; /* separator */ SELECT 2", "SELECT ';'; SELECT 2;",
    "SELECT $$;$$; SELECT 2;", "SELECT E'escaped\\';still one'; SELECT 2;", 'SELECT "semi;colon"; SELECT 2;',
    "SELECT identifier$tag$; SELECT 2; -- $tag$", "-- comments only\n/* nested /* comment */ */", "; ;",
    "SELECT 'unterminated;", 'SELECT "unterminated;', "SELECT $tag$unterminated;", "SELECT 1; /* unterminated",
    "SELECT 'ambiguous\\'; SELECT 2; -- '"
  ];

  it.each(validBodies)("accepts the same single statement without a wrapper: %s", async (body) => {
    const sql = `-- ccm:no-transaction\n${body}`;
    const real = realRunnerFixture(sql);
    await real.run();
    const executor = await executeFixture(sql);
    expect(executor.mock.calls[0][1]).toBe(sql);
    expect(real.query.mock.calls.filter(([statement]) => statement === "BEGIN")).toHaveLength(1);
    expect(real.query).toHaveBeenCalledWith(sql);
  });

  it.each(invalidBodies)("rejects the same ambiguous or multiple statements before execution: %s", async (body) => {
    const sql = `-- ccm:no-transaction\n${body}`;
    const real = realRunnerFixture(sql);
    const executor = recordingExecutor();
    await expect(real.run()).rejects.toThrow("must contain exactly one SQL statement");
    await expect(executeFixture(sql, false, "001_fixture.sql", executor))
      .rejects.toThrow("synthetic_migration_nontransactional_statement_invalid");
    expect(real.createPool).not.toHaveBeenCalled();
    expect(executor).not.toHaveBeenCalled();
  });

  it.each(["\n-- ccm:no-transaction\n", " -- ccm:no-transaction\n", "-- ccm:no-transaction \n", "-- ccm:no-transaction-extra\n"])
    ("requires the same exact first-line marker: %j", async (prefix) => {
      const sql = `${prefix}SELECT 1; SELECT 2;`;
      const real = realRunnerFixture(sql);
      await real.run();
      const executor = await executeFixture(sql);
      expect(executor.mock.calls[0][1]).toBe(transactionalMigrationSql(sql));
      expect(real.query.mock.calls.filter(([statement]) => statement === "BEGIN")).toHaveLength(2);
    });

  it("normalizes BOM and CRLF identically before marker detection and execution", async () => {
    const source = "\uFEFF-- ccm:no-transaction\r\nSELECT 1;\r\n";
    const normalized = "-- ccm:no-transaction\nSELECT 1;\n";
    const real = realRunnerFixture(source);
    await real.run();
    const executor = await executeFixture(source);
    expect(executor.mock.calls[0][1]).toBe(normalized);
    expect(real.query).toHaveBeenCalledWith(normalized);
    expect(real.query.mock.calls.filter(([statement]) => statement === "BEGIN")).toHaveLength(1);
  });
});
