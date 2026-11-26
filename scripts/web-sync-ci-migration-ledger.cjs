#!/usr/bin/env node
// Clinic CI gate: run the BUILT migrator twice against a fresh, disposable
// clinic database, then prove the ccm_schema_migrations ledger is stable,
// matches every built migration file, and rejects UPDATE/DELETE/TRUNCATE.
//
// Run from sync-backend (so ./dist and ./node_modules/pg resolve):
//   DATABASE_URL=postgresql://<local-role>@127.0.0.1:<port>/<db> \
//     node ../scripts/web-sync-ci-migration-ledger.cjs
// Local loopback synthetic database only. Prints labels and counts, never
// connection strings or row payloads.
"use strict";

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const MIGRATION_FILENAME = /^(\d{3})_[a-z0-9_]+\.sql$/u;
// Same trigger SQLSTATE as ccm_block_schema_migration_mutation() in src/db/migrate.ts.
const APPEND_ONLY_SQLSTATE = "55000";
const LEDGER_MUTATIONS = Object.freeze([
  Object.freeze({ label: "UPDATE", sql: "UPDATE public.ccm_schema_migrations SET filename = filename WHERE version = 1" }),
  Object.freeze({ label: "DELETE", sql: "DELETE FROM public.ccm_schema_migrations WHERE version = 1" }),
  Object.freeze({ label: "TRUNCATE", sql: "TRUNCATE public.ccm_schema_migrations" })
]);
const READ_LEDGER_SQL =
  "SELECT version, filename, checksum_sha256, applied_at::text AS applied_at FROM public.ccm_schema_migrations ORDER BY version ASC";

// Mirrors normalizedMigrationSql() + sha256 in src/db/migrate.ts.
function migrationChecksum(source) {
  const normalized = String(source).replace(/^﻿/u, "").replace(/\r\n?/gu, "\n");
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

// Pure: [{filename, source}] -> ordered expected ledger rows.
function expectedLedgerFromFiles(files) {
  return files
    .filter(({ filename }) => filename.endsWith(".sql"))
    .map(({ filename, source }) => {
      const match = MIGRATION_FILENAME.exec(filename);
      if (!match) throw new Error(`Invalid migration filename: ${filename}`);
      return { version: Number(match[1]), filename, checksum: migrationChecksum(source) };
    })
    .sort((left, right) => left.version - right.version);
}

function expectedLedgerFromDirectory(migrationsDir) {
  const files = fs.readdirSync(migrationsDir)
    .filter((filename) => filename.endsWith(".sql"))
    .map((filename) => ({ filename, source: fs.readFileSync(path.join(migrationsDir, filename), "utf8") }));
  return expectedLedgerFromFiles(files);
}

// Pure: pg rows -> comparable ledger rows.
function normalizeLedgerRows(rows) {
  return rows.map((row) => ({
    version: Number(row.version),
    filename: String(row.filename),
    checksum: String(row.checksum_sha256),
    ...(row.applied_at === undefined || row.applied_at === null ? {} : { appliedAt: String(row.applied_at) })
  }));
}

const FILE_FIELDS = Object.freeze(["version", "filename", "checksum"]);
// A rerun must leave every receipt untouched, including when it was applied.
const RECEIPT_FIELDS = Object.freeze([...FILE_FIELDS, "appliedAt"]);

// Pure: ordered field comparison (file-derived fields by default). Returns problem labels.
function compareLedgerRows(expected, actual, context = "ledger", fields = FILE_FIELDS) {
  const problems = [];
  if (!Array.isArray(expected) || expected.length === 0) {
    problems.push(`${context}: expected ledger is empty`);
    return problems;
  }
  if (actual.length !== expected.length) {
    problems.push(`${context}: expected ${expected.length} rows, found ${actual.length}`);
  }
  const shared = Math.min(expected.length, actual.length);
  for (let index = 0; index < shared; index += 1) {
    for (const field of fields) {
      if (field === "appliedAt" && (!expected[index].appliedAt || !actual[index].appliedAt)) {
        problems.push(`${context}: row ${index + 1} appliedAt missing`);
      } else if (expected[index][field] !== actual[index][field]) {
        problems.push(`${context}: row ${index + 1} ${field} differs`);
      }
    }
  }
  expected.forEach((row, index) => {
    if (row.version !== index + 1) problems.push(`${context}: expected versions are not contiguous at row ${index + 1}`);
  });
  return problems;
}

// Pure: what a guarded mutation attempt must look like.
function mutationProblem(label, outcome) {
  if (outcome.succeeded) return `${label} on the migration ledger unexpectedly succeeded`;
  if (outcome.code !== APPEND_ONLY_SQLSTATE) {
    return `${label} on the migration ledger failed with SQLSTATE ${outcome.code ?? "unknown"}, expected ${APPEND_ONLY_SQLSTATE}`;
  }
  return null;
}

function loadPg() {
  const resolved = require.resolve("pg", {
    paths: [process.cwd(), path.resolve(__dirname, "..", "sync-backend")]
  });
  return require(resolved);
}

function parseArgs(argv) {
  const options = { migrator: "dist/db/migrate.js", migrationsDir: "dist/db/migrations" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--migrator") options.migrator = argv[++index];
    else if (arg === "--migrations-dir") options.migrationsDir = argv[++index];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function runMigrator(migrator, databaseUrl, attempt) {
  const result = spawnSync(process.execPath, [migrator], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`Built migrator run ${attempt} failed (exit ${result.status ?? result.signal}).`);
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required.");
  const url = new URL(databaseUrl);
  if (url.hostname !== "127.0.0.1" || url.password !== "") {
    throw new Error("Clinic ledger gate only runs against a password-less 127.0.0.1 disposable database.");
  }
  const options = parseArgs(process.argv.slice(2));
  const expected = expectedLedgerFromDirectory(options.migrationsDir);
  if (expected.length === 0) throw new Error("No built migration files were found.");

  const { Client } = loadPg();
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const problems = [];
  try {
    const fresh = await client.query("SELECT to_regclass('public.ccm_schema_migrations') IS NULL AS fresh");
    if (fresh.rows[0].fresh !== true) throw new Error("Clinic database is not fresh: the migration ledger already exists.");

    const readLedger = async () => normalizeLedgerRows((await client.query(READ_LEDGER_SQL)).rows);

    runMigrator(options.migrator, databaseUrl, 1);
    const first = await readLedger();
    problems.push(...compareLedgerRows(expected, first, "first run vs built files"));

    runMigrator(options.migrator, databaseUrl, 2);
    const second = await readLedger();
    problems.push(...compareLedgerRows(first, second, "rerun vs first run", RECEIPT_FIELDS));
    problems.push(...compareLedgerRows(expected, second, "rerun vs built files"));

    for (const mutation of LEDGER_MUTATIONS) {
      await client.query("BEGIN");
      let outcome;
      try {
        await client.query(mutation.sql);
        outcome = { succeeded: true };
      } catch (error) {
        outcome = { succeeded: false, code: error && error.code };
      } finally {
        await client.query("ROLLBACK");
      }
      const problem = mutationProblem(mutation.label, outcome);
      if (problem) problems.push(problem);
    }

    problems.push(...compareLedgerRows(second, await readLedger(), "after mutation attempts", RECEIPT_FIELDS));
  } finally {
    await client.end();
  }

  if (problems.length > 0) {
    console.error("Clinic migration ledger gate failed:");
    for (const problem of problems) console.error(`- ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `PASS: built migrator ran twice; ledger holds ${expected.length} ordered receipts matching ` +
    `${expected.length} built migration files; ${LEDGER_MUTATIONS.map((m) => m.label).join("/")} ` +
    `rejected with SQLSTATE ${APPEND_ONLY_SQLSTATE}.`
  );
}

module.exports = {
  APPEND_ONLY_SQLSTATE,
  FILE_FIELDS,
  LEDGER_MUTATIONS,
  RECEIPT_FIELDS,
  compareLedgerRows,
  expectedLedgerFromDirectory,
  expectedLedgerFromFiles,
  migrationChecksum,
  mutationProblem,
  normalizeLedgerRows
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Clinic migration ledger gate failed.");
    process.exitCode = 1;
  });
}
