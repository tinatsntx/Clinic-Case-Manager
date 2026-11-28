import type { FastifyReply, FastifyRequest } from "fastify";
import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import type { AppConfig } from "../config";
import { defaultDevelopmentActorId, type StaffLinkStore, type StaffLoginScope } from "../db/staffLinks";
import { failureMetadata } from "../observability/failureCodes";
import { roleRank, roles, type Actor, type Role } from "../types";
import {
  caseProofSyntheticTesterEmailSha256,
  caseProofSyntheticTesterSubjectSha256,
  matchesSha256,
  normalizeCaseProofSyntheticTesterEmail
} from "./caseProofSyntheticTesterIdentity";

declare module "fastify" {
  interface FastifyInstance {
    staffLinkStore?: StaffLinkStore;
  }

  interface FastifyRequest {
    actor?: Actor;
    staffDoctorContactId?: string;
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

const authenticationRejectionReasons = [
  "invalid_actor_id",
  "missing_bearer_token",
  "oidc_invalid_audience",
  "oidc_invalid_claim",
  "oidc_invalid_issuer",
  "oidc_invalid_signature",
  "oidc_invalid_subject",
  "oidc_jwt_verification_failed",
  "oidc_mfa_required",
  "oidc_missing_config",
  "oidc_missing_email",
  "oidc_missing_role",
  "oidc_missing_subject",
  "oidc_token_expired",
  "oidc_unapproved_client",
  "oidc_unapproved_email",
  "oidc_unapproved_subject",
  "oidc_unknown_role",
  "token_auth_failed",
  "staff_link_inactive",
] as const;

export type AuthenticationRejectionReason = (typeof authenticationRejectionReasons)[number];

export function isAuthenticationRejectionReason(value: unknown): value is AuthenticationRejectionReason {
  return authenticationRejectionReasons.some((reason) => reason === value);
}

function roleFailureReason(value: unknown): AuthenticationRejectionReason {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
    return "oidc_missing_role";
  }
  return "oidc_unknown_role";
}

function bearerTokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || Array.isArray(header)) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] ?? null;
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const identityProviderUnavailable = "identity_provider_unavailable";

class IdentityProviderUnavailableError extends Error {}

const fetchJwks: typeof fetch = async (input, init) => {
  try {
    const response = await fetch(input, init);
    // Any non-200 from the key endpoint (5xx, 429, 408, other 4xx, redirects) says nothing
    // about the presented token, so it is an identity-provider availability failure.
    if (response.status !== 200) throw new IdentityProviderUnavailableError();

    // Read and check the body here so a transport failure while reading it, or a body that is
    // not a JWK set, is also a 503 rather than an invalid-token 401.
    const body = await response.arrayBuffer();
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
    if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { keys?: unknown }).keys)) {
      throw new IdentityProviderUnavailableError();
    }
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  } catch {
    throw new IdentityProviderUnavailableError();
  }
};

interface AuthResult {
  actor: Actor | null;
  reason?: AuthenticationRejectionReason | typeof identityProviderUnavailable;
}

function stringClaim(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function displayNameClaim(value: unknown): string | undefined {
  if (typeof value !== "string" || /\p{Cc}/u.test(value)) return undefined;
  const name = stringClaim(value);
  return name && name.length <= 120 ? name : undefined;
}

const MAX_ACTOR_ID_LENGTH = 160;

export function opaqueActorId(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > MAX_ACTOR_ID_LENGTH) return null;
  if (value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) return null;
  return value;
}

function mfaMatches(value: unknown, requiredValue: string): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => String(item) === requiredValue);
  }
  return String(value) === requiredValue;
}

function jwtFailureReason(error: unknown): AuthenticationRejectionReason {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : "";
  const claim =
    typeof error === "object" && error !== null && "claim" in error ? String((error as { claim?: unknown }).claim) : "";

  if (code === "ERR_JWT_EXPIRED") {
    return "oidc_token_expired";
  }
  if (code === "ERR_JWT_CLAIM_VALIDATION_FAILED") {
    if (claim === "aud") return "oidc_invalid_audience";
    if (claim === "iss") return "oidc_invalid_issuer";
    return "oidc_invalid_claim";
  }
  if (code === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" || code === "ERR_JWKS_NO_MATCHING_KEY") {
    return "oidc_invalid_signature";
  }
  return "oidc_jwt_verification_failed";
}

async function authenticateOidc(token: string, config: AppConfig): Promise<AuthResult> {
  if (!config.oidcIssuer || !config.oidcAudience || !config.oidcJwksUrl) {
    return { actor: null, reason: "oidc_missing_config" };
  }

  try {
    const jwksUrl = new URL(config.oidcJwksUrl);
    let jwks = jwksCache.get(jwksUrl.href);
    if (!jwks) {
      jwks = createRemoteJWKSet(jwksUrl, { [customFetch]: fetchJwks });
      jwksCache.set(jwksUrl.href, jwks);
    }
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.oidcIssuer,
      audience: config.oidcAudience
    });
    const claims = payload as Record<string, unknown>;
    if (config.caseProofSyntheticTesterHostEnabled) {
      const presentedClientClaims = [claims.azp, claims.client_id]
        .filter((value) => value !== undefined && value !== null);
      if (
        presentedClientClaims.length === 0 ||
        presentedClientClaims.some(
          (value) => typeof value !== "string" || value !== config.caseProofSyntheticTesterExpectedClientId
        )
      ) {
        return { actor: null, reason: "oidc_unapproved_client" };
      }
    }
    if (config.oidcMfaClaim && (!config.oidcRequiredMfaValue || !mfaMatches(claims[config.oidcMfaClaim], config.oidcRequiredMfaValue))) {
      return { actor: null, reason: "oidc_mfa_required" };
    }
    const rawId = claims[config.oidcUserIdClaim];
    const id = opaqueActorId(rawId);
    const roleClaim = claims[config.oidcRoleClaim];
    const role =
      config.caseProofSyntheticTesterHostEnabled ||
      config.caseProofSyntheticStagingProfile === "hosted_synthetic"
        ? normalizeRole(roleClaim)
        : highestRecognizedRole(roleClaim);
    if (config.caseProofSyntheticTesterHostEnabled && role !== "caseproof_tester") {
      return { actor: null, reason: roleFailureReason(roleClaim) };
    }
    if (!id || !role) {
      const missingId = rawId === undefined || rawId === null || rawId === "";
      return { actor: null, reason: !id ? (missingId ? "oidc_missing_subject" : "oidc_invalid_subject") : roleFailureReason(roleClaim) };
    }
    const email = stringClaim(claims[config.oidcEmailClaim]);
    if (config.caseProofSyntheticTesterHostEnabled && !email) {
      return { actor: null, reason: "oidc_missing_email" };
    }
    if (config.caseProofSyntheticTesterHostEnabled) {
      if (!matchesSha256(
        caseProofSyntheticTesterSubjectSha256(id),
        config.caseProofSyntheticTesterExpectedSubjectSha256
      )) return { actor: null, reason: "oidc_unapproved_subject" };
      if (!matchesSha256(
        caseProofSyntheticTesterEmailSha256(email),
        config.caseProofSyntheticTesterExpectedEmailSha256
      )) return { actor: null, reason: "oidc_unapproved_email" };
    }
    const actorEmail = config.caseProofSyntheticTesterHostEnabled
      ? normalizeCaseProofSyntheticTesterEmail(email)
      : email;
    return {
      actor: {
        id,
        role,
        email: actorEmail ?? undefined,
        // The CaseProof tester client accepts an exact identity key set, so the tester host never adds a name.
        displayName: config.caseProofSyntheticTesterHostEnabled
          ? undefined
          : displayNameClaim(claims[config.oidcDisplayNameClaim]),
        authMode: "oidc"
      }
    };
  } catch (error) {
    return {
      actor: null,
      reason: error instanceof IdentityProviderUnavailableError ? identityProviderUnavailable : jwtFailureReason(error)
    };
  }
}

async function authenticateDetailed(request: FastifyRequest, config: AppConfig): Promise<AuthResult> {
  if (config.devAuthEnabled) {
    const role = normalizeRole(request.headers["x-dev-role"]) ?? "viewer";
    const id = opaqueActorId(request.headers["x-dev-user"] ?? defaultDevelopmentActorId);
    if (!id) return { actor: null, reason: "invalid_actor_id" };
    return { actor: { id, role, authMode: "dev" } };
  }

  const token = bearerTokenFrom(request);
  if (!token) {
    return { actor: null, reason: "missing_bearer_token" };
  }

  if (config.authMode === "oidc") {
    return authenticateOidc(token, config);
  }

  if (!config.syncApiToken || token !== config.syncApiToken) {
    return { actor: null, reason: "token_auth_failed" };
  }

  const id = opaqueActorId(config.syncApiActorId);
  if (!id) return { actor: null, reason: "invalid_actor_id" };

  return {
    actor: {
      id,
      role: config.syncApiRole,
      authMode: "token"
    }
  };
}

export function staffLoginScope(actor: Actor, config: AppConfig): StaffLoginScope {
  return { authMode: actor.authMode, issuer: actor.authMode === "oidc" ? config.oidcIssuer! : "" };
}

export class StaffLinkAuthFailure extends Error {
  constructor(readonly reason: "staff_link_inactive" | "database_unavailable") {
    super(reason);
  }

  send(request: FastifyRequest, reply: FastifyReply) {
    if (this.reason === "database_unavailable") {
      request.log.warn(failureMetadata(this.reason));
      return reply.code(503).send({ error: this.reason });
    }
    request.log.warn({ ...failureMetadata("authentication_rejected"), reason: this.reason });
    return reply.code(403).send({ error: this.reason });
  }
}

async function authenticateWithStaffLink(request: FastifyRequest, config: AppConfig): Promise<AuthResult> {
  const result = await authenticateDetailed(request, config);
  const store = request.server.staffLinkStore;
  if (!result.actor || !store) return result;

  let link;
  try {
    link = await store.findStaffLink(staffLoginScope(result.actor, config), result.actor.id);
  } catch {
    throw new StaffLinkAuthFailure("database_unavailable");
  }
  if (link?.active === false) throw new StaffLinkAuthFailure("staff_link_inactive");
  request.staffDoctorContactId = link?.doctorContactId ?? undefined;
  return result;
}

export async function authenticate(request: FastifyRequest, config: AppConfig): Promise<Actor | null> {
  return (await authenticateWithStaffLink(request, config)).actor;
}

function rejectAuthentication(request: FastifyRequest, reply: FastifyReply, config: AppConfig, reason?: AuthResult["reason"]) {
  if (reason === identityProviderUnavailable) {
    request.log.warn(failureMetadata(identityProviderUnavailable));
    return reply.code(503).send({ error: identityProviderUnavailable });
  }
  const responseBody: { error: string; reason?: string } = { error: "authentication_required" };
  if (config.authMode === "oidc" && config.oidcAuthDiagnosticsEnabled && reason) {
    responseBody.reason = reason;
    request.log.warn({ ...failureMetadata("authentication_rejected"), reason });
  }
  return reply.code(401).send(responseBody);
}

function requireStaffRole(config: AppConfig, allows: (role: Role) => boolean) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    let result: AuthResult;
    try {
      result = await authenticateWithStaffLink(request, config);
    } catch (error) {
      if (error instanceof StaffLinkAuthFailure) return error.send(request, reply);
      throw error;
    }
    const { actor, reason } = result;
    if (!actor) return rejectAuthentication(request, reply, config, reason);
    if (!allows(actor.role)) return reply.code(403).send({ error: "insufficient_role" });
    request.actor = actor;
  };
}

export function requireRole(config: AppConfig, minimumRole: Role) {
  return requireStaffRole(config, (role) => roleRank[role] >= roleRank[minimumRole]);
}

export function requireAnyRole(config: AppConfig, allowedRoles: readonly Role[]) {
  const allowed = new Set<Role>(allowedRoles);
  return requireStaffRole(config, (role) => allowed.has(role));
}
