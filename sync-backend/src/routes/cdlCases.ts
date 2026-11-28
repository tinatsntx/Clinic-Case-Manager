import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { CDLCaseService, ForbiddenError, NotFoundError, SyncConflictError } from "../services/cdlCaseService";
import { caseAuditQuerySchema, conflictAuditQuerySchema } from "../validation/auditPaging";
import {
  batchSyncSchema, caseListQuerySchema, CasePagingCursorExpiredError, cdlCaseEnvelopeSchema, sinceQuerySchema
} from "../validation/cdlCase";
import { InvalidPagingCursorError } from "../validation/listPaging";

const idParamsSchema = z.object({ id: z.string().guid() }).strict();

const unarchiveBodySchema = z
  .object({ baseSyncVersion: z.number().int().min(0) })
  .strict();

const caseAuditParamsSchema = idParamsSchema.extend({
  id: z.string().guid().refine((id) => id !== "00000000-0000-0000-0000-000000000000")
});

function handleRouteError(error: unknown, reply: FastifyReply, cursorKind = "case") {
  if (error instanceof z.ZodError) {
    return reply.code(400).send({ error: "validation_failed", issues: error.issues.map((issue) => issue.message) });
  }
  if (error instanceof InvalidPagingCursorError) {
    return reply.code(400).send({ error: "validation_failed", issues: ["Invalid " + cursorKind + " cursor"] });
  }
  if (error instanceof CasePagingCursorExpiredError) {
    return reply.code(400).send({ error: "paging_cursor_expired" });
  }
  if (error instanceof ForbiddenError) {
    return reply.code(403).send({ error: "insufficient_role" });
  }
  if (error instanceof NotFoundError) {
    return reply.code(404).send({ error: "not_found" });
  }
  if (error instanceof SyncConflictError) {
    return reply.code(409).send(error.response);
  }
  throw error;
}

export function registerCDLCaseRoutes(
  app: FastifyInstance,
  config: AppConfig,
  service: CDLCaseService
): void {
  app.get("/v1/cdl-cases", { preHandler: requireRole(config, "viewer") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const query = (request.query ?? {}) as Record<string, unknown>;
      if (!Object.hasOwn(query, "limit") && !Object.hasOwn(query, "cursor")) {
        return reply.send({ data: await service.listCases() });
      }
      return reply.send(await service.listActivePage(request.actor!, caseListQuerySchema.parse(query)));
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.get("/v1/archived-cdl-cases", { preHandler: requireRole(config, "admin") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      return reply.send(await service.listArchivedPage(request.actor!, caseListQuerySchema.parse(request.query ?? {})));
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.get("/v1/archived-cdl-cases/:id", { preHandler: requireRole(config, "admin") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const { id } = idParamsSchema.parse(request.params);
      return reply.send(await service.getArchivedCase(id, request.actor!));
    } catch (error) {
      if (error instanceof NotFoundError) {
        return reply.code(404).send({ error: "archived_case_not_found" });
      }
      return handleRouteError(error, reply);
    }
  });

  app.get("/v1/cdl-cases/:id", { preHandler: requireRole(config, "viewer") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const { id } = idParamsSchema.parse(request.params);
      return reply.send(await service.getCase(id));
    } catch (error) {
      if (error instanceof NotFoundError) {
        // `reason` lets clients tell a missing or archived case from an unrouted path,
        // which the global not-found handler also answers with { error: "not_found" }.
        return reply.code(404).send({ error: "not_found", reason: "case_not_found" });
      }
      return handleRouteError(error, reply);
    }
  });

  app.post("/v1/cdl-cases", { preHandler: requireRole(config, "operator") }, async (request, reply) => {
    try {
      const payload = cdlCaseEnvelopeSchema.parse(request.body);
      const saved = await service.createCase(payload, request.actor!);
      return reply.code(201).send(saved);
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.put("/v1/cdl-cases/:id", { preHandler: requireRole(config, "operator") }, async (request, reply) => {
    try {
      const { id } = idParamsSchema.parse(request.params);
      const payload = cdlCaseEnvelopeSchema.parse(request.body);
      return reply.send(await service.updateCase(id, payload, request.actor!));
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.delete("/v1/cdl-cases/:id", { preHandler: requireRole(config, "admin") }, async (request, reply) => {
    try {
      const { id } = idParamsSchema.parse(request.params);
      return reply.send(await service.softDeleteCase(id, request.actor!));
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.post(
    "/v1/cdl-cases/:id/unarchive",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      try {
        const { id } = idParamsSchema.parse(request.params);
        const { baseSyncVersion } = unarchiveBodySchema.parse(request.body ?? {});
        return reply.send(await service.unarchiveCase(id, baseSyncVersion, request.actor!));
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  app.get("/v1/sync/cdl-cases", { preHandler: requireRole(config, "viewer") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const query = sinceQuerySchema.parse(request.query);
      const data = await service.casesSince(request.actor!, query.since);
      return reply.send({ data, serverTime: new Date().toISOString() });
    } catch (error) {
      return handleRouteError(error, reply);
    }
  });

  app.post(
    "/v1/sync/cdl-cases/batch",
    { preHandler: requireRole(config, "operator") },
    async (request, reply) => {
      try {
        const payload = batchSyncSchema.parse(request.body);
        return reply.send(await service.batchSync(payload.cases, request.actor!));
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  app.get("/v1/audit/cdl-cases/:id", { preHandler: requireRole(config, "viewer") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const { id } = caseAuditParamsSchema.parse(request.params);
      const query = caseAuditQuerySchema.parse(request.query ?? {});
      return reply.send(await service.auditHistory(id, request.actor!, query));
    } catch (error) {
      return handleRouteError(error, reply, "audit");
    }
  });

  app.get("/v1/audit/cdl-cases", { preHandler: requireRole(config, "viewer") }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      const query = conflictAuditQuerySchema.parse(request.query ?? {});
      return reply.send(await service.auditHistory(undefined, request.actor!, query));
    } catch (error) {
      return handleRouteError(error, reply, "audit");
    }
  });
}
