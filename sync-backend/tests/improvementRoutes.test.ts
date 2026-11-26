import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APP_LOG_REDACTION_PATHS, buildApp } from "../src/app";
import { testConfig } from "../src/config";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountRecord,
  CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";
import {
  buildImprovementFrictionDigest,
  builtinImprovementConfig,
  emptyImprovementFrictionDigestSource,
  improvementEventBatchSchema,
  improvementEventBatchSchemaVersion,
  improvementConfigValuesSchema,
  improvementEventSchemaVersion,
  improvementMaxCaptureAgeDays,
  improvementMaxCaptureAgeMs,
  improvementSchemaVersion,
  maxClientTimestampLength,
  partitionImprovementEventsByCaptureAge,
  postgresTimestamptzRepresentable,
  type ImprovementCandidateInput,
  type ImprovementConfigResponse,
  type ImprovementEventInput,
  type ImprovementFrictionDigestWindow,
  type ImprovementReleaseInput,
  type ImprovementRollbackInput
} from "../src/platform/improvementContracts";
import {
  improvementAnalysisReadableEventColumns,
  planImprovementAnalysis,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisWriteResult,
  type ImprovementOpportunitySnapshot
} from "../src/platform/improvementAnalysisRun";
import {
  deriveImprovementContributorHash,
  ImprovementEventReplayConflictError,
  type ImprovementAccountScope,
  type ImprovementAdminWriteResult,
  type ImprovementAnalysisSession,
  type ImprovementEventWriteResult,
  type ImprovementStore
} from "../src/platform/improvementStore";
import {
  improvedCandidate,
  lowCompletionBaseline,
  snapshot as analysisSnapshot,
  syntheticAdminScope,
  syntheticAnalysisNow
} from "./helpers/improvementAnalysisFixtures";
import { PostgresImprovementStore } from "../src/platform/postgresImprovementStore";
import { offsetDatetimeStringSchema } from "../src/validation/offsetDatetime";
import { InMemoryImprovementStore } from "./helpers/inMemoryImprovementStore";

const actorId = "synthetic-user-1";
const accountId = "10000000-0000-4000-8000-000000000001";
const headers = { "x-dev-user": actorId, "x-dev-role": "viewer" };
const hashSecret = "synthetic-improvement-hash-secret-for-tests";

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
  async getMembershipForUser(
    _accountId: string,
    _userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    return null;
  }
}

class FakeImprovementStore implements ImprovementStore {
  appendError: Error | null = null;
  appendCalls: Array<{ scope: ImprovementAccountScope; contributorHash: string; eventCount: number; eventIds: string[] }> = [];
  summaryCalls: ImprovementAccountScope[] = [];
  configCalls: Array<{ scope: ImprovementAccountScope; contributorHash: string }> = [];
  digestCalls: Array<{ scope: ImprovementAccountScope; window: ImprovementFrictionDigestWindow }> = [];
  candidateCalls: ImprovementCandidateInput[] = [];
  releaseCalls: ImprovementReleaseInput[] = [];
  rollbackCalls: ImprovementRollbackInput[] = [];

  async appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult> {
    this.appendCalls.push({ scope, contributorHash, eventCount: events.length, eventIds: events.map((sent) => sent.eventId) });
    if (this.appendError) throw this.appendError;
    // Same capture-age cap as every real store: too-old events are counted as duplicates, never accepted.
    const { withinCap } = partitionImprovementEventsByCaptureAge(events, Date.now());
    return { accepted: withinCap.length, duplicates: events.length - withinCap.length, expiredPruned: 2 };
  }
  async getSummary(scope: ImprovementAccountScope) {
    this.summaryCalls.push(scope);
    return {
      schemaVersion: improvementSchemaVersion,
      windowDays: 90 as const,
      totalEventCount: 8,
      lastEventAt: "2026-08-20T00:00:00.000Z",
      eventsByType: [{ eventType: "ai_succeeded" as const, count: 8 }],
      contributorCount: 4,
      roleBreakdownSuppressed: true,
      eventsByRole: null
    };
  }
  async getConfig(scope: ImprovementAccountScope, contributorHash: string) {
    this.configCalls.push({ scope, contributorHash });
    return builtinImprovementConfig;
  }
  async getFrictionDigest(scope: ImprovementAccountScope, window: ImprovementFrictionDigestWindow) {
    this.digestCalls.push({ scope, window });
    return buildImprovementFrictionDigest(window, emptyImprovementFrictionDigestSource);
  }
  async createCandidate(_scope: ImprovementAccountScope, candidate: ImprovementCandidateInput) {
    this.candidateCalls.push(candidate);
    return { status: "created" as const, revision: 1 };
  }
  async createRelease(_scope: ImprovementAccountScope, release: ImprovementReleaseInput) {
    this.releaseCalls.push(release);
    return { status: "created" as const, revision: 1 };
  }
  async createRollback(_scope: ImprovementAccountScope, rollback: ImprovementRollbackInput) {
    this.rollbackCalls.push(rollback);
    return { status: "created" as const, revision: 2 };
  }
  async recordSafetySignal() {
    return { status: "created" as const, revision: 1 };
  }
  snapshotCalls: ImprovementAccountScope[] = [];
  analysisRecords: ImprovementAnalysisCandidateRecord[] = [];
  snapshot: ImprovementOpportunitySnapshot = {
    windowDays: 90,
    eventColumnsRead: improvementAnalysisReadableEventColumns,
    rows: [],
    safetySignalConfigVersions: []
  };
  async getOpportunitySnapshot(scope: ImprovementAccountScope) {
    this.snapshotCalls.push(scope);
    return this.snapshot;
  }
  async withExclusiveAnalysisRun<T>(
    scope: ImprovementAccountScope,
    operation: (session: ImprovementAnalysisSession) => Promise<T>
  ): Promise<T> {
    return operation({
      getOpportunitySnapshot: () => this.getOpportunitySnapshot(scope),
      recordAnalysisCandidate: (record) => this.recordAnalysisCandidate(scope, record)
    });
  }
  async recordAnalysisCandidate(
    _scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult> {
    this.analysisRecords.push(record);
    const { candidate } = record;
    return {
      status: "created",
      candidate: {
        candidateId: candidate.candidateId,
        revision: 1,
        status: "evaluated",
        changeKind: candidate.changeKind,
        riskClass: candidate.riskClass,
        baselineConfigVersion: candidate.baselineConfigVersion,
        candidateConfigVersion: candidate.candidateConfigVersion,
        rollbackConfigVersion: candidate.rollbackConfigVersion,
        sampleCount: candidate.sampleCount,
        baselineMetricBasisPoints: candidate.baselineMetricBasisPoints,
        candidateMetricBasisPoints: candidate.candidateMetricBasisPoints,
        hardGateStatus: candidate.hardGateStatus,
        dataQualityStatus: candidate.dataQualityStatus,
        correctionRegressionStatus: candidate.correctionRegressionStatus,
        reworkRegressionStatus: candidate.reworkRegressionStatus,
        errorRegressionStatus: candidate.errorRegressionStatus,
        abandonmentRegressionStatus: candidate.abandonmentRegressionStatus,
        expiresAt: candidate.expiresAt
      }
    };
  }
}

function membership(role: CaseProofAccountMembershipRecord["role"] = "operator"): CaseProofAccountMembershipRecord {
  return {
    membershipId: "20000000-0000-4000-8000-000000000002",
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
    active: true
  };
}

function event(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: improvementEventSchemaVersion,
    eventId: "30000000-0000-4000-8000-000000000003",
    workflowRunId: "40000000-0000-4000-8000-000000000004",
    occurredAt: new Date().toISOString(),
    appSurface: "iphone",
    workflow: "case_import",
    stage: "ai_review",
    eventType: "ai_succeeded",
    appVersion: "2.4.0",
    buildVersion: "20400",
    configurationVersion: "bounded.v1",
    modelLabel: "safe-model.v1",
    count: 1,
    ...overrides
  };
}

/** "2000-01-01T00:00:00.<zeros>Z" padded to exactly `length` characters (length >= 22). */
function fractionLiteral(length: number): string {
  return `2000-01-01T00:00:00.${"0".repeat(length - 21)}Z`;
}

/** Astra's reproduction: accepted by Zod and Date.parse, beyond PostgreSQL 16's 149-character parser limit. */
const overlongFractionLiteral = `2000-01-01T00:00:00.${"0".repeat(200)}Z`;

const unrepresentableTimestamps: Array<[string, string]> = [
  ["year 0000 (PostgreSQL has no year zero)", "0000-01-01T00:00:00Z"],
  ["year 0000 with an offset that lands in year 0001 UTC", "0000-12-31T23:00:00-02:00"],
  ["a UTC offset beyond +15:59", "2026-01-01T00:00:00+16:00"],
  ["a UTC offset beyond -15:59", "2026-01-01T00:00:00-23:59"],
  ["a 200-digit fractional second (overlong literal)", overlongFractionLiteral],
  ["one character beyond the shared length bound", fractionLiteral(maxClientTimestampLength + 1)]
];

function releaseInput(): ImprovementReleaseInput {
  return {
    schemaVersion: improvementSchemaVersion,
    releaseId: "90000000-0000-4000-8000-000000000009",
    candidateId: "50000000-0000-4000-8000-000000000005",
    stage: "synthetic",
    expectedCandidateRevision: 1,
    expiresAt: "2026-09-20T00:00:00.000Z"
  };
}

function candidate(): ImprovementCandidateInput {
  return {
    schemaVersion: improvementSchemaVersion,
    candidateId: "50000000-0000-4000-8000-000000000005",
    evaluationReceiptId: "51000000-0000-4000-8000-000000000005",
    observedProblemCode: "low_completion",
    hypothesisCode: "simplify_layout",
    changeKind: "runtime_configuration",
    targetMetric: "completion_rate",
    riskClass: "nonclinical_runtime",
    baselineConfigVersion: "builtin.v1",
    candidateConfigVersion: "candidate.v1",
    rollbackConfigVersion: "builtin.v1",
    proposedConfig: {
      layoutDensity: "compact",
      defaultTab: "cases",
      defaultSort: "updated_desc",
      optionalShortcuts: ["new_case"],
      workflowPresentation: "guided"
    },
    baselineMetricBasisPoints: 8000,
    candidateMetricBasisPoints: 8500,
    sampleCount: 100,
    hardGateStatus: "passed",
    dataQualityStatus: "clear",
    correctionRegressionStatus: "clear",
    reworkRegressionStatus: "clear",
    errorRegressionStatus: "clear",
    abandonmentRegressionStatus: "clear",
    expiresAt: "2026-09-20T00:00:00.000Z"
  };
}

describe("bounded improvement routes", () => {
  it("redacts the HMAC secret and refuses enabled startup without it", () => {
    expect(APP_LOG_REDACTION_PATHS).toContain("IMPROVEMENT_HASH_SECRET");
    expect(APP_LOG_REDACTION_PATHS).toContain("improvementHashSecret");
    expect(() => buildApp({ config: testConfig({ improvementSystemEnabled: true }) })).toThrow(
      /IMPROVEMENT_HASH_SECRET/u
    );
  });

  it("is default-disabled before authentication or store access", async () => {
    const accounts = new FakeAccountStore();
    const improvements = new FakeImprovementStore();
    const app = buildApp({ config: testConfig(), caseProofAccountStore: accounts, improvementStore: improvements });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/improvement/config" });
      expect(response.statusCode).toBe(404);
      expect(accounts.lookups).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("requires authentication when enabled", async () => {
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret, devAuthEnabled: false }),
      caseProofAccountStore: new FakeAccountStore(),
      improvementStore: new FakeImprovementStore()
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/improvement/config" });
      expect(response.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["absent", []],
    ["multiple", [membership(), { ...membership(), membershipId: "60000000-0000-4000-8000-000000000006", accountId: "70000000-0000-4000-8000-000000000007" }]],
    ["duplicate", [membership(), { ...membership(), membershipId: "80000000-0000-4000-8000-000000000008" }]],
    ["inactive", [{ ...membership(), active: false, membershipStatus: "inactive" as const }]]
  ])("fails closed on %s membership", async (_label, memberships) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = memberships;
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/improvement/config", headers });
      expect(response.statusCode).toBe(403);
      expect(improvements.configCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("accepts a strict batch and derives account, role, and contributor server-side", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("operator")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [event()] }
      });
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({
        schemaVersion: improvementEventBatchSchemaVersion,
        accepted: 1,
        duplicates: 0,
        expiredPruned: 2
      });
      expect(improvements.appendCalls).toHaveLength(1);
      expect(improvements.appendCalls[0].scope).toMatchObject({
        accountId,
        membershipRole: "operator",
        synthetic: true
      });
      expect(improvements.appendCalls[0].contributorHash).toMatch(/^[0-9a-f]{64}$/u);
      expect(response.body).not.toContain(actorId);
      expect(response.body).not.toContain(accountId);
    } finally {
      await app.close();
    }
  });

  it("returns a conflict for an event ID replayed with different content", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("operator")];
    const improvements = new FakeImprovementStore();
    improvements.appendError = new ImprovementEventReplayConflictError();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [event()] }
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "improvement_event_replay_conflict" });
    } finally {
      await app.close();
    }
  });

  it.each([
    ["account ID", { accountId }],
    ["role", { roleClass: "admin" }],
    ["contributor", { contributorHash: "a".repeat(64) }],
    ["free text", { notes: "Jane Doe crown" }],
    ["raw output", { rawOutput: "model response" }],
    ["PHI-shaped key", { patientName: "Jane Doe" }],
    ["malformed version", { promptVersion: "unsafe version" }]
  ])("rejects client-supplied %s before membership/store access", async (_label, extra) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership()];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [event(extra)] }
      });
      expect(response.statusCode).toBe(400);
      expect(accounts.lookups).toEqual([]);
      expect(improvements.appendCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("accepts a batch mixing a 120-day-old queued event with fresh events instead of rejecting it whole", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership()];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: {
          schemaVersion: improvementEventBatchSchemaVersion,
          events: [
            event({
              eventId: "30000000-0000-4000-8000-0000000000a1",
              occurredAt: new Date(Date.now() - 125 * 24 * 60 * 60 * 1_000).toISOString()
            }),
            event({
              eventId: "30000000-0000-4000-8000-0000000000a2",
              occurredAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000).toISOString()
            }),
            event({ eventId: "30000000-0000-4000-8000-0000000000a3" })
          ]
        }
      });
      expect(response.statusCode).toBe(202);
      expect(improvements.appendCalls).toHaveLength(1);
      expect(improvements.appendCalls[0].eventCount).toBe(3);
    } finally {
      await app.close();
    }
  });

  it("still rejects a batch with an event beyond the 5-minute future clock-skew bound before membership or storage access", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership()];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: {
          schemaVersion: improvementEventBatchSchemaVersion,
          events: [
            event({ eventId: "30000000-0000-4000-8000-0000000000b1" }),
            event({
              eventId: "30000000-0000-4000-8000-0000000000b2",
              occurredAt: new Date(Date.now() + 10 * 60 * 1_000).toISOString()
            })
          ]
        }
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_improvement_event_batch" });
      expect(accounts.lookups).toEqual([]);
      expect(improvements.appendCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it.each(unrepresentableTimestamps)(
    "rejects a batch whose event timestamp PostgreSQL cannot represent (%s) with 400 before membership or storage, alongside a valid old event",
    async (_label, occurredAt) => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership()];
      const improvements = new FakeImprovementStore();
      const app = buildApp({
        config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
        caseProofAccountStore: accounts,
        improvementStore: improvements
      });
      // A valid old event inside the 180-day capture-age cap, so it is stored when sent alone.
      const validOld = event({ eventId: "30000000-0000-4000-8000-0000000000d1", occurredAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1_000).toISOString() });
      const unrepresentable = event({ eventId: "30000000-0000-4000-8000-0000000000d2", occurredAt });
      // The shared datetime format stage and Date.parse both accept the value; only the shared
      // representability bound in the contract schema rejects it.
      expect(offsetDatetimeStringSchema.safeParse(occurredAt).success).toBe(true);
      expect(Number.isFinite(Date.parse(occurredAt))).toBe(true);
      expect(improvementEventBatchSchema.safeParse({ schemaVersion: improvementEventBatchSchemaVersion, events: [validOld, unrepresentable] }).success).toBe(false);
      try {
        const rejected = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [validOld, unrepresentable] }
        });
        expect(rejected.statusCode).toBe(400);
        expect(rejected.json()).toEqual({ error: "invalid_improvement_event_batch" });
        expect(accounts.lookups).toEqual([]);
        expect(improvements.appendCalls).toEqual([]);

        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: [validOld] }
        });
        expect(accepted.statusCode).toBe(202);
        expect(improvements.appendCalls).toHaveLength(1);
        expect(improvements.appendCalls[0].eventCount).toBe(1);
      } finally {
        await app.close();
      }
    }
  );

  it("treats the earliest PostgreSQL-representable timestamps as schema-valid (the capture-age cap then rejects old events per item)", () => {
    for (const occurredAt of [
      "0001-01-01T00:00:00Z",
      "0001-01-01T00:00:00+14:00",
      "2000-01-01T00:00:00.123456Z",
      "2026-01-01T00:00:00+15:59",
      "2026-01-01T00:00:00-15:59",
      "2026-01-01T00:00:00-00:00",
      new Date().toISOString(),
      fractionLiteral(maxClientTimestampLength)
    ]) {
      expect(postgresTimestamptzRepresentable(occurredAt), occurredAt).toBe(true);
    }
    for (const occurredAt of [
      "0000-01-01T00:00:00Z",
      "0000-06-30T12:00:00+01:00",
      "2026-01-01T00:00:00+16:00",
      "2026-01-01T00:00:00-16:01",
      "not-a-time",
      fractionLiteral(maxClientTimestampLength + 1),
      overlongFractionLiteral
    ]) {
      expect(postgresTimestamptzRepresentable(occurredAt), occurredAt.slice(0, 40)).toBe(false);
    }
  });

  it.each([
    ["candidate", "/v1/improvement/admin/candidates"],
    ["release", "/v1/improvement/admin/releases"]
  ] as const)("rejects an admin %s whose expiresAt PostgreSQL cannot represent with 400 before membership or storage", async (kind, url) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    const body = (expiresAt: string) => (kind === "candidate" ? { ...candidate(), expiresAt } : { ...releaseInput(), expiresAt });
    try {
      for (const [label, expiresAt] of unrepresentableTimestamps) {
        expect(offsetDatetimeStringSchema.safeParse(expiresAt).success, label).toBe(true);
        const response = await app.inject({ method: "POST", url, headers, payload: body(expiresAt) });
        expect(response.statusCode, label).toBe(400);
        expect(response.json(), label).toEqual({ error: `invalid_improvement_${kind}` });
      }
      expect(accounts.lookups).toEqual([]);
      expect(improvements.candidateCalls).toEqual([]);
      expect(improvements.releaseCalls).toEqual([]);

      const accepted = await app.inject({ method: "POST", url, headers, payload: body("2026-09-20T00:00:00.000+15:59") });
      expect(accepted.statusCode).toBe(201);
      expect(improvements.candidateCalls.length + improvements.releaseCalls.length).toBe(1);
    } finally {
      await app.close();
    }
  });

  it.each([
    "configuration_safety_failed",
    "data_ambiguity_detected",
    "correction_regression_detected",
    "rework_regression_detected",
    "error_regression_detected",
    "abandonment_regression_detected"
  ])("rejects client rollback signal %s without changing a release", async (eventType) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("viewer")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: {
          schemaVersion: improvementEventBatchSchemaVersion,
          events: [event({ eventType })]
        }
      });
      expect(response.statusCode).toBe(400);
      expect(accounts.lookups).toEqual([]);
      expect(improvements.appendCalls).toEqual([]);
      expect(improvements.rollbackCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("rejects client account selection on read endpoints", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership()];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      for (const path of ["summary", "config", "admin/friction-digest"]) {
        const response = await app.inject({
          method: "GET",
          url: `/v1/improvement/${path}?accountId=${accountId}`,
          headers
        });
        expect(response.statusCode).toBe(400);
      }
      expect(accounts.lookups).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("returns aggregate-only summary with role cohort suppression", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("viewer")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/improvement/summary", headers });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        totalEventCount: 8,
        contributorCount: 4,
        roleBreakdownSuppressed: true,
        eventsByRole: null
      });
      expect(response.body).not.toContain(accountId);
      expect(response.body).not.toContain(actorId);
    } finally {
      await app.close();
    }
  });

  it("requires owner/admin membership for candidate, release, and rollback writes", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("operator")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/candidates",
        headers,
        payload: candidate()
      });
      expect(response.statusCode).toBe(403);
      expect(improvements.candidateCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("exposes strict admin candidate, release, and rollback contracts to account admins", async () => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [membership("admin")];
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    const release: ImprovementReleaseInput = {
      schemaVersion: improvementSchemaVersion,
      releaseId: "90000000-0000-4000-8000-000000000009",
      candidateId: candidate().candidateId,
      stage: "synthetic",
      expectedCandidateRevision: 1,
      expiresAt: "2026-09-20T00:00:00.000Z"
    };
    const rollback: ImprovementRollbackInput = {
      schemaVersion: improvementSchemaVersion,
      rollbackId: "a0000000-0000-4000-8000-00000000000a",
      releaseId: release.releaseId,
      expectedReleaseRevision: 1,
      targetConfigVersion: "builtin.v1",
      reasonCode: "owner_stop"
    };
    try {
      const responses = await Promise.all([
        app.inject({ method: "POST", url: "/v1/improvement/admin/candidates", headers, payload: candidate() }),
        app.inject({ method: "POST", url: "/v1/improvement/admin/releases", headers, payload: release }),
        app.inject({ method: "POST", url: "/v1/improvement/admin/rollbacks", headers, payload: rollback })
      ]);
      expect(responses.map((response) => response.statusCode)).toEqual([201, 201, 201]);
      expect(improvements.candidateCalls).toEqual([candidate()]);
      expect(improvements.releaseCalls).toEqual([release]);
      expect(improvements.rollbackCalls).toEqual([rollback]);

      const rejected = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/candidates",
        headers,
        payload: { ...candidate(), accountId }
      });
      expect(rejected.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});

const analysisRunBody = { schemaVersion: improvementSchemaVersion };

function analysisApp(
  role: CaseProofAccountMembershipRecord["role"] | null,
  improvements: ImprovementStore,
  overrides: Parameters<typeof testConfig>[0] = {},
  userId = actorId
) {
  const accounts = new FakeAccountStore();
  accounts.memberships = role ? [{ ...membership(role), userId }] : [];
  const app = buildApp({
    config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret, ...overrides }),
    caseProofAccountStore: accounts,
    improvementStore: improvements
  });
  return { app, accounts };
}

function syntheticEvents(
  configurationVersion: string,
  runPrefix: string,
  counts: { started: number; completed: number; succeeded: number },
  occurredAt = new Date(Date.now() - 60_000).toISOString()
) {
  const runId = (index: number) => `${runPrefix}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
  let serial = 0;
  const next = (eventType: string, index: number, stage: string) =>
    event({
      eventId: `${runPrefix}1111111-0000-4000-8000-${String(serial++).padStart(12, "0")}`,
      workflowRunId: runId(index),
      occurredAt,
      appSurface: "web",
      workflow: "case_management",
      stage,
      eventType,
      configurationVersion,
      modelLabel: undefined
    });
  return [
    ...Array.from({ length: counts.started }, (_, index) => next("workflow_started", index, "capture")),
    ...Array.from({ length: counts.completed }, (_, index) => next("workflow_completed", index, "human_check")),
    ...Array.from({ length: counts.succeeded }, (_, index) => next("sync_succeeded", index, "transport"))
  ];
}

function batches<T>(items: T[], size = 100): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

function canaryActor(): string {
  for (let index = 0; index < 10_000; index += 1) {
    const candidateActor = `synthetic-analysis-admin-${index}`;
    const hash = deriveImprovementContributorHash(hashSecret, accountId, candidateActor);
    if (Number.parseInt(hash.slice(0, 8), 16) % 100 < 10) return candidateActor;
  }
  throw new Error("no synthetic actor in the 10% canary bucket");
}

function release(candidateId: string, stage: ImprovementReleaseInput["stage"], releaseId: string): ImprovementReleaseInput {
  return {
    schemaVersion: improvementSchemaVersion,
    releaseId,
    candidateId,
    stage,
    expectedCandidateRevision: 1,
    expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1_000).toISOString()
  };
}

function nonCanaryActor(): string {
  for (let index = 0; index < 10_000; index += 1) {
    const candidateActor = `synthetic-analysis-outsider-${index}`;
    const hash = deriveImprovementContributorHash(hashSecret, accountId, candidateActor);
    if (Number.parseInt(hash.slice(0, 8), 16) % 100 >= 25) return candidateActor;
  }
  throw new Error("no synthetic actor outside the canary buckets");
}

/** Resolves memberships per user so one synthetic account can hold several distinct members. */
class PerUserAccountStore extends FakeAccountStore {
  override async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.lookups.push(userId);
    return this.memberships.filter((entry) => entry.userId === userId);
  }
}

/**
 * Builds an account with a canary owner (bucket < 10) and an operator outside every canary bucket,
 * then walks the human ladder (TEST-ONLY seeded evaluation -> synthetic -> 15 days -> percent_10).
 */
async function activeCanaryFixture() {
  const store = new InMemoryImprovementStore();
  const canaryUser = canaryActor();
  const outsider = nonCanaryActor();
  const accounts = new PerUserAccountStore();
  accounts.memberships = [
    { ...membership("owner"), userId: canaryUser },
    { ...membership("operator"), membershipId: "20000000-0000-4000-8000-0000000000b3", userId: outsider }
  ];
  const app = buildApp({
    config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
    caseProofAccountStore: accounts,
    improvementStore: store
  });
  const headersFor = (user: string) => ({ "x-dev-user": user, "x-dev-role": "admin" });
  const post = async (user: string, events: unknown[]) => {
    for (const batch of batches(events)) {
      const accepted = await app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers: headersFor(user),
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
      });
      expect(accepted.statusCode).toBe(202);
    }
  };
  const getConfig = async (user: string) =>
    (await app.inject({ method: "GET", url: "/v1/improvement/config", headers: headersFor(user) })).json();
  const runAnalysis = () =>
    app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers: headersFor(canaryUser), payload: analysisRunBody });
  const releaseCandidate = (candidateId: string, stage: ImprovementReleaseInput["stage"], releaseId: string) =>
    app.inject({
      method: "POST",
      url: "/v1/improvement/admin/releases",
      headers: headersFor(canaryUser),
      payload: release(candidateId, stage, releaseId)
    });

  const planned = planImprovementAnalysis(syntheticAdminScope, analysisSnapshot([lowCompletionBaseline, improvedCandidate]), syntheticAnalysisNow);
  if (planned.kind !== "record") throw new Error("fixture must plan a record");
  const seededId = "60000000-0000-4000-8000-0000000000b1";
  store.seedSyntheticEvaluationCandidate({
    ...planned.record.candidate,
    candidateId: seededId,
    evaluationReceiptId: "60000000-0000-4000-8000-0000000000b2",
    sampleCount: 120,
    expiresAt: new Date(Date.now() + 80 * 24 * 60 * 60 * 1_000).toISOString()
  });
  expect((await releaseCandidate(seededId, "synthetic", "90000000-0000-4000-8000-0000000000b4")).statusCode).toBe(201);
  store.clockOffsetMs = 15 * 24 * 60 * 60 * 1_000;
  const canaryReleaseId = "90000000-0000-4000-8000-0000000000b5";
  expect((await releaseCandidate(seededId, "percent_10", canaryReleaseId)).statusCode).toBe(201);
  return { app, store, canaryUser, outsider, headersFor, post, getConfig, runAnalysis, releaseCandidate, canaryReleaseId };
}

/** 60 synthetic served-release runs of the candidate version that start and are abandoned. */
function abandonedCandidateRuns(occurredAt: string, idPrefix = "f") {
  return Array.from({ length: 60 }, (_, index) => {
    const workflowRunId = `${idPrefix}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
    const common = { workflowRunId, occurredAt, appSurface: "web", workflow: "case_management", configurationVersion: "runtime.completion-guided.v1", modelLabel: undefined };
    return [
      event({ ...common, eventId: `${idPrefix}1111111-0000-4000-8000-${String(index * 2).padStart(12, "0")}`, stage: "capture", eventType: "workflow_started" }),
      event({ ...common, eventId: `${idPrefix}1111111-0000-4000-8000-${String(index * 2 + 1).padStart(12, "0")}`, stage: "human_check", eventType: "workflow_abandoned" })
    ];
  }).flat();
}

describe("admin-triggered improvement analysis runs", () => {
  it("is default-disabled before authentication or store access", async () => {
    const improvements = new FakeImprovementStore();
    const { app, accounts } = analysisApp("owner", improvements, { improvementSystemEnabled: false });
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", payload: analysisRunBody });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(accounts.lookups).toEqual([]);
      expect(improvements.snapshotCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("requires authentication when enabled", async () => {
    const improvements = new FakeImprovementStore();
    const { app, accounts } = analysisApp("owner", improvements, { devAuthEnabled: false });
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", payload: analysisRunBody });
      expect(response.statusCode).toBe(401);
      expect(accounts.lookups).toEqual([]);
      expect(improvements.snapshotCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it.each(["operator", "viewer"] as const)("rejects %s membership without touching the store", async (role) => {
    const improvements = new FakeImprovementStore();
    const { app } = analysisApp(role, improvements);
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/analysis-runs",
        headers: { ...headers, "x-dev-role": "admin" },
        payload: analysisRunBody
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "account_admin_required" });
      expect(improvements.snapshotCalls).toEqual([]);
      expect(improvements.analysisRecords).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["absent", []],
    ["duplicate", [membership("owner"), { ...membership("owner"), membershipId: "80000000-0000-4000-8000-000000000008" }]]
  ])("fails closed on %s membership", async (_label, memberships) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = memberships;
    const improvements = new FakeImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: improvements
    });
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "exact_active_membership_required" });
      expect(improvements.snapshotCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["client account", { ...analysisRunBody, accountId }],
    ["client window", { ...analysisRunBody, windowDays: 7 }],
    ["missing schema version", {}]
  ])("rejects %s before membership or store access", async (_label, payload) => {
    const improvements = new FakeImprovementStore();
    const { app, accounts } = analysisApp("owner", improvements);
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_improvement_analysis_run" });
      expect(accounts.lookups).toEqual([]);
      expect(improvements.snapshotCalls).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("refuses with 409 and no persistence when the snapshot reads a non-allowlisted column", async () => {
    const improvements = new FakeImprovementStore();
    improvements.snapshot = { ...improvements.snapshot, eventColumnsRead: [...improvementAnalysisReadableEventColumns, "role_class"] };
    const { app } = analysisApp("owner", improvements);
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "improvement_analysis_input_refused" });
      expect(improvements.analysisRecords).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("returns no_data for an account with no events", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    try {
      const response = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: "no_data", candidate: null, released: false });
      expect(store.candidates.size).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("stores a mixed 120-day-old and fresh backlog, keeps it 90 days after receipt, and analyzes it", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    const dayMs = 24 * 60 * 60 * 1_000;
    const oldOccurredAt = new Date(Date.now() - 121 * dayMs).toISOString();
    // The old backlog alone carries enough completed workflows for a candidate; the fresh events
    // alone (8 completed) are far below the 100-workflow minimum. A candidate therefore proves the
    // old events were analyzed.
    const oldEvents = syntheticEvents("builtin.v1", "c", { started: 130, completed: 110, succeeded: 20 }, oldOccurredAt);
    const freshEvents = syntheticEvents("builtin.v1", "d", { started: 10, completed: 8, succeeded: 2 });
    const mixed = [...oldEvents.slice(0, 50), ...freshEvents, ...oldEvents.slice(50, 80)];
    const remainder = batches(oldEvents.slice(80));
    expect(mixed).toHaveLength(100);
    expect(remainder.map((batch) => batch.length)).toEqual([100, 80]);
    const post = (batch: unknown[]) =>
      app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
      });
    const runAnalysis = () =>
      app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
    try {
      // (a) Ingested: 2xx for the mixed batch, every item stored with its original occurredAt.
      const accepted = await post(mixed);
      expect(accepted.statusCode).toBe(202);
      expect(accepted.json()).toEqual({
        schemaVersion: improvementEventBatchSchemaVersion,
        accepted: 100,
        duplicates: 0,
        expiredPruned: 0
      });
      for (const sent of mixed) {
        expect(store.events.get(`${accountId}:${sent.eventId}`)?.event.occurredAt).toBe(sent.occurredAt);
      }
      // The iOS keep-and-retry resend of the same reserved batch is idempotent, not a 400.
      const resent = await post(mixed);
      expect(resent.statusCode).toBe(202);
      expect(resent.json()).toMatchObject({ accepted: 0, duplicates: 100 });
      for (const batch of remainder) {
        const response = await post(batch);
        expect(response.statusCode).toBe(202);
        expect(response.json()).toMatchObject({ accepted: batch.length, duplicates: 0, expiredPruned: 0 });
      }
      expect(store.events.size).toBe(280);

      // (b) Kept: expiry is 90 days after receipt (later than occurredAt + 90 days, already past),
      // so a retention run now deletes nothing.
      const oldRecord = store.events.get(`${accountId}:${oldEvents[0].eventId}`)!;
      expect(oldRecord.expiresAt).toBe(oldRecord.receivedAt + 90 * dayMs);
      expect(Date.parse(oldOccurredAt) + 90 * dayMs).toBeLessThan(store.now());
      expect(store.runEventRetention()).toBe(0);
      expect(store.events.size).toBe(280);

      // (b) Analyzed: the old runs count (140 started, 118 completed), so a candidate is created.
      const run = await runAnalysis();
      expect(run.statusCode).toBe(201);
      const body = run.json();
      expect(body).toMatchObject({ status: "candidate_created", released: false });
      expect(body.opportunity).toMatchObject({ status: "opportunity", selectedProblem: "low_completion" });
      expect(body.comparison.baselineMetricBasisPoints).toBe(Math.round((118 / 140) * 10_000));
      expect(body.candidate.releasable).toBe(false);

      // Still kept and analyzed 89 days after receipt; gone from storage and analysis at 91 days.
      store.clockOffsetMs = 89 * dayMs;
      expect(store.runEventRetention()).toBe(0);
      store.clockOffsetMs = 91 * dayMs;
      expect(store.runEventRetention()).toBe(280);
      const afterExpiry = await runAnalysis();
      expect(afterExpiry.statusCode).toBe(200);
      expect(afterExpiry.json()).toMatchObject({ status: "no_data", candidate: null, released: false });
    } finally {
      await app.close();
    }
  });

  it("analyzes an old-only delivered backlog but holds it as stale instead of creating a candidate", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    const oldOccurredAt = new Date(Date.now() - 121 * 24 * 60 * 60 * 1_000).toISOString();
    const oldEvents = syntheticEvents("builtin.v1", "e", { started: 130, completed: 110, succeeded: 20 }, oldOccurredAt);
    try {
      for (const batch of batches(oldEvents)) {
        const response = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(response.statusCode).toBe(202);
      }
      const run = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(run.statusCode).toBe(200);
      // Counted (an opportunity is found from the 110 old completed runs), but candidate expiry
      // derives from the newest counted occurredAt, which is long past: no candidate is written.
      expect(run.json()).toMatchObject({ status: "stale_evidence_hold", candidate: null, released: false });
      expect(run.json().opportunity).toMatchObject({ status: "opportunity", selectedProblem: "low_completion" });
      expect(store.candidates.size).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("does not double count a retried batch and reruns to the same candidate without releasing it", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    const events = syntheticEvents("builtin.v1", "a", { started: 130, completed: 110, succeeded: 20 });
    const [first, second, third] = batches(events);
    expect([first.length, second.length, third.length]).toEqual([100, 100, 60]);
    const post = (batch: unknown[]) =>
      app.inject({
        method: "POST",
        url: "/v1/improvement/events/batch",
        headers,
        payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
      });
    const run = () => app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
    try {
      for (const batch of [first, second, third]) {
        const accepted = await post(batch);
        expect(accepted.statusCode).toBe(202);
        expect(accepted.json()).toMatchObject({ accepted: batch.length, duplicates: 0 });
      }
      const retried = await post(first);
      expect(retried.statusCode).toBe(202);
      expect(retried.json()).toMatchObject({ accepted: 0, duplicates: 100 });

      const created = await run();
      expect(created.statusCode).toBe(201);
      const createdBody = created.json();
      expect(createdBody).toMatchObject({
        schemaVersion: "ccm.improvementAnalysisRun.v1",
        status: "candidate_created",
        released: false,
        opportunity: { selectedProblem: "low_completion", proposedConfigVersion: "runtime.completion-guided.v1" },
        candidateEvidence: { verification: "unverified", verifiedCompletedWorkflows: 0, excludedUnverifiedWorkflows: 0 },
        candidate: {
          revision: 1,
          candidateConfigVersion: "runtime.completion-guided.v1",
          releasable: false,
          notReleasableReason: "candidate_evidence_unverified"
        }
      });
      // 110 completed / 130 started: the retried batch did not inflate either count.
      expect(createdBody.comparison.baselineMetricBasisPoints).toBe(8462);
      expect(created.body).not.toContain(accountId);
      expect(created.body).not.toContain(actorId);

      const rerun = await run();
      expect(rerun.statusCode).toBe(200);
      expect(rerun.json()).toMatchObject({ status: "candidate_existing", candidate: { candidateId: createdBody.candidate.candidateId } });
      expect(store.candidates.size).toBe(1);
      expect(store.releases).toEqual([]);

      const config = await app.inject({ method: "GET", url: "/v1/improvement/config", headers });
      expect(config.json()).toMatchObject({ source: "builtin", configVersion: "builtin.v1" });

      const blocked = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers,
        payload: release(createdBody.candidate.candidateId, "synthetic", "90000000-0000-4000-8000-0000000000e1")
      });
      expect(blocked.statusCode).toBe(409);
    } finally {
      await app.close();
    }
  });

  it("records unassigned candidate-version events as an unreleasable candidate that the release route rejects", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    const events = [
      ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
      ...syntheticEvents("runtime.completion-guided.v1", "c", { started: 110, completed: 105, succeeded: 20 })
    ];
    try {
      for (const batch of batches(events)) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
      const analysis = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(analysis.statusCode).toBe(201);
      const body = analysis.json();
      expect(body).toMatchObject({
        status: "candidate_created",
        released: false,
        comparison: { status: "blocked", reasonCode: "hard_gate_not_evaluated" },
        candidateEvidence: {
          verification: "unverified",
          servedReleaseStartedAt: null,
          verifiedCompletedWorkflows: 0,
          excludedUnverifiedWorkflows: 110
        },
        candidate: {
          hardGateStatus: "not_evaluated",
          sampleCount: 0,
          releasable: false,
          notReleasableReason: "candidate_evidence_unverified"
        }
      });
      const blocked = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers,
        payload: release(body.candidate.candidateId, "synthetic", "90000000-0000-4000-8000-0000000000e2")
      });
      expect(blocked.statusCode).toBe(409);
      expect(store.releases).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("counts candidate evidence only after a served release, following the human release ladder", async () => {
    const store = new InMemoryImprovementStore();
    const canaryUser = canaryActor();
    const canaryHeaders = { "x-dev-user": canaryUser, "x-dev-role": "admin" };
    const { app } = analysisApp("owner", store, {}, canaryUser);
    const post = async (events: unknown[]) => {
      for (const batch of batches(events)) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers: canaryHeaders,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
    };
    const runAnalysis = () =>
      app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers: canaryHeaders, payload: analysisRunBody });
    const getConfig = async () =>
      (await app.inject({ method: "GET", url: "/v1/improvement/config", headers: canaryHeaders })).json();

    // TEST-ONLY bootstrap standing in for a trusted synthetic fixture evaluation (no code path
    // produces one today). Same proposal configuration the analysis would choose.
    const planned = planImprovementAnalysis(syntheticAdminScope, analysisSnapshot([lowCompletionBaseline, improvedCandidate]), syntheticAnalysisNow);
    if (planned.kind !== "record") throw new Error("fixture must plan a record");
    const seededId = "60000000-0000-4000-8000-0000000000a1";
    store.seedSyntheticEvaluationCandidate({
      ...planned.record.candidate,
      candidateId: seededId,
      evaluationReceiptId: "60000000-0000-4000-8000-0000000000a2",
      sampleCount: 120,
      expiresAt: new Date(Date.now() + 80 * 24 * 60 * 60 * 1_000).toISOString()
    });
    try {
      // Pre-release client claims under the candidate version: never counted.
      await post([
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "c", { started: 110, completed: 105, succeeded: 20 })
      ]);

      const synthetic = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers: canaryHeaders,
        payload: release(seededId, "synthetic", "90000000-0000-4000-8000-0000000000f1")
      });
      expect(synthetic.statusCode).toBe(201);
      expect(await getConfig()).toMatchObject({ source: "builtin" });

      // A synthetic (never served) release does not verify candidate evidence.
      const afterSynthetic = (await runAnalysis()).json();
      expect(afterSynthetic).toMatchObject({
        candidateEvidence: { verification: "unverified", excludedUnverifiedWorkflows: 110 },
        candidate: { releasable: false, notReleasableReason: "candidate_evidence_unverified" }
      });

      const early = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers: canaryHeaders,
        payload: release(seededId, "percent_10", "90000000-0000-4000-8000-0000000000f2")
      });
      expect(early.statusCode).toBe(409);

      store.clockOffsetMs = 15 * 24 * 60 * 60 * 1_000;
      const canary = await app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers: canaryHeaders,
        payload: release(seededId, "percent_10", "90000000-0000-4000-8000-0000000000f3")
      });
      expect(canary.statusCode).toBe(201);
      expect(await getConfig()).toMatchObject({
        source: "release",
        configVersion: "runtime.completion-guided.v1",
        workflowPresentation: "guided",
        activeReleaseId: "90000000-0000-4000-8000-0000000000f3"
      });

      // Runs that OCCURRED and were received after the contributor was served (assigned) the
      // percent_10 release are counted. The fixture is generated only after that assignment.
      store.clockOffsetMs += 60_000;
      await post(
        syntheticEvents("runtime.completion-guided.v1", "d", { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
      );
      const analysis = await runAnalysis();
      expect(analysis.statusCode).toBe(201);
      const body = analysis.json();
      expect(body).toMatchObject({
        status: "candidate_created",
        released: false,
        comparison: { status: "passed", baselineMetricBasisPoints: 7333, candidateMetricBasisPoints: 9545 },
        candidateEvidence: { verification: "served_release", verifiedCompletedWorkflows: 105, excludedUnverifiedWorkflows: 110 },
        candidate: { hardGateStatus: "passed", sampleCount: 105, releasable: true, notReleasableReason: null }
      });
      // The seeded (non-analysis) candidate shares versions and the status class but is never reused.
      expect(body.candidate.candidateId).not.toBe(seededId);
      const rerun = (await runAnalysis()).json();
      expect(rerun).toMatchObject({ status: "candidate_existing", candidate: { candidateId: body.candidate.candidateId } });
    } finally {
      await app.close();
    }
  });

  it("does not count an unassigned contributor's candidate-version runs during an active canary", async () => {
    const fixture = await activeCanaryFixture();
    try {
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", configVersion: "runtime.completion-guided.v1" });
      // The outsider is served builtin.v1, so no assignment exists for them, yet their client labels
      // runs with the candidate version.
      expect(await fixture.getConfig(fixture.outsider)).toMatchObject({ source: "builtin", configVersion: "builtin.v1" });
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.outsider, [
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "c", { started: 110, completed: 105, succeeded: 20 })
      ]);
      const analysis = await fixture.runAnalysis();
      expect(analysis.statusCode).toBe(201);
      const body = analysis.json();
      expect(body).toMatchObject({
        status: "candidate_created",
        released: false,
        comparison: { status: "blocked", reasonCode: "hard_gate_not_evaluated" },
        candidateEvidence: { verification: "served_release", verifiedCompletedWorkflows: 0, excludedUnverifiedWorkflows: 110 },
        candidate: {
          hardGateStatus: "not_evaluated",
          sampleCount: 0,
          releasable: false,
          notReleasableReason: "insufficient_verified_evidence"
        }
      });
      expect(analysis.body).not.toContain(fixture.outsider);
      expect((await fixture.releaseCandidate(body.candidate.candidateId, "synthetic", "90000000-0000-4000-8000-0000000000b6")).statusCode).toBe(409);
    } finally {
      await fixture.app.close();
    }
  });

  it("does not count pre-assignment workflows that the assigned contributor uploads after assignment", async () => {
    const fixture = await activeCanaryFixture();
    try {
      // Ten minutes into the active canary, the canary contributor is served (and assigned) the release.
      fixture.store.clockOffsetMs += 10 * 60_000;
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", activeReleaseId: fixture.canaryReleaseId });
      // One minute later the device uploads candidate-labeled runs that OCCURRED five minutes ago:
      // after the stage started but before the assignment. Their receipt is after the assignment.
      fixture.store.clockOffsetMs += 60_000;
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
      await fixture.post(fixture.canaryUser, [
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "c", { started: 110, completed: 105, succeeded: 20 }, fiveMinutesAgo)
      ]);
      const analysis = await fixture.runAnalysis();
      expect(analysis.statusCode).toBe(201);
      const body = analysis.json();
      expect(body).toMatchObject({
        status: "candidate_created",
        released: false,
        candidateEvidence: { verification: "served_release", verifiedCompletedWorkflows: 0, excludedUnverifiedWorkflows: 110 },
        candidate: {
          hardGateStatus: "not_evaluated",
          sampleCount: 0,
          releasable: false,
          notReleasableReason: "insufficient_verified_evidence"
        }
      });
      expect((await fixture.releaseCandidate(body.candidate.candidateId, "synthetic", "90000000-0000-4000-8000-0000000000b9")).statusCode).toBe(409);

      // Control: the same contributor's runs that occur after the assignment do count.
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(
        fixture.canaryUser,
        syntheticEvents("runtime.completion-guided.v1", "e", { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
      );
      const control = (await fixture.runAnalysis()).json();
      expect(control).toMatchObject({
        candidateEvidence: { verification: "served_release", verifiedCompletedWorkflows: 105, excludedUnverifiedWorkflows: 110 },
        candidate: { hardGateStatus: "passed", releasable: true }
      });
    } finally {
      await fixture.app.close();
    }
  });

  it("does not count an assigned contributor's runs received after the release was rolled back", async () => {
    const fixture = await activeCanaryFixture();
    try {
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", activeReleaseId: fixture.canaryReleaseId });
      fixture.store.clockOffsetMs += 60_000;
      const rollback = await fixture.app.inject({
        method: "POST",
        url: "/v1/improvement/admin/rollbacks",
        headers: fixture.headersFor(fixture.canaryUser),
        payload: {
          schemaVersion: improvementSchemaVersion,
          rollbackId: "90000000-0000-4000-8000-0000000000b7",
          releaseId: fixture.canaryReleaseId,
          expectedReleaseRevision: 1,
          targetConfigVersion: "builtin.v1",
          reasonCode: "owner_stop"
        }
      });
      expect(rollback.statusCode).toBe(201);
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "builtin" });
      // The device keeps labeling runs with the rolled-back version; they arrive after the rollback.
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, [
        ...syntheticEvents("builtin.v1", "d", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "e", { started: 110, completed: 105, succeeded: 20 })
      ]);
      const analysis = await fixture.runAnalysis();
      expect(analysis.statusCode).toBe(201);
      const body = analysis.json();
      expect(body).toMatchObject({
        status: "candidate_created",
        released: false,
        candidateEvidence: { verification: "served_release", verifiedCompletedWorkflows: 0, excludedUnverifiedWorkflows: 110 },
        candidate: {
          hardGateStatus: "not_evaluated",
          sampleCount: 0,
          releasable: false,
          notReleasableReason: "insufficient_verified_evidence"
        }
      });
      expect((await fixture.releaseCandidate(body.candidate.candidateId, "synthetic", "90000000-0000-4000-8000-0000000000b8")).statusCode).toBe(409);
    } finally {
      await fixture.app.close();
    }
  });

  it("returns 409 for the original passing candidate id and revision after a rerun finds a regression", async () => {
    const fixture = await activeCanaryFixture();
    try {
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", activeReleaseId: fixture.canaryReleaseId });
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, [
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "d", { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
      ]);
      const passing = (await fixture.runAnalysis()).json();
      expect(passing).toMatchObject({
        status: "candidate_created",
        candidate: { revision: 1, hardGateStatus: "passed", releasable: true, notReleasableReason: null }
      });
      const original = passing.candidate.candidateId as string;

      // Later served-release runs of the same configuration: 60 more runs abandoned (synthetic only).
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, abandonedCandidateRuns(new Date().toISOString()));
      const adverse = await fixture.runAnalysis();
      expect(adverse.statusCode).toBe(201);
      expect(adverse.json()).toMatchObject({
        status: "candidate_created",
        released: false,
        candidate: { abandonmentRegressionStatus: "regression", releasable: false }
      });
      expect(adverse.json().candidate.candidateId).not.toBe(original);

      // The earlier passing candidate is no longer releasable at its original id and revision ...
      const stale = await fixture.releaseCandidate(original, "synthetic", "90000000-0000-4000-8000-0000000000c1");
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toEqual({ error: "improvement_transition_blocked" });
      // ... nor at its bumped revision, because it is rejected.
      const bumped = await fixture.app.inject({
        method: "POST",
        url: "/v1/improvement/admin/releases",
        headers: fixture.headersFor(fixture.canaryUser),
        payload: { ...release(original, "synthetic", "90000000-0000-4000-8000-0000000000c2"), expectedCandidateRevision: 2 }
      });
      expect(bumped.statusCode).toBe(409);
      expect(fixture.store.candidates.get(original)).toMatchObject({ status: "rejected", revision: 2 });
      expect(fixture.store.releases.some((entry) => entry.candidateId === original)).toBe(false);
    } finally {
      await fixture.app.close();
    }
  });

  it("serializes overlapping runs so a run paused after its snapshot cannot make a stale passing candidate releasable", async () => {
    const fixture = await activeCanaryFixture();
    try {
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", activeReleaseId: fixture.canaryReleaseId });
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, [
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "d", { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
      ]);

      // Run A pauses right after reading its (passing) snapshot, before writing anything.
      const takeSnapshot = fixture.store.getOpportunitySnapshot.bind(fixture.store);
      let snapshotReads = 0;
      let snapshotTakenByA!: () => void;
      const aHasSnapshot = new Promise<void>((resolve) => {
        snapshotTakenByA = resolve;
      });
      let resumeA!: () => void;
      const aMayWrite = new Promise<void>((resolve) => {
        resumeA = resolve;
      });
      fixture.store.getOpportunitySnapshot = async (scopeArg) => {
        const snap = await takeSnapshot(scopeArg);
        snapshotReads += 1;
        if (snapshotReads === 1) {
          snapshotTakenByA();
          await aMayWrite;
        }
        return snap;
      };
      const runA = fixture.runAnalysis();
      await aHasSnapshot;

      // Regression events (served-release runs abandoned) arrive after A's snapshot; then B starts.
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, abandonedCandidateRuns(new Date().toISOString(), "e"));
      const runB = fixture.runAnalysis();
      await new Promise((resolve) => setTimeout(resolve, 25));
      // B is queued behind A's account analysis-run lock: it has not read a snapshot yet.
      expect(snapshotReads).toBe(1);
      resumeA();
      const [a, b] = await Promise.all([runA, runB]);

      expect(snapshotReads).toBe(2);
      expect(a.statusCode).toBe(201);
      expect(a.json()).toMatchObject({ status: "candidate_created", candidate: { hardGateStatus: "passed" } });
      expect(b.statusCode).toBe(201);
      expect(b.json()).toMatchObject({
        status: "candidate_created",
        released: false,
        candidate: { abandonmentRegressionStatus: "regression", releasable: false }
      });
      const staleId = a.json().candidate.candidateId as string;
      expect(b.json().candidate.candidateId).not.toBe(staleId);

      // B ran after A committed, saw A's passing candidate, and superseded it: release is refused.
      const stale = await fixture.releaseCandidate(staleId, "synthetic", "90000000-0000-4000-8000-0000000000c3");
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toEqual({ error: "improvement_transition_blocked" });
      expect(fixture.store.candidates.get(staleId)).toMatchObject({ status: "rejected", revision: 2 });
      expect(fixture.store.releases.some((entry) => entry.candidateId === staleId)).toBe(false);
    } finally {
      await fixture.app.close();
    }
  });

  it("plans and reports a run queued across the candidate's expiry with the time it ran, not the request time", async () => {
    const fixture = await activeCanaryFixture();
    try {
      expect(await fixture.getConfig(fixture.canaryUser)).toMatchObject({ source: "release", activeReleaseId: fixture.canaryReleaseId });
      fixture.store.clockOffsetMs += 60_000;
      await fixture.post(fixture.canaryUser, [
        ...syntheticEvents("builtin.v1", "b", { started: 150, completed: 110, succeeded: 20 }),
        ...syntheticEvents("runtime.completion-guided.v1", "d", { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
      ]);
      const first = await fixture.runAnalysis();
      expect(first.statusCode).toBe(201);
      expect(first.json()).toMatchObject({ status: "candidate_created", candidate: { hardGateStatus: "passed", releasable: true } });
      const candidateId = first.json().candidate.candidateId as string;
      const expiresAtMs = Date.parse(fixture.store.candidates.get(candidateId)!.expiresAt);

      // Another run holds this account's analysis-run lock; the rerun request arrives and queues.
      let releaseLock!: () => void;
      const lockHeld = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      let lockAcquired!: () => void;
      const holderHasLock = new Promise<void>((resolve) => {
        lockAcquired = resolve;
      });
      const holder = fixture.store.withExclusiveAnalysisRun({ ...syntheticAdminScope, accountId }, async () => {
        lockAcquired();
        await lockHeld;
      });
      await holderHasLock;
      const takeSnapshot = fixture.store.getOpportunitySnapshot.bind(fixture.store);
      let snapshotReads = 0;
      fixture.store.getOpportunitySnapshot = async (scopeArg) => {
        snapshotReads += 1;
        return takeSnapshot(scopeArg);
      };
      const queued = fixture.runAnalysis();
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(snapshotReads).toBe(0);

      // While it waits, the candidate's expiry passes (route clock and store clock agree from here).
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(expiresAtMs);
      fixture.store.clockOffsetMs = 0;
      releaseLock();
      await holder;
      const rerun = await queued;

      expect(snapshotReads).toBe(1);
      expect(rerun.statusCode).toBe(200);
      expect(rerun.json()).toMatchObject({ status: "stale_evidence_hold", candidate: null, released: false });
      expect(JSON.stringify(rerun.json())).not.toContain('"releasable":true');
      // The release route agrees: the expired candidate is refused.
      const refused = await fixture.releaseCandidate(candidateId, "synthetic", "90000000-0000-4000-8000-0000000000c4");
      expect(refused.statusCode).toBe(409);
      expect(fixture.store.releases.some((entry) => entry.candidateId === candidateId)).toBe(false);
    } finally {
      vi.useRealTimers();
      await fixture.app.close();
    }
  });

  it("returns 409 for an identical rerun when only the open candidate's dataset fixture count changed", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    try {
      for (const batch of batches(syntheticEvents("builtin.v1", "a", { started: 150, completed: 110, succeeded: 20 }))) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
      const runAnalysis = () =>
        app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      const first = await runAnalysis();
      expect(first.statusCode).toBe(201);
      const originalId = first.json().candidate.candidateId as string;
      const [[datasetId, dataset]] = [...store.datasets.entries()];
      // The original candidate stays open; only the frozen dataset's fixture count differs.
      store.datasets.set(datasetId, { ...dataset, fixtureCount: dataset.fixtureCount + 1 });

      const rerun = await runAnalysis();
      expect(rerun.statusCode).toBe(409);
      expect(rerun.json()).toEqual({ error: "improvement_transition_blocked" });
      expect(store.candidates.size).toBe(1);
      expect(store.candidates.get(originalId)).toMatchObject({ status: "evaluated", revision: 1 });
    } finally {
      await app.close();
    }
  });

  it("returns 409 for a rerun against a retired analysis dataset instead of the original candidate", async () => {
    const store = new InMemoryImprovementStore();
    const { app } = analysisApp("owner", store);
    try {
      for (const batch of batches(syntheticEvents("builtin.v1", "a", { started: 150, completed: 110, succeeded: 20 }))) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
      const runAnalysis = () =>
        app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      const first = await runAnalysis();
      expect(first.statusCode).toBe(201);
      expect(store.datasets.size).toBe(1);
      const [[datasetId, dataset]] = [...store.datasets.entries()];
      store.datasets.set(datasetId, { ...dataset, status: "retired" });

      const rerun = await runAnalysis();
      expect(rerun.statusCode).toBe(409);
      expect(rerun.json()).toEqual({ error: "improvement_transition_blocked" });
      expect(store.candidates.size).toBe(1);
      expect(store.datasets.get(datasetId)?.status).toBe("retired");
    } finally {
      await app.close();
    }
  });

  it("persists only the non-synthetic account named in IMPROVEMENT_ANALYSIS_DATASET_APPROVALS", async () => {
    const approvedAccountId = "10000000-0000-4000-8000-0000000000c1";
    const otherAccountId = "10000000-0000-4000-8000-0000000000c2";
    const accounts = new FakeAccountStore();
    const store = new InMemoryImprovementStore();
    const app = buildApp({
      config: testConfig({
        improvementSystemEnabled: true,
        improvementHashSecret: hashSecret,
        improvementAnalysisDatasetApprovals: [
          { accountId: approvedAccountId, datasetPolicy: "behavior_only_improvement_events.v1" }
        ]
      }),
      caseProofAccountStore: accounts,
      improvementStore: store
    });
    const runFor = async (targetAccountId: string, upload = true) => {
      accounts.memberships = [
        { ...membership("owner"), accountId: targetAccountId, accountKind: "dental_lab", synthetic: false }
      ];
      for (const batch of upload ? batches(syntheticEvents("builtin.v1", "e", { started: 150, completed: 110, succeeded: 20 })) : []) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
      return app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
    };
    let analysisSessions = 0;
    const openSession = store.withExclusiveAnalysisRun.bind(store);
    store.withExclusiveAnalysisRun = async (scopeArg, operation) => {
      analysisSessions += 1;
      return openSession(scopeArg, operation);
    };
    try {
      const other = await runFor(otherAccountId);
      expect(other.statusCode).toBe(200);
      expect(other.json()).toMatchObject({
        status: "posture_hold",
        opportunity: null,
        comparison: null,
        candidateEvidence: null,
        candidate: null,
        released: false
      });
      expect(analysisSessions).toBe(0);
      expect(store.analysisWrites).toBe(0);
      expect(store.datasets.size).toBe(0);

      const approved = await runFor(approvedAccountId);
      expect(approved.statusCode).toBe(201);
      expect(approved.json()).toMatchObject({
        status: "candidate_created",
        released: false,
        opportunity: { selectedProblem: "low_completion" },
        candidate: { status: "evaluated", releasable: false }
      });
      expect(store.analysisWrites).toBe(1);
      expect(analysisSessions).toBe(1);
      expect([...store.datasets.values()].map((dataset) => dataset.dataPosture)).toEqual(["approved_deidentified"]);
      expect(store.candidates.size).toBe(1);
      expect(store.receipts.size).toBe(1);
      expect(store.releases).toEqual([]);

      // Rerunning the unapproved account still holds and adds nothing.
      const otherAgain = await runFor(otherAccountId, false);
      expect(otherAgain.json()).toMatchObject({ status: "posture_hold", opportunity: null, candidate: null });
      expect(analysisSessions).toBe(1);
      expect(store.analysisWrites).toBe(1);
      expect(store.candidates.size).toBe(1);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["10000000-0000-4000-8000-0000000000c1"],
    ["10000000-0000-4000-8000-0000000000c2"]
  ])("returns posture_hold without metrics and never queries the store for non-synthetic account %s when no approval is configured", async (targetAccountId) => {
    const accounts = new FakeAccountStore();
    accounts.memberships = [
      { ...membership("owner"), accountId: targetAccountId, accountKind: "dental_lab", synthetic: false }
    ];
    const store = new InMemoryImprovementStore();
    const app = buildApp({
      config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
      caseProofAccountStore: accounts,
      improvementStore: store
    });
    try {
      for (const batch of batches(syntheticEvents("builtin.v1", "e", { started: 150, completed: 110, succeeded: 20 }))) {
        const accepted = await app.inject({
          method: "POST",
          url: "/v1/improvement/events/batch",
          headers,
          payload: { schemaVersion: improvementEventBatchSchemaVersion, events: batch }
        });
        expect(accepted.statusCode).toBe(202);
      }
      const touched: string[] = [];
      store.withExclusiveAnalysisRun = async () => {
        touched.push("withExclusiveAnalysisRun");
        throw new Error("analysis session must not open for an unapproved account");
      };
      store.getOpportunitySnapshot = async () => {
        touched.push("getOpportunitySnapshot");
        throw new Error("snapshot must not be read for an unapproved account");
      };
      const analysis = await app.inject({ method: "POST", url: "/v1/improvement/admin/analysis-runs", headers, payload: analysisRunBody });
      expect(analysis.statusCode).toBe(200);
      expect(analysis.json()).toEqual({
        schemaVersion: "ccm.improvementAnalysisRun.v1",
        analysisVersion: "analysis.v1",
        status: "posture_hold",
        opportunity: null,
        comparison: null,
        candidateEvidence: null,
        candidate: null,
        released: false
      });
      expect(touched).toEqual([]);
      expect(store.analysisWrites).toBe(0);
      expect(store.candidates.size).toBe(0);
      expect(store.datasets.size).toBe(0);
      expect(store.receipts.size).toBe(0);
    } finally {
      await app.close();
    }
  });
});

describe("180-day capture-age cap (per-item, never a whole-batch 400)", () => {
  const dayMs = 24 * 60 * 60 * 1_000;
  // A pinned server clock so the exact-boundary cases are deterministic: the route, the in-memory
  // store, and the fake store all read Date.now().
  const pinnedNow = Date.parse("2026-11-23T12:00:00.000Z");
  const ago = (ms: number) => new Date(pinnedNow - ms).toISOString();
  const id = (suffix: string) => `30000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
  const post = (app: ReturnType<typeof buildApp>, events: unknown[]) =>
    app.inject({
      method: "POST",
      url: "/v1/improvement/events/batch",
      headers,
      payload: { schemaVersion: improvementEventBatchSchemaVersion, events }
    });
  const withPinnedClock = async (body: () => Promise<void>) => {
    const spy = vi.spyOn(Date, "now").mockReturnValue(pinnedNow);
    try {
      await body();
    } finally {
      spy.mockRestore();
    }
  };

  it("is exactly 180 days in milliseconds, shared from the contract", () => {
    expect(improvementMaxCaptureAgeDays).toBe(180);
    expect(improvementMaxCaptureAgeMs).toBe(180 * dayMs);
    const split = partitionImprovementEventsByCaptureAge(
      [{ occurredAt: ago(180 * dayMs) }, { occurredAt: ago(180 * dayMs + 1) }, { occurredAt: ago(0) }],
      pinnedNow
    );
    expect(split).toEqual({ withinCap: [{ occurredAt: ago(180 * dayMs) }, { occurredAt: ago(0) }], ageRejected: 1 });
  });

  it("accepts and stores a ~95-day-old event (202, counted in accepted)", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const { app } = analysisApp("operator", store);
      try {
        const sent = event({ eventId: id("95"), occurredAt: ago(95 * dayMs) });
        const response = await post(app, [sent]);
        expect(response.statusCode).toBe(202);
        expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 0, expiredPruned: 0 });
        const stored = store.events.get(`${accountId}:${sent.eventId}`)!;
        expect(stored.event.occurredAt).toBe(sent.occurredAt);
        // Receipt-anchored expiry (migration 041) is unchanged: 90 days after receipt.
        expect(stored.expiresAt).toBe(stored.receivedAt + 90 * dayMs);
      } finally {
        await app.close();
      }
    });
  });

  it("rejects an event older than 180 days per item: 202, not stored, no replay key, accepted + duplicates = batch size", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const { app } = analysisApp("operator", store);
      try {
        for (const [suffix, age] of [["181", 181 * dayMs], ["400", 400 * dayMs]] as const) {
          const sent = event({ eventId: id(suffix), occurredAt: ago(age) });
          const response = await post(app, [sent]);
          expect(response.statusCode).toBe(202);
          expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 0, duplicates: 1, expiredPruned: 0 });
          expect(store.events.has(`${accountId}:${sent.eventId}`)).toBe(false);
          expect(store.replayKeys.has(`${accountId}:${sent.eventId}`)).toBe(false);
        }
        // The year-0001 timestamp is schema-valid (PostgreSQL-representable) but far past the cap.
        const yearOne = event({ eventId: id("1"), occurredAt: "0001-01-01T00:00:00Z" });
        const response = await post(app, [yearOne]);
        expect(response.statusCode).toBe(202);
        expect(response.json()).toMatchObject({ accepted: 0, duplicates: 1 });
        expect(store.events.size).toBe(0);
        expect(store.replayKeys.size).toBe(0);
        // Analysis sees nothing.
        expect((await store.getOpportunitySnapshot(syntheticAdminScopeFor(accountId))).rows).toEqual([]);
      } finally {
        await app.close();
      }
    });
  });

  it("accepts an event exactly 180 days old and rejects one 1 ms or 1 second past it", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const { app } = analysisApp("operator", store);
      try {
        const boundary = event({ eventId: id("b0"), occurredAt: ago(180 * dayMs) });
        const pastByMs = event({ eventId: id("b1"), occurredAt: ago(180 * dayMs + 1) });
        const pastBySecond = event({ eventId: id("b2"), occurredAt: ago(180 * dayMs + 1_000) });
        const response = await post(app, [boundary, pastByMs, pastBySecond]);
        expect(response.statusCode).toBe(202);
        expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 2, expiredPruned: 0 });
        expect([...store.events.keys()]).toEqual([`${accountId}:${boundary.eventId}`]);
      } finally {
        await app.close();
      }
    });
  });

  it("stores the ~95-day and fresh events of a mixed batch and age-rejects only the >180-day one", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const { app } = analysisApp("operator", store);
      try {
        const batch = [
          event({ eventId: id("a1"), occurredAt: ago(95 * dayMs) }),
          event({ eventId: id("a2"), occurredAt: ago(200 * dayMs) }),
          event({ eventId: id("a3"), occurredAt: ago(60_000) })
        ];
        const response = await post(app, batch);
        expect(response.statusCode).toBe(202);
        const receipt = response.json();
        expect(receipt).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 2, duplicates: 1, expiredPruned: 0 });
        expect(receipt.accepted + receipt.duplicates).toBe(batch.length);
        expect(store.events.has(`${accountId}:${id("a1")}`)).toBe(true);
        expect(store.events.has(`${accountId}:${id("a2")}`)).toBe(false);
        expect(store.events.has(`${accountId}:${id("a3")}`)).toBe(true);
      } finally {
        await app.close();
      }
    });
  });

  it("age-rejects a replayed too-old event again while a later valid event in the same batch stores", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const { app } = analysisApp("operator", store);
      try {
        const tooOld = event({ eventId: id("c1"), occurredAt: ago(250 * dayMs) });
        expect((await post(app, [tooOld])).json()).toMatchObject({ accepted: 0, duplicates: 1 });
        const later = event({ eventId: id("c2"), occurredAt: ago(5 * 60_000) });
        const replay = await post(app, [tooOld, later]);
        expect(replay.statusCode).toBe(202);
        expect(replay.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 1, expiredPruned: 0 });
        expect(store.events.has(`${accountId}:${tooOld.eventId}`)).toBe(false);
        expect(store.replayKeys.has(`${accountId}:${tooOld.eventId}`)).toBe(false);
        expect(store.events.has(`${accountId}:${later.eventId}`)).toBe(true);
      } finally {
        await app.close();
      }
    });
  });

  it("forwards every schema-valid event to the store (no route pre-filter), runs the store for an all-too-old batch, and the receipt still sums", async () => {
    await withPinnedClock(async () => {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership()];
      const improvements = new FakeImprovementStore();
      const app = buildApp({
        config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
        caseProofAccountStore: accounts,
        improvementStore: improvements
      });
      try {
        const mixed = await post(app, [
          event({ eventId: id("f1"), occurredAt: ago(181 * dayMs) }),
          event({ eventId: id("f2"), occurredAt: ago(120 * dayMs) })
        ]);
        expect(mixed.statusCode).toBe(202);
        expect(mixed.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 1, expiredPruned: 2 });

        const allOld = await post(app, [
          event({ eventId: id("f3"), occurredAt: ago(300 * dayMs) }),
          event({ eventId: id("f4"), occurredAt: "0001-01-01T00:00:00+14:00" })
        ]);
        expect(allOld.statusCode).toBe(202);
        // The store path (and its retention, reported in expiredPruned) runs even when nothing is kept.
        expect(allOld.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 0, duplicates: 2, expiredPruned: 2 });
        // The store receives the too-old events too: it alone makes the capture-age decision.
        expect(improvements.appendCalls.map((call) => call.eventIds)).toEqual([
          [id("f1"), id("f2")],
          [id("f3"), id("f4")]
        ]);
        // Membership is still required before any acknowledgement.
        expect(accounts.lookups).toEqual([actorId, actorId]);
      } finally {
        await app.close();
      }
    });
  });

  describe("one capture-age decision on the store's receipt clock, even if the clock moves during account lookup", () => {
    // The route validates (schema + future skew) on its clock, then awaits the account lookup, then
    // calls appendEvents. The documented boundary is evaluated against the store's clock at the start
    // of appendEvents (the receipt time), never against the route's earlier reading.
    const runWithLookupDelay = async (occurredAt: string, lookupAdvanceMs: number) => {
      let clock = pinnedNow;
      const spy = vi.spyOn(Date, "now").mockImplementation(() => clock);
      const store = new InMemoryImprovementStore();
      const storeCalls: Array<{ clockAtAppend: number; eventIds: string[] }> = [];
      const append = store.appendEvents.bind(store);
      store.appendEvents = async (scope, contributorHash, events) => {
        storeCalls.push({ clockAtAppend: Date.now(), eventIds: events.map((sent) => sent.eventId) });
        return append(scope, contributorHash, events);
      };
      const { app, accounts } = analysisApp("operator", store);
      const lookup = accounts.listMembershipsForUser.bind(accounts);
      accounts.listMembershipsForUser = async (userId: string) => {
        clock += lookupAdvanceMs;
        return lookup(userId);
      };
      try {
        const sent = event({ eventId: id("e0"), occurredAt });
        const response = await post(app, [sent]);
        return { response, store, storeCalls, sent };
      } finally {
        spy.mockRestore();
        await app.close();
      }
    };

    it("stores an event that is exactly 180 days old at appendEvents (it was 180 days - 5 ms at validation)", async () => {
      const { response, store, storeCalls, sent } = await runWithLookupDelay(ago(180 * dayMs - 5), 5);
      expect(storeCalls).toEqual([{ clockAtAppend: pinnedNow + 5, eventIds: [sent.eventId] }]);
      expect(storeCalls[0].clockAtAppend - Date.parse(sent.occurredAt)).toBe(improvementMaxCaptureAgeMs);
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 1, duplicates: 0, expiredPruned: 0 });
      expect(store.events.has(`${accountId}:${sent.eventId}`)).toBe(true);
      expect(store.replayKeys.has(`${accountId}:${sent.eventId}`)).toBe(true);
    });

    it("age-rejects an event that was exactly 180 days at validation but crossed the cutoff during lookup", async () => {
      const { response, store, storeCalls, sent } = await runWithLookupDelay(ago(180 * dayMs), 1);
      // The route forwarded it (no route-side decision on the earlier clock) ...
      expect(storeCalls).toEqual([{ clockAtAppend: pinnedNow + 1, eventIds: [sent.eventId] }]);
      expect(storeCalls[0].clockAtAppend - Date.parse(sent.occurredAt)).toBe(improvementMaxCaptureAgeMs + 1);
      // ... and the store's single decision rejected it: counted in duplicates, not stored, not keyed.
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ schemaVersion: improvementEventBatchSchemaVersion, accepted: 0, duplicates: 1, expiredPruned: 0 });
      expect(store.events.size).toBe(0);
      expect(store.replayKeys.size).toBe(0);
    });
  });

  it("applies the cap inside the in-memory store too, so a direct appendEvents call cannot bypass it", async () => {
    await withPinnedClock(async () => {
      const store = new InMemoryImprovementStore();
      const scope = syntheticAdminScopeFor(accountId);
      const result = await store.appendEvents(scope, "a".repeat(64), [
        event({ eventId: id("d1"), occurredAt: ago(181 * dayMs) }),
        event({ eventId: id("d2"), occurredAt: ago(180 * dayMs) })
      ] as ImprovementEventInput[]);
      expect(result).toEqual({ accepted: 1, duplicates: 1, expiredPruned: 0 });
      expect([...store.events.keys()]).toEqual([`${accountId}:${id("d2")}`]);
      expect([...store.replayKeys.keys()]).toEqual([`${accountId}:${id("d2")}`]);
    });
  });
});

function syntheticAdminScopeFor(scopeAccountId: string): ImprovementAccountScope {
  return { accountId: scopeAccountId, accountKind: "demo", userId: actorId, membershipRole: "owner", synthetic: true };
}

describe("GET /v1/improvement/config response keys", () => {
  // Exactly the ImprovementConfigResponse keys beyond ImprovementConfigValues. `satisfies` makes the
  // type checker fail if the interface gains or drops one of these; the value keys come from the
  // runtime schema itself.
  const responseOnlyKeys = {
    schemaVersion: true,
    configVersion: true,
    source: true,
    activeReleaseId: true,
    rollbackAvailable: true
  } satisfies Record<Exclude<keyof ImprovementConfigResponse, keyof z.infer<typeof improvementConfigValuesSchema>>, true>;
  const expectedKeys = [...Object.keys(responseOnlyKeys), ...Object.keys(improvementConfigValuesSchema.shape)].sort();

  it("pins the expected key set to the contract", () => {
    expect(expectedKeys).toEqual(
      [
        "activeReleaseId",
        "configVersion",
        "defaultSort",
        "defaultTab",
        "layoutDensity",
        "optionalShortcuts",
        "rollbackAvailable",
        "schemaVersion",
        "source",
        "workflowPresentation"
      ]
    );
  });

  it("returns exactly the contract's own keys for the builtin and a served release (no extras, none missing)", async () => {
    const builtinStore = new FakeImprovementStore();
    const releaseStore = new PostgresImprovementStore(releaseConfigPool());
    for (const [label, improvements, source] of [
      ["builtin", builtinStore, "builtin"],
      ["served release (PostgreSQL store)", releaseStore, "release"]
    ] as const) {
      const accounts = new FakeAccountStore();
      accounts.memberships = [membership()];
      const app = buildApp({
        config: testConfig({ improvementSystemEnabled: true, improvementHashSecret: hashSecret }),
        caseProofAccountStore: accounts,
        improvementStore: improvements
      });
      try {
        const response = await app.inject({ method: "GET", url: "/v1/improvement/config", headers });
        expect(response.statusCode, label).toBe(200);
        const body = response.json();
        expect(Object.keys(body).sort(), label).toEqual(expectedKeys);
        expect(body.source, label).toBe(source);
      } finally {
        await app.close();
      }
    }
  });
});

/** A synthetic pool whose active-release query returns one percent_100 release row (served to everyone). */
function releaseConfigPool() {
  const query = async (text: string) =>
    /FROM improvement_releases release/u.test(text)
      ? {
          rows: [
            {
              release_id: "90000000-0000-4000-8000-000000000009",
              stage: "percent_100",
              config_version: "candidate.v1",
              layout_density: "compact",
              default_tab: "cases",
              default_sort: "updated_desc",
              optional_shortcuts: ["new_case"],
              workflow_presentation: "guided"
            }
          ]
        }
      : { rows: [] };
  return {
    query,
    connect: async () => ({ query, release: () => undefined })
  } as never;
}
