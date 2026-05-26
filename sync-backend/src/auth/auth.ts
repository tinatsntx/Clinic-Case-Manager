import type { FastifyReply, FastifyRequest } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";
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

function highestRecognizedRole(value: unknown): Role | null {
  if (Array.isArray(value)) {
    return value.reduce<Role | null>((highest, item) => {
      const role = normalizeRole(item);
      if (!role) {
        return highest;
      }
      return !highest || roleRank[role] > roleRank[highest] ? role : highest;
    }, null);
  }
  return normalizeRole(value);
}

function bearerTokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || Array.isArray(header)) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] ?? null;
}

const jwksCache = new Map<string, unknown>();

function stringClaim(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function mfaMatches(value: unknown, requiredValue?: string): boolean {
  if (requiredValue === undefined) {
    return Boolean(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => String(item) === requiredValue);
  }
  return String(value) === requiredValue;
}

async function authenticateOidc(token: string, config: AppConfig): Promise<Actor | null> {
  if (!config.oidcIssuer || !config.oidcAudience || !config.oidcJwksUrl) {
    return null;
  }

  try {
    const jwksUrl = new URL(config.oidcJwksUrl);
    let jwks = jwksCache.get(jwksUrl.href) as ReturnType<typeof createRemoteJWKSet> | undefined;
    if (!jwks) {
      jwks = createRemoteJWKSet(jwksUrl);
      jwksCache.set(jwksUrl.href, jwks);
    }
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.oidcIssuer,
      audience: config.oidcAudience
    });
    const claims = payload as Record<string, unknown>;
    if (config.oidcMfaClaim && !mfaMatches(claims[config.oidcMfaClaim], config.oidcRequiredMfaValue)) {
      return null;
    }
    const id = stringClaim(claims[config.oidcUserIdClaim]);
    const role = highestRecognizedRole(claims[config.oidcRoleClaim]);
    if (!id || !role) {
      return null;
    }
    const email = stringClaim(claims[config.oidcEmailClaim]) ?? undefined;
    return {
      id: id.slice(0, 120),
      role,
      email,
      authMode: "oidc"
    };
  } catch {
    return null;
  }
}

export async function authenticate(request: FastifyRequest, config: AppConfig): Promise<Actor | null> {
  if (config.devAuthEnabled) {
    const role = normalizeRole(request.headers["x-dev-role"]) ?? "viewer";
    const id = String(request.headers["x-dev-user"] ?? "local-dev-user").slice(0, 120);
    return { id, role, authMode: "dev" };
  }

  const token = bearerTokenFrom(request);
  if (!token) {
    return null;
  }

  if (config.authMode === "oidc") {
    return authenticateOidc(token, config);
  }

  if (!config.syncApiToken || token !== config.syncApiToken) {
    return null;
  }

  return {
    id: config.syncApiActorId.slice(0, 120),
    role: config.syncApiRole,
    authMode: "token"
  };
}

export function requireRole(config: AppConfig, minimumRole: Role) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await authenticate(request, config);
    if (!actor) {
      return reply.code(401).send({ error: "authentication_required" });
    }
    if (roleRank[actor.role] < roleRank[minimumRole]) {
      return reply.code(403).send({ error: "insufficient_role" });
    }
    request.actor = actor;
  };
}
