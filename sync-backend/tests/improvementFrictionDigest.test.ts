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
  improvementFrictionDigestSchemaVersion,
  resolveImprovementFrictionDigestWindow,
  type ImprovementFrictionDigestSource,
  type ImprovementFrictionDigestWindow
} from "../src/platform/improvementContracts";
import type { ImprovementAccountScope, ImprovementStore } from "../src/platform/improvementStore";
import {
  frictionDigestContributorSql,
  frictionDigestPeriodSql,
  frictionDigestRollupSql,
  PostgresImprovementStore,
  type ImprovementConnectionProvider,
  type ImprovementTransactionClient
} from "../src/platform/postgresImprovementStore";
import { registerImprovementRoutes } from "../src/routes/improvement";

// All identifiers below are synthetic test fixtures.
const actorId = "synthetic-digest-admin-1";
const accountId = "10000000-0000-4000-8000-0000000000d1";
const otherAccountId = "70000000-0000-4000-8000-0000000000d7";
const tokenActorId = "sync-api-token";
const syncApiToken = "synthetic-sync-api-token-for-digest-tests";
const hashSecret = "synthetic-improvement-hash-secret-for-tests";
const syntheticContributorHash = "c".repeat(64);
const syntheticEventId = "30000000-0000-4000-8000-0000000000e1";
const syntheticWorkflowRunId = "40000000-0000-4000-8000-0000000000f1";
const digestUrl = "/v1/improvement/admin/friction-digest";
const devHeaders = { "x-dev-user": actorId, "x-dev-role": "viewer" };

// Deterministic clock: 2026-11-25 (UTC) mid-day.
const fixedNow = new Date("2026-11-25T15:30:00.000Z");
const dayMs = 24 * 60 * 60 * 1_000;
function utcDay(offsetFromToday: number, base = fixedNow): string {
  const midnight = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate());
  return new Date(midnight + offsetFromToday * dayMs).toISOString().slice(0, 10);
}
const today = utcDay(0);

const forbiddenKeySet = new Set<string>(frictionDigestForbiddenKeys);
const forbiddenLiterals = [
  "contributor_hash",
  "workflow_run_id",
  "event_id",
  accountId,
  otherAccountId,
  actorId,
  tokenActorId,
  syncApiToken,
  syntheticContributorHash,
  syntheticEventId,
  syntheticWorkflowRunId,
  "Jane Doe",
  "safe-model.v1",
  "prompt.v1"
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
const scannedStatuses = new Set<number>();

/** Every response in this file goes through this deep privacy scan. */
function assertPrivacySafeBody(statusCode: number, body: string): void {
  scannedResponses += 1;
  scannedStatuses.add(statusCode);
  const parsed: unknown = JSON.parse(body);
  expect(collectKeys(parsed).filter((key) => forbiddenKeySet.has(key))).toEqual([]);
  for (const literal of forbiddenLiterals) {
    expect(body).not.toContain(literal);
  }
  // No timestamps finer than a calendar date.
  expect(body).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}/u);
}

afterAll(() => {
  expect(scannedResponses).toBeGreaterThan(40);
  expect([...scannedStatuses].sort()).toEqual([200, 400, 401, 403, 404, 500, 503]);
});

type InjectableApp = { inject: ReturnType<typeof buildApp>["inject"] };

async function getDigest(app: InjectableApp, query = "", headers: Record<string, string> = devHeaders) {
  const response = await app.inject({ method: "GET", url: `${digestUrl}${query}`, headers });
  assertPrivacySafeBody(response.statusCode, response.body);
  return response;
}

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

/**
 * Raw SQL-shaped rows, deliberately polluted with forbidden columns that the
 * allow-list mapper must never copy into the response.
 */
const pollution = Object.freeze({
  account_id: accountId,
  contributor_hash: syntheticContributorHash,
  event_id: syntheticEventId,
  workflow_run_id: syntheticWorkflowRunId,
  role_class: "admin",
  occurred_at: "2026-11-20T10:11:12.000Z",
  model_label: "safe-model.v1",
  prompt_version: "prompt.v1"
});

function richSource(): ImprovementFrictionDigestSource {
  return {
    contributorCount: "7",
    periods: [
      {
        period_start: "2026-11-16",
        app_surface: "iphone",
        workflow: "case_import",
        stage: "parse",
        event_type: "parser_missed_field",
        outcome_code: "partial",
        error_code: "none",
        event_count: "12",
        ...pollution
      },
      {
        period_start: "2026-11-23",
        app_surface: "web",
        workflow: "sync",
        stage: "transport",
        event_type: "sync_failed",
        outcome_code: "retryable_failure",
        error_code: "timeout",
        event_count: "3"
      },
      // Unrecognized label: dropped, never echoed.
      {
        period_start: "2026-11-23",
        app_surface: "web",
        workflow: "sync",
        stage: "transport",
        event_type: "Jane Doe",
        outcome_code: "success",
        error_code: "none",
        event_count: "99"
      }
    ],
    rollups: {
      fieldFriction: [
        {
          event_type: "field_corrected",
          field_key: "patient_identifier",
          disposition: "corrected",
          confidence_band: "low",
          event_count: "9",
          contributor_count: "6",
          ...pollution
        },
        {
          event_type: "parser_missed_field",
          field_key: "shade",
          disposition: null,
          confidence_band: null,
          event_count: "5",
          contributor_count: "5"
        },
        // Below k: dropped and counted as suppressed.
        {
          event_type: "field_corrected",
          field_key: "tooth",
          disposition: "corrected",
          confidence_band: "medium",
          event_count: "40",
          contributor_count: "4"
        }
      ],
      durations: [
        {
          workflow: "case_import",
          stage: "ai_review",
          event_type: "ai_succeeded",
          duration_bucket: "15s_to_30s",
          event_count: "20",
          contributor_count: "5"
        }
      ],
      builds: [
        {
          build_version: "20400",
          configuration_version: "bounded.v1",
          event_type: "sync_failed",
          outcome_code: "retryable_failure",
          error_code: "timeout",
          event_count: "3",
          contributor_count: "5",
          ...pollution
        },
        // Malformed version label: dropped, never echoed.
        {
          build_version: "Jane Doe 1",
          configuration_version: "bounded.v1",
          event_type: "sync_failed",
          outcome_code: "retryable_failure",
          error_code: "timeout",
          event_count: "3",
          contributor_count: "9"
        }
      ]
    },
    suppressedGroupCounts: { fieldFriction: "2", durations: "1", builds: "0" }
  };
}

class FakeDigestStore implements ImprovementStore {
  digestCalls: Array<{ scope: ImprovementAccountScope; window: ImprovementFrictionDigestWindow }> = [];
  digestError: Error | null = null;
  source: ImprovementFrictionDigestSource = richSource();

  async getFrictionDigest(scope: ImprovementAccountScope, window: ImprovementFrictionDigestWindow) {
    this.digestCalls.push({ scope, window });
    if (this.digestError) throw this.digestError;
    return buildImprovementFrictionDigest(window, this.source);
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
}

function enabledConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret, ...overrides });
}

function digestApp(
  role: CaseProofAccountMembershipRecord["role"] | null = "admin",
  configOverrides: Partial<AppConfig> = {}
) {
  const accounts = new FakeAccountStore();
  if (role) accounts.memberships = [membership(role)];
  const improvements = new FakeDigestStore();
  const app = buildApp({
    config: enabledConfig(configOverrides),
    caseProofAccountStore: accounts,
    improvementStore: improvements
  });
  return { app, accounts, improvements };
}

describe("friction digest route", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(fixedNow);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns an aggregate-only digest to an account admin with the caller's server-derived scope", async () => {
    const { app, improvements } = digestApp("admin");
    try {
      const response = await getDigest(app, "", { ...devHeaders, "x-account-id": otherAccountId });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        schemaVersion: improvementFrictionDigestSchemaVersion,
        window: { from: utcDay(-27), to: today, granularity: "week", days: 28 },
        minimumContributors: 5,
        contributorCount: 7,
        suppressed: false,
        totalEventCount: 15,
        periods: [
          {
            periodStart: "2026-11-16",
            appSurface: "iphone",
            workflow: "case_import",
            stage: "parse",
            eventType: "parser_missed_field",
            outcomeCode: "partial",
            errorCode: "none",
            eventCount: 12
          },
          {
            periodStart: "2026-11-23",
            appSurface: "web",
            workflow: "sync",
            stage: "transport",
            eventType: "sync_failed",
            outcomeCode: "retryable_failure",
            errorCode: "timeout",
            eventCount: 3
          }
        ],
        rollups: {
          fieldFriction: [
            {
              eventType: "field_corrected",
              fieldKey: "patient_identifier",
              disposition: "corrected",
              confidenceBand: "low",
              eventCount: 9,
              contributorCount: 6
            },
            {
              eventType: "parser_missed_field",
              fieldKey: "shade",
              disposition: null,
              confidenceBand: null,
              eventCount: 5,
              contributorCount: 5
            }
          ],
          durations: [
            {
              workflow: "case_import",
              stage: "ai_review",
              eventType: "ai_succeeded",
              durationBucket: "15s_to_30s",
              eventCount: 20,
              contributorCount: 5
            }
          ],
          builds: [
            {
              buildVersion: "20400",
              configurationVersion: "bounded.v1",
              eventType: "sync_failed",
              outcomeCode: "retryable_failure",
              errorCode: "timeout",
              eventCount: 3,
              contributorCount: 5
            }
          ]
        },
        suppressedGroups: { fieldFriction: 3, durations: 1, builds: 0 }
      });
      expect(improvements.digestCalls).toHaveLength(1);
      expect(improvements.digestCalls[0].scope).toEqual({
        accountId,
        accountKind: "demo",
        userId: actorId,
        membershipRole: "admin",
        synthetic: true
      });
    } finally {
      await app.close();
    }
  });

  it("serves owners the same digest", async () => {
    const { app, improvements } = digestApp("owner");
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(improvements.digestCalls[0].scope.membershipRole).toBe("owner");
    } finally {
      await app.close();
    }
  });

  it("returns the empty state with whole-window suppression when there is no data", async () => {
    const { app, improvements } = digestApp("admin");
    improvements.source = emptyImprovementFrictionDigestSource;
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        schemaVersion: improvementFrictionDigestSchemaVersion,
        window: { from: utcDay(-27), to: today, granularity: "week", days: 28 },
        minimumContributors: 5,
        contributorCount: 0,
        suppressed: true,
        totalEventCount: null,
        periods: [],
        rollups: { fieldFriction: [], durations: [], builds: [] },
        suppressedGroups: { fieldFriction: 0, durations: 0, builds: 0 }
      });
    } finally {
      await app.close();
    }
  });

  it("is a 404 before authentication or store access when the improvement system is disabled", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const improvements = new FakeDigestStore();
    const app = buildApp({ config: testConfig(), caseProofAccountStore: accounts, improvementStore: improvements });
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(accounts.lookups).toEqual([]);
      expect(improvements.digestCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  describe("authentication and authorization", () => {
    const tokenConfig: Partial<AppConfig> = { devAuthEnabled: false, authMode: "token", syncApiToken };

    it.each([
      ["missing credentials", {}],
      ["a wrong bearer token", { authorization: "Bearer wrong-synthetic-token-value-000000" }],
      ["a non-bearer authorization header", { authorization: `Basic ${syncApiToken}` }]
    ])("rejects %s with 401 before membership or store access", async (_label, headers) => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin", { userId: tokenActorId })];
      const improvements = new FakeDigestStore();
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

    it("accepts the correct token credential when it maps to an active admin membership (positive control)", async () => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership("admin", { userId: tokenActorId })];
      const improvements = new FakeDigestStore();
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
      const improvements = new FakeDigestStore();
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
      ["accountId alongside a valid window", `?from=${utcDay(-6)}&to=${today}&accountId=${otherAccountId}`],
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

  describe("date-range validation", () => {
    it.each([
      ["an impossible date", "?from=2026-02-30&to=2026-03-01"],
      ["an impossible month", "?from=2026-13-01"],
      ["a non-padded date", "?to=2026-11-5"],
      ["a compact date", "?from=20261101"],
      ["a timestamp instead of a date", "?from=2026-11-01T00:00:00Z"],
      ["an empty date", "?from="],
      ["a repeated parameter", `?from=${utcDay(-3)}&from=${utcDay(-2)}`],
      ["an unknown granularity", "?granularity=month"],
      ["from after to", `?from=${utcDay(-1)}&to=${utcDay(-5)}`],
      ["to after today (tomorrow)", `?to=${utcDay(1)}`],
      ["from before the retention window (today - 90)", `?from=${utcDay(-90)}&to=${today}`],
      // A 90-day span, so only the retention rule can reject it.
      ["from = today - 90 even with an allowed span", `?from=${utcDay(-90)}&to=${utcDay(-1)}`],
      ["a 91-day span", `?from=${utcDay(-90)}&to=${utcDay(0)}`],
      ["a default from that falls outside retention", `?to=${utcDay(-70)}`],
      ["an unknown key", "?limit=10"]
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
      ["defaults", "", { from: utcDay(-27), to: today, granularity: "week", days: 28 }],
      ["only to", `?to=${utcDay(-5)}`, { from: utcDay(-32), to: utcDay(-5), granularity: "week", days: 28 }],
      ["only from", `?from=${utcDay(-3)}`, { from: utcDay(-3), to: today, granularity: "week", days: 4 }],
      ["day granularity", "?granularity=day", { from: utcDay(-27), to: today, granularity: "day", days: 28 }],
      [
        "a 90-day span from the retention edge (today - 89)",
        `?from=${utcDay(-89)}&to=${today}&granularity=week`,
        { from: utcDay(-89), to: today, granularity: "week", days: 90 }
      ],
      ["to = today", `?from=${today}&to=${today}`, { from: today, to: today, granularity: "week", days: 1 }],
      ["a month boundary", "?from=2026-10-31&to=2026-11-01", { from: "2026-10-31", to: "2026-11-01", granularity: "week", days: 2 }]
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
      const improvements = new FakeDigestStore();
      const app = Fastify({ logger: false });
      const injectedNow = new Date("2026-03-01T23:59:59.999Z");
      registerImprovementRoutes(app, enabledConfig(), accounts, improvements, () => injectedNow);
      try {
        const defaults = await getDigest(app);
        expect(defaults.statusCode).toBe(200);
        expect(defaults.json().window).toEqual({ from: "2026-02-02", to: "2026-03-01", granularity: "week", days: 28 });
        const tomorrow = await getDigest(app, "?to=2026-03-02");
        expect(tomorrow.statusCode).toBe(400);
        expect(improvements.digestCalls).toHaveLength(1);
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
      const improvements = new FakeDigestStore();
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
        `contributor_hash workflow_run_id event_id ${syntheticContributorHash} ${accountId}`
      );
      try {
        const response = await getDigest(app);
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({ error: "internal_server_error" });
      } finally {
        await app.close();
      }
    });
  });

  it("returns the Postgres-backed empty state end to end through buildApp", async () => {
    const pool = new DigestPool({ contributorCount: null });
    const store = new PostgresImprovementStore(pool);
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const app = buildApp({ config: enabledConfig(), caseProofAccountStore: accounts, improvementStore: store });
    try {
      const response = await getDigest(app);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        contributorCount: 0,
        suppressed: true,
        totalEventCount: null,
        periods: [],
        rollups: { fieldFriction: [], durations: [], builds: [] }
      });
      expect(pool.client.queries.filter((query) => query.values?.[0] === accountId)).toHaveLength(1);
    } finally {
      store.stopMaintenance();
      await app.close();
    }
  });
});

describe("friction digest window resolver", () => {
  it("anchors today to the UTC calendar day of the supplied clock", () => {
    expect(resolveImprovementFrictionDigestWindow({}, new Date("2026-11-25T00:00:00.000Z"))?.to).toBe("2026-11-25");
    expect(resolveImprovementFrictionDigestWindow({}, new Date("2026-11-25T23:59:59.999Z"))?.to).toBe("2026-11-25");
    expect(resolveImprovementFrictionDigestWindow({ to: "2026-11-26" }, new Date("2026-11-25T23:59:59.999Z"))).toBeNull();
    expect(resolveImprovementFrictionDigestWindow({}, new Date(Number.NaN))).toBeNull();
    expect(resolveImprovementFrictionDigestWindow(undefined, fixedNow)).toBeNull();
  });

  it("accepts leap days only in leap years", () => {
    const leapNow = new Date("2028-03-15T12:00:00.000Z");
    expect(resolveImprovementFrictionDigestWindow({ from: "2028-02-29" }, leapNow)?.from).toBe("2028-02-29");
    expect(resolveImprovementFrictionDigestWindow({ from: "2027-02-29" }, new Date("2027-03-15T12:00:00.000Z"))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Postgres store with a fake pool/connection.
// ---------------------------------------------------------------------------

const storeScope: ImprovementAccountScope = Object.freeze({
  accountId,
  accountKind: "demo",
  userId: actorId,
  membershipRole: "admin",
  synthetic: true
});
const storeWindow: ImprovementFrictionDigestWindow = Object.freeze({
  from: "2026-10-29",
  to: "2026-11-25",
  granularity: "week",
  days: 28
});

interface DigestPoolFixture {
  contributorCount: string | null;
  periods?: Array<Record<string, unknown>>;
  rollups?: Partial<Record<"fieldFriction" | "durations" | "builds", Array<Record<string, unknown>>>>;
  suppressedCounts?: Partial<Record<"fieldFriction" | "durations" | "builds", string>>;
  failOn?: RegExp;
}

class DigestClient implements ImprovementTransactionClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  releaseCount = 0;

  constructor(private readonly fixture: DigestPoolFixture) {}

  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (this.fixture.failOn?.test(text)) {
      throw new Error("synthetic query failure");
    }
    if (text === frictionDigestContributorSql) {
      return { rows: this.fixture.contributorCount === null ? [] : [{ contributor_count: this.fixture.contributorCount }] };
    }
    if (text === frictionDigestPeriodSql) {
      return { rows: this.fixture.periods ?? [] };
    }
    for (const name of ["fieldFriction", "durations", "builds"] as const) {
      if (text === frictionDigestRollupSql[name].kept) {
        return { rows: this.fixture.rollups?.[name] ?? [] };
      }
      if (text === frictionDigestRollupSql[name].suppressedCount) {
        return { rows: [{ suppressed_group_count: this.fixture.suppressedCounts?.[name] ?? "0" }] };
      }
    }
    return { rows: [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class DigestPool implements ImprovementConnectionProvider {
  readonly client: DigestClient;
  readonly poolQueries: string[] = [];

  constructor(fixture: DigestPoolFixture) {
    this.client = new DigestClient(fixture);
  }
  async connect() {
    return this.client;
  }
  async query(text: string) {
    // Only buildApp's retention maintenance uses the pool directly; the digest never does.
    this.poolQueries.push(text);
    return { rows: [] };
  }
}

function fullFixture(overrides: Partial<DigestPoolFixture> = {}): DigestPoolFixture {
  const source = richSource();
  return {
    contributorCount: "5",
    periods: [...source.periods],
    rollups: {
      fieldFriction: [...source.rollups.fieldFriction],
      durations: [...source.rollups.durations],
      builds: [...source.rollups.builds]
    },
    suppressedCounts: { fieldFriction: "2", durations: "1", builds: "0" },
    ...overrides
  };
}

const controlStatements = new Set(["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY", "COMMIT", "ROLLBACK"]);

function dataStatements(client: DigestClient) {
  return client.queries.filter((query) => !controlStatements.has(query.text));
}

describe("Postgres friction digest store", () => {
  it("runs only parameterized, account-scoped SELECTs inside one read-only snapshot", async () => {
    const pool = new DigestPool(fullFixture());
    const store = new PostgresImprovementStore(pool);
    await store.getFrictionDigest(storeScope, storeWindow);

    const texts = pool.client.queries.map((query) => query.text);
    expect(texts[0]).toBe("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(texts.at(-1)).toBe("COMMIT");
    expect(pool.client.releaseCount).toBe(1);
    expect(pool.poolQueries).toEqual([]);

    const statements = dataStatements(pool.client);
    // contributors + periods + (kept + suppressed count) x 3 rollups
    expect(statements).toHaveLength(8);
    for (const { text, values } of statements) {
      expect(text.trimStart()).toMatch(/^SELECT\b/u);
      expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|UPSERT|TRUNCATE|ALTER|DROP|CREATE|GRANT|COPY|CALL)\b/iu);
      expect(text).not.toMatch(/improvement_(workflow_configs|canary_assignments|releases|candidates|rollbacks|safety_signals)/u);
      expect(text).not.toContain("${");

      // Scoped by the caller's account as $1 only; the account column is never selected.
      expect(values?.[0]).toBe(accountId);
      expect(text).toContain("account_id = $1");
      expect(text.split("account_id = $1").join("")).not.toContain("account_id");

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

      if (text.includes("FROM improvement_events")) {
        expect(text).toContain("expires_at > CURRENT_TIMESTAMP");
        expect(values?.slice(1, 3)).toEqual(["2026-10-29T00:00:00.000Z", "2026-11-26T00:00:00.000Z"]);
      }
      if (/GROUP BY/u.test(text) && !text.includes("suppressed_groups")) {
        expect(text).toMatch(/ORDER BY /u);
      }
    }

    const period = statements.find((query) => query.text === frictionDigestPeriodSql);
    expect(period?.values).toEqual([accountId, "2026-10-29", "2026-11-25", "week"]);
    for (const name of ["fieldFriction", "durations", "builds"] as const) {
      const kept = statements.find((query) => query.text === frictionDigestRollupSql[name].kept);
      const suppressed = statements.find((query) => query.text === frictionDigestRollupSql[name].suppressedCount);
      expect(kept?.values?.[3]).toBe(5);
      expect(kept?.text).toContain("HAVING COUNT(DISTINCT contributor_hash) >= $4::integer");
      expect(suppressed?.values?.[3]).toBe(5);
      expect(suppressed?.text).toContain("HAVING COUNT(DISTINCT contributor_hash) < $4::integer");
    }
    expect(frictionDigestRollupSql.fieldFriction.kept).toContain("field_key IS NOT NULL");
  });

  it.each([
    ["4", true],
    ["5", false]
  ])("applies whole-window suppression at contributorCount %s (suppressed=%s)", async (count, suppressed) => {
    const pool = new DigestPool(fullFixture({ contributorCount: count }));
    const store = new PostgresImprovementStore(pool);
    const digest = await store.getFrictionDigest(storeScope, storeWindow);

    expect(digest.contributorCount).toBe(Number(count));
    expect(digest.suppressed).toBe(suppressed);
    if (suppressed) {
      expect(digest.totalEventCount).toBeNull();
      expect(digest.periods).toEqual([]);
      expect(digest.rollups).toEqual({ fieldFriction: [], durations: [], builds: [] });
      expect(digest.suppressedGroups).toEqual({ fieldFriction: 0, durations: 0, builds: 0 });
      // No breakdown query runs for a suppressed window.
      expect(dataStatements(pool.client).map((query) => query.text)).toEqual([frictionDigestContributorSql]);
    } else {
      expect(digest.totalEventCount).toBe(15);
      expect(digest.periods).toHaveLength(2);
      expect(dataStatements(pool.client)).toHaveLength(8);
    }
    expect(pool.client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("keeps rollup groups at 5 contributors, drops them at 4, and counts suppressed groups", async () => {
    const group = (contributorCount: string, durationBucket: string) => ({
      workflow: "case_import",
      stage: "ai_review",
      event_type: "ai_succeeded",
      duration_bucket: durationBucket,
      event_count: "10",
      contributor_count: contributorCount
    });
    const pool = new DigestPool(
      fullFixture({
        contributorCount: "12",
        rollups: { durations: [group("5", "5s_to_15s"), group("4", "over_60s")], fieldFriction: [], builds: [] },
        suppressedCounts: { durations: "3", fieldFriction: "0", builds: "2" }
      })
    );
    const digest = await new PostgresImprovementStore(pool).getFrictionDigest(storeScope, storeWindow);

    expect(digest.rollups.durations).toEqual([
      {
        workflow: "case_import",
        stage: "ai_review",
        eventType: "ai_succeeded",
        durationBucket: "5s_to_15s",
        eventCount: 10,
        contributorCount: 5
      }
    ]);
    // 3 hidden by SQL HAVING + 1 caught by the mapper's own k >= 5 check.
    expect(digest.suppressedGroups).toEqual({ fieldFriction: 0, durations: 4, builds: 2 });
  });

  it("maps rows field-by-field, dropping unexpected labels and never copying extra columns", async () => {
    const pool = new DigestPool(
      fullFixture({
        contributorCount: "8",
        periods: [
          ...richSource().periods,
          { ...richSource().periods[1], error_code: "patient_name", event_count: "1" },
          { ...richSource().periods[1], period_start: "2026-11-23T00:00:00Z", event_count: "1" },
          { ...richSource().periods[1], event_count: "-1" }
        ],
        rollups: {
          fieldFriction: [
            ...richSource().rollups.fieldFriction,
            { ...richSource().rollups.fieldFriction[0], field_key: "patient_name" },
            { ...richSource().rollups.fieldFriction[0], disposition: "Jane Doe" }
          ],
          durations: [{ ...richSource().rollups.durations[0], duration_bucket: "forever" }],
          builds: richSource().rollups.builds
        }
      })
    );
    const digest = await new PostgresImprovementStore(pool).getFrictionDigest(storeScope, storeWindow);
    const body = JSON.stringify(digest);

    assertPrivacySafeBody(200, body);
    expect(digest.periods.map((period) => period.eventCount)).toEqual([12, 3]);
    expect(digest.totalEventCount).toBe(15);
    expect(digest.rollups.fieldFriction.map((row) => row.fieldKey)).toEqual(["patient_identifier", "shade"]);
    expect(digest.rollups.durations).toEqual([]);
    expect(digest.rollups.builds.map((row) => row.buildVersion)).toEqual(["20400"]);
    expect(body).not.toContain("patient_name");
    expect(body).not.toContain("forever");
    expect(Object.keys(digest).sort()).toEqual(
      [
        "contributorCount",
        "minimumContributors",
        "periods",
        "rollups",
        "schemaVersion",
        "suppressed",
        "suppressedGroups",
        "totalEventCount",
        "window"
      ].sort()
    );
  });

  it("rolls back, releases the connection, and rethrows on query failure", async () => {
    const pool = new DigestPool(fullFixture({ failOn: /FROM improvement_daily_aggregates/u }));
    const store = new PostgresImprovementStore(pool);
    await expect(store.getFrictionDigest(storeScope, storeWindow)).rejects.toThrow("synthetic query failure");
    expect(pool.client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(pool.client.queries.some((query) => query.text === "COMMIT")).toBe(false);
    expect(pool.client.releaseCount).toBe(1);
  });

  it("refuses an unresolved window before opening a connection", async () => {
    const pool = new DigestPool(fullFixture());
    const store = new PostgresImprovementStore(pool);
    await expect(
      store.getFrictionDigest(storeScope, { from: "2026-02-30", to: "2026-03-01", granularity: "week", days: 2 })
    ).rejects.toThrow(/resolved/u);
    expect(pool.client.queries).toEqual([]);
  });
});
