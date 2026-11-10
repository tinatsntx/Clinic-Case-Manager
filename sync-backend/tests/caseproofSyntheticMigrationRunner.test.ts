import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { buildSyntheticMigrationRunnerScript } from "../../scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs";

const databaseUrl = "postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_upgrade_rehearsal";
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function harness(fixtures: Record<string, string>, failSql?: string) {
  const receipts: Array<{ version: number; filename: string; checksum_sha256: string }> = [];
  let inTransaction = false;
  const executions: Array<{ sql: string; inTransaction: boolean }> = [];
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    executions.push({ sql, inTransaction });
    if (sql === "BEGIN") inTransaction = true;
    if (sql === "COMMIT" || sql === "ROLLBACK") inTransaction = false;
    if (sql === failSql) throw new Error("synthetic migration failure");
    if (sql.includes("AS columns_valid")) {
      return { rows: [{ columns_valid: true, constraints_valid: true,
        mutation_trigger_valid: true, truncate_trigger_valid: true }] };
    }
    if (sql.includes("INSERT INTO public.ccm_schema_migrations")) {
      receipts.push({ version: Number(values?.[0]), filename: String(values?.[1]),
        checksum_sha256: String(values?.[2]) });
    }
    return { rows: sql.includes("FROM public.ccm_schema_migrations") ? [...receipts] : [] };
  });
  const createPool = vi.fn((_url: string) => ({
    connect: async () => ({ query, release: vi.fn() }),
    end: vi.fn(async () => undefined)
  }));
  const runner = vi.fn((url: string, options: { migrationsDir: string }) =>
    runMigrations(url, { ...options, createPool }));
  const copyFileSync = vi.fn((source: string, destination: string) => {
    expect(path.resolve(source)).toBe(path.resolve("dist/db/migrations", path.basename(source)));
    const sql = fixtures[path.basename(source)];
    if (sql === undefined) throw new Error(`Unexpected migration source: ${source}`);
    expect(temporaryDirectories).toContain(path.dirname(destination));
    fs.writeFileSync(destination, sql);
  });
  const rmSync = vi.fn((directory: string, options: fs.RmOptions) => {
    expect(temporaryDirectories).toContain(directory);
    fs.rmSync(directory, options);
  });
  const processStub = { env: { DATABASE_URL: "postgresql://forbidden-production.example/production" },
    cwd: () => process.cwd(), exitCode: 0, exit: vi.fn() };
  const consoleStub = { log: vi.fn(), error: vi.fn() };
  const requireStub = (id: string) => {
    if (id === "node:fs" || id === "fs") return {
      ...fs, copyFileSync, rmSync,
      mkdtempSync: (prefix: string) => {
        const directory = fs.mkdtempSync(prefix);
        temporaryDirectories.push(directory);
        return directory;
      }
    };
    if (id === "node:path" || id === "path") return path;
    if (id === "node:os" || id === "os") return os;
    if (id === "./dist/db/migrate" || id === "./dist/db/migrate.js") return { runMigrations: runner };
    throw new Error(`Unexpected require: ${id}`);
  };
  const execute = async (fileNames: string[]) => {
    await runInNewContext(buildSyntheticMigrationRunnerScript(fileNames), {
      require: requireStub, process: processStub, console: consoleStub
    });
  };
  return { execute, runner, createPool, receipts, executions, copyFileSync, rmSync, processStub, consoleStub };
}

describe("CaseProof synthetic production migration runner bridge", () => {
  it("uses the fixed rehearsal destination and honors 040 transaction opt-out and receipts on replay", async () => {
    const filenames = fs.readdirSync(path.resolve("src/db/migrations")).filter((name) => name.endsWith(".sql")).sort();
    expect(filenames).toHaveLength(40);
    const concurrentFilename = filenames[39];
    const concurrentSql = fs.readFileSync(path.resolve("src/db/migrations", concurrentFilename), "utf8").replace(/\r\n?/gu, "\n");
    const fixtures = Object.fromEntries(filenames.map((name, index) => [
      name, index === 39 ? concurrentSql : `SELECT ${index + 1};`
    ]));
    const h = harness(fixtures);
    await h.execute(filenames);
    await h.execute(filenames);

    expect(h.runner).toHaveBeenCalledTimes(2);
    expect(h.createPool.mock.calls.map(([url]) => url)).toEqual([databaseUrl, databaseUrl]);
    for (const [url, options] of h.runner.mock.calls) {
      expect(url).toBe(databaseUrl);
      expect(fs.existsSync(options.migrationsDir)).toBe(false);
    }
    expect(h.copyFileSync).toHaveBeenCalledTimes(80);
    expect(h.rmSync).toHaveBeenCalledTimes(2);
    expect(h.receipts).toHaveLength(40);
    expect(h.receipts[39]).toMatchObject({ version: 40, filename: concurrentFilename });
    expect(h.executions.filter(({ sql }) => sql === concurrentSql)).toEqual([
      { sql: concurrentSql, inTransaction: false }
    ]);
    expect(h.executions.filter(({ sql }) => sql === "SELECT 1;")).toEqual([
      { sql: "SELECT 1;", inTransaction: true }
    ]);
    expect(h.processStub.exitCode).toBe(0);
    expect(h.processStub.exit).not.toHaveBeenCalled();
  });

  it.each([
    [], ["001_normal.sql", "003_gap.sql"], ["002_no_baseline.sql"],
    ["001_one.sql", "001_duplicate.sql"], ["000_zero.sql"],
    ["../001_escape.sql"], ["001_bad.sql;process.exit(0)"], ["001_bad-name.sql"]
  ].map((fileNames) => [fileNames]))("rejects unsafe or noncontiguous selections: %j", (fileNames) => {
    expect(() => buildSyntheticMigrationRunnerScript(fileNames)).toThrow();
  });

  it("cleans only its temporary directory when the real runner fails", async () => {
    const h = harness({ "001_failure.sql": "SELECT 1;" }, "SELECT 1;");
    await h.execute(["001_failure.sql"]);
    expect(h.runner).toHaveBeenCalledTimes(1);
    expect(h.rmSync).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(h.runner.mock.calls[0][1].migrationsDir)).toBe(false);
    expect(h.receipts).toEqual([]);
    expect(h.processStub.exitCode === 1 || h.processStub.exit.mock.calls.some(([code]) => code === 1)).toBe(true);
  });
});
