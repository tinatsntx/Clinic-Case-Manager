/**
 * Live PostgreSQL integration test for PostgresImprovementStore.getFrictionDigest.
 *
 * Skipped unless CLINIC_POSTGRES_TEST_DATABASE_URL or IMPROVEMENT_TEST_DATABASE_URL is set. Point it only at a
 * disposable database that holds synthetic data: the test runs every
 * migration, creates two synthetic `demo` accounts per scenario (random UUIDs),
 * inserts synthetic improvement events and workflow configs, and deletes those
 * rows again in afterAll.
 *
 *   IMPROVEMENT_TEST_DATABASE_URL=<disposable synthetic database URL> \
 *     npx vitest run tests/improvementFrictionDigestPostgres.live.test.ts
 *
 * All windows and timestamps are derived from the database clock, so the test
 * does not depend on the runner's timezone or clock skew.
 *
 * Besides bucketing, expiry, tenancy, and transaction checks, it runs live
 * versions of the differencing scenarios in
 * improvementFrictionDigestDifferencing.test.ts: day and week digests of one
 * week, and periods against every breakdown family, must be sums of the same
 * released base cells (one UTC day x one full label tuple, >= 5 distinct
 * contributor hashes).
 */
import { createHash, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import {
  frictionDigestForbiddenKeys,
  improvementFrictionDigestBucketCapacity,
  resolveImprovementFrictionDigestWindow,
  type ImprovementFrictionDigest,
  type ImprovementFrictionDigestWindow
} from "../src/platform/improvementContracts";
import type { ImprovementAccountScope } from "../src/platform/improvementStore";
import {
  frictionDigestQualifiedBucketSql,
  frictionDigestSnapshotSql,
  PostgresImprovementStore,
  type ImprovementConnectionProvider,
  type ImprovementTransactionClient
} from "../src/platform/postgresImprovementStore";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL ?? process.env.IMPROVEMENT_TEST_DATABASE_URL;
const readOnlyBegin = "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY";
const dayMs = 24 * 60 * 60 * 1_000;
const hourMs = 60 * 60 * 1_000;

const uuidLabel = "10000000-0000-4000-8000-000000000001";
const hashLabel = "0123456789abcdef".repeat(4);
const timestampLabel = "2026-11-25T14:30:00.000Z";

type Row = Record<string, unknown>;

interface EventLabels {
  app_surface: string;
  workflow: string;
  stage: string;
  event_type: string;
  outcome_code: string;
  error_code: string;
  field_key: string | null;
  disposition: string | null;
  confidence_band: string | null;
  duration_bucket: string;
  build_version: string;
  configuration_version: string;
}

const parseMiss: EventLabels = Object.freeze({
  app_surface: "iphone",
  workflow: "case_import",
  stage: "parse",
  event_type: "parser_missed_field",
  outcome_code: "partial",
  error_code: "none",
  field_key: "shade",
  disposition: "missing",
  confidence_band: "not_provided",
  duration_bucket: "1s_to_5s",
  build_version: "20400",
  configuration_version: "bounded.v1"
});
const toothCorrection: EventLabels = Object.freeze({
  app_surface: "iphone",
  workflow: "case_import",
  stage: "human_check",
  event_type: "field_corrected",
  outcome_code: "human_override",
  error_code: "none",
  field_key: "tooth",
  disposition: "corrected",
  confidence_band: "medium",
  duration_bucket: "15s_to_30s",
  build_version: "20400",
  configuration_version: "bounded.v1"
});
const syncTimeout: EventLabels = Object.freeze({
  app_surface: "web",
  workflow: "sync",
  stage: "transport",
  event_type: "sync_failed",
  outcome_code: "retryable_failure",
  error_code: "timeout",
  field_key: null,
  disposition: null,
  confidence_band: null,
  duration_bucket: "5s_to_15s",
  build_version: "web.local",
  configuration_version: "bounded.v1"
});

const parseMissPeriod = {
  appSurface: "iphone",
  workflow: "case_import",
  stage: "parse",
  eventType: "parser_missed_field",
  outcomeCode: "partial",
  errorCode: "none"
};
const shadeField = { eventType: "parser_missed_field", fieldKey: "shade", disposition: "missing", confidenceBand: "not_provided" };
const parseBuild = {
  buildVersion: "20400",
  configurationVersion: "bounded.v1",
  eventType: "parser_missed_field",
  outcomeCode: "partial",
  errorCode: "none"
};
const allFlags = (value: boolean) => ({ periods: value, fieldFriction: value, durations: value, builds: value });
const parseTriple = { workflow: "case_import", stage: "parse", eventType: "parser_missed_field" };
const parseEventType = { eventType: "parser_missed_field" };
const rollupFamilies = ["fieldFriction", "durations", "builds"] as const;

/** A response row; the digest interfaces have no index signature, so helpers take plain objects. */
type ResponseRow = object;
const nonLabelKeys = new Set(["periodStart", "eventCount", "publishedBuckets"]);

function labelKey(row: ResponseRow): string {
  return JSON.stringify(
    Object.entries(row)
      .filter(([key]) => !nonLabelKeys.has(key))
      .sort(([left], [right]) => (left < right ? -1 : 1))
  );
}

/** Period event counts per (ISO week Monday, period labels). */
function periodSumsByWeek(result: ImprovementFrictionDigest): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const row of result.periods) {
    const day = Math.floor(Date.parse(`${row.periodStart}T00:00:00.000Z`) / dayMs);
    const key = `${day - ((weekday(day) + 6) % 7)} ${labelKey(row)}`;
    sums[key] = (sums[key] ?? 0) + row.eventCount;
  }
  return sums;
}

/** Rollup event counts per label set. */
function rollupSums(result: ImprovementFrictionDigest, family: (typeof rollupFamilies)[number]): Record<string, number> {
  const sums: Record<string, number> = {};
  const rows: readonly ResponseRow[] = result.rollups[family];
  for (const row of rows) {
    sums[labelKey(row)] = (sums[labelKey(row)] ?? 0) + Number((row as Record<string, unknown>).eventCount);
  }
  return sums;
}

function sumMatching(rows: readonly ResponseRow[], labels: Readonly<Record<string, unknown>>): number {
  return rows
    .filter((row) => Object.entries(labels).every(([key, value]) => (row as Record<string, unknown>)[key] === value))
    .reduce((total, row) => total + Number((row as Record<string, unknown>).eventCount), 0);
}

const insertEventSql = `INSERT INTO improvement_events (
  account_id, account_kind, synthetic, event_id, workflow_run_id, event_fingerprint,
  occurred_at, received_at, expires_at, contributor_hash, role_class,
  app_surface, workflow, stage, event_type, app_version, build_version, configuration_version,
  field_key, disposition, confidence_band, outcome_code, error_code, event_count, duration_bucket,
  prompt_version, parser_version, model_label, evaluator_version
) VALUES (
  $1, 'demo', true, $2, $3, $4,
  $5::timestamptz, $5::timestamptz, $5::timestamptz + INTERVAL '90 days', $6, 'admin',
  $7, $8, $9, $10, '624', $11, $12,
  $13, $14, $15, $16, $17, $18, $19,
  'prompt.v1', 'parser.v1', 'safe-model.v1', NULL
)`;

function contributor(n: number): string {
  return createHash("sha256").update(`synthetic-friction-digest-live-contributor-${n}`).digest("hex");
}

function range(first: number, last: number): number[] {
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

function dateOf(epochDay: number): string {
  return new Date(epochDay * dayMs).toISOString().slice(0, 10);
}

function instant(epochDay: number, time: string): string {
  return `${dateOf(epochDay)}T${time}Z`;
}

function weekday(epochDay: number): number {
  return new Date(epochDay * dayMs).getUTCDay();
}

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

function assertPrivacySafeDigest(digest: ImprovementFrictionDigest): void {
  const body = JSON.stringify(digest);
  const forbidden = new Set<string>(frictionDigestForbiddenKeys);
  expect(collectKeys(digest).filter((key) => forbidden.has(key) || key.includes("_"))).toEqual([]);
  for (const literal of ["safe-model.v1", "prompt.v1", "parser.v1", uuidLabel, hashLabel, timestampLabel]) {
    expect(body).not.toContain(literal);
  }
  expect(body).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}/u);
  expect(body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu);
  expect(body).not.toMatch(/[0-9a-f]{32,}/iu);
  if (digest.suppressed) {
    expect(digest).toMatchObject({ publishedBucketCount: 0, totalEventCount: null, periods: [], hasSuppressedGroups: null });
    return;
  }
  expect(digest.publishedBucketCount).toBeLessThanOrEqual(improvementFrictionDigestBucketCapacity(digest.window));
  expect(digest.totalEventCount).toBe(digest.periods.reduce((total, period) => total + period.eventCount, 0));
  for (const period of digest.periods) expect(period.eventCount).toBeGreaterThanOrEqual(5);
  for (const rows of Object.values(digest.rollups)) {
    for (const row of rows) expect(row.eventCount).toBeGreaterThanOrEqual(5 * row.publishedBuckets);
  }
}

interface RecordedStatement {
  text: string;
  values?: unknown[];
  rows: Row[];
}

type StatementHook = (client: PoolClient, statement: RecordedStatement) => Promise<void>;

/** Passes every statement through to a real pg connection and records it. */
class RecordingProvider implements ImprovementConnectionProvider {
  readonly statements: RecordedStatement[] = [];
  releases = 0;

  constructor(
    private readonly pool: Pool,
    private readonly afterStatement?: StatementHook
  ) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Row[] }> {
    const result = await this.pool.query(text, values);
    return { rows: result.rows as Row[] };
  }

  async connect(): Promise<ImprovementTransactionClient> {
    const client = await this.pool.connect();
    return {
      query: async (text: string, values?: unknown[]) => {
        const result = await client.query(text, values);
        const statement = { text, values, rows: result.rows as Row[] };
        this.statements.push(statement);
        await this.afterStatement?.(client, statement);
        return { rows: statement.rows };
      },
      release: () => {
        this.releases += 1;
        client.release();
      }
    };
  }
}

describe.skipIf(!databaseUrl)("PostgresImprovementStore.getFrictionDigest against live PostgreSQL (synthetic data)", () => {
  let pool: Pool;
  let dbNow: Date;
  let today: number;
  let lastSunday: number;
  const createdAccounts: string[] = [];

  /** Monday of the k-th most recent complete ISO week (k = 0 is the last completed week). */
  const weekMonday = (k: number) => lastSunday - 6 - 7 * k;

  function window(query: Record<string, string>): ImprovementFrictionDigestWindow {
    const resolved = resolveImprovementFrictionDigestWindow(query, dbNow);
    if (!resolved) throw new Error(`live fixture window is invalid: ${JSON.stringify(query)}`);
    return resolved;
  }

  function scope(accountId: string): ImprovementAccountScope {
    return Object.freeze({
      accountId,
      accountKind: "demo",
      userId: "synthetic-live-digest-admin",
      membershipRole: "admin",
      synthetic: true
    });
  }

  async function addConfig(accountId: string, configVersion: string): Promise<void> {
    await pool.query(
      `INSERT INTO improvement_workflow_configs
         (account_id, account_kind, synthetic, config_version, layout_density, default_tab, default_sort, workflow_presentation)
       VALUES ($1, 'demo', true, $2, 'comfortable', 'overview', 'updated_desc', 'standard')
       ON CONFLICT DO NOTHING`,
      [accountId, configVersion]
    );
  }

  async function createTenant(): Promise<string> {
    const accountId = randomUUID();
    await pool.query(
      `INSERT INTO caseproof_accounts (id, kind, display_name, environment, synthetic, status, created_at, updated_at)
       VALUES ($1, 'demo', 'Synthetic friction digest live test', 'test', true, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [accountId]
    );
    createdAccounts.push(accountId);
    await addConfig(accountId, "bounded.v1");
    return accountId;
  }

  async function seedCell(
    accountId: string,
    at: string,
    contributors: readonly number[],
    labels: EventLabels = parseMiss,
    eventCount = 1,
    queryable: { query(text: string, values: unknown[]): Promise<unknown> } = pool
  ): Promise<void> {
    for (const n of contributors) {
      const eventId = randomUUID();
      await queryable.query(insertEventSql, [
        accountId,
        eventId,
        randomUUID(),
        createHash("sha256").update(eventId).digest("hex"),
        at,
        contributor(n),
        labels.app_surface,
        labels.workflow,
        labels.stage,
        labels.event_type,
        labels.build_version,
        labels.configuration_version,
        labels.field_key,
        labels.disposition,
        labels.confidence_band,
        labels.outcome_code,
        labels.error_code,
        eventCount,
        labels.duration_bucket
      ]);
    }
  }

  async function digest(
    accountId: string,
    digestWindow: ImprovementFrictionDigestWindow,
    provider: ImprovementConnectionProvider = pool
  ): Promise<ImprovementFrictionDigest> {
    const result = await new PostgresImprovementStore(provider).getFrictionDigest(scope(accountId), digestWindow);
    assertPrivacySafeDigest(result);
    return result;
  }

  beforeAll(async () => {
    await runMigrations(databaseUrl!);
    pool = new Pool({ connectionString: databaseUrl, max: 4 });
    const clock = await pool.query(
      `SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS now`
    );
    dbNow = new Date(String(clock.rows[0].now));
    today = Math.floor(dbNow.getTime() / dayMs);
    lastSunday = weekday(today) === 0 ? today - 7 : today - weekday(today);
  }, 120_000);

  afterAll(async () => {
    if (!pool) return;
    try {
      if (createdAccounts.length > 0) {
        await pool.query("DELETE FROM improvement_events WHERE account_id = ANY($1::uuid[])", [createdAccounts]);
        await pool.query("DELETE FROM improvement_workflow_configs WHERE account_id = ANY($1::uuid[])", [createdAccounts]);
        await pool.query("DELETE FROM caseproof_accounts WHERE id = ANY($1::uuid[])", [createdAccounts]);
      }
    } finally {
      await pool.end();
    }
  });

  it("buckets by UTC day and ISO week with exact midnight and Monday boundaries", async () => {
    const accountId = await createTenant();
    const monday = weekMonday(1);
    const sunday = monday - 1;
    const tuesday = monday + 1;
    await seedCell(accountId, instant(sunday, "23:59:59.000"), range(1, 5), parseMiss, 1);
    await seedCell(accountId, instant(monday, "00:00:00.000"), range(1, 5), parseMiss, 2);
    await seedCell(accountId, instant(monday, "23:59:59.999"), range(1, 5), parseMiss, 3);
    await seedCell(accountId, instant(tuesday, "00:00:00.000"), range(1, 5), parseMiss, 4);
    // Outside the day window on both sides (but inside the two-week window).
    await seedCell(accountId, instant(sunday - 1, "23:59:59.999"), range(1, 9), parseMiss, 1);
    await seedCell(accountId, instant(tuesday + 1, "00:00:00.000"), range(1, 9), parseMiss, 1);

    const day = await digest(accountId, window({ granularity: "day", from: dateOf(sunday), to: dateOf(tuesday) }));
    expect(day.publishedBucketCount).toBe(3);
    expect(day.periods).toEqual([
      { periodStart: dateOf(sunday), ...parseMissPeriod, eventCount: 5 },
      { periodStart: dateOf(monday), ...parseMissPeriod, eventCount: 25 },
      { periodStart: dateOf(tuesday), ...parseMissPeriod, eventCount: 20 }
    ]);
    expect(day.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 50, publishedBuckets: 3 }]);
    expect(day.hasSuppressedGroups).toEqual(allFlags(false));

    const week = await digest(accountId, window({ from: dateOf(weekMonday(2)), to: dateOf(weekMonday(1) + 6) }));
    expect(week.publishedBucketCount).toBe(2);
    expect(week.periods).toEqual([
      { periodStart: dateOf(weekMonday(2)), ...parseMissPeriod, eventCount: 5 + 9 },
      { periodStart: dateOf(monday), ...parseMissPeriod, eventCount: 45 + 9 }
    ]);
    expect(week.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 68, publishedBuckets: 2 }]);
  });

  it("excludes expired events by the in-transaction snapshot timestamp", async () => {
    const accountId = await createTenant();
    // expires_at = occurred_at + 90 days. Margins of 6 hours absorb any session-timezone DST shift.
    const expiredAt = new Date(dbNow.getTime() - 90 * dayMs - 6 * hourMs);
    const keptAt = new Date(dbNow.getTime() - 90 * dayMs + 6 * hourMs);
    await seedCell(accountId, expiredAt.toISOString(), range(1, 9), syncTimeout, 1);
    await seedCell(accountId, keptAt.toISOString(), range(1, 5), parseMiss, 1);
    // The route would reject this window as outside retention; the store's expiry filter is the second line of defense.
    const fromDay = Math.floor(expiredAt.getTime() / dayMs);
    const toDay = Math.floor(keptAt.getTime() / dayMs);
    const result = await digest(accountId, {
      from: dateOf(fromDay),
      to: dateOf(toDay),
      granularity: "day",
      days: toDay - fromDay + 1
    });
    expect(result.suppressed).toBe(false);
    expect(result.periods).toEqual([{ periodStart: dateOf(toDay), ...parseMissPeriod, eventCount: 5 }]);
    expect(result.rollups.durations.map((row) => row.workflow)).toEqual(["case_import"]);
    expect(result.hasSuppressedGroups).toEqual(allFlags(false));
  });

  it("scopes contributors, events, and configuration joins to one tenant", async () => {
    const accountA = await createTenant();
    const accountB = await createTenant();
    await addConfig(accountB, "bounded.v2");
    const at = instant(weekMonday(1) + 2, "09:00:00.000");
    // A has 4 contributors; B has the same 4 hashes plus a fifth.
    await seedCell(accountA, at, range(1, 4));
    await seedCell(accountB, at, range(1, 5), parseMiss, 9);
    const weekWindow = window({ from: dateOf(weekMonday(1)), to: dateOf(weekMonday(1) + 6) });

    const a = await digest(accountA, weekWindow);
    expect(a.suppressed).toBe(true);
    const b = await digest(accountB, weekWindow);
    expect(b.periods).toEqual([{ periodStart: dateOf(weekMonday(1)), ...parseMissPeriod, eventCount: 45 }]);

    // A's fifth contributor releases A's own cell. Two more A cells name a configuration registered
    // only for B: a released one (5 contributors) and a withheld one (1). Neither joins A's builds.
    await seedCell(accountA, at, [5]);
    await seedCell(accountA, instant(weekMonday(1) + 3, "09:00:00.000"), range(1, 5), { ...parseMiss, configuration_version: "bounded.v2" });
    await seedCell(accountA, instant(weekMonday(1) + 4, "09:00:00.000"), [1], { ...parseMiss, configuration_version: "bounded.v2" });
    const aAfter = await digest(accountA, weekWindow);
    expect(aAfter.publishedBucketCount).toBe(1);
    expect(aAfter.periods).toEqual([{ periodStart: dateOf(weekMonday(1)), ...parseMissPeriod, eventCount: 10 }]);
    expect(aAfter.rollups.builds).toEqual([{ ...parseBuild, eventCount: 5, publishedBuckets: 1 }]);
    expect(aAfter.hasSuppressedGroups).toEqual({ ...allFlags(true), builds: false });
  });

  it("withholds a 4-contributor cell, releases it at 5, and reports only a boolean", async () => {
    const accountId = await createTenant();
    const at = instant(weekMonday(1) + 1, "10:00:00.000");
    await seedCell(accountId, at, range(1, 5));
    await seedCell(accountId, at, range(1, 4), toothCorrection, 2);
    const weekWindow = window({ from: dateOf(weekMonday(1)), to: dateOf(weekMonday(1) + 6) });

    const four = await digest(accountId, weekWindow);
    expect(four.periods.map((period) => period.eventType)).toEqual(["parser_missed_field"]);
    expect(four.rollups.fieldFriction.map((row) => row.fieldKey)).toEqual(["shade"]);
    expect(four.hasSuppressedGroups).toEqual(allFlags(true));

    await seedCell(accountId, at, [5], toothCorrection, 2);
    const five = await digest(accountId, weekWindow);
    expect(five.periods.map((period) => [period.eventType, period.eventCount])).toEqual([
      ["field_corrected", 10],
      ["parser_missed_field", 5]
    ]);
    expect(five.rollups.fieldFriction.map((row) => [row.fieldKey, row.eventCount])).toEqual([
      ["tooth", 10],
      ["shade", 5]
    ]);
    expect(five.hasSuppressedGroups).toEqual(allFlags(false));
  });

  it.each([1, 4])(
    "returns identical released counts for overlapping windows when one adds a %i-contributor bucket",
    async (count) => {
      const accountId = await createTenant();
      await seedCell(accountId, instant(weekMonday(2) + 1, "09:00:00.000"), range(1, 5));
      await seedCell(accountId, instant(weekMonday(1) + 1, "09:00:00.000"), range(1, 6), parseMiss, 2);
      await seedCell(accountId, instant(weekMonday(1) + 2, "09:00:00.000"), range(2, 6), syncTimeout);
      await seedCell(accountId, instant(weekMonday(0) + 1, "09:00:00.000"), range(101, 100 + count), parseMiss, 7);
      await seedCell(accountId, instant(weekMonday(0) + 2, "09:00:00.000"), range(101, 100 + count), syncTimeout, 7);

      const shorter = await digest(accountId, window({ from: dateOf(weekMonday(2)), to: dateOf(weekMonday(1) + 6) }));
      const longer = await digest(accountId, window({ from: dateOf(weekMonday(2)), to: dateOf(weekMonday(0) + 6) }));
      expect(longer.publishedBucketCount).toBe(shorter.publishedBucketCount);
      expect(longer.totalEventCount).toBe(shorter.totalEventCount);
      expect(longer.periods).toEqual(shorter.periods);
      expect(longer.rollups).toEqual(shorter.rollups);
      expect(shorter.hasSuppressedGroups).toEqual(allFlags(false));
      expect(longer.hasSuppressedGroups).toEqual(allFlags(true));

      const days = await digest(
        accountId,
        window({ granularity: "day", from: dateOf(weekMonday(1) + 1), to: dateOf(weekMonday(1) + 2) })
      );
      const moreDays = await digest(
        accountId,
        window({ granularity: "day", from: dateOf(weekMonday(1) + 1), to: dateOf(weekMonday(0) + 2) })
      );
      expect(moreDays.periods).toEqual(days.periods);
      expect(moreDays.rollups).toEqual(days.rollups);
    }
  );

  it("applies k once per UTC-day base cell: day and week digests of one week give identical sums", async () => {
    const accountId = await createTenant();
    const monday = weekMonday(1);
    // Labels L: 5 contributors on Monday (released) and 1 event on Tuesday (withheld).
    await seedCell(accountId, instant(monday, "09:00:00.000"), range(1, 5));
    await seedCell(accountId, instant(monday + 1, "09:00:00.000"), [1]);
    await seedCell(accountId, instant(monday + 2, "09:00:00.000"), range(2, 6), syncTimeout, 2);
    // 3 + 2 contributors on two other days: 5 in the week, but no base cell reaches k.
    await seedCell(accountId, instant(monday + 3, "09:00:00.000"), range(1, 3), toothCorrection);
    await seedCell(accountId, instant(monday + 4, "09:00:00.000"), range(4, 5), toothCorrection);

    const day = await digest(accountId, window({ granularity: "day", from: dateOf(monday), to: dateOf(monday + 6) }));
    const week = await digest(accountId, window({ from: dateOf(monday), to: dateOf(monday + 6) }));
    expect(periodSumsByWeek(week)).toEqual(periodSumsByWeek(day));
    for (const family of rollupFamilies) expect(rollupSums(week, family)).toEqual(rollupSums(day, family));
    expect(week.totalEventCount).toBe(day.totalEventCount);
    expect(week.totalEventCount).toBe(5 + 10);
    expect(week.periods).toEqual([
      { periodStart: dateOf(monday), ...parseMissPeriod, eventCount: 5 },
      expect.objectContaining({ periodStart: dateOf(monday), workflow: "sync", eventCount: 10 })
    ]);
    expect(day.periods.map((period) => period.periodStart)).toEqual([dateOf(monday), dateOf(monday + 2)]);
    expect(day.publishedBucketCount).toBe(2);
    expect(week.publishedBucketCount).toBe(1);
    expect(day.hasSuppressedGroups).toEqual(allFlags(true));
    expect(week.hasSuppressedGroups).toEqual(allFlags(true));
  });

  it("sums periods and every breakdown family from the same released base cells (no cross-family remainder)", async () => {
    const accountId = await createTenant();
    const monday = weekMonday(1);
    const at = instant(monday + 1, "09:00:00.000");
    await seedCell(accountId, at, range(1, 5));
    // Sub-k variants of the released period cell, one per breakdown dimension.
    await seedCell(accountId, at, [6], { ...parseMiss, duration_bucket: "5s_to_15s" }, 3);
    await seedCell(accountId, at, [7], { ...parseMiss, field_key: "tooth" }, 3);
    await seedCell(accountId, at, [8], { ...parseMiss, field_key: null, disposition: null, confidence_band: null }, 3);
    await seedCell(accountId, at, [9], { ...parseMiss, build_version: "20500" }, 3);
    await seedCell(accountId, at, [10], { ...parseMiss, configuration_version: "bounded.v9" }, 3);
    // The released breakdown label sets also hold a sub-k app surface and a sub-k stage.
    await seedCell(accountId, at, range(11, 12), { ...parseMiss, app_surface: "web" }, 4);
    await seedCell(accountId, at, range(13, 14), { ...parseMiss, stage: "capture" }, 4);
    await seedCell(accountId, instant(monday + 2, "09:00:00.000"), range(2, 6), syncTimeout, 2);

    for (const digestWindow of [
      window({ granularity: "day", from: dateOf(monday), to: dateOf(monday + 6) }),
      window({ from: dateOf(monday), to: dateOf(monday + 6) })
    ]) {
      const result = await digest(accountId, digestWindow);
      expect(result.totalEventCount).toBe(5 + 10);
      expect(sumMatching(result.periods, {})).toBe(result.totalEventCount);
      expect(sumMatching(result.rollups.durations, {})).toBe(result.totalEventCount);
      expect(sumMatching(result.periods, parseEventType)).toBe(5);
      expect(sumMatching(result.rollups.durations, parseTriple)).toBe(5);
      expect(sumMatching(result.rollups.fieldFriction, parseEventType)).toBe(5);
      expect(sumMatching(result.rollups.builds, parseEventType)).toBe(5);
      expect(result.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 5, publishedBuckets: 1 }]);
      expect(result.hasSuppressedGroups).toEqual(allFlags(true));
    }
  });

  it("joins builds only to registered configurations and never returns identifier-shaped labels", async () => {
    const accountId = await createTenant();
    for (const label of [uuidLabel, hashLabel, timestampLabel]) await addConfig(accountId, label);
    const at = instant(weekMonday(1) + 3, "11:00:00.000");
    const cohort = range(1, 5);
    await seedCell(accountId, at, cohort, parseMiss, 3);
    await seedCell(accountId, at, cohort, { ...parseMiss, build_version: "web.local" }, 2);
    await seedCell(accountId, at, cohort, { ...parseMiss, build_version: "2.4.0" }, 1);
    for (const build_version of [uuidLabel, hashLabel, timestampLabel]) {
      await seedCell(accountId, at, cohort, { ...parseMiss, build_version });
    }
    for (const configuration_version of [uuidLabel, hashLabel, timestampLabel, "bounded.v9"]) {
      await seedCell(accountId, at, cohort, { ...parseMiss, configuration_version });
    }

    const result = await digest(accountId, window({ from: dateOf(weekMonday(1)), to: dateOf(weekMonday(1) + 6) }));
    expect(result.rollups.builds).toEqual([
      { ...parseBuild, eventCount: 15, publishedBuckets: 1 },
      { ...parseBuild, buildVersion: "web.local", eventCount: 10, publishedBuckets: 1 },
      { ...parseBuild, buildVersion: "2.4.0", eventCount: 5, publishedBuckets: 1 }
    ]);
    expect(JSON.stringify(result)).not.toContain("bounded.v9");
    expect(result.periods).toEqual([{ periodStart: dateOf(weekMonday(1)), ...parseMissPeriod, eventCount: 30 + 35 }]);
  });

  it("runs inside a REPEATABLE READ READ ONLY transaction that Postgres itself enforces", async () => {
    const accountId = await createTenant();
    const at = instant(weekMonday(1) + 1, "09:00:00.000");
    await seedCell(accountId, at, range(1, 6));
    await seedCell(accountId, at, range(1, 5), syncTimeout);
    const weekWindow = window({ from: dateOf(weekMonday(1)), to: dateOf(weekMonday(1) + 6) });
    const control = await digest(accountId, weekWindow);

    const probes: Record<string, unknown> = {};
    const provider = new RecordingProvider(pool, async (client, statement) => {
      if (statement.text === frictionDigestSnapshotSql) {
        probes.readOnly = (await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only;
        probes.isolation = (await client.query("SHOW transaction_isolation")).rows[0].transaction_isolation;
        probes.transactionTimestamp = (
          await client.query(
            `SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ts`
          )
        ).rows[0].ts;
        await client.query("SAVEPOINT friction_digest_write_probe");
        try {
          await seedCell(accountId, at, range(1, 9), toothCorrection, 1, client);
          probes.writeError = "none";
        } catch (error) {
          probes.writeError = (error as { code?: unknown }).code;
        }
        await client.query("ROLLBACK TO SAVEPOINT friction_digest_write_probe");
      }
      if (statement.text === frictionDigestQualifiedBucketSql) {
        // Another session commits new events mid-digest: invisible to this snapshot.
        await seedCell(accountId, at, range(1, 9), toothCorrection, 50);
      }
    });

    const observed = await digest(accountId, weekWindow, provider);
    expect(observed).toEqual(control);
    expect(probes).toEqual({
      readOnly: "on",
      isolation: "repeatable read",
      transactionTimestamp: provider.statements[1].rows[0].snapshot_at,
      writeError: "25006"
    });

    const texts = provider.statements.map((statement) => statement.text);
    expect(texts[0]).toBe(readOnlyBegin);
    expect(texts[1]).toBe(frictionDigestSnapshotSql);
    expect(texts.at(-1)).toBe("COMMIT");
    expect(provider.releases).toBe(1);
    const snapshotAt = provider.statements[1].rows[0].snapshot_at;
    const cellStatements = provider.statements.slice(2, -1);
    expect(cellStatements).toHaveLength(9);
    for (const statement of cellStatements) {
      expect(statement.values?.[0]).toBe(accountId);
      expect(statement.values?.[3]).toBe(snapshotAt);
    }

    // After commit, a fresh digest sees the concurrently inserted rows.
    const later = await digest(accountId, weekWindow);
    expect(later.totalEventCount).toBe((control.totalEventCount ?? 0) + 450);
  });

  it("rolls back and releases the connection when a statement fails", async () => {
    const accountId = await createTenant();
    await seedCell(accountId, instant(weekMonday(1) + 1, "09:00:00.000"), range(1, 5));
    const provider = new RecordingProvider(pool, async (_client, statement) => {
      if (statement.text === frictionDigestQualifiedBucketSql) throw new Error("synthetic live failure");
    });
    await expect(
      digest(accountId, window({ from: dateOf(weekMonday(1)), to: dateOf(weekMonday(1) + 6) }), provider)
    ).rejects.toThrow("synthetic live failure");
    expect(provider.statements.at(-1)?.text).toBe("ROLLBACK");
    expect(provider.releases).toBe(1);
  });
});
