import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";

const sql = readFileSync(
  resolve(process.cwd(), "src", "db", "migrations", "035_bounded_improvement_system.sql"),
  "utf8"
);

describe("bounded improvement migration", () => {
  it("creates account-scoped event, aggregate, evaluation, config, candidate, release, canary, and rollback structures", () => {
    for (const table of [
      "improvement_events",
      "improvement_daily_aggregates",
      "improvement_safety_signals",
      "improvement_evaluation_datasets",
      "improvement_evaluation_receipts",
      "improvement_workflow_configs",
      "improvement_candidates",
      "improvement_releases",
      "improvement_canary_assignments",
      "improvement_rollbacks"
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(sql).toContain("FOREIGN KEY (account_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
  });

  it("uses exact public version fields and fixed retention boundaries", () => {
    expect(sql).toContain("schema_version = 'ccm.improvementEvent.v1'");
    expect(sql).toContain("build_version text NOT NULL");
    expect(sql).toContain("configuration_version text NOT NULL");
    expect(sql).toContain("prompt_version text");
    expect(sql).toContain("model_label text");
    expect(sql).toContain("evaluator_version text");
    expect(sql).toContain("INTERVAL '90 days'");
    expect(sql).toContain("INTERVAL '13 months'");
    expect(sql).toContain("PRIMARY KEY (account_id, event_id)");
    expect(sql).toContain("expires_at = occurred_at + INTERVAL '90 days'");
    expect(sql).not.toContain("CURRENT_TIMESTAMP + INTERVAL '90 days'");
  });

  it("scopes evaluation datasets and receipts to an account", () => {
    const datasets = sql.slice(
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_datasets"),
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_receipts")
    );
    const receipts = sql.slice(
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_receipts"),
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_candidates")
    );
    expect(datasets).toContain("PRIMARY KEY (account_id, dataset_id)");
    expect(datasets).toContain("UNIQUE (account_id, dataset_version)");
    expect(receipts).toContain("PRIMARY KEY (account_id, receipt_id)");
    expect(receipts).toContain("FOREIGN KEY (account_id, dataset_id)");
    expect(receipts).toContain("REFERENCES improvement_evaluation_datasets (account_id, dataset_id)");
    expect(sql).toContain("FOREIGN KEY (account_id, evaluation_receipt_id)");
    expect(sql).toContain("REFERENCES improvement_evaluation_receipts (account_id, receipt_id)");
    expect(sql).toContain("FOREIGN KEY (account_id, baseline_config_version)");
  });

  it("does not alter legacy audit or provide arbitrary payload columns", () => {
    expect(sql).not.toMatch(/\b(?:ALTER|DROP|TRUNCATE)\s+(?:TABLE\s+)?audit_events\b/iu);
    for (const forbidden of [
      "raw_payload",
      "metadata json",
      "jsonb",
      "free_text",
      "patient_name",
      "ocr_text",
      "rx_text",
      "image_data",
      "raw_output",
      "prompt_text"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("keeps rollback-triggering signals in a separate internal table", () => {
    const eventTable = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_events"), sql.indexOf("CREATE INDEX IF NOT EXISTS improvement_events_account_occurred_idx"));
    for (const signal of [
      "configuration_safety_failed",
      "data_ambiguity_detected",
      "correction_regression_detected",
      "rework_regression_detected",
      "error_regression_detected",
      "abandonment_regression_detected"
    ]) {
      expect(eventTable).not.toContain(signal);
      expect(sql).toContain(signal);
    }
    expect(sql).toContain("ccm.improvementSafetySignal.v1");
  });
});

describe("improvement event receipt-anchored retention migration", () => {
  const retention = readFileSync(
    resolve(process.cwd(), "src", "db", "migrations", "041_improvement_event_receipt_retention.sql"),
    "utf8"
  );
  const statements = retention
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  it("replaces only the event expiry check, accepting 035 rows and receipt-anchored new rows", () => {
    expect(statements).toContain("ALTER TABLE improvement_events DROP CONSTRAINT IF EXISTS improvement_events_expiry;");
    expect(statements).toContain("ALTER TABLE improvement_events ADD CONSTRAINT improvement_events_expiry CHECK (");
    expect(statements).toContain("expires_at = occurred_at + INTERVAL '90 days'");
    expect(statements).toContain("OR expires_at = GREATEST(occurred_at, received_at) + INTERVAL '90 days'");
    // Exactly the two ALTERs plus the two SET LOCAL guards; no other table or object is touched.
    expect(statements.match(/\bALTER TABLE\b/giu)).toHaveLength(2);
    expect(statements.match(/\bALTER TABLE improvement_events\b/gu)).toHaveLength(2);
    expect(statements).not.toMatch(/\b(?:CREATE|ALTER\s+COLUMN|ADD\s+COLUMN|RENAME)\b/iu);
  });

  it("fails fast on lock contention instead of queueing behind ingest", () => {
    expect(statements).toContain("SET LOCAL lock_timeout = '5s';");
    expect(statements).toContain("SET LOCAL statement_timeout = '30s';");
    // Transactional (not opted out), so DROP and ADD commit together or not at all.
    expect(retention.split("\n", 1)[0]).not.toBe("-- ccm:no-transaction");
  });

  it("never rewrites, deletes, or extends existing rows", () => {
    expect(statements).not.toMatch(/\b(?:UPDATE|DELETE|TRUNCATE|INSERT)\b/iu);
    expect(statements).not.toMatch(/\bDROP\s+(?:TABLE|COLUMN|INDEX)\b/iu);
    expect(statements).not.toContain("CURRENT_TIMESTAMP");
  });

  // The CHECK admits exactly two expiry forms. Evaluated here on synthetic timestamps with the same
  // arithmetic (the real-PostgreSQL check, including a rejected third form, is in the local proof).
  const dayMs = 24 * 60 * 60 * 1_000;
  const admitted = (occurredAt: number, receivedAt: number, expiresAt: number) =>
    expiresAt === occurredAt + 90 * dayMs || expiresAt === Math.max(occurredAt, receivedAt) + 90 * dayMs;
  it.each([
    ["a legacy 035 row (occurred + 90 days)", 0, 1 * dayMs, 90 * dayMs, true],
    ["a receipt-anchored row for a 120-day-old event", 0, 120 * dayMs, 210 * dayMs, true],
    ["a receipt-anchored row for a fresh event", 10 * dayMs, 10 * dayMs, 100 * dayMs, true],
    ["a row extended past both forms", 0, 120 * dayMs, 211 * dayMs, false],
    ["a row expiring before occurred + 90 days", 0, 0, 89 * dayMs, false]
  ])("admits %s", (_label, occurredAt, receivedAt, expiresAt, expected) => {
    expect(admitted(occurredAt, receivedAt, expiresAt)).toBe(expected);
  });
});

describe("migration runner ordering for 041 (release branch vs main)", () => {
  const directories: string[] = [];
  afterEach(() => {
    for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
  });
  function directoryWith(versions: number[]): string {
    const directory = mkdtempSync(join(tmpdir(), "ccm-improvement-041-order-"));
    directories.push(directory);
    for (const version of versions) {
      writeFileSync(join(directory, `${String(version).padStart(3, "0")}_synthetic_step.sql`), `SELECT ${version};`);
    }
    return directory;
  }
  function harness(appliedThrough: number, directory: string) {
    const ledger = Array.from({ length: appliedThrough }, (_, index) => {
      const version = index + 1;
      const filename = `${String(version).padStart(3, "0")}_synthetic_step.sql`;
      return {
        version,
        filename,
        checksum_sha256: createHash("sha256").update(readFileSync(join(directory, filename), "utf8"), "utf8").digest("hex")
      };
    });
    const query = vi.fn(async (statement: string) => ({
      rows: statement.includes("AS columns_valid")
        ? [{ columns_valid: true, constraints_valid: true, mutation_trigger_valid: true, truncate_trigger_valid: true }]
        : statement.includes("FROM public.ccm_schema_migrations")
          ? ledger
          : []
    }));
    const createPool = vi.fn(() => ({ connect: async () => ({ query, release: vi.fn() }), end: async () => undefined }));
    return { query, createPool };
  }
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

  it("refuses a release that ships 041 without 039/040: versions must be gapless, before any connection", async () => {
    const directory = directoryWith([...range(1, 38), 41]);
    const { createPool } = harness(0, directory);
    await expect(runMigrations("postgresql://synthetic-unused", { migrationsDir: directory, createPool })).rejects.toThrow(
      "Migration sequence is missing version 039."
    );
    expect(createPool).not.toHaveBeenCalled();
  });

  it("on main, a database at 038 (the bd83734 schema) applies 039, 040, then 041 in version order", async () => {
    const directory = directoryWith(range(1, 41));
    const { query, createPool } = harness(38, directory);
    await runMigrations("postgresql://synthetic-unused", { migrationsDir: directory, createPool });
    const applied = query.mock.calls.map(([statement]) => String(statement)).filter((statement) => /^SELECT \d+;$/u.test(statement));
    expect(applied).toEqual(["SELECT 39;", "SELECT 40;", "SELECT 41;"]);
  });
});

describe("improvement event replay-key migration (042)", () => {
  const replay = readFileSync(resolve(process.cwd(), "src", "db", "migrations", "042_improvement_event_replay_keys.sql"), "utf8");
  const statements = replay
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  it("adds one account-scoped key table (event UUID + enum-only fingerprint) with both retention bounds", () => {
    expect(statements).toContain("CREATE TABLE IF NOT EXISTS improvement_event_replay_keys (");
    expect(statements).toContain("PRIMARY KEY (account_id, event_id)");
    expect(statements).toContain("FOREIGN KEY (account_id, account_kind, synthetic)");
    expect(statements).toContain("REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT");
    expect(statements).toContain("event_fingerprint char(64) NOT NULL CHECK (event_fingerprint ~ '^[0-9a-f]{64}$')");
    expect(statements).toContain("raw_expires_at timestamptz NOT NULL");
    expect(statements).toContain("aggregate_expires_on date NOT NULL");
    // No event content: only ids, fingerprint, retention bounds, and the account FK columns.
    const table = statements.slice(statements.indexOf("CREATE TABLE"), statements.indexOf(");", statements.indexOf("CREATE TABLE")));
    for (const column of ["workflow_run_id", "contributor_hash", "event_type", "configuration_version", "role_class", "occurred_at"]) {
      expect(table).not.toContain(column);
    }
  });

  it("is additive: backfills keys from existing events with their exact raw and aggregate expiry, rewriting nothing", () => {
    expect(statements).toMatch(
      /INSERT INTO improvement_event_replay_keys \([\s\S]*SELECT account_id, account_kind, synthetic, event_id, event_fingerprint, expires_at,\s+\(occurred_at::date \+ INTERVAL '13 months'\)::date\s+FROM improvement_events\s+ON CONFLICT \(account_id, event_id\) DO NOTHING\s+RETURNING event_id\s+\), raw_coverage AS \(/u
    );
    // The FK's referential actions are the only UPDATE/DELETE words; no statement rewrites or deletes.
    const withoutFkActions = statements.replace("ON UPDATE RESTRICT ON DELETE RESTRICT", "");
    expect(withoutFkActions).not.toMatch(/\b(?:UPDATE|DELETE|TRUNCATE|ALTER|DROP|RENAME)\b/iu);
    expect(statements.match(/\bCREATE\b/gu)).toHaveLength(2);
    expect(statements).toContain("SET LOCAL lock_timeout = '5s';");
    expect(replay.split("\n", 1)[0]).not.toBe("-- ccm:no-transaction");
  });

  it("runs the backfill and the cutover coverage check as ONE statement and refuses uncovered retained aggregates", () => {
    // One DO block holds both, so the coverage check reads the same snapshot the backfill copied
    // keys from: a raw row pruned between two statements could not slip through uncovered.
    const block = statements.slice(statements.indexOf("DO $replay_key_cutover$"), statements.lastIndexOf("$replay_key_cutover$;"));
    expect(block).toMatch(/^DO \$replay_key_cutover\$\nDECLARE[\s\S]*BEGIN\n {2}WITH backfill AS \(\n {4}INSERT INTO improvement_event_replay_keys/u);
    expect(statements.match(/INSERT INTO improvement_event_replay_keys/gu)).toHaveLength(1);
    expect(block).toContain("SELECT COUNT(*) INTO uncovered_aggregate_rows");
    // Every retained aggregate row must be covered by at least its count of raw rows with the same
    // account, occurred day, and all eight key dimensions; an expired aggregate is never written again.
    for (const column of ["account_id", "aggregate_day", "app_surface", "workflow", "stage", "event_type", "role_class", "outcome_code", "error_code"]) {
      expect(block).toContain(`raw.${column} = aggregate.${column}`);
    }
    expect(block).toContain("occurred_at::date AS aggregate_day");
    expect(block).toContain("WHERE aggregate.expires_on > CURRENT_DATE");
    expect(block).toContain("AND aggregate.event_count > COALESCE(raw.raw_event_count, 0);");
    // Refuses (whole migration rolls back) with a non-identifying message: a row count only.
    expect(block).toMatch(/IF uncovered_aggregate_rows > 0 THEN\s+RAISE EXCEPTION 'migration 042 refused: % retained improvement daily aggregate row\(s\) count events whose raw rows were already pruned, so their replay keys cannot be recovered', uncovered_aggregate_rows\s+USING ERRCODE = 'check_violation',/u);
    const raise = block.slice(block.indexOf("RAISE EXCEPTION"), block.indexOf("END IF;"));
    expect(raise).not.toMatch(/account_id|event_id|aggregate_day|display_name|::text/u);
    // The documented recovery the hint names exists.
    const docs = readFileSync(resolve(process.cwd(), "..", "docs", "bounded-continuous-improvement.md"), "utf8");
    expect(block).toContain('HINT = \'See docs/bounded-continuous-improvement.md, "Migration 042 cutover".\'');
    expect(docs).toContain("### Migration 042 cutover");
  });

  it("applies after 041 on a database at 038 (gapless 039..042)", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ccm-improvement-042-order-"));
    try {
      for (let version = 1; version <= 42; version += 1) {
        writeFileSync(join(directory, `${String(version).padStart(3, "0")}_synthetic_step.sql`), `SELECT ${version};`);
      }
      const ledger = Array.from({ length: 38 }, (_, index) => {
        const filename = `${String(index + 1).padStart(3, "0")}_synthetic_step.sql`;
        return {
          version: index + 1,
          filename,
          checksum_sha256: createHash("sha256").update(readFileSync(join(directory, filename), "utf8"), "utf8").digest("hex")
        };
      });
      const query = vi.fn(async (statement: string) => ({
        rows: statement.includes("AS columns_valid")
          ? [{ columns_valid: true, constraints_valid: true, mutation_trigger_valid: true, truncate_trigger_valid: true }]
          : statement.includes("FROM public.ccm_schema_migrations")
            ? ledger
            : []
      }));
      const createPool = vi.fn(() => ({ connect: async () => ({ query, release: vi.fn() }), end: async () => undefined }));
      await runMigrations("postgresql://synthetic-unused", { migrationsDir: directory, createPool });
      const applied = query.mock.calls.map(([statement]) => String(statement)).filter((statement) => /^SELECT \d+;$/u.test(statement));
      expect(applied).toEqual(["SELECT 39;", "SELECT 40;", "SELECT 41;", "SELECT 42;"]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
