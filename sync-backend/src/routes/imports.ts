import type { FastifyInstance, FastifyReply } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { IPhoneBackupImportError, IPhoneBackupImportService } from "../services/iphoneBackupImportService";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function handleImportError(error: unknown, reply: FastifyReply) {
  if (error instanceof IPhoneBackupImportError) {
    const status = error.code === "file_too_large" ? 413 : 400;
    return reply.code(status).send({ error: error.code });
  }
  throw error;
}

export function registerImportRoutes(
  app: FastifyInstance,
  config: AppConfig,
  importService: IPhoneBackupImportService
): void {
  app.post(
    "/v1/imports/iphone-backup/dry-run",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      if (!config.iphoneBackupImportEnabled) {
        return disabled(reply);
      }
      try {
        return reply.send(await importService.dryRun(request.body));
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  app.post(
    "/v1/imports/iphone-backup/commit",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      if (!config.iphoneBackupImportEnabled) {
        return disabled(reply);
      }
      try {
        return reply.send(await importService.commit(request.body, request.actor!));
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );
}
