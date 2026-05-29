import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { CDLCaseSyncService, SyncApiError } from "../services/cdlCaseSyncService";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function byteLength(value: unknown): number {
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? Buffer.byteLength(serialized, "utf8") : 0;
}

function handleSyncError(error: unknown, reply: FastifyReply) {
  if (error instanceof z.ZodError) {
    return reply.code(400).send({ error: "validation_failed" });
  }
  if (error instanceof SyncApiError) {
    return reply.code(error.statusCode).send({ error: error.code });
  }
  throw error;
}

export function registerSyncRoutes(
  app: FastifyInstance,
  config: AppConfig,
  syncService: CDLCaseSyncService
): void {
  const requireViewer = requireRole(config, "viewer");
  const requireOperator = requireRole(config, "operator");

  async function authorize(request: FastifyRequest, reply: FastifyReply, minimumRole: "viewer" | "operator"): Promise<boolean> {
    await (minimumRole === "viewer" ? requireViewer : requireOperator)(request, reply);
    return !reply.sent;
  }

  app.post("/v1/sync/cdl-cases/pull", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "viewer"))) {
      return;
    }
    if (byteLength(request.body) > config.iphoneBidirectionalSyncMaxBytes) {
      return reply.code(413).send({ error: "payload_too_large" });
    }
    try {
      return reply.send(await syncService.pull(request.body, request.actor!));
    } catch (error) {
      return handleSyncError(error, reply);
    }
  });

  app.post("/v1/sync/cdl-cases/push", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "operator"))) {
      return;
    }
    if (byteLength(request.body) > config.iphoneBidirectionalSyncMaxBytes) {
      return reply.code(413).send({ error: "payload_too_large" });
    }
    try {
      return reply.send(await syncService.push(request.body, request.actor!));
    } catch (error) {
      return handleSyncError(error, reply);
    }
  });
}
