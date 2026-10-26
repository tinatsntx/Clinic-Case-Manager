import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { evaluateCasePacketReadiness } from "../platform/casePacketReadiness";
import { CDLCaseService, NotFoundError } from "../services/cdlCaseService";

const paramsSchema = z.object({ caseId: z.string().guid() }).strict();

function handleRouteError(error: unknown, reply: FastifyReply) {
  if (error instanceof z.ZodError) {
    return reply.code(400).send({
      error: "validation_failed",
      issues: error.issues.map((issue) => issue.message)
    });
  }
  if (error instanceof NotFoundError) {
    return reply.code(404).send({ error: "not_found" });
  }
  throw error;
}

export function registerCaseProofPacketReadinessRoute(
  app: FastifyInstance,
  config: AppConfig,
  service: CDLCaseService
): void {
  app.get(
    "/v1/caseproof/cases/:caseId/readiness",
    { preHandler: requireRole(config, "viewer") },
    async (request, reply) => {
      try {
        const { caseId } = paramsSchema.parse(request.params);
        const envelope = await service.getCase(caseId);
        reply.header("Cache-Control", "no-store, private");
        return reply.send(evaluateCasePacketReadiness(envelope.record));
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );
}
