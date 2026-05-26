import type { FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config";
import { roleRank, roles, type Actor, type Role } from "../types";

declare module "fastify" {
  interface FastifyRequest {
    actor?: Actor;
  }
}

function normalizeRole(value: unknown): Role | null {
  if (typeof value !== "string") {
    return null;
  }
  return roles.includes(value as Role) ? (value as Role) : null;
}

function bearerTokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || Array.isArray(header)) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] ?? null;
}

export function authenticate(request: FastifyRequest, config: AppConfig): Actor | null {
  if (config.devAuthEnabled) {
    const role = normalizeRole(request.headers["x-dev-role"]) ?? "viewer";
    const id = String(request.headers["x-dev-user"] ?? "local-dev-user").slice(0, 120);
    return { id, role };
  }

  const token = bearerTokenFrom(request);
  if (!config.syncApiToken || token !== config.syncApiToken) {
    return null;
  }

  const role = normalizeRole(request.headers["x-user-role"]);
  const id = String(request.headers["x-user-id"] ?? "").slice(0, 120);
  if (!role || !id) {
    return null;
  }
  return { id, role };
}

export function requireRole(config: AppConfig, minimumRole: Role) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = authenticate(request, config);
    if (!actor) {
      return reply.code(401).send({ error: "authentication_required" });
    }
    if (roleRank[actor.role] < roleRank[minimumRole]) {
      return reply.code(403).send({ error: "insufficient_role" });
    }
    request.actor = actor;
  };
}
