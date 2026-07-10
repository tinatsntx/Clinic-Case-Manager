import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofSyntheticTrialWorkspaceStore,
  type CaseProofSyntheticTrialWorkspaceStoreConnectionProvider,
  type CaseProofSyntheticTrialWorkspaceStoreQueryClient
} from "../src/platform/caseProofPostgresSyntheticTrialWorkspaceStore";

const actorId = "synthetic_actor_01";
const workspaceId = "00000000-0000-0000-0000-000000000901";
const membershipId = "00000000-0000-0000-0000-000000000902";
const now = "2026-07-10T12:00:00.000Z";
const onboardingSteps = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
] as const;

class QueueingPool implements CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  constructor(
    private readonly queuedRows: Record<string, unknown>[][] = [],
    private readonly responder?: (text: string, values?: unknown[]) => Record<string, unknown>[]
  ) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: this.responder?.(text, values) ?? this.queuedRows.shift() ?? [] };
  }
}

class QueueingTransactionClient implements CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  releaseCount = 0;
  throwOnMembershipUpdate = false;
  throwOnOnboardingMutation = false;

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    if (this.throwOnMembershipUpdate && /UPDATE\s+caseproof_account_memberships/iu.test(text)) {
      throw new Error("synthetic membership update failure");
    }
    if (
      this.throwOnOnboardingMutation &&
      /(?:INSERT\s+INTO|UPDATE)\s+caseproof_synthetic_trial_onboarding_progress/iu.test(text)
    ) {
      throw new Error("synthetic onboarding progress mutation failure");
    }
    return { rows: this.queuedRows.shift() ?? [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class ConnectedQueueingPool implements CaseProofSyntheticTrialWorkspaceStoreConnectionProvider {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  readonly transactionClient: QueueingTransactionClient;
  connectCount = 0;

  constructor(queuedRows: Record<string, unknown>[][] = []) {
    this.transactionClient = new QueueingTransactionClient(queuedRows);
  }

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    throw new Error("pool.query must not be used for a transaction");
  }

  async connect(): Promise<QueueingTransactionClient> {
    this.connectCount += 1;
    return this.transactionClient;
  }
}

function candidateRow(
  accountOverrides: Record<string, unknown> = {},
  membershipOverrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    membership_id: membershipId,
    membership_account_id: workspaceId,
    membership_account_kind: "demo",
    membership_synthetic: true,
    membership_user_id: actorId,
    membership_role: "owner",
    membership_status: "active",
    membership_created_at: now,
    membership_updated_at: now,
    membership_deleted_at: null,
    account_id: workspaceId,
    account_kind: "demo",
    account_display_name: "CaseProof Trial Workspace",
    account_environment: "demo",
    account_synthetic: true,
    account_status: "active",
    account_created_at: now,
    account_updated_at: now,
    account_deleted_at: null,
    ...accountOverrides,
    ...membershipOverrides
  };
}

function insertedAccountRow(id: string): Record<string, unknown> {
  return {
    id,
    kind: "demo",
    environment: "demo",
    synthetic: true,
    status: "active",
    deleted_at: null
  };
}

function insertedMembershipRow(id: string, accountId: string): Record<string, unknown> {
  return {
    id,
    account_id: accountId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    role: "owner",
    status: "active",
    deleted_at: null
  };
}

function onboardingProgressRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    schema_version: 1,
    revision: 1,
    review_demo_workflow: true,
    inspect_packet_readiness: false,
    review_closed_actions: true,
    identify_next_safe_action: false,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

describe("Postgres CaseProof synthetic trial workspace store", () => {
  it("exports the focused lifecycle surface", () => {
    expect(Object.getOwnPropertyNames(PostgresCaseProofSyntheticTrialWorkspaceStore.prototype).sort()).toEqual([
      "constructor",
      "createForActor",
      "getForActor",
      "getOnboardingProgressForActor",
      "resetForActor",
      "saveOnboardingProgressForActor"
    ]);
  });

  it("returns one valid active synthetic demo owner workspace without exposing actor data", async () => {
    const pool = new QueueingPool([[candidateRow()]]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    const result = await store.getForActor(actorId);

    expect(result).toEqual({
      status: "ready",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "ready" ? result.workspace : null)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(actorId);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_account_memberships membership LEFT JOIN caseproof_accounts account");
    expect(query).toContain("membership.user_id = $1");
    expect(query).toContain("membership.account_kind = 'demo'");
    expect(query).toContain("membership.status = 'active'");
    expect(query).toContain("membership.deleted_at IS NULL");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([actorId]);
  });

  it("fails closed for duplicate, non-owner, mismatched, inactive, or malformed active demo membership state", async () => {
    const pool = new QueueingPool([
      [candidateRow(), candidateRow({ membership_id: "00000000-0000-0000-0000-000000000903" })],
      [candidateRow({}, { membership_role: "admin" })],
      [candidateRow({ account_synthetic: false })],
      [candidateRow({ account_status: "disabled" })],
      [candidateRow({ account_id: null, account_display_name: null })]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
  });

  it("returns not found without letting an unsafe actor identifier select records", async () => {
    const pool = new QueueingPool([[]]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "not_found" });
    await expect(store.getForActor("invalid actor id")).resolves.toEqual({ status: "ambiguous" });
    expect(pool.queries).toHaveLength(1);
  });

  it("distinguishes database unavailability from ambiguous membership state", async () => {
    const pool = new QueueingPool([], () => {
      throw new Error("synthetic database unavailable");
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "unavailable" });
  });

  it("creates one generic synthetic demo owner workspace under a per-actor transaction lock", async () => {
    const pool = new QueueingPool([], (text, values) => {
      if (/INSERT\s+INTO\s+caseproof_accounts/iu.test(text)) {
        return [insertedAccountRow(String(values?.[0]))];
      }
      if (/INSERT\s+INTO\s+caseproof_account_memberships/iu.test(text)) {
        return [insertedMembershipRow(String(values?.[0]), String(values?.[1]))];
      }
      return [];
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    const result = await store.createForActor(actorId);

    expect(result).toEqual({
      status: "created",
      workspace: {
        workspaceId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/iu),
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "created" ? result.workspace : null)).toBe(true);
    expect(normalizedSql(pool.queries[0].text)).toBe("BEGIN");
    expect(normalizedSql(pool.queries[1].text)).toBe("SELECT pg_advisory_xact_lock(hashtext($1::text))");
    expect(pool.queries[1].values).toEqual([actorId]);
    expect(normalizedSql(pool.queries[2].text)).toContain(
      "FROM caseproof_account_memberships membership LEFT JOIN caseproof_accounts account ON membership.account_id = account.id WHERE membership.user_id = $1"
    );
    expect(normalizedSql(pool.queries[3].text)).toContain("INSERT INTO caseproof_accounts");
    expect(normalizedSql(pool.queries[3].text)).toContain("'demo', $2, 'demo', TRUE, 'active'");
    expect(pool.queries[3].values?.[1]).toBe("CaseProof Trial Workspace");
    expect(normalizedSql(pool.queries[4].text)).toContain("INSERT INTO caseproof_account_memberships");
    expect(normalizedSql(pool.queries[4].text)).toContain("$1, $2, 'demo', TRUE, $3, 'owner', 'active'");
    expect(pool.queries[4].values?.[2]).toBe(actorId);
    expect(normalizedSql(pool.queries[5].text)).toBe("COMMIT");
  });

  it("returns an existing valid workspace and rolls back rather than creating through ambiguity", async () => {
    const existingPool = new QueueingPool([[], [], [candidateRow()], []]);
    const existingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(existingPool);

    await expect(existingStore.createForActor(actorId)).resolves.toEqual({
      status: "existing",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(normalizedSql(existingPool.queries[3].text)).toBe("COMMIT");

    const ambiguousPool = new QueueingPool([[], [], [candidateRow({}, { membership_role: "viewer" })], []]);
    const ambiguousStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ambiguousPool);

    await expect(ambiguousStore.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    expect(ambiguousPool.queries).toHaveLength(4);
    expect(normalizedSql(ambiguousPool.queries[3].text)).toBe("ROLLBACK");
  });

  it("resets only the exact current workspace by revoking its membership and disabling its account", async () => {
    const pool = new QueueingPool([[], [], [candidateRow()], [{ id: membershipId }], [{ id: workspaceId }], []]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });

    expect(normalizedSql(pool.queries[1].text)).toBe("SELECT pg_advisory_xact_lock(hashtext($1::text))");
    const membershipUpdate = normalizedSql(pool.queries[3].text);
    expect(membershipUpdate).toContain("UPDATE caseproof_account_memberships");
    expect(membershipUpdate).toContain("SET status = 'revoked'");
    expect(membershipUpdate).toContain("WHERE id = $1");
    expect(membershipUpdate).toContain("AND account_id = $2");
    expect(membershipUpdate).toContain("AND user_id = $3");
    expect(pool.queries[3].values).toEqual([membershipId, workspaceId, actorId]);
    const accountUpdate = normalizedSql(pool.queries[4].text);
    expect(accountUpdate).toContain("UPDATE caseproof_accounts");
    expect(accountUpdate).toContain("SET status = 'disabled'");
    expect(accountUpdate).toContain("WHERE id = $1");
    expect(accountUpdate).toContain("AND kind = 'demo'");
    expect(accountUpdate).toContain("AND environment = 'demo'");
    expect(accountUpdate).toContain("AND synthetic = TRUE");
    expect(normalizedSql(pool.queries[5].text)).toBe("COMMIT");
  });

  it("returns stale, not found, or ambiguous without mutating and rolls back failed connected transactions", async () => {
    const stalePool = new QueueingPool([[], [], [candidateRow()], []]);
    const staleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(stalePool);
    await expect(staleStore.resetForActor(actorId, "00000000-0000-0000-0000-000000000999")).resolves.toEqual({
      status: "stale"
    });
    expect(stalePool.queries).toHaveLength(4);
    expect(normalizedSql(stalePool.queries[3].text)).toBe("ROLLBACK");

    const missingPool = new QueueingPool([[], [], [], []]);
    const missingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(missingPool);
    await expect(missingStore.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(missingPool.queries[3].text)).toBe("ROLLBACK");

    const connectedPool = new ConnectedQueueingPool([[], [], [candidateRow()]]);
    connectedPool.transactionClient.throwOnMembershipUpdate = true;
    const connectedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(connectedPool);
    await expect(connectedStore.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "unavailable" });
    expect(connectedPool.connectCount).toBe(1);
    expect(connectedPool.queries).toEqual([]);
    expect(connectedPool.transactionClient.releaseCount).toBe(1);
    expect(normalizedSql(connectedPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("reads only the active actor-owned workspace progress and exposes a frozen revision-zero snapshot when absent", async () => {
    const absentPool = new QueueingPool([[candidateRow()], []]);
    const absentStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(absentPool);

    await expect(absentStore.getOnboardingProgressForActor(actorId)).resolves.toEqual({
      status: "ready",
      progress: { workspaceId, completedStepIds: [], revision: 0 }
    });
    const absentResult = await absentStore.getOnboardingProgressForActor("invalid actor id");
    expect(absentResult).toEqual({ status: "ambiguous" });
    expect(absentPool.queries).toHaveLength(2);

    const completedPool = new QueueingPool([[candidateRow()], [onboardingProgressRow()]]);
    const completedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(completedPool);
    const completed = await completedStore.getOnboardingProgressForActor(actorId);
    expect(completed).toEqual({
      status: "ready",
      progress: {
        workspaceId,
        completedStepIds: [onboardingSteps[0], onboardingSteps[2]],
        revision: 1
      }
    });
    expect(Object.isFrozen(completed)).toBe(true);
    expect(Object.isFrozen(completed.status === "ready" ? completed.progress : null)).toBe(true);
    expect(Object.isFrozen(completed.status === "ready" ? completed.progress.completedStepIds : null)).toBe(true);
    expect(JSON.stringify(completed)).not.toContain(actorId);

    const progressQuery = normalizedSql(completedPool.queries[1].text);
    expect(progressQuery).toContain("FROM caseproof_synthetic_trial_onboarding_progress");
    expect(progressQuery).toContain("WHERE workspace_id = $1 AND user_id = $2");
    expect(progressQuery).not.toMatch(/SELECT\s+\*/iu);
    expect(completedPool.queries[1].values).toEqual([workspaceId, actorId]);
  });

  it("fails closed for malformed or duplicate onboarding rows and database failures", async () => {
    const malformedPool = new QueueingPool([
      [candidateRow()],
      [onboardingProgressRow({ schema_version: 2 })],
      [candidateRow()],
      [onboardingProgressRow(), onboardingProgressRow({ revision: 2 })]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool);
    await expect(store.getOnboardingProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getOnboardingProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });

    const unavailablePool = new QueueingPool([], () => {
      throw new Error("synthetic onboarding database failure");
    });
    await expect(new PostgresCaseProofSyntheticTrialWorkspaceStore(unavailablePool).getOnboardingProgressForActor(actorId)).resolves.toEqual({
      status: "unavailable"
    });
  });

  it("inserts revision one and updates exact revisions under the per-actor transaction lock", async () => {
    const insertPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [
        onboardingProgressRow({
          review_demo_workflow: true,
          inspect_packet_readiness: false,
          review_closed_actions: false,
          identify_next_safe_action: true
        })
      ],
      []
    ]);
    const insertStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(insertPool);
    await expect(
      insertStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[3], onboardingSteps[0]], workspaceId, 0)
    ).resolves.toEqual({
      status: "saved",
      progress: { workspaceId, completedStepIds: [onboardingSteps[0], onboardingSteps[3]], revision: 1 }
    });
    expect(normalizedSql(insertPool.queries[1].text)).toBe("SELECT pg_advisory_xact_lock(hashtext($1::text))");
    expect(insertPool.queries[1].values).toEqual([actorId]);
    const insert = normalizedSql(insertPool.queries[4].text);
    expect(insert).toContain("INSERT INTO caseproof_synthetic_trial_onboarding_progress");
    expect(insert).toContain("$1, 'demo', TRUE, $2, 1, 1, $3, $4, $5, $6");
    expect(insertPool.queries[4].values).toEqual([workspaceId, actorId, true, false, false, true]);
    expect(normalizedSql(insertPool.queries[5].text)).toBe("COMMIT");

    const updatePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [onboardingProgressRow()],
      [onboardingProgressRow({ revision: 2, review_demo_workflow: false, review_closed_actions: false, identify_next_safe_action: true })],
      []
    ]);
    const updateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(updatePool);
    await expect(updateStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[3]], workspaceId, 1)).resolves.toEqual({
      status: "saved",
      progress: { workspaceId, completedStepIds: [onboardingSteps[3]], revision: 2 }
    });
    const update = normalizedSql(updatePool.queries[4].text);
    expect(update).toContain("UPDATE caseproof_synthetic_trial_onboarding_progress");
    expect(update).toContain("WHERE workspace_id = $1 AND user_id = $2 AND revision = $3");
    expect(update).toContain("AND account_kind = 'demo' AND synthetic = TRUE AND schema_version = 1");
    expect(updatePool.queries[4].values).toEqual([workspaceId, actorId, 1, false, false, false, true]);
  });

  it("rejects invalid steps and stale workspace or revision preconditions without mutating", async () => {
    const invalidPool = new QueueingPool();
    const invalidStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(invalidPool);
    await expect(
      invalidStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[0], onboardingSteps[0]], workspaceId, 0)
    ).resolves.toEqual({ status: "ambiguous" });
    await expect(invalidStore.saveOnboardingProgressForActor(actorId, ["not-allowed"], workspaceId, 0)).resolves.toEqual({
      status: "ambiguous"
    });
    await expect(
      invalidStore.saveOnboardingProgressForActor(actorId, [], "not-a-workspace-id", 0)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(invalidPool.queries).toEqual([]);

    const staleWorkspacePool = new QueueingPool([[], [], [candidateRow()], []]);
    const staleWorkspaceStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(staleWorkspacePool);
    await expect(
      staleWorkspaceStore.saveOnboardingProgressForActor(actorId, [], "00000000-0000-0000-0000-000000000999", 0)
    ).resolves.toEqual({ status: "stale" });
    expect(normalizedSql(staleWorkspacePool.queries[3].text)).toBe("ROLLBACK");

    const staleRevisionPool = new QueueingPool([[], [], [candidateRow()], [onboardingProgressRow()], []]);
    const staleRevisionStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(staleRevisionPool);
    await expect(staleRevisionStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "stale"
    });
    expect(normalizedSql(staleRevisionPool.queries[4].text)).toBe("ROLLBACK");
  });

  it("rolls back ambiguous or unavailable onboarding saves without crossing actor/workspace scope", async () => {
    const ambiguousPool = new QueueingPool([[], [], [candidateRow(), candidateRow({ membership_id: "00000000-0000-0000-0000-000000000903" })], []]);
    const ambiguousStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ambiguousPool);
    await expect(ambiguousStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "ambiguous"
    });
    expect(normalizedSql(ambiguousPool.queries[3].text)).toBe("ROLLBACK");

    const connectedPool = new ConnectedQueueingPool([[], [], [candidateRow()], []]);
    connectedPool.transactionClient.throwOnOnboardingMutation = true;
    const connectedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(connectedPool);
    await expect(connectedStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "unavailable"
    });
    expect(connectedPool.transactionClient.releaseCount).toBe(1);
    expect(normalizedSql(connectedPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });
});
