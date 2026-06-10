import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { LabWorkLogImportPlanner, LabWorkLogImportPlannerError } from "../services/labWorkLogImportPlanner";
import { LabWorkLogImportError, LabWorkLogImportService } from "../services/labWorkLogImportService";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function handleLabWorkLogImportError(error: unknown, reply: FastifyReply) {
  if (error instanceof LabWorkLogImportPlannerError) {
    return reply.code(400).send({ error: error.code });
  }
  if (error instanceof LabWorkLogImportError) {
    return reply.code(400).send({ error: error.code });
  }
  throw error;
}

export function registerLabWorkLogRoutes(
  app: FastifyInstance,
  config: AppConfig,
  importPlanner: LabWorkLogImportPlanner,
  importService: LabWorkLogImportService
): void {
  for (const url of [
    "/v1/sync/lab-work-logs/pull",
    "/v1/sync/lab-work-logs/push",
    "/v1/imports/lab-work-logs/sessions"
  ]) {
    app.post(url, { onRequest: disabled }, async (_request, reply) => disabled(_request, reply));
  }

  app.post(
    "/v1/imports/lab-work-logs/dry-run",
    {
      bodyLimit: config.labWorkLogImportMaxBytes,
      onRequest: async (request, reply) => {
        if (!config.labWorkLogImportEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      try {
        return reply.send(await importPlanner.dryRun(request.body));
      } catch (error) {
        return handleLabWorkLogImportError(error, reply);
      }
    }
  );

  app.post(
    "/v1/imports/lab-work-logs/commit",
    {
      bodyLimit: config.labWorkLogImportMaxBytes,
      onRequest: async (request, reply) => {
        if (!config.labWorkLogImportEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      try {
        return reply.send(await importService.commit(request.body, request.actor!));
      } catch (error) {
        return handleLabWorkLogImportError(error, reply);
      }
    }
  );
}
