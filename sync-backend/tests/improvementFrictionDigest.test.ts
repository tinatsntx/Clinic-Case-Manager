import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Fastify from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig, type AppConfig } from "../src/config";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountRecord,
  CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";
import {
  buildImprovementFrictionDigest,
  builtinImprovementConfig,
  emptyImprovementFrictionDigestSource,
  frictionDigestForbiddenKeys,
  improvementFrictionDigestBucketCapacity,
  improvementFrictionDigestEventBounds,
  improvementFrictionDigestSchemaVersion,
  resolveImprovementFrictionDigestWindow,
  type ImprovementFrictionDigest,
  type ImprovementFrictionDigestSource,
  type ImprovementFrictionDigestWindow
} from "../src/platform/improvementContracts";
import type { ImprovementAccountScope, ImprovementStore } from "../src/platform/improvementStore";
import {
  frictionDigestBaseCellLabelColumns,
  frictionDigestCellsCteSql,
  frictionDigestPeriodSql,
  frictionDigestQualifiedBucketSql,
  frictionDigestRollupSql,
  frictionDigestSnapshotSql,
  frictionDigestSuppressedGroupSql,
  PostgresImprovementStore
} from "../src/platform/postgresImprovementStore";
import { registerImprovementRoutes } from "../src/routes/improvement";
import {
  FrictionDigestSqlSimulator,
  readOnlyBegin,
  type SimulatedClient,
  type SyntheticImprovementEventRow
} from "./helpers/frictionDigestSqlSimulator";

// All identifiers and rows below are synthetic test fixtures.
const actorId = "synthetic-digest-admin-1";
const accountId = "10000000-0000-4000-8000-0000000000d1";
const otherAccountId = "70000000-0000-4000-8000-0000000000d7";
const tokenActorId = "sync-api-token";
const syncApiToken = "synthetic-sync-api-token-for-digest-tests";
const hashSecret = "synthetic-improvement-hash-secret-for-tests";
const digestUrl = "/v1/improvement/admin/friction-digest";
const devHeaders = { "x-dev-user": actorId, "x-dev-role": "viewer" };

// Deterministic clock: Wednesday 2026-11-25 (UTC) mid-day.
const fixedNow = new Date("2026-11-25T15:30:00.000Z");
const fixedSnapshot = "2026-11-25T15:30:00.000000Z";
const today = "2026-11-25";
const yesterday = "2026-11-24";
const lastCompletedSunday = "2026-11-22";
const defaultWeekWindow = Object.freeze({ from: "2026-10-26", to: lastCompletedSunday, granularity: "week", days: 28 });
const defaultDayWindow = Object.freeze({ from: "2026-10-28", to: yesterday, granularity: "day", days: 28 });

// Identifier-, hash-, and timestamp-shaped version labels that must never be returned.
const uuidLabel = "10000000-0000-4000-8000-000000000001";
const hashLabel = "0123456789abcdef".repeat(4);
const timestampLabel = "2026-11-25T14:30:00.000Z";

// ---------------------------------------------------------------------------
// Privacy scan and digest invariants applied to every response in this file.
// ---------------------------------------------------------------------------

const forbiddenKeySet = new Set<string>([
  ...frictionDigestForbiddenKeys,
  // Legacy or internal names that must never resurface in a response.
  "suppressedGroups",
  "suppressedGroupCounts",
  "suppressedGroupFlags",
  "qualifiedBucketCount"
]);
const forbiddenLiterals = [
  "contributor_hash",
  "workflow_run_id",
  "event_id",
  accountId,
  otherAccountId,
  actorId,
  tokenActorId,
  syncApiToken,
  hashSecret,
  "wrong-token",
  "Jane Doe",
  "safe-model.v1",
  "prompt.v1",
  "parser.v1",
  uuidLabel,
  hashLabel,
  timestampLabel
];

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

let scannedResponses = 0;
let scannedOidcDiagnostic401s = 0;
const scannedStatuses = new Set<number>();

/** Every HTTP response and every store-built digest in this file goes through this deep privacy scan. */
function assertPrivacySafeBody(statusCode: number, body: string): void {
  scannedResponses += 1;
  scannedStatuses.add(statusCode);
  const parsed: unknown = JSON.parse(body);
  const keys = collectKeys(parsed);
  expect(keys.filter((key) => forbiddenKeySet.has(key))).toEqual([]);
  // Raw snake_case SQL columns never reach a response.
  expect(keys.filter((key) => key.includes("_"))).toEqual([]);
  for (const literal of forbiddenLiterals) {
    expect(body).not.toContain(literal);
  }
  // A 500 can include its correlation ID. UUIDs elsewhere and all hashes remain forbidden.
  let payloadWithoutRequestId = body;
  if (statusCode === 500) {
    const { requestId, ...payload } = parsed as Record<string, unknown>;
    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu);
    payloadWithoutRequestId = JSON.stringify(payload);
  }
  expect(body).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}/u);
  expect(payloadWithoutRequestId).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu);
  expect(body).not.toMatch(/[0-9a-f]{32,}/iu);
  if (statusCode === 200) assertDigestInvariants(parsed as ImprovementFrictionDigest);
}

const digestKeys = [
  "hasSuppressedGroups",
  "minimumContributors",
  "periods",
  "publishedBucketCount",
  "rollups",
  "schemaVersion",
  "suppressed",
  "totalEventCount",
  "window"
];

function suppressedDigest(window: Readonly<ImprovementFrictionDigestWindow> | typeof defaultWeekWindow) {
  return {
    schemaVersion: improvementFrictionDigestSchemaVersion,
    window: { ...window },
    minimumContributors: 5,
    suppressed: true,
    publishedBucketCount: 0,
    totalEventCount: null,
    periods: [],
    rollups: { fieldFriction: [], durations: [], builds: [] },
    hasSuppressedGroups: null
  };
}

function utcWeekday(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

function assertDigestInvariants(digest: ImprovementFrictionDigest): void {
  expect(Object.keys(digest).sort()).toEqual(digestKeys);
  expect(digest.schemaVersion).toBe(improvementFrictionDigestSchemaVersion);
  expect(digest.minimumContributors).toBe(5);
  if (digest.suppressed) {
    expect(digest).toEqual(suppressedDigest(digest.window));
    return;
  }

  const capacity = improvementFrictionDigestBucketCapacity(digest.window);
  expect(digest.publishedBucketCount).toBeGreaterThanOrEqual(1);
  expect(digest.publishedBucketCount).toBeLessThanOrEqual(capacity);
  expect(digest.totalEventCount).toBe(digest.periods.reduce((total, period) => total + period.eventCount, 0));
  for (const period of digest.periods) {
    // A released cell had >= 5 distinct contributors, each with event_count >= 1.
    expect(period.eventCount).toBeGreaterThanOrEqual(5);
    expect(period.periodStart >= digest.window.from && period.periodStart <= digest.window.to).toBe(true);
    if (digest.window.granularity === "week") expect(utcWeekday(period.periodStart)).toBe(1);
  }
  expect(new Set(digest.periods.map((period) => period.periodStart)).size).toBeLessThanOrEqual(
    digest.publishedBucketCount
  );
  for (const rows of Object.values(digest.rollups)) {
    for (const row of rows) {
      expect(Number.isSafeInteger(row.publishedBuckets)).toBe(true);
      expect(row.publishedBuckets).toBeGreaterThanOrEqual(1);
      expect(row.publishedBuckets).toBeLessThanOrEqual(digest.publishedBucketCount);
      expect(row.eventCount).toBeGreaterThanOrEqual(5 * row.publishedBuckets);
    }
  }
  expect(digest.hasSuppressedGroups).not.toBeNull();
  expect(Object.keys(digest.hasSuppressedGroups ?? {}).sort()).toEqual(["builds", "durations", "fieldFriction", "periods"]);
  for (const flag of Object.values(digest.hasSuppressedGroups ?? {})) expect(typeof flag).toBe("boolean");
}

function checkDigest(digest: ImprovementFrictionDigest): ImprovementFrictionDigest {
  assertPrivacySafeBody(200, JSON.stringify(digest));
  return digest;
}

afterAll(() => {
  expect(scannedResponses).toBeGreaterThan(100);
  expect(scannedOidcDiagnostic401s).toBeGreaterThan(0);
  expect([...scannedStatuses].sort((left, right) => left - right)).toEqual([200, 400, 401, 403, 404, 500, 503]);
});

type InjectableApp = { inject: ReturnType<typeof buildApp>["inject"] };

async function getDigest(app: InjectableApp, query = "", headers: Record<string, string> = devHeaders) {
  const response = await app.inject({ method: "GET", url: `${digestUrl}${query}`, headers });
  assertPrivacySafeBody(response.statusCode, response.body);
  return response;
}

// ---------------------------------------------------------------------------
// Synthetic fixtures.
// ---------------------------------------------------------------------------

function contributor(n: number): string {
  return createHash("sha256").update(`synthetic-friction-digest-contributor-${n}`).digest("hex");
}

function range(first: number, last: number): number[] {
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

type EventLabels = Partial<Omit<SyntheticImprovementEventRow, "account_id" | "contributor_hash" | "occurred_at">>;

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
const syncTimeout: EventLabels = Object.freeze({
  app_surface: "web",
  workflow: "sync",
  stage: "transport",
  event_type: "sync_failed",
  outcome_code: "retryable_failure",
  error_code: "timeout",
  duration_bucket: "5s_to_15s",
  build_version: "web.local",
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
const labTask: EventLabels = Object.freeze({
  app_surface: "web",
  workflow: "lab_work",
  stage: "readout",
  event_type: "lab_task_completed",
  outcome_code: "success",
  error_code: "none",
  duration_bucket: "30s_to_60s",
  build_version: "20400",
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
const syncTimeoutPeriod = {
  appSurface: "web",
  workflow: "sync",
  stage: "transport",
  eventType: "sync_failed",
  outcomeCode: "retryable_failure",
  errorCode: "timeout"
};
const toothPeriod = {
  appSurface: "iphone",
  workflow: "case_import",
  stage: "human_check",
  eventType: "field_corrected",
  outcomeCode: "human_override",
  errorCode: "none"
};
const shadeField = { eventType: "parser_missed_field", fieldKey: "shade", disposition: "missing", confidenceBand: "not_provided" };
const toothField = { eventType: "field_corrected", fieldKey: "tooth", disposition: "corrected", confidenceBand: "medium" };
const parseDuration = { workflow: "case_import", stage: "parse", eventType: "parser_missed_field", durationBucket: "1s_to_5s" };
const syncDuration = { workflow: "sync", stage: "transport", eventType: "sync_failed", durationBucket: "5s_to_15s" };
const parseBuild = {
  buildVersion: "20400",
  configurationVersion: "bounded.v1",
  eventType: "parser_missed_field",
  outcomeCode: "partial",
  errorCode: "none"
};
const syncBuild = {
  buildVersion: "web.local",
  configurationVersion: "bounded.v1",
  eventType: "sync_failed",
  outcomeCode: "retryable_failure",
  errorCode: "timeout"
};
const allFlags = (value: boolean) => ({ periods: value, fieldFriction: value, durations: value, builds: value });

function newDb(now = fixedNow): FrictionDigestSqlSimulator {
  const db = new FrictionDigestSqlSimulator({ now });
  db.addConfig(accountId, "bounded.v1");
  db.addConfig(otherAccountId, "bounded.v1");
  return db;
}

function seedCell(
  db: FrictionDigestSqlSimulator,
  options: { account?: string; at: string; contributors: readonly number[]; eventCount?: number; labels?: EventLabels }
): void {
  db.addEvents(
    options.contributors.map((n) => ({
      account_id: options.account ?? accountId,
      contributor_hash: contributor(n),
      occurred_at: options.at,
      event_count: options.eventCount ?? 1,
      ...options.labels
    }))
  );
}

/**
 * Default week window 2026-10-26 .. 2026-11-22. Two buckets qualify (11-09 with
 * 5 contributors, 11-16 with 6); 11-02 has only 4. A 4-contributor cell in 11-16
 * is withheld in every family. Boundary events sit just outside both ends, and
 * the other tenant has its own data in the same weeks.
 */
function seedRichDataset(db: FrictionDigestSqlSimulator): void {
  seedCell(db, { at: "2026-11-10T09:00:00.000Z", contributors: range(1, 5), eventCount: 2, labels: parseMiss });
  seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 6), labels: parseMiss });
  seedCell(db, { at: "2026-11-18T14:00:00.000Z", contributors: range(2, 6), labels: syncTimeout });
  seedCell(db, { at: "2026-11-19T10:00:00.000Z", contributors: range(1, 4), eventCount: 3, labels: toothCorrection });
  seedCell(db, { at: "2026-11-03T10:00:00.000Z", contributors: range(7, 10), labels: parseMiss });
  // Just before the window start and at the (exclusive) window end.
  seedCell(db, { at: "2026-10-25T23:59:59.999Z", contributors: range(1, 5), labels: parseMiss });
  seedCell(db, { at: "2026-11-23T00:00:00.000Z", contributors: range(1, 8), labels: parseMiss });
  // Another tenant, same weeks.
  seedCell(db, { account: otherAccountId, at: "2026-11-17T09:00:00.000Z", contributors: range(1, 7), eventCount: 5, labels: parseMiss });
  seedCell(db, { account: otherAccountId, at: "2026-11-18T09:00:00.000Z", contributors: range(1, 9), eventCount: 4, labels: labTask });
}

const richDigest = Object.freeze({
  schemaVersion: improvementFrictionDigestSchemaVersion,
  window: defaultWeekWindow,
  minimumContributors: 5,
  suppressed: false,
  publishedBucketCount: 2,
  totalEventCount: 21,
  periods: [
    { periodStart: "2026-11-09", ...parseMissPeriod, eventCount: 10 },
    { periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 6 },
    { periodStart: "2026-11-16", ...syncTimeoutPeriod, eventCount: 5 }
  ],
  rollups: {
    fieldFriction: [{ ...shadeField, eventCount: 16, publishedBuckets: 2 }],
    durations: [
      { ...parseDuration, eventCount: 16, publishedBuckets: 2 },
      { ...syncDuration, eventCount: 5, publishedBuckets: 1 }
    ],
    builds: [
      { ...parseBuild, eventCount: 16, publishedBuckets: 2 },
      { ...syncBuild, eventCount: 5, publishedBuckets: 1 }
    ]
  },
  hasSuppressedGroups: allFlags(true)
});

const storeScope: ImprovementAccountScope = Object.freeze({
  accountId,
  accountKind: "demo",
  userId: actorId,
  membershipRole: "admin",
  synthetic: true
});
const otherScope: ImprovementAccountScope = Object.freeze({ ...storeScope, accountId: otherAccountId });

function windowFor(query: Record<string, string> = {}, now = fixedNow): ImprovementFrictionDigestWindow {
  const window = resolveImprovementFrictionDigestWindow(query, now);
  if (!window) throw new Error(`fixture window is invalid: ${JSON.stringify(query)}`);
  return window;
}

async function storeDigest(
  db: FrictionDigestSqlSimulator,
  query: Record<string, string> = {},
  scope: ImprovementAccountScope = storeScope
): Promise<ImprovementFrictionDigest> {
  return checkDigest(await new PostgresImprovementStore(db).getFrictionDigest(scope, windowFor(query)));
}

const controlStatements = new Set([readOnlyBegin, "COMMIT", "ROLLBACK"]);

function dataStatements(client: SimulatedClient) {
  return client.statements.filter((statement) => !controlStatements.has(statement.text));
}

function cellStatements(client: SimulatedClient) {
  return dataStatements(client).filter((statement) => statement.text !== frictionDigestSnapshotSql);
}

// ---------------------------------------------------------------------------
// Route fakes. The improvement store delegates to PostgresImprovementStore
// over the SQL simulator, so route tests see real SQL-shaped behavior.
// ---------------------------------------------------------------------------

class FakeAccountStore implements CaseProofAccountStore {
  memberships: CaseProofAccountMembershipRecord[] = [];
  lookups: string[] = [];

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.lookups.push(userId);
    return this.memberships;
  }
  async getAccountById(_accountId: string): Promise<CaseProofAccountRecord | null> {
    return null;
  }
  async getMembership(_accountId: string, _userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    return null;
  }
  async getMembershipForUser(_accountId: string, _userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    return null;
  }
}

function membership(
  role: CaseProofAccountMembershipRecord["role"],
  overrides: Partial<CaseProofAccountMembershipRecord> = {}
): CaseProofAccountMembershipRecord {
  return {
    membershipId: "20000000-0000-4000-8000-0000000000d2",
    accountId,
    accountKind: "demo",
    userId: actorId,
    role,
    membershipStatus: "active",
    synthetic: true,
    createdAt: "2026-08-20T00:00:00.000Z",
    updatedAt: "2026-08-20T00:00:00.000Z",
    deletedAt: null,
    deleted: false,
    active: true,
    ...overrides
  };
}

class SimulatedDigestStore implements ImprovementStore {
  readonly postgres: PostgresImprovementStore;
  digestCalls: Array<{ scope: ImprovementAccountScope; window: ImprovementFrictionDigestWindow }> = [];
  digestError: Error | null = null;

  constructor(readonly db: FrictionDigestSqlSimulator = newDb()) {
    this.postgres = new PostgresImprovementStore(db);
  }

  async getFrictionDigest(scope: ImprovementAccountScope, window: ImprovementFrictionDigestWindow) {
    this.digestCalls.push({ scope, window });
    if (this.digestError) throw this.digestError;
    return this.postgres.getFrictionDigest(scope, window);
  }
  async appendEvents(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async getSummary(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async getConfig() {
    return builtinImprovementConfig;
  }
  async createCandidate(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async createRelease(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async createRollback(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async recordSafetySignal(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async getOpportunitySnapshot(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async recordAnalysisCandidate(): Promise<never> {
    throw new Error("not used by the digest");
  }
  async withExclusiveAnalysisRun(): Promise<never> {
    throw new Error("not used by the digest");
  }
}

function enabledConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret, ...overrides });
}

function digestApp(
  role: CaseProofAccountMembershipRecord["role"] | null = "admin",
  configOverrides: Partial<AppConfig> = {},
  db: FrictionDigestSqlSimulator = newDb()
) {
  const accounts = new FakeAccountStore();
  if (role) accounts.memberships = [membership(role)];
  const improvements = new SimulatedDigestStore(db);
  const app = buildApp({
    config: enabledConfig(configOverrides),
    caseProofAccountStore: accounts,
    improvementStore: improvements
  });
  return { app, accounts, improvements };
}

// ---------------------------------------------------------------------------
// Route.
// ---------------------------------------------------------------------------

describe("friction digest route", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(fixedNow);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns an aggregate-only digest of finalized buckets to an account admin with the server-derived scope", async () => {
    const db = newDb();
    seedRichDataset(db);
    const { app, improvements } = digestApp("admin", {}, db);
    try {
      const response = await getDigest(app, "", { ...devHeaders, "x-account-id": otherAccountId });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(richDigest);
      expect(improvements.digestCalls).toHaveLength(1);
      expect(improvements.digestCalls[0].scope).toEqual(storeScope);
      expect(improvements.digestCalls[0].window).toEqual(defaultWeekWindow);
    } finally {
      await app.close();
    }
  });

  it("returns finalized UTC day buckets for granularity=day", async () => {
    const db = newDb();
    seedRichDataset(db);
    const { app } = digestApp("admin", {}, db);
    try {
      const response = await getDigest(app, "?granularity=day&from=2026-11-17&to=2026-11-19");
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        schemaVersion: improvementFrictionDigestSchemaVersion,
        window: { from: "2026-11-17", to: "2026-11-19", granularity: "day", days: 3 },
        minimumContributors: 5,
        suppressed: false,
        publishedBucketCount: 2,
        totalEventCount: 11,
        periods: [
          { periodStart: "2026-11-17", ...parseMissPeriod, eventCount: 6 },
          { periodStart: "2026-11-18", ...syncTimeoutPeriod, eventCount: 5 }
        ],
        rollups: {
          fieldFriction: [{ ...shadeField, eventCount: 6, publishedBuckets: 1 }],
          durations: [
            { ...parseDuration, eventCount: 6, publishedBuckets: 1 },
            { ...syncDuration, eventCount: 5, publishedBuckets: 1 }
          ],
          builds: [
            { ...parseBuild, eventCount: 6, publishedBuckets: 1 },
            { ...syncBuild, eventCount: 5, publishedBuckets: 1 }
          ]
        },
        // 2026-11-19 holds only a 4-contributor cell.
        hasSuppressedGroups: allFlags(true)
      });
    } finally {
      await app.close();
    }
  });

  it("matches the synthetic response example in docs/improvement/friction-digest.md", () => {
    const doc = readFileSync(resolve(__dirname, "../../docs/improvement/friction-digest.md"), "utf8");
    const example = /```json\n([\s\S]*?)\n```/u.exec(doc)?.[1];
    expect(example).toBeDefined();
    assertPrivacySafeBody(200, example!);
    expect(JSON.parse(example!)).toEqual(richDigest);
  });

  it("serves owners the same digest", async () => {
    const db = newDb();
    seedRichDataset(db);
    const { app, improvements } = digestApp("owner", {}, db);
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(richDigest);
      expect(improvements.digestCalls[0].scope.membershipRole).toBe("owner");
    } finally {
      await app.close();
    }
  });

  it("returns the whole-window suppressed state when there is no data", async () => {
    const { app } = digestApp("admin");
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(suppressedDigest(defaultWeekWindow));
    } finally {
      await app.close();
    }
  });

  it("returns byte-identical suppressed payloads for 0, 1, 2, 3, or 4 contributors, and for many contributors spread below k per bucket", async () => {
    const bodies = new Set<string>();
    const cohorts: Array<(db: FrictionDigestSqlSimulator) => void> = [0, 1, 2, 3, 4].map(
      (count) => (db) => seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, count), eventCount: 7 * (count + 1), labels: parseMiss })
    );
    // 12 distinct contributors overall, but only 4 in any one bucket.
    cohorts.push((db) => {
      seedCell(db, { at: "2026-11-03T09:00:00.000Z", contributors: range(1, 4), labels: parseMiss });
      seedCell(db, { at: "2026-11-10T09:00:00.000Z", contributors: range(5, 8), labels: syncTimeout });
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(9, 12), eventCount: 1000, labels: toothCorrection });
    });
    for (const seed of cohorts) {
      const db = newDb();
      seed(db);
      const { app } = digestApp("admin", {}, db);
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual(suppressedDigest(defaultWeekWindow));
        bodies.add(response.body);
        // Only the bucket qualification query ran: no breakdown is computed for a suppressed window.
        expect(cellStatements(db.lastClient).map((statement) => statement.text)).toEqual([frictionDigestQualifiedBucketSql]);
      } finally {
        await app.close();
      }
    }
    expect(bodies.size).toBe(1);
  });

  it("is a 404 before authentication or store access when the improvement system is disabled", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const improvements = new SimulatedDigestStore();
    const app = buildApp({ config: testConfig(), caseProofAccountStore: accounts, improvementStore: improvements });
    try {
      const response = await getDigest(app, "?limit=10", {});
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(accounts.lookups).toEqual([]);
      expect(improvements.digestCalls).toEqual([]);
      expect(improvements.db.clients).toEqual([]);
    } finally {
      await app.close();
    }
  });

  describe("handler order: 404 flag -> 401/403 requireRole(viewer) -> 400 query -> 403 membership/admin -> 503 store", () => {
    const tokenConfig: Partial<AppConfig> = { devAuthEnabled: false, authMode: "token", syncApiToken };

    it("checks authentication before the query", async () => {
      const accounts = new FakeAccountStore();
      const app = buildApp({ config: enabledConfig(tokenConfig), caseProofAccountStore: accounts });
      try {
        const response = await getDigest(app, "?limit=10", {});
        expect(response.statusCode).toBe(401);
        expect(response.json()).toEqual({ error: "authentication_required" });
        expect(accounts.lookups).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it("rejects a credential role below viewer with insufficient_role before the query or any membership lookup", async () => {
      const { app, accounts, improvements } = digestApp("admin");
      try {
        for (const query of ["", "?limit=10"]) {
          const response = await getDigest(app, query, { "x-dev-user": actorId, "x-dev-role": "caseproof_tester" });
          expect(response.statusCode).toBe(403);
          expect(response.json()).toEqual({ error: "insufficient_role" });
        }
        expect(accounts.lookups).toEqual([]);
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it("validates the query before membership lookup, then membership, then admin role, then the store", async () => {
      const accounts = new FakeAccountStore();
      const app = buildApp({ config: enabledConfig(), caseProofAccountStore: accounts });
      try {
        const badQuery = await getDigest(app, "?limit=10");
        expect(badQuery.statusCode).toBe(400);
        expect(badQuery.json()).toEqual({ error: "invalid_improvement_query" });
        expect(accounts.lookups).toEqual([]);

        const noMembership = await getDigest(app);
        expect(noMembership.statusCode).toBe(403);
        expect(noMembership.json()).toEqual({ error: "exact_active_membership_required" });

        accounts.memberships = [membership("operator")];
        const notAdmin = await getDigest(app);
        expect(notAdmin.statusCode).toBe(403);
        expect(notAdmin.json()).toEqual({ error: "account_admin_required" });

        accounts.memberships = [membership("admin")];
        const noStore = await getDigest(app);
        expect(noStore.statusCode).toBe(503);
        expect(noStore.json()).toEqual({ error: "improvement_store_unavailable" });
        expect(accounts.lookups).toEqual([actorId, actorId, actorId]);
      } finally {
        await app.close();
      }
    });
  });

  describe("authentication and authorization", () => {
    const tokenConfig: Partial<AppConfig> = { devAuthEnabled: false, authMode: "token", syncApiToken };

    it.each([
      ["missing credentials", {}],
      ["a wrong bearer token", { authorization: "Bearer wrong-token" }],
      ["a non-bearer authorization header", { authorization: `Basic ${syncApiToken}` }]
    ])("rejects %s with 401 before membership or store access", async (_label, headers) => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin", { userId: tokenActorId })];
      const improvements = new SimulatedDigestStore();
      const app = buildApp({
        config: enabledConfig(tokenConfig),
        caseProofAccountStore: accounts,
        improvementStore: improvements
      });
      try {
        const response = await getDigest(app, "", headers as Record<string, string>);
        expect(response.statusCode).toBe(401);
        expect(response.json()).toEqual({ error: "authentication_required" });
        expect(accounts.lookups).toEqual([]);
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it.each([
      ["missing credentials", {}, "missing_bearer_token"],
      ["a malformed bearer token", { authorization: "Bearer wrong-token" }, "oidc_jwt_verification_failed"]
    ])(
      "with OIDC diagnostics enabled, rejects %s with 401 and a fixed reason that never echoes request data",
      async (_label, headers, reason) => {
        const accounts = new FakeAccountStore();
        accounts.memberships = [membership("admin")];
        const improvements = new SimulatedDigestStore();
        const app = buildApp({
          config: enabledConfig({
            devAuthEnabled: false,
            authMode: "oidc",
            oidcIssuer: "https://synthetic-idp.invalid/",
            oidcAudience: "clinic-case-manager-web-sync",
            oidcJwksUrl: "https://synthetic-idp.invalid/.well-known/jwks.json",
            oidcAuthDiagnosticsEnabled: true
          }),
          caseProofAccountStore: accounts,
          improvementStore: improvements
        });
        try {
          const response = await getDigest(app, `?from=2026-11-16&accountId=${otherAccountId}`, headers as Record<string, string>);
          scannedOidcDiagnostic401s += 1;
          expect(response.statusCode).toBe(401);
          expect(response.json()).toEqual({ error: "authentication_required", reason });
          expect(response.json().reason).toMatch(/^[a-z_]+$/u);
          expect(response.body).not.toContain("2026-11-16");
          expect(accounts.lookups).toEqual([]);
          expect(improvements.digestCalls).toEqual([]);
        } finally {
          await app.close();
        }
      }
    );

    it("accepts the correct token credential when it maps to an active admin membership (positive control)", async () => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin", { userId: tokenActorId })];
      const improvements = new SimulatedDigestStore();
      const app = buildApp({
        config: enabledConfig(tokenConfig),
        caseProofAccountStore: accounts,
        improvementStore: improvements
      });
      try {
        const response = await getDigest(app, "", { authorization: `Bearer ${syncApiToken}` });
        expect(response.statusCode).toBe(200);
        expect(improvements.digestCalls).toHaveLength(1);
      } finally {
        await app.close();
      }
    });

    it("rejects an invalid dev-mode actor identity with 401", async () => {
      const { app, accounts, improvements } = digestApp("admin");
      try {
        const response = await getDigest(app, "", { "x-dev-user": ` ${actorId}`, "x-dev-role": "admin" });
        expect(response.statusCode).toBe(401);
        expect(accounts.lookups).toEqual([]);
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it.each(["operator", "viewer"] as const)(
      "rejects a %s membership with account_admin_required, even with an admin credential role",
      async (role) => {
        const { app, improvements } = digestApp(role);
        try {
          const response = await getDigest(app, "", { "x-dev-user": actorId, "x-dev-role": "admin" });
          expect(response.statusCode).toBe(403);
          expect(response.json()).toEqual({ error: "account_admin_required" });
          expect(improvements.digestCalls).toEqual([]);
        } finally {
          await app.close();
        }
      }
    );

    it.each([
      ["zero", [] as CaseProofAccountMembershipRecord[]],
      [
        "multiple",
        [
          membership("admin"),
          membership("admin", { membershipId: "60000000-0000-4000-8000-0000000000d6", accountId: otherAccountId })
        ]
      ],
      ["inactive", [membership("admin", { active: false, membershipStatus: "inactive" })]],
      ["another user's", [membership("admin", { userId: "synthetic-someone-else" })]]
    ])("rejects %s memberships with exact_active_membership_required", async (_label, memberships) => {
      const accounts = new FakeAccountStore();
      accounts.memberships = memberships;
      const improvements = new SimulatedDigestStore();
      const app = buildApp({ config: enabledConfig(), caseProofAccountStore: accounts, improvementStore: improvements });
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(403);
        expect(response.json()).toEqual({ error: "exact_active_membership_required" });
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });
  });

  describe("tenant boundary", () => {
    it.each([
      ["accountId", `?accountId=${otherAccountId}`],
      ["account_id", `?account_id=${otherAccountId}`],
      ["accountId alongside a valid window", `?from=2026-11-16&to=${lastCompletedSunday}&accountId=${otherAccountId}`],
      ["role", "?role=admin"]
    ])("rejects a client-supplied %s with 400 before membership or store access", async (_label, query) => {
      const { app, accounts, improvements } = digestApp("admin");
      try {
        const response = await getDigest(app, query);
        expect(response.statusCode).toBe(400);
        expect(response.json()).toEqual({ error: "invalid_improvement_query" });
        expect(accounts.lookups).toEqual([]);
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });
  });

  describe("date-range validation (finalized buckets only)", () => {
    it.each([
      ["an impossible date", "?granularity=day&from=2026-09-31"],
      ["an impossible month", "?granularity=day&from=2026-13-01"],
      ["a non-padded date", "?granularity=day&to=2026-11-5"],
      ["a compact date", "?granularity=day&from=20261101"],
      ["a timestamp instead of a date", "?granularity=day&from=2026-11-01T00:00:00Z"],
      ["an empty date", "?from="],
      ["a repeated parameter", "?granularity=day&from=2026-11-20&from=2026-11-21"],
      ["an unknown granularity", "?granularity=month"],
      ["an unknown key", "?limit=10"],
      // granularity=day: to must be yesterday (UTC) or earlier.
      ["day: to = today", `?granularity=day&to=${today}`],
      ["day: to = tomorrow", "?granularity=day&to=2026-11-26"],
      ["day: from = today", `?granularity=day&from=${today}`],
      ["day: from after to", "?granularity=day&from=2026-11-20&to=2026-11-15"],
      ["day: from before retention (today - 90)", "?granularity=day&from=2026-08-27&to=2026-09-03"],
      ["day: a default from that falls outside retention", "?granularity=day&to=2026-09-20"],
      // granularity=week (default): from a UTC Monday, to a UTC Sunday no later than the last completed Sunday.
      ["week: to = today", `?to=${today}`],
      ["week: the current, unfinished week", `?from=2026-11-23&to=2026-11-29`],
      ["week: from is not a Monday", `?from=2026-10-27&to=${lastCompletedSunday}`],
      ["week: to is not a Sunday", "?from=2026-10-26&to=2026-11-21"],
      ["week: only to, not a Sunday", "?to=2026-11-21"],
      ["week: only from, not a Monday", "?from=2026-11-17"],
      ["week: from after to", "?from=2026-11-16&to=2026-11-15"],
      ["week: a Monday before retention", "?from=2026-08-24&to=2026-09-20"],
      ["week: explicit granularity with day-aligned dates", "?granularity=week&from=2026-11-17&to=2026-11-18"]
    ])("rejects %s with 400 before membership or store access", async (_label, query) => {
      const { app, accounts, improvements } = digestApp("admin");
      try {
        const response = await getDigest(app, query);
        expect(response.statusCode).toBe(400);
        expect(response.json()).toEqual({ error: "invalid_improvement_query" });
        expect(accounts.lookups).toEqual([]);
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it.each([
      ["week defaults (to = last completed Sunday, from = to - 27)", "", defaultWeekWindow],
      ["day defaults (to = yesterday, from = to - 27)", "?granularity=day", defaultDayWindow],
      ["day: to = yesterday", `?granularity=day&to=${yesterday}`, defaultDayWindow],
      ["day: a single finalized day", `?granularity=day&from=${yesterday}&to=${yesterday}`, { from: yesterday, to: yesterday, granularity: "day", days: 1 }],
      ["day: only from", "?granularity=day&from=2026-11-20", { from: "2026-11-20", to: yesterday, granularity: "day", days: 5 }],
      ["day: a month boundary", "?granularity=day&from=2026-10-31&to=2026-11-01", { from: "2026-10-31", to: "2026-11-01", granularity: "day", days: 2 }],
      [
        "day: the longest window (from = today - 89, 89 finalized days)",
        "?granularity=day&from=2026-08-28",
        { from: "2026-08-28", to: yesterday, granularity: "day", days: 89 }
      ],
      ["week: only to (a Sunday)", "?to=2026-11-15", { from: "2026-10-19", to: "2026-11-15", granularity: "week", days: 28 }],
      ["week: only from (a Monday)", "?from=2026-11-16", { from: "2026-11-16", to: lastCompletedSunday, granularity: "week", days: 7 }],
      [
        "week: the longest window (12 complete ISO weeks)",
        `?granularity=week&from=2026-08-31&to=${lastCompletedSunday}`,
        { from: "2026-08-31", to: lastCompletedSunday, granularity: "week", days: 84 }
      ]
    ])("accepts %s and passes the resolved window to the store", async (_label, query, window) => {
      const { app, improvements } = digestApp("admin");
      try {
        const response = await getDigest(app, query);
        expect(response.statusCode).toBe(200);
        expect(improvements.digestCalls.map((call) => call.window)).toEqual([window]);
        expect(response.json().window).toEqual(window);
      } finally {
        await app.close();
      }
    });

    it("uses the injected clock as the single source of today", async () => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin")];
      const improvements = new SimulatedDigestStore();
      const app = Fastify({ logger: false });
      // A Sunday just before midnight: that Sunday's ISO week is not complete yet.
      const injectedNow = new Date("2026-03-01T23:59:59.999Z");
      registerImprovementRoutes(app, enabledConfig(), accounts, improvements, () => injectedNow);
      try {
        const weekDefaults = await getDigest(app);
        expect(weekDefaults.statusCode).toBe(200);
        expect(weekDefaults.json().window).toEqual({ from: "2026-01-26", to: "2026-02-22", granularity: "week", days: 28 });
        const dayDefaults = await getDigest(app, "?granularity=day");
        expect(dayDefaults.json().window).toEqual({ from: "2026-02-01", to: "2026-02-28", granularity: "day", days: 28 });
        expect((await getDigest(app, "?from=2026-02-23&to=2026-03-01")).statusCode).toBe(400);
        expect((await getDigest(app, "?granularity=day&to=2026-03-01")).statusCode).toBe(400);
        expect(improvements.digestCalls).toHaveLength(2);
      } finally {
        await app.close();
      }
    });
  });

  describe("failure responses", () => {
    it("returns 503 when the improvement store is unavailable", async () => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin")];
      const app = buildApp({ config: enabledConfig(), caseProofAccountStore: accounts });
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: "improvement_store_unavailable" });
      } finally {
        await app.close();
      }
    });

    it("returns 503 when the account store is unavailable", async () => {
      const improvements = new SimulatedDigestStore();
      const app = buildApp({ config: enabledConfig(), improvementStore: improvements });
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: "account_store_unavailable" });
        expect(improvements.digestCalls).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it("returns a generic 500 without echoing a store error that names private columns", async () => {
      const { app, improvements } = digestApp("admin");
      improvements.digestError = new Error(
        `contributor_hash workflow_run_id event_id ${contributor(1)} ${accountId} ${timestampLabel}`
      );
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({
          error: "internal_server_error",
          requestId: response.headers["x-request-id"],
          failureCode: "unexpected_error"
        });
      } finally {
        await app.close();
      }
    });

    it("returns a generic 500 and rolls back when a digest statement fails", async () => {
      const db = newDb();
      seedRichDataset(db);
      db.failOn = /has_suppressed_groups/u;
      const { app } = digestApp("admin", {}, db);
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({
          error: "internal_server_error",
          requestId: response.headers["x-request-id"],
          failureCode: "unexpected_error"
        });
        expect(db.lastClient.statements.at(-1)?.text).toBe("ROLLBACK");
        expect(db.lastClient.releaseCount).toBe(1);
      } finally {
        await app.close();
      }
    });
  });

  it("serves the Postgres-backed digest through buildApp without running maintenance inside the read-only transaction", async () => {
    const db = newDb();
    seedRichDataset(db);
    const store = new PostgresImprovementStore(db);
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const app = buildApp({ config: enabledConfig(), caseProofAccountStore: accounts, improvementStore: store });
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(richDigest);
      expect(db.clients).toHaveLength(1);
      const statements = db.lastClient.statements.map((statement) => statement.text);
      expect(statements[0]).toBe(readOnlyBegin);
      expect(statements.at(-1)).toBe("COMMIT");
      expect(statements.some((text) => /^\s*(INSERT|UPDATE|DELETE)\b/iu.test(text))).toBe(false);
    } finally {
      store.stopMaintenance();
      await app.close();
    }
  });
});

// ---------------------------------------------------------------------------
// Window resolver.
// ---------------------------------------------------------------------------

describe("friction digest window resolver", () => {
  it("anchors day windows to the UTC calendar day of the supplied clock and never includes today", () => {
    expect(resolveImprovementFrictionDigestWindow({ granularity: "day" }, new Date("2026-11-25T00:00:00.000Z"))?.to).toBe("2026-11-24");
    expect(resolveImprovementFrictionDigestWindow({ granularity: "day" }, new Date("2026-11-24T23:59:59.999Z"))?.to).toBe("2026-11-23");
    expect(
      resolveImprovementFrictionDigestWindow({ granularity: "day", to: "2026-11-24" }, new Date("2026-11-24T23:59:59.999Z"))
    ).toBeNull();
    expect(
      resolveImprovementFrictionDigestWindow({ granularity: "day", to: "2026-11-24" }, new Date("2026-11-25T00:00:00.000Z"))?.to
    ).toBe("2026-11-24");
  });

  it("anchors week windows to the last completed ISO week (Monday 00:00Z boundary)", () => {
    expect(resolveImprovementFrictionDigestWindow({}, new Date("2026-11-23T00:00:00.000Z"))).toEqual({
      from: "2026-10-26",
      to: "2026-11-22",
      granularity: "week",
      days: 28
    });
    // Sunday 23:59:59.999Z: that Sunday's week is still open.
    expect(resolveImprovementFrictionDigestWindow({}, new Date("2026-11-22T23:59:59.999Z"))?.to).toBe("2026-11-15");
    expect(resolveImprovementFrictionDigestWindow({ to: "2026-11-22" }, new Date("2026-11-22T23:59:59.999Z"))).toBeNull();
    expect(resolveImprovementFrictionDigestWindow({ to: "2026-11-22" }, new Date("2026-11-23T00:00:00.000Z"))?.to).toBe("2026-11-22");
  });

  it("rejects an unusable clock or query object", () => {
    expect(resolveImprovementFrictionDigestWindow({}, new Date(Number.NaN))).toBeNull();
    expect(resolveImprovementFrictionDigestWindow(undefined, fixedNow)).toBeNull();
    expect(resolveImprovementFrictionDigestWindow(null, fixedNow)).toBeNull();
  });

  it("accepts leap days only in leap years", () => {
    const leapNow = new Date("2028-03-15T12:00:00.000Z");
    expect(resolveImprovementFrictionDigestWindow({ granularity: "day", from: "2028-02-29" }, leapNow)).toEqual({
      from: "2028-02-29",
      to: "2028-03-14",
      granularity: "day",
      days: 15
    });
    expect(
      resolveImprovementFrictionDigestWindow({ granularity: "day", from: "2027-02-29" }, new Date("2027-03-15T12:00:00.000Z"))
    ).toBeNull();
  });

  it("bounds the number of buckets: at most 89 finalized days or 12 complete ISO weeks", () => {
    expect(improvementFrictionDigestBucketCapacity(windowFor())).toBe(4);
    expect(improvementFrictionDigestBucketCapacity(windowFor({ granularity: "day" }))).toBe(28);
    expect(improvementFrictionDigestBucketCapacity(windowFor({ granularity: "day", from: "2026-08-28" }))).toBe(89);
    expect(improvementFrictionDigestBucketCapacity(windowFor({ from: "2026-08-31" }))).toBe(12);
    expect(resolveImprovementFrictionDigestWindow({ granularity: "day", from: "2026-08-27" }, fixedNow)).toBeNull();
    expect(resolveImprovementFrictionDigestWindow({ from: "2026-08-24" }, fixedNow)).toBeNull();
  });

  it("filters events on explicit UTC midnight bounds [from 00:00Z, to + 1 day 00:00Z)", () => {
    expect(improvementFrictionDigestEventBounds(windowFor({ granularity: "day", from: "2026-11-17", to: "2026-11-18" }))).toEqual({
      startInclusive: "2026-11-17T00:00:00.000Z",
      endExclusive: "2026-11-19T00:00:00.000Z"
    });
    expect(improvementFrictionDigestEventBounds(windowFor())).toEqual({
      startInclusive: "2026-10-26T00:00:00.000Z",
      endExclusive: "2026-11-23T00:00:00.000Z"
    });
  });
});

// ---------------------------------------------------------------------------
// Allow-list mapper, fed raw SQL-shaped rows directly.
// ---------------------------------------------------------------------------

describe("friction digest allow-list mapper", () => {
  const mapperWindow = windowFor(); // week, 2026-10-26 .. 2026-11-22, capacity 4
  const validPeriodRow = Object.freeze({
    period_start: "2026-11-16",
    app_surface: "iphone",
    workflow: "case_import",
    stage: "parse",
    event_type: "parser_missed_field",
    outcome_code: "partial",
    error_code: "none",
    event_count: "12",
    min_cell_contributors: "6"
  });
  const validFieldRow = Object.freeze({
    event_type: "field_corrected",
    field_key: "patient_identifier",
    disposition: "corrected",
    confidence_band: "low",
    event_count: "15",
    published_buckets: "2",
    min_cell_contributors: "6"
  });
  const validDurationRow = Object.freeze({
    workflow: "case_import",
    stage: "ai_review",
    event_type: "ai_succeeded",
    duration_bucket: "15s_to_30s",
    event_count: "20",
    published_buckets: "1",
    min_cell_contributors: "5"
  });
  const validBuildRow = Object.freeze({
    build_version: "20400",
    configuration_version: "bounded.v1",
    event_type: "sync_failed",
    outcome_code: "retryable_failure",
    error_code: "timeout",
    event_count: "5",
    published_buckets: "1",
    min_cell_contributors: "5"
  });
  const pollution = Object.freeze({
    account_id: accountId,
    contributor_hash: contributor(1),
    event_id: uuidLabel,
    workflow_run_id: uuidLabel,
    role_class: "admin",
    occurred_at: timestampLabel,
    expires_at: timestampLabel,
    snapshot_at: fixedSnapshot,
    model_label: "safe-model.v1",
    prompt_version: "prompt.v1",
    bucket_contributor_count: "6",
    cell_contributor_count: "6",
    contributor_count: "6"
  });

  function rawSource(overrides: Partial<ImprovementFrictionDigestSource> = {}): ImprovementFrictionDigestSource {
    return {
      qualifiedBucketCount: "2",
      periods: [validPeriodRow],
      rollups: { fieldFriction: [validFieldRow], durations: [validDurationRow], builds: [validBuildRow] },
      suppressedGroupFlags: allFlags(false),
      ...overrides
    };
  }

  const mappedValidDigest = {
    schemaVersion: improvementFrictionDigestSchemaVersion,
    window: defaultWeekWindow,
    minimumContributors: 5,
    suppressed: false,
    publishedBucketCount: 2,
    totalEventCount: 12,
    periods: [{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 12 }],
    rollups: {
      fieldFriction: [
        { eventType: "field_corrected", fieldKey: "patient_identifier", disposition: "corrected", confidenceBand: "low", eventCount: 15, publishedBuckets: 2 }
      ],
      durations: [
        { workflow: "case_import", stage: "ai_review", eventType: "ai_succeeded", durationBucket: "15s_to_30s", eventCount: 20, publishedBuckets: 1 }
      ],
      builds: [{ ...syncBuild, buildVersion: "20400", eventCount: 5, publishedBuckets: 1 }]
    },
    hasSuppressedGroups: allFlags(false)
  };

  function mapped(source: ImprovementFrictionDigestSource, window: ImprovementFrictionDigestWindow = mapperWindow) {
    return checkDigest(buildImprovementFrictionDigest(window, source));
  }

  it("copies only allow-listed fields and drops exact contributor counts and extra columns", () => {
    const digest = mapped(
      rawSource({
        periods: [{ ...validPeriodRow, ...pollution }],
        rollups: {
          fieldFriction: [{ ...validFieldRow, ...pollution, contributor_count: "6" }],
          durations: [{ ...validDurationRow, ...pollution }],
          builds: [{ ...validBuildRow, ...pollution }]
        }
      })
    );
    expect(digest).toEqual(mappedValidDigest);
  });

  it.each([
    ["an unknown event type", { event_type: "Jane Doe" }],
    ["a non-enum error code", { error_code: "patient_name" }],
    ["a timestamp period start", { period_start: "2026-11-16T00:00:00Z" }],
    ["a non-Monday period start in week mode", { period_start: "2026-11-17" }],
    ["a period start after the window", { period_start: "2026-11-23" }],
    ["a period start before the window", { period_start: "2026-10-19" }],
    ["a negative event count", { event_count: "-1" }],
    ["a fractional event count", { event_count: "1.5" }],
    ["fewer events than its smallest base cell has contributors", { event_count: "5", min_cell_contributors: "6" }],
    ["a missing contributor evidence count", { min_cell_contributors: undefined }],
    ["a non-numeric contributor evidence count", { min_cell_contributors: "many" }],
    ["only the legacy contributor_count column", { min_cell_contributors: undefined, contributor_count: "6" }]
  ])("drops a period row with %s silently (no suppression flag)", (_label, mutation) => {
    const digest = mapped(rawSource({ periods: [{ ...validPeriodRow, ...mutation }, validPeriodRow] }));
    expect(digest.periods).toEqual(mappedValidDigest.periods);
    expect(digest.totalEventCount).toBe(12);
    expect(digest.hasSuppressedGroups).toEqual(allFlags(false));
  });

  it("drops day-mode period starts outside the window", () => {
    const window = windowFor({ granularity: "day", from: "2026-11-17", to: "2026-11-18" });
    const digest = mapped(
      rawSource({
        qualifiedBucketCount: "2",
        periods: ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"].map((day) => ({ ...validPeriodRow, period_start: day })),
        rollups: { fieldFriction: [], durations: [], builds: [] }
      }),
      window
    );
    expect(digest.periods.map((period) => period.periodStart)).toEqual(["2026-11-17", "2026-11-18"]);
  });

  it("withholds a period row whose smallest base cell had 4 contributors and flips hasSuppressedGroups.periods even when SQL reported false", () => {
    const digest = mapped(rawSource({ periods: [{ ...validPeriodRow, min_cell_contributors: "4" }] }));
    expect(digest.periods).toEqual([]);
    expect(digest.totalEventCount).toBe(0);
    expect(digest.hasSuppressedGroups).toEqual({ ...allFlags(false), periods: true });
  });

  const rollupCases = [
    ["fieldFriction", validFieldRow, { field_key: "patient_name" }],
    ["durations", validDurationRow, { duration_bucket: "forever" }],
    ["builds", validBuildRow, { error_code: "Jane Doe" }]
  ] as const;

  describe.each(rollupCases)("%s rollup rows", (family, validRow, badLabel) => {
    it.each([
      ["an unknown label", badLabel],
      ["zero published buckets", { published_buckets: "0" }],
      ["more published buckets than the window holds", { published_buckets: "5" }],
      ["fewer events than published buckets x minimum contributors", { event_count: String(Number(validRow.published_buckets) * Number(validRow.min_cell_contributors) - 1) }],
      ["a missing published bucket count", { published_buckets: undefined }],
      ["a missing minimum contributor count", { min_cell_contributors: undefined }],
      ["only the legacy min_bucket_contributors column", { min_cell_contributors: undefined, min_bucket_contributors: "6" }]
    ])("drops a row with %s silently", (_label, mutation) => {
      const digest = mapped(rawSource({ rollups: { ...rawSource().rollups, [family]: [{ ...validRow, ...mutation }] } }));
      expect(digest.rollups[family]).toEqual([]);
      expect(digest.hasSuppressedGroups).toEqual(allFlags(false));
    });

    it("withholds a row whose smallest base cell had 4 contributors and flips its flag", () => {
      const digest = mapped(
        rawSource({ rollups: { ...rawSource().rollups, [family]: [{ ...validRow, min_cell_contributors: "4" }] } })
      );
      expect(digest.rollups[family]).toEqual([]);
      expect(digest.hasSuppressedGroups).toEqual({ ...allFlags(false), [family]: true });
    });
  });

  it.each([undefined, null, "false", "f", 0, {}])("fails closed to hasSuppressedGroups=true for a non-boolean SQL flag %j", (flag) => {
    const digest = mapped(rawSource({ suppressedGroupFlags: { ...allFlags(false), durations: flag } }));
    expect(digest.hasSuppressedGroups).toEqual({ ...allFlags(false), durations: true });
  });

  it.each(["0", 0, null, undefined, "abc", "-1", "1.5", "5", 5])(
    "suppresses the whole window for a missing, malformed, or impossible qualified bucket count %j",
    (qualifiedBucketCount) => {
      expect(mapped(rawSource({ qualifiedBucketCount }))).toEqual(suppressedDigest(defaultWeekWindow));
    }
  );

  it.each(["2", 2, "4"])("publishes for a qualified bucket count of %j within the window capacity", (qualifiedBucketCount) => {
    const digest = mapped(rawSource({ qualifiedBucketCount }));
    expect(digest.suppressed).toBe(false);
    expect(digest.publishedBucketCount).toBe(Number(qualifiedBucketCount));
  });

  it("maps the empty source to the suppressed payload", () => {
    expect(mapped(emptyImprovementFrictionDigestSource)).toEqual(suppressedDigest(defaultWeekWindow));
  });

  it.each([
    ["a UUID build", { build_version: uuidLabel }],
    ["a 64-hex hash build", { build_version: hashLabel }],
    ["an ISO timestamp build", { build_version: timestampLabel }],
    ["a free-text build", { build_version: "Jane Doe 1" }],
    ["a four-part build", { build_version: "1.2.3.4" }],
    ["a seven-digit build", { build_version: "1234567" }],
    ["a prefixed build", { build_version: "v20400" }],
    ["a UUID configuration", { configuration_version: uuidLabel }],
    ["a 64-hex hash configuration", { configuration_version: hashLabel }],
    ["an ISO timestamp configuration", { configuration_version: timestampLabel }],
    ["a compact timestamp configuration", { configuration_version: "cfg.20261125T1430" }],
    ["a long numeric configuration", { configuration_version: "cfg.1764081000" }],
    ["a free-text configuration", { configuration_version: "Jane Doe" }]
  ])("never returns %s label in builds", (_label, mutation) => {
    const digest = mapped(rawSource({ rollups: { ...rawSource().rollups, builds: [{ ...validBuildRow, ...mutation }] } }));
    expect(digest.rollups.builds).toEqual([]);
  });

  it.each(["20400", "624", "2.4.0", "web.local"])("returns the compact build label %s", (buildVersion) => {
    const digest = mapped(rawSource({ rollups: { ...rawSource().rollups, builds: [{ ...validBuildRow, build_version: buildVersion }] } }));
    expect(digest.rollups.builds.map((row) => row.buildVersion)).toEqual([buildVersion]);
  });
});

// ---------------------------------------------------------------------------
// PostgresImprovementStore against the behavioral SQL simulator.
// ---------------------------------------------------------------------------

describe("Postgres friction digest store (SQL simulator)", () => {
  describe("statements and transaction", () => {
    it("runs only parameterized, account-scoped SELECTs inside one read-only snapshot", async () => {
      const db = newDb();
      seedRichDataset(db);
      expect(await storeDigest(db)).toEqual(richDigest);

      expect(db.clients).toHaveLength(1);
      expect(db.poolQueries).toEqual([]);
      const client = db.lastClient;
      const texts = client.statements.map((statement) => statement.text);
      expect(texts[0]).toBe(readOnlyBegin);
      expect(texts[1]).toBe(frictionDigestSnapshotSql);
      expect(texts.at(-1)).toBe("COMMIT");
      expect(texts.filter((text) => text === readOnlyBegin)).toHaveLength(1);
      expect(client.releaseCount).toBe(1);
      for (const statement of client.statements.slice(1)) {
        expect(statement.readOnly).toBe(true);
        expect(statement.isolation).toBe("repeatable read");
      }

      expect(dataStatements(client)[0]).toMatchObject({ text: frictionDigestSnapshotSql, values: undefined });
      expect(frictionDigestSnapshotSql).not.toMatch(/\bFROM\b/u);

      const cells = cellStatements(client);
      expect(cells.map((statement) => statement.text)).toEqual([
        frictionDigestQualifiedBucketSql,
        frictionDigestPeriodSql,
        frictionDigestRollupSql.fieldFriction,
        frictionDigestRollupSql.durations,
        frictionDigestRollupSql.builds,
        frictionDigestSuppressedGroupSql.periods,
        frictionDigestSuppressedGroupSql.fieldFriction,
        frictionDigestSuppressedGroupSql.durations,
        frictionDigestSuppressedGroupSql.builds
      ]);
      const buildsStatements = new Set([frictionDigestRollupSql.builds, frictionDigestSuppressedGroupSql.builds]);
      const suppressedStatements = new Set(Object.values(frictionDigestSuppressedGroupSql));
      for (const { text, values } of cells) {
        expect(values).toEqual([accountId, "2026-10-26T00:00:00.000Z", "2026-11-23T00:00:00.000Z", fixedSnapshot, "week", 5]);
        expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|UPSERT|TRUNCATE|ALTER|DROP|CREATE|GRANT|COPY|CALL)\b/iu);
        expect(text).not.toMatch(/SELECT\s+\*/u);
        expect(text).not.toContain("${");
        expect(text).not.toContain("CURRENT_TIMESTAMP");
        expect(text).toContain("expires_at > $4::timestamptz");

        // Every statement reads events exactly once, through the one shared released-base-cells prefix.
        expect(text.startsWith(frictionDigestCellsCteSql)).toBe(true);
        expect(text.split("FROM improvement_events")).toHaveLength(2);
        expect(text.split("COUNT(DISTINCT contributor_hash)")).toHaveLength(2);
        // k is applied exactly once, to base cells: released (>= k) and its complement, withheld (< k).
        expect(text.match(/\$6::integer/gu)).toEqual(["$6::integer", "$6::integer"]);
        expect(text).toContain("WHERE cell_contributor_count >= $6::integer");
        expect(text).toContain("WHERE cell_contributor_count < $6::integer");
        expect(text).not.toContain("HAVING");
        // After the prefix, a statement reads released cells only, or withheld cells only inside one boolean EXISTS.
        const outer = text.slice(frictionDigestCellsCteSql.length);
        expect(outer).not.toMatch(/\bbase\b|improvement_events/u);
        if (suppressedStatements.has(text)) {
          expect(outer).toMatch(/^\s*SELECT EXISTS \(\s*SELECT 1 FROM withheld\b/u);
          expect(outer).not.toContain("released");
        } else {
          expect(outer).toMatch(/\bFROM released\b/u);
          expect(outer).not.toContain("withheld");
        }
        expect(text).not.toMatch(
          /improvement_(daily_aggregates|canary_assignments|releases|candidates|rollbacks|safety_signals|evaluation)/u
        );
        // Only the builds family joins server-owned configs, and only for the same account.
        expect(text.includes("improvement_workflow_configs")).toBe(buildsStatements.has(text));

        // Scoped by the caller's account as $1; the account column is never selected.
        expect(text).toContain("account_id = $1");
        const withoutScope = text.split("cfg.account_id = $1").join("").split("account_id = $1").join("");
        expect(withoutScope).not.toContain("account_id");

        // contributor_hash never leaves SQL except as COUNT(DISTINCT ...).
        expect(text.split("COUNT(DISTINCT contributor_hash)").join("")).not.toContain("contributor_hash");
        for (const column of [
          "event_id",
          "workflow_run_id",
          "role_class",
          "event_fingerprint",
          "prompt_version",
          "parser_version",
          "model_label",
          "evaluator_version",
          "app_version",
          "received_at",
          "last_event_at",
          "account_kind",
          "synthetic"
        ]) {
          expect(text).not.toContain(column);
        }
        expect(values ?? []).not.toContain(actorId);
        expect(values ?? []).not.toContain("admin");
      }
      for (const text of [frictionDigestPeriodSql, ...Object.values(frictionDigestRollupSql)]) {
        expect(text).toMatch(/ORDER BY /u);
      }
      expect(frictionDigestRollupSql.fieldFriction).toContain("field_key IS NOT NULL");
      expect(frictionDigestSuppressedGroupSql.fieldFriction).toContain("field_key IS NOT NULL");
    });

    it("defines base cells as one UTC day x the full label tuple of every family, and k only on those cells", () => {
      const normalize = (sql: string) => sql.replace(/\s+/gu, " ").trim();
      const labels = frictionDigestBaseCellLabelColumns.join(", ");
      const day = "(occurred_at AT TIME ZONE 'UTC')::date";
      expect(normalize(frictionDigestCellsCteSql)).toBe(
        [
          `WITH base AS ( SELECT ${day} AS cell_day, ${labels}, SUM(event_count) AS cell_event_count,`,
          "COUNT(DISTINCT contributor_hash) AS cell_contributor_count FROM improvement_events",
          "WHERE account_id = $1 AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz AND expires_at > $4::timestamptz",
          `GROUP BY ${day}, ${labels} ),`,
          "released AS ( SELECT CASE WHEN $5::text = 'week' THEN date_trunc('week', cell_day::timestamp)::date ELSE cell_day END AS bucket_start,",
          `${labels}, cell_event_count, cell_contributor_count FROM base WHERE cell_contributor_count >= $6::integer ),`,
          `withheld AS ( SELECT ${labels} FROM base WHERE cell_contributor_count < $6::integer )`
        ].join(" ")
      );
      expect([...frictionDigestBaseCellLabelColumns].sort()).toEqual([
        "app_surface",
        "build_version",
        "confidence_band",
        "configuration_version",
        "disposition",
        "duration_bucket",
        "error_code",
        "event_type",
        "field_key",
        "outcome_code",
        "stage",
        "workflow"
      ]);
      // Every family groups released cells only by labels that are part of the base tuple.
      for (const text of [frictionDigestPeriodSql, ...Object.values(frictionDigestRollupSql)]) {
        const groupBy = /GROUP BY ([a-z_, ]+) ORDER BY/u.exec(normalize(text.slice(frictionDigestCellsCteSql.length)))?.[1];
        expect(groupBy).toBeDefined();
        for (const column of groupBy!.split(", ").filter((name) => name !== "bucket_start")) {
          expect(frictionDigestBaseCellLabelColumns).toContain(column);
        }
      }
    });

    it("the simulator refuses SQL it does not model instead of guessing", async () => {
      const db = newDb();
      seedRichDataset(db);
      const values = [accountId, "2026-10-26T00:00:00.000Z", "2026-11-23T00:00:00.000Z", fixedSnapshot, "week", 5];
      const statements: Array<[string, RegExp]> = [
        // The pre-fix per-bucket shape.
        ["WITH per_bucket AS (SELECT 1 FROM improvement_events) SELECT COUNT(*)::text AS qualified_bucket_count FROM per_bucket", /unsupported statement/u],
        // An identity column in the base cell.
        [frictionDigestPeriodSql.replace("cell_day,", "cell_day, role_class,"), /may not be grouped or selected/u],
        // A base GROUP BY that drops a selected label (SQLSTATE 42803).
        [frictionDigestPeriodSql.replace(/(GROUP BY [^\n]*\n\s*)app_surface, /u, "$1"), /GROUP BY clause/u],
        // A raw row read and an unknown outer source.
        [`${frictionDigestCellsCteSql}\nSELECT * FROM released`, /unsupported select item/u],
        [`${frictionDigestCellsCteSql}\nSELECT event_type FROM improvement_events`, /unsupported outer source/u],
        // A non-aggregate column outside GROUP BY.
        [`${frictionDigestCellsCteSql}\nSELECT event_type, SUM(cell_event_count)::text AS event_count FROM released`, /GROUP BY clause/u],
        // A filter the simulator does not model.
        [`${frictionDigestCellsCteSql}\nSELECT EXISTS ( SELECT 1 FROM withheld WHERE role_class = 'admin' ) AS has_suppressed_groups`, /unsupported filter/u]
      ];
      for (const [text, error] of statements) {
        const client = await db.connect();
        await client.query(readOnlyBegin);
        await expect(client.query(text, values)).rejects.toThrow(error);
        await client.query("ROLLBACK");
        client.release();
      }
    });

    it("reads the snapshot timestamp once from the database clock and binds it to every statement", async () => {
      // The database clock differs from the request clock that resolved the window.
      const db = newDb(new Date("2026-11-25T16:45:12.345Z"));
      seedRichDataset(db);
      await storeDigest(db);
      const statements = dataStatements(db.lastClient);
      expect(statements.filter((statement) => statement.text === frictionDigestSnapshotSql)).toHaveLength(1);
      expect(new Set(cellStatements(db.lastClient).map((statement) => statement.values?.[3]))).toEqual(
        new Set(["2026-11-25T16:45:12.345000Z"])
      );
    });

    it("reads every statement from one REPEATABLE READ snapshot even if events commit mid-digest", async () => {
      const control = newDb();
      seedRichDataset(control);
      const expected = await storeDigest(control);

      const db = newDb();
      seedRichDataset(db);
      db.afterStatement = (text) => {
        if (text !== frictionDigestQualifiedBucketSql) return;
        db.afterStatement = null;
        seedCell(db, { at: "2026-11-17T12:00:00.000Z", contributors: range(1, 9), eventCount: 50, labels: toothCorrection });
      };
      expect(await storeDigest(db)).toEqual(expected);
      // A later digest sees the committed rows: a new 9-contributor base cell of 9 x 50 events.
      // The 4-contributor tooth cell on 2026-11-19 stays withheld: k applies per UTC-day base cell,
      // so a same-label cell on another day of the week never lifts it over k.
      const later = await storeDigest(db);
      expect(later.totalEventCount).toBe((expected.totalEventCount ?? 0) + 450);
      expect(later.periods).toContainEqual({ periodStart: "2026-11-16", ...toothPeriod, eventCount: 450 });
    });

    it.each([
      ["snapshot", /snapshot_at/u],
      ["qualified bucket count", /qualified_bucket_count/u],
      ["periods", /period_start/u],
      ["rollup", /published_buckets/u],
      ["suppressed-group flag", /has_suppressed_groups/u]
    ])("rolls back, releases the connection, and rethrows when the %s statement fails", async (_label, failOn) => {
      const db = newDb();
      seedRichDataset(db);
      db.failOn = failOn;
      await expect(new PostgresImprovementStore(db).getFrictionDigest(storeScope, windowFor())).rejects.toThrow(
        "synthetic query failure"
      );
      const client = db.lastClient;
      const texts = client.statements.map((statement) => statement.text);
      expect(texts[0]).toBe(readOnlyBegin);
      expect(texts.at(-1)).toBe("ROLLBACK");
      expect(texts).not.toContain("COMMIT");
      // The store stops at the first failure.
      expect(texts.filter((text) => failOn.test(text))).toHaveLength(1);
      expect(client.releaseCount).toBe(1);
    });

    it.each([null, 42, "2026-11-25 15:30:00", "2026-11-25T15:30:00Z", "2026-11-25T15:30:00.000Z", "now"])(
      "refuses a malformed snapshot timestamp %j, rolls back, and releases the connection",
      async (snapshot) => {
        const db = newDb();
        seedRichDataset(db);
        db.snapshotOverride = snapshot;
        await expect(new PostgresImprovementStore(db).getFrictionDigest(storeScope, windowFor())).rejects.toThrow(
          /snapshot timestamp is invalid/u
        );
        expect(cellStatements(db.lastClient)).toEqual([]);
        expect(db.lastClient.statements.at(-1)?.text).toBe("ROLLBACK");
        expect(db.lastClient.releaseCount).toBe(1);
      }
    );

    it.each([
      { from: "2026-02-30", to: "2026-03-01", granularity: "week", days: 2 },
      { from: "2026-11-22", to: "2026-11-16", granularity: "week", days: 7 },
      { from: "2026-11-16", to: "2026-11-22", granularity: "month", days: 7 }
    ])("refuses an unresolved window %j before opening a connection", async (window) => {
      const db = newDb();
      await expect(
        new PostgresImprovementStore(db).getFrictionDigest(storeScope, window as unknown as ImprovementFrictionDigestWindow)
      ).rejects.toThrow(/resolved/u);
      expect(db.clients).toEqual([]);
    });

    it("the simulator rejects a write inside the digest's read-only transaction like Postgres (SQLSTATE 25006)", async () => {
      const db = newDb();
      const client = await db.connect();
      await client.query(readOnlyBegin);
      await expect(
        client.query("INSERT INTO improvement_events (account_id) VALUES ($1)", [accountId])
      ).rejects.toMatchObject({ code: "25006" });
      await expect(client.query(frictionDigestSnapshotSql)).rejects.toMatchObject({ code: "25P02" });
      await client.query("ROLLBACK");
      client.release();
      expect(db.events).toEqual([]);
    });

    it("ignores extra columns a careless SELECT * would add to every row", async () => {
      const clean = newDb();
      seedRichDataset(clean);
      const polluted = newDb();
      seedRichDataset(polluted);
      polluted.outputPollution = {
        account_id: accountId,
        contributor_hash: contributor(1),
        contributor_count: "999",
        event_id: uuidLabel,
        workflow_run_id: uuidLabel,
        role_class: "admin",
        occurred_at: timestampLabel,
        expires_at: timestampLabel,
        model_label: "safe-model.v1",
        prompt_version: "prompt.v1"
      };
      expect(await storeDigest(polluted)).toEqual(await storeDigest(clean));
    });
  });

  describe("bucketing", () => {
    it("splits UTC days exactly at 23:59:59Z / 00:00:00Z and honors both window edges", async () => {
      const db = newDb();
      seedCell(db, { at: "2026-11-16T23:59:59.999Z", contributors: range(1, 9), labels: parseMiss });
      seedCell(db, { at: "2026-11-17T00:00:00.000Z", contributors: range(1, 5), eventCount: 1, labels: parseMiss });
      seedCell(db, { at: "2026-11-17T23:59:59.000Z", contributors: range(1, 5), eventCount: 2, labels: parseMiss });
      seedCell(db, { at: "2026-11-18T00:00:00.000Z", contributors: range(1, 5), eventCount: 3, labels: parseMiss });
      seedCell(db, { at: "2026-11-19T00:00:00.000Z", contributors: range(1, 9), labels: parseMiss });

      const day = await storeDigest(db, { granularity: "day", from: "2026-11-17", to: "2026-11-18" });
      expect(day.publishedBucketCount).toBe(2);
      expect(day.periods).toEqual([
        { periodStart: "2026-11-17", ...parseMissPeriod, eventCount: 15 },
        { periodStart: "2026-11-18", ...parseMissPeriod, eventCount: 15 }
      ]);
      expect(day.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 30, publishedBuckets: 2 }]);
      expect(day.hasSuppressedGroups).toEqual(allFlags(false));

      // The same events fall into one ISO week (Monday 2026-11-16 .. Sunday 2026-11-22).
      const week = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(week.publishedBucketCount).toBe(1);
      expect(week.periods).toEqual([{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 48 }]);
      expect(week.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 48, publishedBuckets: 1 }]);
    });

    it("splits ISO weeks exactly at Sunday 23:59:59Z / Monday 00:00:00Z", async () => {
      const db = newDb();
      seedCell(db, { at: "2026-11-15T23:59:59.000Z", contributors: range(1, 5), eventCount: 1, labels: parseMiss });
      seedCell(db, { at: "2026-11-16T00:00:00.000Z", contributors: range(1, 5), eventCount: 3, labels: parseMiss });

      const week = await storeDigest(db, { from: "2026-11-09", to: "2026-11-22" });
      expect(week.publishedBucketCount).toBe(2);
      expect(week.periods).toEqual([
        { periodStart: "2026-11-09", ...parseMissPeriod, eventCount: 5 },
        { periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 15 }
      ]);
      expect(week.rollups.durations).toEqual([{ ...parseDuration, eventCount: 20, publishedBuckets: 2 }]);

      const day = await storeDigest(db, { granularity: "day", from: "2026-11-15", to: "2026-11-16" });
      expect(day.periods.map((period) => [period.periodStart, period.eventCount])).toEqual([
        ["2026-11-15", 5],
        ["2026-11-16", 15]
      ]);
    });

    it("applies k once, per UTC-day base cell, so a week never publishes sub-k days", async () => {
      // 3 + 2 distinct contributors on two days of one ISO week: 5 in the week, but no base cell reaches k.
      const db = newDb();
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 3), labels: parseMiss });
      seedCell(db, { at: "2026-11-18T09:00:00.000Z", contributors: range(4, 5), labels: parseMiss });

      const week = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(week).toEqual(suppressedDigest({ from: "2026-11-16", to: "2026-11-22", granularity: "week", days: 7 }));
      const day = await storeDigest(db, { granularity: "day", from: "2026-11-17", to: "2026-11-18" });
      expect(day).toEqual(suppressedDigest({ from: "2026-11-17", to: "2026-11-18", granularity: "day", days: 2 }));

      // Once one day reaches k, the week shows exactly that day's released cell and nothing from the other day.
      seedCell(db, { at: "2026-11-17T10:00:00.000Z", contributors: range(4, 5), labels: parseMiss });
      const released = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(released.publishedBucketCount).toBe(1);
      expect(released.periods).toEqual([{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 5 }]);
      expect(released.hasSuppressedGroups).toEqual(allFlags(true));
    });

    it("withholds a base cell whose label tuple differs from a released cell in any one column", async () => {
      // Same period labels and day; contributor 6's events differ only in duration, field, or build.
      for (const variant of [
        { duration_bucket: "5s_to_15s" },
        { field_key: "tooth" },
        { disposition: "corrected" },
        { confidence_band: "low" },
        { build_version: "20500" },
        { configuration_version: "bounded.v9" }
      ] as const) {
        const db = newDb();
        seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 5), labels: parseMiss });
        seedCell(db, { at: "2026-11-17T10:00:00.000Z", contributors: [6], eventCount: 9, labels: { ...parseMiss, ...variant } });
        const digest = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
        expect(digest.totalEventCount).toBe(5);
        expect(digest.periods).toEqual([{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 5 }]);
        expect(digest.rollups).toEqual({
          fieldFriction: [{ ...shadeField, eventCount: 5, publishedBuckets: 1 }],
          durations: [{ ...parseDuration, eventCount: 5, publishedBuckets: 1 }],
          builds: [{ ...parseBuild, eventCount: 5, publishedBuckets: 1 }]
        });
        // bounded.v9 is not a registered configuration, so its withheld cell is not a builds cell.
        expect(digest.hasSuppressedGroups).toEqual({
          ...allFlags(true),
          builds: !("configuration_version" in variant)
        });
      }
    });
  });

  describe("expiry", () => {
    it("excludes events whose expires_at <= the snapshot and keeps events whose expires_at > the snapshot", async () => {
      // Database clock 2026-11-26T10:00:00Z; the request clock (fixedNow) resolved the window a day earlier.
      const db = newDb(new Date("2026-11-26T10:00:00.000Z"));
      seedCell(db, { at: "2026-08-28T09:59:59.999Z", contributors: range(1, 5), labels: syncTimeout }); // expires before
      seedCell(db, { at: "2026-08-28T10:00:00.000Z", contributors: range(1, 5), labels: toothCorrection }); // expires == snapshot
      seedCell(db, { at: "2026-08-28T10:00:00.001Z", contributors: range(1, 5), labels: parseMiss }); // expires 1 ms after
      const window = windowFor({ granularity: "day", from: "2026-08-28", to: "2026-08-28" });

      const digest = checkDigest(await new PostgresImprovementStore(db).getFrictionDigest(storeScope, window));
      expect(cellStatements(db.lastClient)[0].values?.[3]).toBe("2026-11-26T10:00:00.000000Z");
      expect(digest.publishedBucketCount).toBe(1);
      expect(digest.periods).toEqual([{ periodStart: "2026-08-28", ...parseMissPeriod, eventCount: 5 }]);
      expect(digest.rollups.fieldFriction).toEqual([{ ...shadeField, eventCount: 5, publishedBuckets: 1 }]);
      expect(digest.rollups.builds).toEqual([{ ...parseBuild, eventCount: 5, publishedBuckets: 1 }]);
      // Expired events are gone, not "withheld".
      expect(digest.hasSuppressedGroups).toEqual(allFlags(false));

      // With only expired events left, the window is suppressed.
      const expiredOnly = newDb(new Date("2026-11-26T10:00:00.001Z"));
      seedCell(expiredOnly, { at: "2026-08-28T10:00:00.000Z", contributors: range(1, 9), labels: parseMiss });
      seedCell(expiredOnly, { at: "2026-08-28T10:00:00.001Z", contributors: range(1, 9), labels: parseMiss });
      expect(checkDigest(await new PostgresImprovementStore(expiredOnly).getFrictionDigest(storeScope, window))).toEqual(
        suppressedDigest(window)
      );
    });
  });

  describe("tenant isolation", () => {
    it("never lets another tenant's contributors, events, or configurations bleed into a digest", async () => {
      const db = newDb();
      db.addConfig(otherAccountId, "bounded.v2");
      // accountId has 4 contributors; otherAccountId has the same 4 hashes plus a fifth, same bucket and labels.
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 4), labels: parseMiss });
      seedCell(db, { account: otherAccountId, at: "2026-11-17T09:00:00.000Z", contributors: range(1, 5), eventCount: 9, labels: parseMiss });
      seedCell(db, {
        account: otherAccountId,
        at: "2026-11-18T09:00:00.000Z",
        contributors: range(1, 8),
        labels: { ...labTask, configuration_version: "bounded.v2" }
      });

      expect(await storeDigest(db)).toEqual(suppressedDigest(defaultWeekWindow));

      const other = await storeDigest(db, {}, otherScope);
      expect(other.publishedBucketCount).toBe(1);
      expect(other.totalEventCount).toBe(45 + 8);
      expect(other.periods.map((period) => [period.workflow, period.eventCount])).toEqual([
        ["case_import", 45],
        ["lab_work", 8]
      ]);
      expect(other.rollups.builds.map((row) => [row.configurationVersion, row.eventCount])).toEqual([
        ["bounded.v1", 45],
        ["bounded.v2", 8]
      ]);

      // A fifth accountId contributor releases accountId's own 2026-11-17 cell only. Two more
      // accountId cells name a configuration that exists only for the other tenant: a released
      // one (5 contributors) and a withheld one (1). Neither ever joins into accountId's builds.
      seedCell(db, { at: "2026-11-17T10:00:00.000Z", contributors: [5], labels: parseMiss });
      seedCell(db, { at: "2026-11-19T09:00:00.000Z", contributors: range(1, 5), labels: { ...parseMiss, configuration_version: "bounded.v2" } });
      seedCell(db, { at: "2026-11-20T09:00:00.000Z", contributors: [1], labels: { ...parseMiss, configuration_version: "bounded.v2" } });
      const own = await storeDigest(db);
      expect(own).toEqual({
        schemaVersion: improvementFrictionDigestSchemaVersion,
        window: defaultWeekWindow,
        minimumContributors: 5,
        suppressed: false,
        publishedBucketCount: 1,
        totalEventCount: 10,
        periods: [{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 10 }],
        rollups: {
          fieldFriction: [{ ...shadeField, eventCount: 10, publishedBuckets: 1 }],
          durations: [{ ...parseDuration, eventCount: 10, publishedBuckets: 1 }],
          builds: [{ ...parseBuild, eventCount: 5, publishedBuckets: 1 }]
        },
        // The only withheld cell names bounded.v2, which is not registered for accountId, so it is not a builds cell.
        hasSuppressedGroups: { ...allFlags(true), builds: false }
      });
      expect(cellStatements(db.lastClient).every((statement) => statement.values?.[0] === accountId)).toBe(true);
    });
  });

  describe("k >= 5 distinct contributors per released base cell", () => {
    it.each([
      [4, true],
      [5, false]
    ])("a cell with %i distinct contributors is withheld=%s and sets hasSuppressedGroups accordingly", async (count, withheld) => {
      const db = newDb();
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 5), labels: parseMiss });
      // One contributor sends two rows into the cell: still one distinct contributor.
      seedCell(db, { at: "2026-11-18T09:00:00.000Z", contributors: [...range(1, count), 1], labels: toothCorrection });

      const digest = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(digest.publishedBucketCount).toBe(1);
      expect(digest.hasSuppressedGroups).toEqual(allFlags(withheld));
      const toothEvents = count + 1;
      expect(digest.periods.filter((period) => period.eventType === "field_corrected")).toEqual(
        withheld ? [] : [{ periodStart: "2026-11-16", ...toothPeriod, eventCount: toothEvents }]
      );
      expect(digest.rollups.fieldFriction.filter((row) => row.fieldKey === "tooth")).toEqual(
        withheld ? [] : [{ ...toothField, eventCount: toothEvents, publishedBuckets: 1 }]
      );
      expect(digest.rollups.durations.filter((row) => row.eventType === "field_corrected")).toHaveLength(withheld ? 0 : 1);
      expect(digest.rollups.builds.filter((row) => row.eventType === "field_corrected")).toHaveLength(withheld ? 0 : 1);
      // The qualified cell is unaffected either way.
      expect(digest.periods.filter((period) => period.eventType === "parser_missed_field")).toEqual([
        { periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 5 }
      ]);
    });

    it.each([
      [4, true],
      [5, false]
    ])("a window whose only base cell has %i distinct contributors is suppressed=%s, regardless of event volume", async (count, suppressed) => {
      const db = newDb();
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, count), eventCount: 1000, labels: parseMiss });
      const digest = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(digest.suppressed).toBe(suppressed);
      expect(digest.publishedBucketCount).toBe(suppressed ? 0 : 1);
      expect(digest.totalEventCount).toBe(suppressed ? null : 5000);
    });
  });

  describe("no differencing across overlapping windows", () => {
    function seedQualifiedHistory(db: FrictionDigestSqlSimulator): void {
      seedCell(db, { at: "2026-10-27T09:00:00.000Z", contributors: range(1, 5), labels: parseMiss });
      seedCell(db, { at: "2026-11-03T09:00:00.000Z", contributors: range(1, 6), eventCount: 2, labels: parseMiss });
      seedCell(db, { at: "2026-11-04T09:00:00.000Z", contributors: range(2, 6), labels: syncTimeout });
    }

    function seedSmallCohort(db: FrictionDigestSqlSimulator, count: number, at: string): void {
      // Same labels as released cells, so a shared-window total would move if it leaked.
      seedCell(db, { at, contributors: range(101, 100 + count), eventCount: 7, labels: parseMiss });
      seedCell(db, { at, contributors: range(101, 100 + count), labels: syncTimeout });
    }

    it.each([1, 2, 3, 4])(
      "adding a bucket with %i contributors to an already-qualified window leaves every released count identical",
      async (count) => {
        const db = newDb();
        seedQualifiedHistory(db);
        const before = await storeDigest(db);
        expect(before.hasSuppressedGroups).toEqual(allFlags(false));

        seedSmallCohort(db, count, "2026-11-17T09:00:00.000Z");
        const after = await storeDigest(db);
        expect(after.publishedBucketCount).toBe(before.publishedBucketCount);
        expect(after.totalEventCount).toBe(before.totalEventCount);
        expect(after.periods).toEqual(before.periods);
        expect(after.rollups).toEqual(before.rollups);
        // Only a boolean says something was withheld.
        expect(after.hasSuppressedGroups).toEqual(allFlags(true));

        // Overlapping windows (weeks 1-3 vs weeks 1-4) cannot be differenced to recover the small bucket.
        const shorter = await storeDigest(db, { from: "2026-10-26", to: "2026-11-15" });
        expect(shorter.rollups).toEqual(after.rollups);
        expect(shorter.periods).toEqual(after.periods);
        expect(shorter.totalEventCount).toBe(after.totalEventCount);
      }
    );

    it.each([1, 4])("does the same for day buckets (%i contributors on a new day)", async (count) => {
      const db = newDb();
      seedCell(db, { at: "2026-11-17T09:00:00.000Z", contributors: range(1, 5), labels: parseMiss });
      seedCell(db, { at: "2026-11-18T09:00:00.000Z", contributors: range(1, 6), labels: parseMiss });
      seedSmallCohort(db, count, "2026-11-19T09:00:00.000Z");

      const twoDays = await storeDigest(db, { granularity: "day", from: "2026-11-17", to: "2026-11-18" });
      const threeDays = await storeDigest(db, { granularity: "day", from: "2026-11-17", to: "2026-11-19" });
      expect(threeDays.publishedBucketCount).toBe(twoDays.publishedBucketCount);
      expect(threeDays.totalEventCount).toBe(twoDays.totalEventCount);
      expect(threeDays.periods).toEqual(twoDays.periods);
      expect(threeDays.rollups).toEqual(twoDays.rollups);
    });
  });

  describe("builds version-label hardening", () => {
    it("never returns identifier-, hash-, or timestamp-shaped labels, or configurations not registered for the account", async () => {
      const db = newDb();
      db.addConfig(otherAccountId, "bounded.v2");
      // Registered for accountId, but identifier-shaped: SQL passes them and the mapper must drop them.
      for (const label of [uuidLabel, hashLabel, timestampLabel]) db.addConfig(accountId, label);
      const at = "2026-11-17T09:00:00.000Z";
      const cohort = range(1, 5);
      // Released controls with distinct volumes for a deterministic order.
      seedCell(db, { at, contributors: cohort, eventCount: 3, labels: parseMiss });
      seedCell(db, { at, contributors: cohort, eventCount: 2, labels: { ...parseMiss, build_version: "web.local" } });
      seedCell(db, { at, contributors: cohort, eventCount: 1, labels: { ...parseMiss, build_version: "2.4.0" } });
      // Never returned.
      for (const build_version of [uuidLabel, hashLabel, timestampLabel]) {
        seedCell(db, { at, contributors: cohort, labels: { ...parseMiss, build_version } });
      }
      for (const configuration_version of [uuidLabel, hashLabel, timestampLabel, "bounded.v9", "bounded.v2"]) {
        seedCell(db, { at, contributors: cohort, labels: { ...parseMiss, configuration_version } });
      }

      const digest = await storeDigest(db, { from: "2026-11-16", to: "2026-11-22" });
      expect(digest.rollups.builds).toEqual([
        { ...parseBuild, eventCount: 15, publishedBuckets: 1 },
        { ...parseBuild, buildVersion: "web.local", eventCount: 10, publishedBuckets: 1 },
        { ...parseBuild, buildVersion: "2.4.0", eventCount: 5, publishedBuckets: 1 }
      ]);
      expect(digest.hasSuppressedGroups).toEqual(allFlags(false));
      const body = JSON.stringify(digest);
      for (const label of [uuidLabel, hashLabel, timestampLabel, "bounded.v9", "bounded.v2"]) {
        expect(body).not.toContain(label);
      }
      // Other families still count those events; they just carry no version labels.
      expect(digest.periods).toEqual([{ periodStart: "2026-11-16", ...parseMissPeriod, eventCount: 6 * 5 + 8 * 5 }]);
    });
  });
});
