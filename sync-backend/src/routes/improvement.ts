import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { accountScopeSchema } from "../platform/accountIsolation";
import type { CaseProofAccountMembershipRecord } from "../platform/caseProofAccountStoreContract";
import { runImprovementAnalysis } from "../platform/improvementAnalysisRun";
import {
  improvementAnalysisRunInputSchema,
  improvementCandidateInputSchema,
  improvementEventBatchSchema,
  improvementReleaseInputSchema,
  improvementRollbackInputSchema,
  resolveImprovementFrictionDigestWindow
} from "../platform/improvementContracts";
import {
  deriveImprovementContributorHash,
  ImprovementEventReplayConflictError,
  type ImprovementAccountScope,
  type ImprovementStore
} from "../platform/improvementStore";
import type { CaseProofAccountScopeStore } from "./caseProofAccountScopes";

const emptyQuerySchema = z.object({}).strict();
const adminMembershipRoles = new Set<CaseProofAccountMembershipRecord["role"]>(["owner", "admin"]);

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

async function exactScope(
  request: FastifyRequest,
  reply: FastifyReply,
  accountStore: CaseProofAccountScopeStore | undefined
): Promise<ImprovementAccountScope | null> {
  if (!accountStore) {
    await reply.code(503).send({ error: "account_store_unavailable" });
    return null;
  }
  const memberships = await accountStore.listMembershipsForUser(request.actor!.id);
  if (memberships.length !== 1) {
    await reply.code(403).send({ error: "exact_active_membership_required" });
    return null;
  }

  const membership = memberships[0];
  const parsed = accountScopeSchema.safeParse({
    accountId: membership.accountId,
    accountKind: membership.accountKind,
    userId: membership.userId,
    membershipRole: membership.role
  });
  if (
    !parsed.success ||
    parsed.data.userId !== request.actor!.id ||
    membership.active !== true ||
    membership.deleted !== false ||
    membership.membershipStatus !== "active" ||
    typeof membership.synthetic !== "boolean"
  ) {
    await reply.code(403).send({ error: "exact_active_membership_required" });
    return null;
  }
  return Object.freeze({ ...parsed.data, synthetic: membership.synthetic });
}

/**
 * Capture age: an event older than the server-side cap (improvementMaxCaptureAgeMs, 180 days on the
 * server clock, see improvementContracts) is rejected PER ITEM, never as a whole batch. The deployed
 * iOS client treats any non-202 (and any receipt where accepted + duplicates != the batch size) as
 * keep-and-retry and resends the same reserved batch, so a whole-batch rejection for one queued old
 * event would block every later upload permanently. A too-old event is instead not stored, not
 * aggregated, not analyzed, given no replay key, and counted in the receipt's `duplicates`, so
 * accepted + duplicates still equals the batch size and the client clears it. That count is a
 * capture-age rejection, not a stored-event or replay-key duplicate. Events up to and including 180
 * days old are stored with receipt-anchored retention (migration 041) and analyzed while retained.
 *
 * There is exactly ONE capture-age decision per batch, and it is made inside store.appendEvents on
 * the store's clock, read once at the start of that call (the receipt time). The route does not
 * partition by capture age and never skips the store, even when every event is too old: it forwards
 * every schema-valid, not-in-future event. A route-side pre-filter on an earlier clock (before the
 * account lookup) could disagree with the store's later decision for an event at the exact
 * boundary, and the client would then clear an event the route had treated as within the cap. HTTP
 * and direct appendEvents callers therefore get the same decision.
 *
 * The +5 minute future clock-skew bound stays a whole-batch 400, not a per-item result: the
 * deployed receipt contract has no per-item field (a partial receipt would also be retried
 * forever), and a skewed timestamp stops being "future" once the server clock passes it, so the
 * client's unchanged retry later succeeds. Full schema validation is unchanged; it includes the
 * shared PostgreSQL-representability and length bound (postgresTimestamptzRepresentable in
 * improvementContracts), so an unstorable timestamp is also a whole-batch 400 before any write.
 */
const maxFutureClockSkewMs = 5 * 60 * 1_000;

function notInFuture(occurredAt: string, now: number): boolean {
  const timestamp = Date.parse(occurredAt);
  return Number.isFinite(timestamp) && timestamp <= now + maxFutureClockSkewMs;
}

function adminAllowed(scope: ImprovementAccountScope, reply: FastifyReply): boolean {
  if (!adminMembershipRoles.has(scope.membershipRole)) {
    void reply.code(403).send({ error: "account_admin_required" });
    return false;
  }
  return true;
}

function writeReply(reply: FastifyReply, result: { status: string; revision: number | null }) {
  if (result.status === "blocked") {
    return reply.code(409).send({ error: "improvement_transition_blocked" });
  }
  return reply.code(result.status === "created" ? 201 : 200).send(result);
}

export function registerImprovementRoutes(
  app: FastifyInstance,
  config: AppConfig,
  accountStore: CaseProofAccountScopeStore | undefined,
  store: ImprovementStore | undefined,
  now: () => Date = () => new Date()
): void {
  const onRequest = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!config.improvementSystemEnabled) {
      return disabled(request, reply);
    }
  };
  const preHandler = requireRole(config, "viewer");

  app.post("/v1/improvement/events/batch", { onRequest, preHandler }, async (request, reply) => {
    const parsed = improvementEventBatchSchema.safeParse(request.body);
    const now = Date.now();
    if (
      !parsed.success ||
      parsed.data.events.some((event) => !notInFuture(event.occurredAt, now))
    ) {
      return reply.code(400).send({ error: "invalid_improvement_event_batch" });
    }
    const scope = await exactScope(request, reply, accountStore);
    if (!scope) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });

    // Every schema-valid, not-in-future event goes to the store, which makes the single capture-age
    // decision on its own clock (see the comment above notInFuture). Age-rejected events are already
    // counted in the store's `duplicates`, so the receipt is forwarded as-is.
    try {
      const result = await store.appendEvents(
        scope,
        deriveImprovementContributorHash(config.improvementHashSecret!, scope.accountId, request.actor!.id),
        parsed.data.events
      );
      return reply.code(202).send({
        schemaVersion: parsed.data.schemaVersion,
        accepted: result.accepted,
        duplicates: result.duplicates,
        expiredPruned: result.expiredPruned
      });
    } catch (error) {
      if (error instanceof ImprovementEventReplayConflictError) {
        return reply.code(409).send({ error: "improvement_event_replay_conflict" });
      }
      throw error;
    }
  });

  app.get("/v1/improvement/summary", { onRequest, preHandler }, async (request, reply) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      return reply.code(400).send({ error: "invalid_improvement_query" });
    }
    const scope = await exactScope(request, reply, accountStore);
    if (!scope) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return reply.send(await store.getSummary(scope));
  });

  app.get("/v1/improvement/config", { onRequest, preHandler }, async (request, reply) => {
    if (!emptyQuerySchema.safeParse(request.query).success) {
      return reply.code(400).send({ error: "invalid_improvement_query" });
    }
    const scope = await exactScope(request, reply, accountStore);
    if (!scope) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return reply.send(
      await store.getConfig(
        scope,
        deriveImprovementContributorHash(config.improvementHashSecret!, scope.accountId, request.actor!.id),
        config.writesPaused
      )
    );
  });

  app.get("/v1/improvement/admin/friction-digest", { onRequest, preHandler }, async (request, reply) => {
    // Validate the whole query (one clock reading) before any membership or store access.
    const window = resolveImprovementFrictionDigestWindow(request.query, now());
    if (!window) return reply.code(400).send({ error: "invalid_improvement_query" });
    const scope = await exactScope(request, reply, accountStore);
    if (!scope || !adminAllowed(scope, reply)) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return reply.send(await store.getFrictionDigest(scope, window));
  });

  app.post("/v1/improvement/admin/candidates", { onRequest, preHandler }, async (request, reply) => {
    const parsed = improvementCandidateInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_improvement_candidate" });
    const scope = await exactScope(request, reply, accountStore);
    if (!scope || !adminAllowed(scope, reply)) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return writeReply(reply, await store.createCandidate(scope, parsed.data));
  });

  // Owner/admin-triggered analysis run: reads only this account's enum-only event metadata, records at
  // most one evaluated candidate, and never releases. No scheduler; a human triggers each run.
  // Non-synthetic accounts persist only with an IMPROVEMENT_ANALYSIS_DATASET_APPROVALS entry for that
  // exact account and dataset policy; every other non-synthetic account gets posture_hold with no
  // metrics, decided before the store is called (no lock, no snapshot read).
  app.post("/v1/improvement/admin/analysis-runs", { onRequest, preHandler }, async (request, reply) => {
    const parsed = improvementAnalysisRunInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_improvement_analysis_run" });
    const scope = await exactScope(request, reply, accountStore);
    if (!scope || !adminAllowed(scope, reply)) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    // The clock is read inside the run, after the account analysis-run lock is held, never here:
    // a request queued behind another run must not plan or report with its arrival time.
    const result = await runImprovementAnalysis(
      store,
      scope,
      () => new Date(),
      config.improvementAnalysisDatasetApprovals
    );
    if (result.status === "blocked") return reply.code(409).send({ error: "improvement_transition_blocked" });
    if (result.status === "refused") return reply.code(409).send({ error: "improvement_analysis_input_refused" });
    return reply.code(result.status === "candidate_created" ? 201 : 200).send(result);
  });

  app.post("/v1/improvement/admin/releases", { onRequest, preHandler }, async (request, reply) => {
    const parsed = improvementReleaseInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_improvement_release" });
    const scope = await exactScope(request, reply, accountStore);
    if (!scope || !adminAllowed(scope, reply)) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return writeReply(reply, await store.createRelease(scope, parsed.data));
  });

  app.post("/v1/improvement/admin/rollbacks", { onRequest, preHandler }, async (request, reply) => {
    const parsed = improvementRollbackInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_improvement_rollback" });
    const scope = await exactScope(request, reply, accountStore);
    if (!scope || !adminAllowed(scope, reply)) return;
    if (!store) return reply.code(503).send({ error: "improvement_store_unavailable" });
    return writeReply(reply, await store.createRollback(scope, parsed.data));
  });
}
