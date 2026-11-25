import { describe, expect, it } from "vitest";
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
  improvementEventBatchSchemaVersion,
  improvementEventSchemaVersion,
  improvementSchemaVersion,
  type ImprovementCandidateInput,
  type ImprovementFrictionDigestWindow,
  type ImprovementReleaseInput,
  type ImprovementRollbackInput
} from "../src/platform/improvementContracts";
import {
  ImprovementEventReplayConflictError,
  type ImprovementAccountScope,
  type ImprovementAdminWriteResult,
  type ImprovementEventWriteResult,
  type ImprovementStore
} from "../src/platform/improvementStore";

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
  appendCalls: Array<{ scope: ImprovementAccountScope; contributorHash: string; eventCount: number }> = [];
  summaryCalls: ImprovementAccountScope[] = [];
  configCalls: Array<{ scope: ImprovementAccountScope; contributorHash: string }> = [];
  digestCalls: Array<{ scope: ImprovementAccountScope; window: ImprovementFrictionDigestWindow }> = [];
  candidateCalls: ImprovementCandidateInput[] = [];
  releaseCalls: ImprovementReleaseInput[] = [];
  rollbackCalls: ImprovementRollbackInput[] = [];

  async appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly unknown[]
  ): Promise<ImprovementEventWriteResult> {
    this.appendCalls.push({ scope, contributorHash, eventCount: events.length });
    if (this.appendError) throw this.appendError;
    return { accepted: events.length, duplicates: 0, expiredPruned: 2 };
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

  it("rejects expired events before membership or storage access", async () => {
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
          events: [event({ occurredAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000).toISOString() })]
        }
      });
      expect(response.statusCode).toBe(400);
      expect(accounts.lookups).toEqual([]);
      expect(improvements.appendCalls).toEqual([]);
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
