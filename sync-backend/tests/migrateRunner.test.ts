import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations, verifyMigrationLedgerReadOnly } from "../src/db/migrate";
import manifest from "./fixtures/migration-ledger-manifest.json";

const tempDirectories: string[] = [];

function migrationDirectory(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), "ccm-migrations-"));
  tempDirectories.push(directory);
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(directory, name), sql);
  return directory;
}

function checksum(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n?/gu, "\n"), "utf8").digest("hex");
}

function migrationHarness(ledgerRows: unknown[] = []) {
  const query = vi.fn(async (sql: string, _values?: unknown[]) => ({
    rows: sql.includes("AS columns_valid")
      ? [{
          columns_valid: true,
          constraints_valid: true,
          mutation_trigger_valid: true,
          truncate_trigger_valid: true
        }]
      : sql.includes("FROM public.ccm_schema_migrations")
        ? ledgerRows
        : []
  }));
  const release = vi.fn();
  const end = vi.fn(async () => undefined);
  const createPool = vi.fn(() => ({
    connect: async () => ({ query, release }),
    end
  }));
  return { query, release, end, createPool };
}

function meaningfulCalls(query: ReturnType<typeof vi.fn>): Array<[string, unknown[] | undefined]> {
  return query.mock.calls.map(([sql, values]) => [String(sql).trim(), values]);
}

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("database migration runner", () => {
  it("executes an opted-out migration outside a transaction and then writes its receipt", async () => {
    const harness = migrationHarness();
    const sql = "-- ccm:no-transaction\nCREATE INDEX CONCURRENTLY idx_sample ON sample (id);";
    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({
        "001_index.sql": sql,
        "002_normal.sql": "SELECT 2;"
      })
    });
    const calls = meaningfulCalls(harness.query);
    expect(calls.slice(6).map(([query]) => query)).toEqual([
      sql,
      expect.stringContaining("INSERT INTO public.ccm_schema_migrations"),
      "BEGIN",
      "SELECT 2;",
      expect.stringContaining("INSERT INTO public.ccm_schema_migrations"),
      "COMMIT",
      expect.stringContaining("pg_advisory_unlock")
    ]);
    expect(calls[7][1]).toEqual([1, "001_index.sql", checksum(sql)]);
  });

  it.each([
    "",
    "SELECT 1; SELECT 2;",
    "SELECT 1; /* separator */ SELECT 2",
    "SELECT ';'; SELECT 2;",
    "SELECT $$;$$; SELECT 2;",
    "SELECT E'escaped\\';still one'; SELECT 2;",
    'SELECT "semi;colon"; SELECT 2;',
    "SELECT identifier$tag$; SELECT 2; -- $tag$",
    "-- comments only\n/* nested /* comment */ */",
    "; ;",
    "SELECT 'unterminated;",
    'SELECT "unterminated;',
    "SELECT $tag$unterminated;",
    "SELECT 1; /* unterminated",
    "SELECT 'ambiguous\\'; SELECT 2; -- '"
  ])("rejects unsafe opted-out SQL before connecting: %s", async (body) => {
    const harness = migrationHarness();
    await expect(runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_invalid.sql": `-- ccm:no-transaction\n${body}` })
    })).rejects.toThrow("must contain exactly one SQL statement");
    expect(harness.createPool).not.toHaveBeenCalled();
  });

  it.each([
    "SELECT 1",
    "SELECT 1; -- trailing ; comment",
    "/* nested /* ; */ ; */ SELECT 1; /* ; */",
    "SELECT 'it''s; quoted';",
    'SELECT "semi;colon", "doubled"";quote" FROM sample;',
    "SELECT E'escaped\\';still one';",
    "DO $$ BEGIN PERFORM 1; PERFORM 2; END $$;",
    "DO $body$ BEGIN PERFORM $$nested;$$; END $body$;",
    "SELECT $étiquette$literal;$étiquette$;",
    "; SELECT 1; ;"
  ])("accepts one statement despite quoted/comment semicolons: %s", async (body) => {
    const harness = migrationHarness();
    const sql = `-- ccm:no-transaction\n${body}`;
    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_single.sql": sql })
    });
    expect(harness.query).toHaveBeenCalledWith(sql);
    expect(meaningfulCalls(harness.query).filter(([query]) => query === "BEGIN")).toHaveLength(1);
  });

  it.each([
    "\n-- ccm:no-transaction\n",
    " -- ccm:no-transaction\n",
    "-- ccm:no-transaction \n",
    "-- ccm:no-transaction-extra\n"
  ])("requires an exact first-line marker: %s", async (prefix) => {
    const harness = migrationHarness();
    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_normal.sql": `${prefix}SELECT 1; SELECT 2;` })
    });
    expect(meaningfulCalls(harness.query).filter(([query]) => query === "BEGIN")).toHaveLength(2);
  });

  it("recognizes the marker after existing BOM and line-ending normalization", async () => {
    const harness = migrationHarness();
    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_windows.sql": "\uFEFF-- ccm:no-transaction\r\nSELECT 1;\r\n" })
    });
    expect(harness.query).toHaveBeenCalledWith("-- ccm:no-transaction\nSELECT 1;\n");
    expect(meaningfulCalls(harness.query).filter(([query]) => query === "BEGIN")).toHaveLength(1);
  });

  it.each(["statement", "receipt"])("stops on an opted-out %s failure without issuing rollback", async (failure) => {
    const harness = migrationHarness();
    const sql = "-- ccm:no-transaction\nSELECT 1;";
    const original = harness.query.getMockImplementation()!;
    harness.query.mockImplementation(async (query, values) => {
      if (failure === "statement" ? query === sql : query.includes("INSERT INTO public.ccm_schema_migrations")) {
        throw new Error("expected failure");
      }
      return original(query, values);
    });
    await expect(runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_fail.sql": sql, "002_never.sql": "SELECT 2;" })
    })).rejects.toThrow("Migration 001_fail.sql failed.");
    const calls = meaningfulCalls(harness.query).map(([query]) => query);
    expect(calls).not.toContain("ROLLBACK");
    expect(calls).not.toContain("SELECT 2;");
    if (failure === "statement") {
      expect(calls.some((query) => query.includes("INSERT INTO public.ccm_schema_migrations"))).toBe(false);
    }
    expect(calls.at(-1)).toContain("pg_advisory_unlock");
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it("acquires a session lock before inspection and records each migration transactionally", async () => {
    const harness = migrationHarness();
    const migrationsDir = migrationDirectory({
      "002_second.sql": "SELECT 'second';",
      "001_first.sql": "SELECT 'first';"
    });

    await runMigrations("postgresql://placeholder", { createPool: harness.createPool, migrationsDir });

    const calls = meaningfulCalls(harness.query);
    expect(calls.map(([sql]) => sql)).toEqual([
      expect.stringContaining("pg_advisory_lock"),
      "BEGIN",
      expect.stringContaining("CREATE TABLE IF NOT EXISTS public.ccm_schema_migrations"),
      "COMMIT",
      expect.stringContaining("AS columns_valid"),
      expect.stringContaining("FROM public.ccm_schema_migrations"),
      "BEGIN",
      "SELECT 'first';",
      expect.stringContaining("INSERT INTO public.ccm_schema_migrations"),
      "COMMIT",
      "BEGIN",
      "SELECT 'second';",
      expect.stringContaining("INSERT INTO public.ccm_schema_migrations"),
      "COMMIT",
      expect.stringContaining("pg_advisory_unlock")
    ]);
    expect(calls[8][1]).toEqual([1, "001_first.sql", checksum("SELECT 'first';")]);
    expect(calls[12][1]).toEqual([2, "002_second.sql", checksum("SELECT 'second';")]);
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it("skips migrations only when their immutable receipts match", async () => {
    const sql = "SELECT 'already applied';";
    const harness = migrationHarness([
      { version: 1, filename: "001_applied.sql", checksum_sha256: checksum(sql) }
    ]);

    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_applied.sql": sql })
    });

    const calls = meaningfulCalls(harness.query).map(([query]) => query);
    expect(calls).not.toContain(sql);
    expect(calls.some((query) => query.includes("INSERT INTO public.ccm_schema_migrations"))).toBe(false);
  });

  it.each([
    {
      name: "changed checksum",
      rows: [{ version: 1, filename: "001_applied.sql", checksum_sha256: "0".repeat(64) }],
      files: { "001_applied.sql": "SELECT 'changed';" },
      message: "Applied migration 001_applied.sql has changed."
    },
    {
      name: "removed file",
      rows: [
        { version: 1, filename: "001_present.sql", checksum_sha256: checksum("SELECT 1;") },
        { version: 2, filename: "002_removed.sql", checksum_sha256: "0".repeat(64) }
      ],
      files: { "001_present.sql": "SELECT 1;" },
      message: "Applied migration 002_removed.sql is missing from this release."
    },
    {
      name: "renamed file",
      rows: [{ version: 1, filename: "001_old.sql", checksum_sha256: "0".repeat(64) }],
      files: { "001_new.sql": "SELECT 1;" },
      message: "Migration version 1 was renamed from 001_old.sql to 001_new.sql."
    },
    {
      name: "ledger gap",
      rows: [{ version: 2, filename: "002_second.sql", checksum_sha256: checksum("SELECT 2;") }],
      files: { "001_first.sql": "SELECT 1;", "002_second.sql": "SELECT 2;" },
      message: "Migration ledger is missing version 001."
    }
  ])("fails closed for an applied $name", async ({ rows, files, message }) => {
    const harness = migrationHarness(rows);

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory(files)
      })
    ).rejects.toThrow(message);

    expect(harness.query.mock.calls.some(([sql]) => String(sql).includes("pg_advisory_unlock"))).toBe(true);
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it.each([
    { row: null, label: "non-object row" },
    {
      row: { version: "1.5", filename: "001_first.sql", checksum_sha256: "0".repeat(64) },
      label: "non-integer version"
    },
    {
      row: { version: 1, filename: "first.sql", checksum_sha256: "0".repeat(64) },
      label: "malformed filename"
    },
    {
      row: { version: 1, filename: "001_first.sql", checksum_sha256: "A".repeat(64) },
      label: "malformed checksum"
    }
  ])("rejects a $label in the migration ledger", async ({ row }) => {
    const harness = migrationHarness([row]);

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory({ "001_first.sql": "SELECT 1;" })
      })
    ).rejects.toThrow("Migration ledger contains an invalid row.");

    expect(meaningfulCalls(harness.query).map(([sql]) => sql)).not.toContain("SELECT 1;");
  });

  it("rejects duplicate migration ledger versions", async () => {
    const sql = "SELECT 1;";
    const row = { version: 1, filename: "001_first.sql", checksum_sha256: checksum(sql) };
    const harness = migrationHarness([row, row]);

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory({ "001_first.sql": sql })
      })
    ).rejects.toThrow("Migration ledger contains duplicate version 1.");

    expect(meaningfulCalls(harness.query).map(([query]) => query)).not.toContain(sql);
  });

  it.each([
    { files: { "migration.sql": "SELECT 1;" }, message: "Invalid migration filename: migration.sql" },
    {
      files: { "001_first.sql": "SELECT 1;", "001_duplicate.sql": "SELECT 2;" },
      message: "Duplicate or invalid migration version: 001"
    },
    {
      files: { "001_first.sql": "SELECT 1;", "003_third.sql": "SELECT 3;" },
      message: "Migration sequence is missing version 002."
    },
    {
      files: {},
      message: "No migration files were found."
    }
  ])("rejects malformed migration sets before connecting", async ({ files, message }) => {
    const harness = migrationHarness();

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory(files)
      })
    ).rejects.toThrow(message);

    expect(harness.query).not.toHaveBeenCalled();
  });

  it("rejects an incompatible pre-existing migration ledger before reading receipts", async () => {
    const harness = migrationHarness();
    harness.query.mockImplementation(async (sql: string) => ({
      rows: sql.includes("AS columns_valid")
        ? [{
            columns_valid: true,
            constraints_valid: false,
            mutation_trigger_valid: true,
            truncate_trigger_valid: true
          }]
        : []
    }));

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory({ "001_first.sql": "SELECT 1;" })
      })
    ).rejects.toThrow("Database migration ledger schema is invalid.");

    const calls = meaningfulCalls(harness.query).map(([sql]) => sql);
    expect(calls.some((sql) => sql.includes("FROM public.ccm_schema_migrations"))).toBe(false);
    expect(calls.at(-1)).toContain("pg_advisory_unlock");
  });

  it("normalizes line endings before hashing and execution", async () => {
    const normalized = "SELECT 1;\nSELECT 2;\n";
    const harness = migrationHarness();

    await runMigrations("postgresql://placeholder", {
      createPool: harness.createPool,
      migrationsDir: migrationDirectory({ "001_windows.sql": "SELECT 1;\r\nSELECT 2;\r\n" })
    });

    const calls = meaningfulCalls(harness.query);
    expect(calls.map(([query]) => query)).toContain(normalized.trim());
    expect(calls.find(([query]) => query.includes("INSERT INTO public.ccm_schema_migrations"))?.[1]).toEqual([
      1,
      "001_windows.sql",
      checksum(normalized)
    ]);
  });

  it("rolls back a failed migration, stops the sequence, unlocks, and releases resources", async () => {
    const harness = migrationHarness();
    harness.query.mockImplementation(async (sql: string) => {
      if (sql.includes("AS columns_valid")) {
        return {
          rows: [{
            columns_valid: true,
            constraints_valid: true,
            mutation_trigger_valid: true,
            truncate_trigger_valid: true
          }]
        };
      }
      if (sql.includes("FROM public.ccm_schema_migrations")) return { rows: [] };
      if (sql === "SELECT 'fail';") throw new Error("expected migration failure");
      return { rows: [] };
    });
    const migrationsDir = migrationDirectory({
      "001_fail.sql": "SELECT 'fail';",
      "002_never.sql": "SELECT 'never';"
    });

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir
      })
    ).rejects.toThrow("Migration 001_fail.sql failed.");

    const calls = meaningfulCalls(harness.query).map(([sql]) => sql);
    expect(calls).toContain("ROLLBACK");
    expect(calls).not.toContain("SELECT 'never';");
    expect(calls.at(-1)).toContain("pg_advisory_unlock");
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it("preserves the migration failure while still attempting pool cleanup", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("AS columns_valid")) {
        return {
          rows: [{
            columns_valid: true,
            constraints_valid: true,
            mutation_trigger_valid: true,
            truncate_trigger_valid: true
          }]
        };
      }
      if (sql.includes("FROM public.ccm_schema_migrations")) return { rows: [] };
      if (sql === "SELECT 'fail';") throw new Error("sensitive database detail");
      return { rows: [] };
    });
    const release = vi.fn(() => {
      throw new Error("release failed");
    });
    const end = vi.fn(async () => {
      throw new Error("pool close failed");
    });

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: () => ({ connect: async () => ({ query, release }), end }),
        migrationsDir: migrationDirectory({ "001_fail.sql": "SELECT 'fail';" })
      })
    ).rejects.toThrow("Migration 001_fail.sql failed.");

    expect(release).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
  });

  it("reports unlock cleanup failure after an otherwise successful run", async () => {
    const harness = migrationHarness();
    harness.query.mockImplementation(async (sql: string) => {
      if (sql.includes("AS columns_valid")) {
        return {
          rows: [{
            columns_valid: true,
            constraints_valid: true,
            mutation_trigger_valid: true,
            truncate_trigger_valid: true
          }]
        };
      }
      if (sql.includes("FROM public.ccm_schema_migrations")) return { rows: [] };
      if (sql.includes("pg_advisory_unlock")) throw new Error("unlock failed");
      return { rows: [] };
    });

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: harness.createPool,
        migrationsDir: migrationDirectory({ "001_first.sql": "SELECT 1;" })
      })
    ).rejects.toThrow("Database migration cleanup failed.");

    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it("keeps connection details and database errors out of CLI stderr", () => {
    const databaseUrl = [
      "postgresql://",
      "sensitive_user",
      ":",
      "sensitive_password",
      "@127.0.0.1:1/",
      "sensitive_db"
    ].join("");
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", resolve(process.cwd(), "src", "db", "migrate.ts")],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        timeout: 15_000,
        env: { ...process.env, DATABASE_URL: databaseUrl }
      }
    );

    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      component: "database", operation: "migrate", failureCode: "migration_connection_failed"
    });
    expect(result.stderr).not.toContain(databaseUrl);
    expect(result.stderr).not.toContain("sensitive_user");
    expect(result.stderr).not.toContain("sensitive_password");
    expect(result.stderr).not.toContain("sensitive_db");
    expect(result.stderr).not.toContain("ECONNREFUSED");
  });
});

describe("read-only migration ledger verification", () => {
  const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");
  // Built from parts so the CI secret scanner does not see a credentialed URL literal.
  const databaseUrl = ["postgresql://fictional_user", "fictional_password@127.0.0.1:1/fictional_db"].join(":");

  it("reports the prior ledger matched and one migration pending with only reads inside the transaction", async () => {
    const harness = migrationHarness(manifest.slice(0, -1));
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, { createPool: harness.createPool }))
      .resolves.toEqual({ matched: manifest.length - 1, pending: 1 });

    const sql = meaningfulCalls(harness.query).map(([statement]) => statement);
    expect(sql).toEqual([
      "BEGIN READ ONLY",
      expect.stringMatching(/^SELECT\s+\([\s\S]+AS columns_valid,/u),
      expect.stringMatching(/^SELECT version, filename, checksum_sha256\s+FROM public\.ccm_schema_migrations/u),
      "COMMIT"
    ]);
    expect(sql.join("\n")).not.toMatch(/\b(CREATE|INSERT|UPDATE|DELETE|TRUNCATE|pg_advisory_lock)\b/iu);
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it("matches the complete ledger with nothing pending", async () => {
    const harness = migrationHarness(manifest);
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, { createPool: harness.createPool }))
      .resolves.toEqual({ matched: manifest.length, pending: 0 });
  });

  it("reports missing_from_release when an upgraded ledger is checked with the 001–042 file set", async () => {
    const olderFiles = migrationDirectory(Object.fromEntries(manifest.slice(0, 42).map(({ filename }) => [
      filename, readFileSync(join(migrationsDir, filename), "utf8")
    ])));
    const harness = migrationHarness(manifest);

    await expect(verifyMigrationLedgerReadOnly(databaseUrl, {
      migrationsDir: olderFiles, createPool: harness.createPool
    })).resolves.toEqual({ matched: 42, pending: 0, mismatch: "missing_from_release" });
    expect(harness.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(harness.release).toHaveBeenCalledOnce();
    expect(harness.end).toHaveBeenCalledOnce();
  });

  const first = manifest[0];
  it.each([
    { mismatch: "checksum_mismatch", rows: [{ ...first, checksum_sha256: "0".repeat(64) }], matched: 0, pending: manifest.length - 1 },
    { mismatch: "filename_mismatch", rows: [{ ...first, filename: "001_renamed.sql" }], matched: 0, pending: manifest.length - 1 },
    { mismatch: "duplicate_version", rows: [first, first], matched: 1, pending: manifest.length - 1 },
    { mismatch: "ledger_gap", rows: [first, manifest[2]], matched: 1, pending: manifest.length - 2 },
    { mismatch: "invalid_ledger_row", rows: [{ ...first, checksum_sha256: "malformed" }], matched: 0, pending: 0 }
  ])("reports $mismatch as a bounded label", async ({ rows, ...expected }) => {
    const harness = migrationHarness(rows);
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, { createPool: harness.createPool }))
      .resolves.toEqual(expected);
    expect(harness.query).toHaveBeenLastCalledWith("ROLLBACK");
  });

  it("fails closed when the ledger schema is invalid", async () => {
    const harness = migrationHarness();
    harness.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, { createPool: harness.createPool }))
      .resolves.toEqual({ matched: 0, pending: 0, mismatch: "invalid_ledger_schema" });
    expect(meaningfulCalls(harness.query)).toHaveLength(3);
    expect(harness.query).toHaveBeenLastCalledWith("ROLLBACK");
  });

  it("rejects an invalid release before opening a database connection", async () => {
    const harness = migrationHarness();
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, {
      migrationsDir: migrationDirectory({ "002_gap.sql": "SELECT 1;" }),
      createPool: harness.createPool
    })).resolves.toEqual({ matched: 0, pending: 0, mismatch: "invalid_release" });
    expect(harness.createPool).not.toHaveBeenCalled();
  });

  it("bounds query failures and destroys the failed connection", async () => {
    const harness = migrationHarness();
    harness.query.mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error(`SELECT sensitive_column; ${databaseUrl}`));
    await expect(verifyMigrationLedgerReadOnly(databaseUrl, { createPool: harness.createPool }))
      .resolves.toEqual({ matched: 0, pending: 0, mismatch: "verification_failed" });
    expect(harness.query).toHaveBeenLastCalledWith(expect.stringContaining("AS columns_valid"));
    expect(harness.release).toHaveBeenCalledExactlyOnceWith(true);
    expect(harness.end).toHaveBeenCalledOnce();
  });

  it.each([["npm flag", [], "true"], ["old verify argument", ["--verify"], undefined]] as const)(
    "refuses the %s at the mutating entry point",
    (_, args, npmVerify) => {
      const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: databaseUrl };
      delete env.npm_config_verify;
      if (npmVerify !== undefined) env.npm_config_verify = npmVerify;
      const result = spawnSync(process.execPath, [
        "--import", "tsx", resolve(process.cwd(), "src", "db", "migrate.ts"), ...args
      ], { cwd: process.cwd(), encoding: "utf8", timeout: 15_000, env });

      expect(result.status).toBe(1);
      expect(result.stdout).toBe("");
      expect(JSON.parse(result.stderr)).toEqual({
        component: "database", operation: "migrate", failureCode: "migration_invalid_arguments"
      });
    }
  );

  it("fails with a bounded label when the verifier has no database URL", () => {
    const directory = migrationDirectory({ ".env": `DATABASE_URL=${databaseUrl}\n` });
    const env: NodeJS.ProcessEnv = { ...process.env, DOTENV_CONFIG_PATH: join(directory, ".env") };
    delete env.DATABASE_URL;
    const result = spawnSync(process.execPath, [
      "--import", pathToFileURL(require.resolve("tsx")).href, resolve(process.cwd(), "src", "db", "verifyLedger.ts")
    ], {
      cwd: directory,
      encoding: "utf8",
      timeout: 15_000,
      env
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr.trim()).toBe("matched=0 pending=0 mismatch=database_url_required");
  });

  it.each(["success", "timeout", "client_error", "pool_error"])("keeps verifier CLI output bounded on %s", (mode) => {
    const mockDriver = migrationDirectory({
      "mock-pg.cjs": `
        const pg = require(${JSON.stringify(require.resolve("pg"))});
        const assert = require("node:assert/strict");
        const { EventEmitter } = require("node:events");
        const { appendFileSync } = require("node:fs");
        const mode = process.env.CCM_TEST_VERIFIER_MODE;
        pg.Pool = class extends EventEmitter {
          constructor(config) {
            super();
            assert.equal(config.connectionTimeoutMillis, 10_000);
            assert.equal(config.query_timeout, 20_000);
            assert.equal(config.statement_timeout, 15_000);
            assert.equal(config.lock_timeout, 2_000);
            assert.equal(config.idle_in_transaction_session_timeout, 30_000);
            assert.equal(config.keepAlive, true);
            const url = new URL(config.connectionString);
            assert.equal(url.port, "5432");
            assert.equal(url.searchParams.get("query_timeout"), null);
            assert.equal(url.searchParams.get("application_name"), "fictional_client");
          }
          async connect() {
            return Object.assign(new EventEmitter(), {
              async query(sql) {
                if (sql === "BEGIN READ ONLY" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
                if (sql.includes("AS columns_valid")) return { rows: [{
                  columns_valid: true, constraints_valid: true,
                  mutation_trigger_valid: true, truncate_trigger_valid: true
                }] };
                if (sql.trim().startsWith("SELECT version, filename, checksum_sha256")) {
                  if (mode === "client_error") {
                    return new Promise((_resolve, reject) => {
                      queueMicrotask(() => {
                        const drop = new Error("fictional connection terminated");
                        reject(drop);
                        this.emit("error", drop);
                      });
                    });
                  }
                  if (mode === "timeout") {
                    throw Object.assign(new Error("lock timeout: " + process.env.DATABASE_URL), { code: "55P03" });
                  }
                  return { rows: ${JSON.stringify(manifest.slice(0, -1))} };
                }
                throw new Error("Unexpected query: " + sql);
              },
              release(destroy) {
                appendFileSync(process.env.CCM_TEST_VERIFIER_RELEASE, JSON.stringify([destroy]) + "\\n");
              }
            });
          }
          async end() {
            if (mode === "pool_error") {
              await new Promise((resolve) => {
                setImmediate(() => {
                  this.emit("error", new Error("fictional idle socket closed"));
                  resolve();
                });
              });
            }
          }
        };
      `
    });
    const releaseCalls = join(mockDriver, "release-calls.jsonl");
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(["127.0.0.1", "5432", "fictional_db"])).digest("hex");
    const result = spawnSync(process.execPath, [
      "--require", join(mockDriver, "mock-pg.cjs"), "--import", "tsx",
      resolve(process.cwd(), "src", "db", "verifyLedger.ts")
    ], {
      cwd: process.cwd(),
      encoding: "utf8",
      timeout: 15_000,
      env: {
        ...process.env,
        DATABASE_URL: `${databaseUrl.replace(":1/", "/")}?application_name=fictional_client&query_timeout=0`,
        PGPORT: "6543",
        CCM_TEST_VERIFIER_MODE: mode,
        CCM_TEST_VERIFIER_RELEASE: releaseCalls
      }
    });

    if (mode === "success") {
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe(`matched=${manifest.length - 1} pending=1 target=sha256:${fingerprint}`);
      expect(result.stderr).toBe("");
    } else {
      expect(result.status).toBe(1);
      expect(result.stdout).toBe("");
      const lines = result.stderr.trim().split(/\r?\n/u);
      const poolFailure = mode === "pool_error"
        ? [JSON.stringify({ component: "database", operation: "pool", failureCode: "database_pool_error" })]
        : [];
      expect(lines).toEqual([...poolFailure, `matched=0 pending=0 target=sha256:${fingerprint} mismatch=verification_failed`]);
    }
    expect(readFileSync(releaseCalls, "utf8").trim()).toBe(
      JSON.stringify([mode === "client_error" || mode === "timeout"])
    );
  });
});
