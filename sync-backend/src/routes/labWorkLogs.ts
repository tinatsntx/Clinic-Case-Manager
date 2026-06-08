import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export function registerLabWorkLogRoutes(app: FastifyInstance, _config: AppConfig): void {
  for (const url of [
    "/v1/sync/lab-work-logs/pull",
    "/v1/sync/lab-work-logs/push",
    "/v1/imports/lab-work-logs/dry-run",
    "/v1/imports/lab-work-logs/commit",
    "/v1/imports/lab-work-logs/sessions"
  ]) {
    app.post(url, { onRequest: disabled }, async (_request, reply) => disabled(_request, reply));
  }
}
