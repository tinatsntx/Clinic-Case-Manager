/**
 * Differencing regression tests for the friction digest (CCM#172 review
 * finding F1).
 *
 * The digest applies k = 5 once, to released base cells. A base cell is one UTC
 * day x one full label tuple, and it is released only with >= 5 distinct
 * contributor hashes. Every number the digest returns must be a sum of whole
 * released base cells. So within one snapshot, the difference between any two
 * digest numbers (across granularities, windows, or families) is a signed sum of
 * whole released base cells, and it never exposes a withheld cell.
 *
 * Compatibility: this file uses only APIs that already existed at f697d347
 * (PostgresImprovementStore#getFrictionDigest,
 * resolveImprovementFrictionDigestWindow, and the simulator's constructor,
 * addConfig, and addEvents). That lets it run against f697d347, where the
 * per-bucket, per-family k gate fails it.
 *
 * Synthetic data only.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  resolveImprovementFrictionDigestWindow,
  type ImprovementFrictionDigest,
  type ImprovementFrictionDigestWindow
} from "../src/platform/improvementContracts";
import type { ImprovementAccountScope } from "../src/platform/improvementStore";
import { PostgresImprovementStore } from "../src/platform/postgresImprovementStore";
import { FrictionDigestSqlSimulator, type SyntheticImprovementEventInput } from "./helpers/frictionDigestSqlSimulator";

const accountId = "10000000-0000-4000-8000-0000000000e1";
const otherAccountId = "70000000-0000-4000-8000-0000000000e7";
// Wednesday 2026-11-25 (UTC). Every window below is finalized at this clock.
const now = new Date("2026-11-25T15:30:00.000Z");
const k = 5;
const registeredConfig = "bounded.v1";
const scope: ImprovementAccountScope = Object.freeze({
  accountId,
  accountKind: "demo",
  userId: "synthetic-differencing-admin",
  membershipRole: "admin",
  synthetic: true
});

// ---------------------------------------------------------------------------
// Synthetic fixtures. Every event carries an explicit full label tuple.
// ---------------------------------------------------------------------------

interface FullLabels {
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

const parseMiss: FullLabels = Object.freeze({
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
  configuration_version: registeredConfig
});
const syncTimeout: FullLabels = Object.freeze({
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
  configuration_version: registeredConfig
});
const toothCorrection: FullLabels = Object.freeze({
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
  configuration_version: registeredConfig
});
const labTask: FullLabels = Object.freeze({
  app_surface: "web",
  workflow: "lab_work",
  stage: "readout",
  event_type: "lab_task_completed",
  outcome_code: "success",
  error_code: "none",
  field_key: null,
  disposition: null,
  confidence_band: null,
  duration_bucket: "30s_to_60s",
  build_version: "20400",
  configuration_version: registeredConfig
});

function contributor(n: number): string {
  return createHash("sha256").update(`synthetic-differencing-contributor-${n}`).digest("hex");
}

function range(first: number, last: number): number[] {
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

/** One event per contributor on a UTC day, at distinct times of day. */
function cell(
  day: string,
  contributors: readonly number[],
  labels: FullLabels,
  eventCount = 1,
  account = accountId
): SyntheticImprovementEventInput[] {
  return contributors.map((n, index) => ({
    account_id: account,
    contributor_hash: contributor(n),
    occurred_at: `${day}T${String(8 + (index % 12)).padStart(2, "0")}:${String((7 * n) % 60).padStart(2, "0")}:00.000Z`,
    event_count: eventCount,
    ...labels
  }));
}

function newDb(): FrictionDigestSqlSimulator {
  const db = new FrictionDigestSqlSimulator({ now });
  db.addConfig(accountId, registeredConfig);
  db.addConfig(otherAccountId, registeredConfig);
  return db;
}

function window(query: Record<string, string>): ImprovementFrictionDigestWindow {
  const resolved = resolveImprovementFrictionDigestWindow(query, now);
  if (!resolved) throw new Error(`fixture window is invalid: ${JSON.stringify(query)}`);
  return resolved;
}

async function digest(db: FrictionDigestSqlSimulator, digestWindow: ImprovementFrictionDigestWindow) {
  const result = await new PostgresImprovementStore(db).getFrictionDigest(scope, digestWindow);
  // Never an exact contributor count, under any name: minimumContributors (the constant k) is the only such key.
  const keys = JSON.stringify(result).match(/"[A-Za-z_]+":/gu) ?? [];
  expect(keys.filter((key) => /contributor/iu.test(key) && key !== '"minimumContributors":')).toEqual([]);
  return result;
}

// ---------------------------------------------------------------------------
// Comparison helpers over the camelCase response.
// ---------------------------------------------------------------------------

/** A response row; the digest interfaces have no index signature, so helpers take plain objects. */
type ResponseRow = object;
type RollupFamily = keyof ImprovementFrictionDigest["rollups"];
const rollupFamilies: readonly RollupFamily[] = ["fieldFriction", "durations", "builds"];
const nonLabelKeys = new Set(["periodStart", "eventCount", "publishedBuckets"]);

function labelKey(row: ResponseRow): string {
  return JSON.stringify(
    Object.entries(row)
      .filter(([key]) => !nonLabelKeys.has(key))
      .sort(([left], [right]) => (left < right ? -1 : 1))
  );
}

function epochDay(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
}

function dateOf(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

function isoMonday(date: string): string {
  const day = epochDay(date);
  return dateOf(day - ((new Date(day * 86_400_000).getUTCDay() + 6) % 7));
}

/** Period event counts per (ISO week, period labels): identical for day and week digests of one window. */
function periodSumsByWeek(result: ImprovementFrictionDigest): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const row of result.periods) {
    const key = `${isoMonday(row.periodStart)} ${labelKey(row)}`;
    sums[key] = (sums[key] ?? 0) + row.eventCount;
  }
  return sums;
}

/** Rollup event counts per label set (publishedBuckets legitimately differs between granularities). */
function rollupSums(result: ImprovementFrictionDigest, family: RollupFamily): Record<string, number> {
  const sums: Record<string, number> = {};
  const rows: readonly ResponseRow[] = result.rollups[family];
  for (const row of rows) {
    sums[labelKey(row)] = (sums[labelKey(row)] ?? 0) + Number((row as Record<string, unknown>).eventCount);
  }
  return sums;
}

/** Sum of eventCount over the rows whose labels match every given label. */
function sumMatching(rows: readonly ResponseRow[], labels: Readonly<Record<string, unknown>>): number {
  return rows
    .filter((row) => Object.entries(labels).every(([key, value]) => (row as Record<string, unknown>)[key] === value))
    .reduce((total, row) => total + Number((row as Record<string, unknown>).eventCount), 0);
}

const allSuppressedFlags = Object.freeze({ periods: true, fieldFriction: true, durations: true, builds: true });

const weekOf1116 = Object.freeze({
  day: window({ granularity: "day", from: "2026-11-16", to: "2026-11-22" }),
  week: window({ from: "2026-11-16", to: "2026-11-22" })
});
const granularities = [
  ["day", weekOf1116.day],
  ["week", weekOf1116.week]
] as const;

const parseMissPeriod = Object.freeze({
  appSurface: "iphone",
  workflow: "case_import",
  stage: "parse",
  eventType: "parser_missed_field",
  outcomeCode: "partial",
  errorCode: "none"
});
const parseTriple = Object.freeze({ workflow: "case_import", stage: "parse", eventType: "parser_missed_field" });
const parseEventType = Object.freeze({ eventType: "parser_missed_field" });

// ---------------------------------------------------------------------------
// 1. Cross-granularity.
// ---------------------------------------------------------------------------

describe("friction digest differencing: day versus week", () => {
  it.each([
    ["one of Monday's five contributors", 1],
    ["a sixth contributor", 6]
  ])("a 1-event Tuesday cell from %s is invisible at both granularities", async (_label, tuesdayContributor) => {
    const db = newDb();
    // Labels L: a released cell on Monday (5 contributors) and a sub-k cell on Tuesday (1 event).
    db.addEvents(cell("2026-11-16", range(1, 5), parseMiss));
    db.addEvents(cell("2026-11-17", [tuesdayContributor], parseMiss));
    // Other released data in the same week.
    db.addEvents(cell("2026-11-18", range(2, 6), syncTimeout, 2));
    db.addEvents(cell("2026-11-20", range(3, 9), toothCorrection));

    const day = await digest(db, weekOf1116.day);
    const week = await digest(db, weekOf1116.week);
    expect(day.suppressed).toBe(false);
    expect(week.suppressed).toBe(false);

    // Week minus the sum of days is zero for every period label set and every rollup row.
    expect(periodSumsByWeek(week)).toEqual(periodSumsByWeek(day));
    for (const family of rollupFamilies) expect(rollupSums(week, family)).toEqual(rollupSums(day, family));
    expect(week.totalEventCount).toBe(day.totalEventCount);
    expect(week.totalEventCount).toBe(5 + 10 + 7);
    expect(day.publishedBucketCount).toBe(3);
    expect(week.publishedBucketCount).toBe(1);
    // The withheld Tuesday cell shows up only as a boolean, at both granularities.
    expect(day.hasSuppressedGroups).toEqual(allSuppressedFlags);
    expect(week.hasSuppressedGroups).toEqual(allSuppressedFlags);

    // L carries Monday's released cell only. The Tuesday event appears nowhere.
    expect(day.periods.filter((row) => row.periodStart === "2026-11-17")).toEqual([]);
    for (const result of [day, week]) {
      expect(sumMatching(result.periods, parseMissPeriod)).toBe(5);
      expect(sumMatching(result.rollups.fieldFriction, { fieldKey: "shade" })).toBe(5);
      expect(sumMatching(result.rollups.durations, parseTriple)).toBe(5);
      expect(sumMatching(result.rollups.builds, parseEventType)).toBe(5);
    }
  });
});

// ---------------------------------------------------------------------------
// 2-4. Cross-family.
// ---------------------------------------------------------------------------

describe("friction digest differencing: periods versus breakdown families", () => {
  function seedOtherReleasedData(db: FrictionDigestSqlSimulator): void {
    db.addEvents(cell("2026-11-18", range(2, 6), syncTimeout, 2));
    db.addEvents(cell("2026-11-19", range(1, 7), labTask));
  }

  function expectNoRemainder(result: ImprovementFrictionDigest): void {
    expect(result.suppressed).toBe(false);
    // Durations has no family filter, so its rows always add up to every released event.
    expect(sumMatching(result.rollups.durations, {})).toBe(result.totalEventCount);
    expect(sumMatching(result.periods, {})).toBe(result.totalEventCount);
  }

  it.each(granularities)(
    "periods vs durations (%s): a sub-k duration bucket inside a released period cell is in neither",
    async (_granularity, digestWindow) => {
      // The odd duration comes from one of the five contributors, or from a sixth.
      for (const oddContributor of [5, 6]) {
        const db = newDb();
        db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
        db.addEvents(cell("2026-11-17", [oddContributor], { ...parseMiss, duration_bucket: "5s_to_15s" }, 3));
        seedOtherReleasedData(db);

        const result = await digest(db, digestWindow);
        expectNoRemainder(result);
        expect(sumMatching(result.rollups.durations, parseTriple)).toBe(sumMatching(result.periods, parseTriple));
        expect(sumMatching(result.periods, parseTriple)).toBe(5);
        expect(result.rollups.durations.filter((row) => row.workflow === "case_import")).toEqual([
          { ...parseTriple, durationBucket: "1s_to_5s", eventCount: 5, publishedBuckets: 1 }
        ]);
        expect(result.hasSuppressedGroups).toEqual(allSuppressedFlags);
      }
    }
  );

  it.each(granularities)(
    "durations vs periods (%s): a released duration cell split across app surfaces keeps only the released surface",
    async (_granularity, digestWindow) => {
      const db = newDb();
      // 7 contributors share the duration labels: 5 on iphone (released), 2 on web (withheld).
      db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
      db.addEvents(cell("2026-11-17", range(6, 7), { ...parseMiss, app_surface: "web" }, 4));
      seedOtherReleasedData(db);

      const result = await digest(db, digestWindow);
      expectNoRemainder(result);
      expect(sumMatching(result.rollups.durations, parseTriple)).toBe(sumMatching(result.periods, parseTriple));
      expect(sumMatching(result.rollups.durations, parseTriple)).toBe(5);
      expect(result.periods.filter((row) => row.workflow === "case_import" && row.appSurface === "web")).toEqual([]);
    }
  );

  it.each(granularities)(
    "periods vs fieldFriction (%s): a sub-k field label subset inside a released period cell is in neither",
    async (_granularity, digestWindow) => {
      for (const variant of [
        { field_key: "tooth" },
        { field_key: null, disposition: null, confidence_band: null },
        { disposition: "unclear" },
        { confidence_band: "low" }
      ]) {
        const db = newDb();
        db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
        db.addEvents(cell("2026-11-17", [6], { ...parseMiss, ...variant }, 2));
        seedOtherReleasedData(db);

        const result = await digest(db, digestWindow);
        expectNoRemainder(result);
        expect(sumMatching(result.rollups.fieldFriction, parseEventType)).toBe(sumMatching(result.periods, parseEventType));
        expect(result.rollups.fieldFriction).toEqual([
          {
            eventType: "parser_missed_field",
            fieldKey: "shade",
            disposition: "missing",
            confidenceBand: "not_provided",
            eventCount: 5,
            publishedBuckets: 1
          }
        ]);
      }
    }
  );

  it.each(granularities)(
    "fieldFriction vs periods (%s): a released field cell split across app surfaces keeps only the released surface",
    async (_granularity, digestWindow) => {
      const db = newDb();
      db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
      db.addEvents(cell("2026-11-17", range(6, 7), { ...parseMiss, app_surface: "web" }, 3));
      seedOtherReleasedData(db);

      const result = await digest(db, digestWindow);
      expectNoRemainder(result);
      expect(sumMatching(result.rollups.fieldFriction, parseEventType)).toBe(sumMatching(result.periods, parseEventType));
      expect(sumMatching(result.rollups.fieldFriction, { fieldKey: "shade" })).toBe(5);
    }
  );

  it.each(granularities)(
    "periods vs builds (%s): a sub-k build or configuration subset inside a released period cell is in neither",
    async (_granularity, digestWindow) => {
      for (const variant of [
        { build_version: "20500" },
        { build_version: "web.local" },
        // Not a registered configuration: never a builds cell, released or withheld.
        { configuration_version: "bounded.v9" }
      ]) {
        const db = newDb();
        db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
        db.addEvents(cell("2026-11-17", [6], { ...parseMiss, ...variant }, 2));
        seedOtherReleasedData(db);

        const result = await digest(db, digestWindow);
        expectNoRemainder(result);
        expect(sumMatching(result.rollups.builds, parseEventType)).toBe(sumMatching(result.periods, parseEventType));
        expect(result.rollups.builds.filter((row) => row.eventType === "parser_missed_field")).toEqual([
          {
            buildVersion: "20400",
            configurationVersion: registeredConfig,
            eventType: "parser_missed_field",
            outcomeCode: "partial",
            errorCode: "none",
            eventCount: 5,
            publishedBuckets: 1
          }
        ]);
      }
    }
  );

  it.each(granularities)(
    "builds vs periods (%s): a released builds cell split across stages keeps only the released stage",
    async (_granularity, digestWindow) => {
      const db = newDb();
      // 7 contributors share the builds labels: 5 at parse (released), 2 at capture (withheld).
      db.addEvents(cell("2026-11-17", range(1, 5), parseMiss));
      db.addEvents(cell("2026-11-17", range(6, 7), { ...parseMiss, stage: "capture" }, 4));
      seedOtherReleasedData(db);

      const result = await digest(db, digestWindow);
      expectNoRemainder(result);
      expect(sumMatching(result.rollups.builds, parseEventType)).toBe(sumMatching(result.periods, parseEventType));
      expect(sumMatching(result.rollups.builds, parseEventType)).toBe(5);
      expect(result.periods.filter((row) => row.stage === "capture")).toEqual([]);
    }
  );
});

// ---------------------------------------------------------------------------
// 5. Seeded property test against an independent oracle.
// ---------------------------------------------------------------------------

/** Deterministic 32-bit PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface OracleEvent {
  account: string;
  day: string;
  labels: FullLabels;
  contributor: string;
  eventCount: number;
}

const propertyFrom = "2026-11-09";
const propertyTo = "2026-11-22";

function generateEvents(seed: number): OracleEvent[] {
  const random = mulberry32(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const days = range(epochDay(propertyFrom) - 1, epochDay(propertyTo) + 1).map(dateOf); // one day outside each edge
  const contributorCount = 8 + Math.floor(random() * 5); // 8..12
  const eventTotal = 300 + Math.floor(random() * 150); // 300..449
  // Weighted profiles: common workflows reach k on most days, rare ones mostly stay below it.
  const profiles = [parseMiss, parseMiss, parseMiss, parseMiss, syncTimeout, syncTimeout, toothCorrection, labTask];
  const mutations: Array<(labels: FullLabels) => Partial<FullLabels>> = [
    () => ({ duration_bucket: pick(["under_1s", "5s_to_15s", "over_60s"]) }),
    () => ({ app_surface: pick(["iphone", "web", "caseproof"]) }),
    () => ({ outcome_code: pick(["success", "rework"]) }),
    // build-x9 is a valid token but not a digest build label, so it is never a builds cell.
    () => ({ build_version: pick(["20500", "2.4.0", "web.local", "build-x9"]) }),
    // bounded.v2 is not registered for the account.
    () => ({ configuration_version: pick([registeredConfig, "bounded.v2"]) }),
    (labels) =>
      labels.field_key === null
        ? {}
        : {
            field_key: pick(["tooth", "shade", "provider"]),
            disposition: pick(["missing", "corrected", null]),
            confidence_band: pick(["low", "not_provided", null])
          }
  ];
  const events: OracleEvent[] = [];
  for (let index = 0; index < eventTotal; index += 1) {
    let labels: FullLabels = { ...pick(profiles) };
    if (random() < 0.25) labels = { ...labels, ...pick(mutations)(labels) };
    events.push({
      // A few events belong to another tenant and must never count.
      account: random() < 0.08 ? otherAccountId : accountId,
      day: pick(days),
      labels,
      // Skewed activity: low-numbered contributors are more active.
      contributor: contributor(1 + Math.floor(random() ** 1.2 * contributorCount)),
      eventCount: 1 + Math.floor(random() * 3)
    });
  }
  return events;
}

function toSimulatorEvents(events: readonly OracleEvent[], seed: number): SyntheticImprovementEventInput[] {
  const random = mulberry32(seed ^ 0x5eed);
  return events.map((event) => {
    const time = Math.floor(random() * 86_400_000);
    return {
      account_id: event.account,
      contributor_hash: event.contributor,
      occurred_at: new Date(epochDay(event.day) * 86_400_000 + time).toISOString(),
      event_count: event.eventCount,
      ...event.labels
    };
  });
}

interface OracleCell {
  day: string;
  labels: FullLabels;
  events: number;
  contributors: Set<string>;
}

/** Base cells: one UTC day x the full label tuple, for the scoped account inside the window. */
function oracleCells(events: readonly OracleEvent[], digestWindow: ImprovementFrictionDigestWindow): OracleCell[] {
  const cells = new Map<string, OracleCell>();
  for (const event of events) {
    if (event.account !== accountId || event.day < digestWindow.from || event.day > digestWindow.to) continue;
    const key = JSON.stringify([event.day, event.labels]);
    const existing = cells.get(key) ?? { day: event.day, labels: event.labels, events: 0, contributors: new Set<string>() };
    existing.events += event.eventCount;
    existing.contributors.add(event.contributor);
    cells.set(key, existing);
  }
  return [...cells.values()];
}

const digestBuildPattern = /^[0-9]{1,6}([.][0-9]{1,4}){0,2}$/u;
const familyFilters: Readonly<Record<keyof ImprovementFrictionDigest["rollups"] | "periods", (labels: FullLabels) => boolean>> = {
  periods: () => true,
  fieldFriction: (labels) => labels.field_key !== null,
  durations: () => true,
  builds: (labels) =>
    (labels.build_version === "web.local" || digestBuildPattern.test(labels.build_version)) &&
    labels.configuration_version === registeredConfig
};
const familyLabels: Readonly<Record<RollupFamily, ReadonlyArray<[string, keyof FullLabels]>>> = {
  fieldFriction: [
    ["eventType", "event_type"],
    ["fieldKey", "field_key"],
    ["disposition", "disposition"],
    ["confidenceBand", "confidence_band"]
  ],
  durations: [
    ["workflow", "workflow"],
    ["stage", "stage"],
    ["eventType", "event_type"],
    ["durationBucket", "duration_bucket"]
  ],
  builds: [
    ["buildVersion", "build_version"],
    ["configurationVersion", "configuration_version"],
    ["eventType", "event_type"],
    ["outcomeCode", "outcome_code"],
    ["errorCode", "error_code"]
  ]
};
const periodLabels: ReadonlyArray<[string, keyof FullLabels]> = [
  ["appSurface", "app_surface"],
  ["workflow", "workflow"],
  ["stage", "stage"],
  ["eventType", "event_type"],
  ["outcomeCode", "outcome_code"],
  ["errorCode", "error_code"]
];

function bucketOf(day: string, digestWindow: ImprovementFrictionDigestWindow): string {
  return digestWindow.granularity === "week" ? isoMonday(day) : day;
}

function project(labels: FullLabels, mapping: ReadonlyArray<[string, keyof FullLabels]>): Record<string, unknown> {
  return Object.fromEntries(mapping.map(([output, column]) => [output, labels[column]]));
}

/** Rows in a canonical order (by their sorted-key JSON), so comparisons ignore row order. */
function sortedRows<T extends object>(rows: readonly T[]): T[] {
  const canonical = (row: T) => JSON.stringify(Object.entries(row).sort(([left], [right]) => (left < right ? -1 : 1)));
  return [...rows].sort((left, right) => (canonical(left) < canonical(right) ? -1 : canonical(left) > canonical(right) ? 1 : 0));
}

/** The expected digest, computed independently of the SQL: released base cells summed per output row. */
function oracleDigest(events: readonly OracleEvent[], digestWindow: ImprovementFrictionDigestWindow) {
  const cells = oracleCells(events, digestWindow);
  const released = cells.filter((cell) => cell.contributors.size >= k);
  const withheld = cells.filter((cell) => cell.contributors.size < k);
  if (released.length === 0) {
    return { suppressed: true, publishedBucketCount: 0, totalEventCount: null, periods: [], rollups: { fieldFriction: [], durations: [], builds: [] }, hasSuppressedGroups: null };
  }

  const periods = new Map<string, Record<string, unknown> & { eventCount: number }>();
  for (const cell of released) {
    const row = { periodStart: bucketOf(cell.day, digestWindow), ...project(cell.labels, periodLabels) };
    const key = JSON.stringify(row);
    const existing = periods.get(key) ?? { ...row, eventCount: 0 };
    existing.eventCount += cell.events;
    periods.set(key, existing);
  }

  const rollups = Object.fromEntries(
    rollupFamilies.map((family) => {
      const rows = new Map<string, { labels: Record<string, unknown>; eventCount: number; buckets: Set<string> }>();
      for (const cell of released.filter((candidate) => familyFilters[family](candidate.labels))) {
        const labels = project(cell.labels, familyLabels[family]);
        const key = JSON.stringify(labels);
        const existing = rows.get(key) ?? { labels, eventCount: 0, buckets: new Set<string>() };
        existing.eventCount += cell.events;
        existing.buckets.add(bucketOf(cell.day, digestWindow));
        rows.set(key, existing);
      }
      return [
        family,
        sortedRows(
          [...rows.values()].map((row) => ({ ...row.labels, eventCount: row.eventCount, publishedBuckets: row.buckets.size }))
        )
      ];
    })
  );

  return {
    suppressed: false,
    publishedBucketCount: new Set(released.map((cell) => bucketOf(cell.day, digestWindow))).size,
    totalEventCount: released.reduce((total, cell) => total + cell.events, 0),
    periods: sortedRows([...periods.values()]),
    rollups,
    hasSuppressedGroups: Object.fromEntries(
      (["periods", ...rollupFamilies] as const).map((family) => [
        family,
        withheld.some((cell) => familyFilters[family](cell.labels))
      ])
    )
  };
}

/** The pre-fix gate, for periods only: k per (bucket, period labels) over raw events. */
function perBucketGatePeriods(events: readonly OracleEvent[], digestWindow: ImprovementFrictionDigestWindow) {
  const groups = new Map<string, { row: Record<string, unknown>; eventCount: number; contributors: Set<string> }>();
  for (const event of events) {
    if (event.account !== accountId || event.day < digestWindow.from || event.day > digestWindow.to) continue;
    const row = { periodStart: bucketOf(event.day, digestWindow), ...project(event.labels, periodLabels) };
    const key = JSON.stringify(row);
    const group = groups.get(key) ?? { row, eventCount: 0, contributors: new Set<string>() };
    group.eventCount += event.eventCount;
    group.contributors.add(event.contributor);
    groups.set(key, group);
  }
  return sortedRows(
    [...groups.values()]
      .filter((group) => group.contributors.size >= k)
      .map((group) => ({ ...group.row, eventCount: group.eventCount }))
  );
}

function comparable(result: ImprovementFrictionDigest) {
  return {
    suppressed: result.suppressed,
    publishedBucketCount: result.publishedBucketCount,
    totalEventCount: result.totalEventCount,
    periods: sortedRows(result.periods),
    rollups: Object.fromEntries(
      rollupFamilies.map((family) => [family, sortedRows<object>(result.rollups[family])])
    ),
    hasSuppressedGroups: result.hasSuppressedGroups
  };
}

describe("friction digest differencing: seeded synthetic property test", () => {
  const windows = [
    window({ granularity: "day", from: propertyFrom, to: propertyTo }),
    window({ from: propertyFrom, to: propertyTo }),
    window({ from: "2026-11-09", to: "2026-11-15" }),
    window({ from: "2026-11-16", to: "2026-11-22" }),
    window({ granularity: "day", from: "2026-11-12", to: "2026-11-18" })
  ];

  it.each([20261125, 5, 11, 99])("seed %i: every digest number equals the released-base-cell oracle", async (seed) => {
    const events = generateEvents(seed);
    const db = newDb();
    db.addEvents(toSimulatorEvents(events, seed));

    // The dataset is non-trivial: it has released and withheld base cells, and the pre-fix
    // per-bucket gate would publish different week periods than the released-cell oracle.
    const cells = oracleCells(events, windows[0]);
    expect(cells.filter((cell) => cell.contributors.size >= k).length).toBeGreaterThanOrEqual(10);
    expect(cells.filter((cell) => cell.contributors.size < k).length).toBeGreaterThanOrEqual(10);
    expect(perBucketGatePeriods(events, windows[1])).not.toEqual(oracleDigest(events, windows[1]).periods);

    const results: ImprovementFrictionDigest[] = [];
    for (const digestWindow of windows) {
      const result = await digest(db, digestWindow);
      expect(comparable(result)).toEqual(oracleDigest(events, digestWindow));
      results.push(result);
    }

    // Day versus week over the same two weeks: the same sums for every label set.
    const [day, week] = results;
    expect(week.totalEventCount).toBe(day.totalEventCount);
    expect(periodSumsByWeek(week)).toEqual(periodSumsByWeek(day));
    for (const family of rollupFamilies) expect(rollupSums(week, family)).toEqual(rollupSums(day, family));
    // The two single-week windows partition the two-week week window.
    expect(sortedRows([...results[2].periods, ...results[3].periods])).toEqual(sortedRows(week.periods));
  });
});
