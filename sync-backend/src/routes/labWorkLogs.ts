import type { FastifyInstance, FastifyReply } from "fastify";
import type { AppConfig } from "../config";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export function registerLabWorkLogRoutes(app: FastifyInstance, _config: AppConfig): void {
  app.post("/v1/sync/lab-work-logs/pull", async (_request, reply) => disabled(reply));
  app.post("/v1/sync/lab-work-logs/push", async (_request, reply) => disabled(reply));
  app.post("/v1/imports/lab-work-logs/dry-run", async (_request, reply) => disabled(reply));
  app.post("/v1/imports/lab-work-logs/commit", async (_request, reply) => disabled(reply));
  app.post("/v1/imports/lab-work-logs/sessions", async (_request, reply) => disabled(reply));
}
