import type { FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import { parseIPhoneBuild, type AppConfig } from "../config";

export function checkIPhoneBuild(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  if (config.iphoneMinWriteBuild === undefined) return;
  const build = parseIPhoneBuild(request.headers["x-ccm-client-build"]);
  if (build === undefined || build < config.iphoneMinWriteBuild) {
    return reply.code(503).send({ error: "client_build_unsupported" });
  }
}

export function requireIPhoneWriter(config: AppConfig) {
  return requireRole(config, "operator", (actor, reply) => {
    if (!config.iphoneFrozenActorIds.has(actor.id)) return true;
    reply.code(503).send({ error: "account_writes_frozen" });
    return false;
  });
}
