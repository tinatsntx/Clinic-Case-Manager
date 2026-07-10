import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { CaseProofSyntheticTrialWorkspaceStore } from "../platform/caseProofSyntheticTrialWorkspaceStore.js";

const ROUTE = "/v1/caseproof/synthetic-trial-workspace";

type SyntheticTrialWorkspaceConfig = AppConfig & {
  caseProofSyntheticTrialWorkspaceEnabled: boolean;
};

export type MinimizedSyntheticTrialWorkspace = {
  workspaceId: string;
  accountKind: "demo";
  environment: "demo";
  synthetic: true;
  membershipRole: "owner";
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const QUOTED_UUID_PATTERN =
  /^"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"$/iu;

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function protectActorScopedResponse(reply: FastifyReply): void {
  reply.header("Cache-Control", "no-store, private");
  const vary = new Set(
    String(reply.getHeader("Vary") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
  vary.add("Authorization");
  vary.add("X-Dev-User");
  vary.add("X-Dev-Role");
  reply.header("Vary", Array.from(vary).join(", "));
}

function hasQuery(request: FastifyRequest): boolean {
  return Object.keys(request.query as Record<string, unknown>).length > 0;
}

function hasBody(request: FastifyRequest): boolean {
  return request.body !== undefined;
}

function invalidRequest(reply: FastifyReply) {
  return reply.code(400).send({ error: "invalid_request" });
}

function minimizeWorkspace(workspace: unknown): MinimizedSyntheticTrialWorkspace | null {
  if (typeof workspace !== "object" || workspace === null) {
    return null;
  }
  const candidate = workspace as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    candidate.accountKind !== "demo" ||
    candidate.environment !== "demo" ||
    candidate.synthetic !== true ||
    candidate.membershipRole !== "owner"
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole: "owner"
  };
}

function sendLookupResult(reply: FastifyReply, result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getForActor"]>>) {
  if (result.status === "not_found") {
    return reply.send({ workspace: null });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply.send({ workspace })
    : reply.code(409).send({ error: "conflict" });
}

function sendCreateResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["createForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply
        .code(result.status === "created" ? 201 : 200)
        .send({ workspace, created: result.status === "created" })
    : reply.code(409).send({ error: "conflict" });
}

function sendResetResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["resetForActor"]>>
) {
  if (result.status === "reset") {
    return reply.code(204).send();
  }
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  return reply.code(409).send({ error: "conflict" });
}

function expectedWorkspaceId(request: FastifyRequest): string | null | undefined {
  const header = request.headers["if-match"];
  if (header === undefined) {
    return null;
  }
  if (Array.isArray(header) || typeof header !== "string") {
    return undefined;
  }

  const match = QUOTED_UUID_PATTERN.exec(header.trim());
  return match?.[1] ?? undefined;
}

export function registerCaseProofSyntheticTrialWorkspaceRoutes(
  app: FastifyInstance,
  config: SyntheticTrialWorkspaceConfig,
  store?: CaseProofSyntheticTrialWorkspaceStore
): void {
  app.get(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendLookupResult(reply, await store.getForActor(request.actor!.id));
    }
  );

  app.post(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendCreateResult(reply, await store.createForActor(request.actor!.id));
    }
  );

  app.delete(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }

      const expectedId = expectedWorkspaceId(request);
      if (expectedId === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expectedId === undefined) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }

      return sendResetResult(reply, await store.resetForActor(request.actor!.id, expectedId));
    }
  );
}
