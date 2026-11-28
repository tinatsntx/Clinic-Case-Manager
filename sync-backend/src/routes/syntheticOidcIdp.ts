import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { exportJWK, generateKeyPair, jwtVerify, SignJWT, type CryptoKey, type JWK } from "jose";
import type { AppConfig } from "../config";
import type { Role } from "../types";

const syntheticIdentityRoles = ["viewer", "operator", "admin"] as const satisfies readonly Role[];

interface AuthCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  nonce?: string;
  sessionId: string;
  role: Role;
  subject: string;
  email: string;
  expiresAt: number;
}

interface SyntheticSession {
  id: string;
  role: Role;
  identityRole: Role;
  expiresAt: number;
  logoutNonce: string;
}

interface SyntheticOidcKeys {
  kid: string;
  publicJwk: JWK;
  publicKey: CryptoKey;
  privateKey: CryptoKey;
}

const codeTtlMs = 2 * 60 * 1000;
export const SYNTHETIC_OIDC_TOKEN_TTL_SECONDS = 15 * 60;
export const LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS = 60 * 60;
const sessionCookieName = "ccm_synthetic_oidc_session";
const logoutPath = "/synthetic-oidc/end-session";
const logoutHintGraceSeconds = 60 * 60;
let keysPromise: Promise<SyntheticOidcKeys> | null = null;

function issuer(config: AppConfig): string {
  return (config.oidcIssuer ?? "").replace(/\/$/, "");
}

function endpoint(config: AppConfig, path: string): string {
  return `${issuer(config)}${path}`;
}

function textParam(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function optionalSyntheticIdentityRole(
  params: Record<string, unknown>
): { ok: true; role?: Role } | { ok: false } {
  if (!Object.hasOwn(params, "identity_role")) {
    return { ok: true };
  }
  const role = textParam(params.identity_role);
  return role && syntheticIdentityRoles.includes(role as (typeof syntheticIdentityRoles)[number])
    ? { ok: true, role: role as Role }
    : { ok: false };
}

function htmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sessionCookie(config: AppConfig, value: string, maxAgeSeconds: number): string {
  const secure = issuer(config).startsWith("https://") ? "; Secure" : "";
  return `${sessionCookieName}=${value}; Path=/synthetic-oidc; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

function logoutRedirect(config: AppConfig, value: unknown): URL | undefined {
  if (typeof value !== "string" || value.length > 2048 || !config.syntheticOidcRedirectUri) return;
  try {
    const requested = new URL(value);
    const registered = new URL(config.syntheticOidcRedirectUri);
    if ((requested.protocol === "http:" || requested.protocol === "https:") &&
        !requested.username && !requested.password && requested.origin === registered.origin) {
      return requested;
    }
  } catch {
    return undefined;
  }
}

async function logoutHintSessionId(config: AppConfig, hint: string): Promise<string | undefined> {
  const { publicKey } = await syntheticKeys();
  try {
    const { payload } = await jwtVerify(hint, publicKey, {
      algorithms: ["RS256"],
      issuer: issuer(config),
      audience: config.syntheticOidcClientId,
      typ: "JWT",
      requiredClaims: ["sub", "iat", "exp", "sid"],
      clockTolerance: logoutHintGraceSeconds
    });
    return typeof payload.sid === "string" ? payload.sid : undefined;
  } catch {
    return undefined;
  }
}

function logoutConfirmation(session: SyntheticSession, redirect?: URL, state?: string): string {
  const fields = [
    ["logout_confirmation", session.logoutNonce],
    ["post_logout_redirect_uri", redirect?.toString()],
    ["state", state]
  ].map(([name, value]) => value === undefined
    ? ""
    : `<input type="hidden" name="${name}" value="${htmlEscape(value)}">`).join("");
  return `<!doctype html><title>Synthetic OIDC sign-out</title><h1>Sign out of Synthetic OIDC?</h1>
<form method="post" action="${logoutPath}">${fields}<button type="submit">Sign out</button></form>`;
}

function syntheticIdentity(role: Role): { subject: string; email: string } {
  return {
    subject: `synthetic-${role}-staff`,
    email: `${role}.synthetic@example.invalid`
  };
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function syntheticKeys(): Promise<SyntheticOidcKeys> {
  if (keysPromise) {
    return keysPromise;
  }
  keysPromise = generateKeyPair("RS256").then(async ({ privateKey, publicKey }) => {
    const kid = "ccm-synthetic-oidc-staging";
    const publicJwk = (await exportJWK(publicKey)) as JWK;
    return {
      kid,
      publicKey,
      publicJwk: {
        ...publicJwk,
        kid,
        alg: "RS256",
        use: "sig"
      },
      privateKey
    };
  });
  return keysPromise;
}

function cleanExpired<T extends { expiresAt: number }>(entries: Map<string, T>): void {
  const now = Date.now();
  for (const [key, item] of entries) {
    if (item.expiresAt <= now) {
      entries.delete(key);
    }
  }
}

function configuredMfaClaims(config: AppConfig): Record<string, string | string[]> {
  if (!config.oidcMfaClaim || !config.oidcRequiredMfaValue) {
    return {};
  }
  return {
    [config.oidcMfaClaim]:
      config.oidcMfaClaim === "amr" ? ["pwd", config.oidcRequiredMfaValue] : config.oidcRequiredMfaValue
  };
}

function reject(reply: FastifyReply, error: string, statusCode = 400) {
  return reply.code(statusCode).send({ error });
}

function validateAuthorizeQuery(config: AppConfig, query: unknown): { ok: true; params: Record<string, string> } | { ok: false; error: string } {
  const params = query as Record<string, unknown>;
  const clientId = textParam(params.client_id);
  const redirectUri = textParam(params.redirect_uri);
  const responseType = textParam(params.response_type);
  const codeChallenge = textParam(params.code_challenge);
  const codeChallengeMethod = textParam(params.code_challenge_method);
  const scope = textParam(params.scope) ?? "";
  const state = textParam(params.state);
  const nonce = textParam(params.nonce);
  const identityRole = optionalSyntheticIdentityRole(params);

  if (!clientId || !redirectUri || !responseType) {
    return { ok: false, error: "invalid_request" };
  }
  if (responseType !== "code") {
    return { ok: false, error: "unsupported_response_type" };
  }
  if (clientId !== config.syntheticOidcClientId) {
    return { ok: false, error: "invalid_client" };
  }
  if (redirectUri !== config.syntheticOidcRedirectUri) {
    return { ok: false, error: "invalid_redirect_uri" };
  }
  if (!scope.split(/\s+/).includes("openid")) {
    return { ok: false, error: "invalid_scope" };
  }
  if (!codeChallenge || codeChallengeMethod !== "S256") {
    return { ok: false, error: "invalid_pkce" };
  }
  if (!identityRole.ok) {
    return { ok: false, error: "invalid_identity_role" };
  }

  return {
    ok: true,
    params: {
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: responseType,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      scope,
      ...(state ? { state } : {}),
      ...(nonce ? { nonce } : {}),
      ...(identityRole.role ? { identity_role: identityRole.role } : {})
    }
  };
}

function authorizePage(config: AppConfig, params: Record<string, string>): string {
  const base = endpoint(config, "/authorize/complete");
  const roleLinks = syntheticIdentityRoles
    .map((role) => {
      const url = new URL(base);
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
      url.searchParams.set("role", role);
      return `<a class="role-link" href="${htmlEscape(url.toString())}">Sign in as ${role}</a>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>CCM Synthetic OIDC</title>
    <style>
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f6f8fb; color: #1f2937; }
      main { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
      section { max-width: 520px; display: grid; gap: 16px; padding: 24px; background: #fff; border: 1px solid #d8dee8; border-radius: 8px; }
      h1 { margin: 0; font-size: 1.4rem; }
      p { margin: 0; color: #516070; line-height: 1.5; }
      .role-grid { display: grid; gap: 10px; }
      .role-link { display: block; padding: 12px 14px; border-radius: 6px; border: 1px solid #005ea2; color: #005ea2; text-decoration: none; font-weight: 700; }
      .warning { color: #9a3412; }
    </style>
  </head>
  <body>
    <main>
      <section>
        <h1>Clinic Case Manager Synthetic OIDC</h1>
        <p class="warning">Synthetic staging only. Do not enter real clinic data or use staff production accounts.</p>
        <div class="role-grid">${roleLinks}</div>
      </section>
    </main>
  </body>
</html>`;
}

export function syntheticOidcTokenTtlSeconds(
  config: AppConfig,
  nowMs = Date.now()
): number {
  if (config.syntheticOidcTokenTtlSeconds !== undefined) return config.syntheticOidcTokenTtlSeconds;
  return config.caseProofSyntheticStagingEnabled &&
    (config.caseProofSyntheticStagingProfile === "exact_local" ||
      (config.caseProofSyntheticStagingProfile === "hosted_synthetic" &&
        config.caseProofHostedHumanTrialEnabled &&
        config.caseProofHostedHumanTrialWindowExpiresAt !== undefined &&
        config.caseProofHostedHumanTrialWindowExpiresAt > nowMs))
    ? LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS
    : SYNTHETIC_OIDC_TOKEN_TTL_SECONDS;
}

function hostedHumanTrialWindowClaim(config: AppConfig, nowMs: number): Record<string, string> {
  const expiresAt = config.caseProofHostedHumanTrialWindowExpiresAt;
  return config.caseProofSyntheticStagingProfile === "hosted_synthetic" &&
    config.caseProofHostedHumanTrialEnabled &&
    expiresAt !== undefined &&
    expiresAt > nowMs
    ? { caseproof_hosted_human_trial_window_expires_at: new Date(expiresAt).toISOString() }
    : {};
}

async function issueTokens(config: AppConfig, item: AuthCode): Promise<{ accessToken: string; idToken: string; expiresIn: number }> {
  const keys = await syntheticKeys();
  const now = Math.floor(Date.now() / 1000);
  const nowMs = now * 1000;
  const tokenTtlSeconds = syntheticOidcTokenTtlSeconds(config, nowMs);
  const mfaClaims = configuredMfaClaims(config);
  const hostedTrialClaims = hostedHumanTrialWindowClaim(config, nowMs);
  const accessToken = await new SignJWT({
    sub: item.subject,
    email: item.email,
    ccm_role: item.role,
    scope: "openid profile email",
    ...hostedTrialClaims,
    ...mfaClaims
  })
    .setProtectedHeader({ alg: "RS256", kid: keys.kid })
    .setIssuer(issuer(config))
    .setAudience(config.oidcAudience!)
    .setIssuedAt(now)
    .setExpirationTime(now + tokenTtlSeconds)
    .sign(keys.privateKey);

  const idToken = await new SignJWT({
    sub: item.subject,
    email: item.email,
    ccm_role: item.role,
    ...(item.nonce ? { nonce: item.nonce } : {}),
    ...hostedTrialClaims,
    ...mfaClaims,
    sid: item.sessionId
  })
    .setProtectedHeader({ alg: "RS256", kid: keys.kid, typ: "JWT" })
    .setIssuer(issuer(config))
    .setAudience(item.clientId)
    .setIssuedAt(now)
    .setExpirationTime(now + tokenTtlSeconds)
    .sign(keys.privateKey);

  return { accessToken, idToken, expiresIn: tokenTtlSeconds };
}

export function registerSyntheticOidcIdpRoutes(app: FastifyInstance, config: AppConfig): void {
  if (!config.syntheticOidcIdpEnabled) {
    return;
  }

  const syntheticCodes = new Map<string, AuthCode>();
  const sessions = new Map<string, SyntheticSession>();

  function browserSession(request: FastifyRequest): SyntheticSession | undefined {
    const prefix = `${sessionCookieName}=`;
    const cookie = request.headers.cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(prefix));
    const session = cookie && sessions.get(cookie.slice(prefix.length));
    return session && session.expiresAt > Date.now() ? session : undefined;
  }

  function redirectWithCode(reply: FastifyReply, params: Record<string, string>, session: SyntheticSession) {
    cleanExpired(syntheticCodes);
    const code = randomUUID();
    syntheticCodes.set(code, {
      clientId: params.client_id,
      redirectUri: params.redirect_uri,
      codeChallenge: params.code_challenge,
      nonce: params.nonce,
      sessionId: session.id,
      role: session.role,
      ...syntheticIdentity(session.identityRole),
      expiresAt: Date.now() + codeTtlMs
    });
    const redirect = new URL(params.redirect_uri);
    redirect.searchParams.set("code", code);
    if (params.state) redirect.searchParams.set("state", params.state);
    return reply.redirect(redirect.toString(), 302);
  }

  app.get("/synthetic-oidc/.well-known/openid-configuration", async (_request, reply) =>
    reply.send({
      issuer: issuer(config),
      authorization_endpoint: endpoint(config, "/authorize"),
      token_endpoint: endpoint(config, "/token"),
      end_session_endpoint: endpoint(config, "/end-session"),
      jwks_uri: endpoint(config, "/jwks"),
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ["openid", "profile", "email"],
      claims_supported: [...new Set(["sub", "email", "ccm_role", config.oidcMfaClaim].filter(Boolean))]
    })
  );

  app.get("/synthetic-oidc/jwks", async (_request, reply) => {
    const keys = await syntheticKeys();
    return reply.send({ keys: [keys.publicJwk] });
  });

  app.get("/synthetic-oidc/authorize", async (request, reply) => {
    const validated = validateAuthorizeQuery(config, request.query);
    if (!validated.ok) {
      return reject(reply, validated.error);
    }
    reply.header("Cache-Control", "no-store");
    // Interactive requests keep the role chooser used by the synthetic desk flows.
    if (request.method === "GET" && (request.query as Record<string, unknown>).prompt === "none") {
      const session = browserSession(request);
      if (session && (!validated.params.identity_role || validated.params.identity_role === session.identityRole)) {
        if (!config.writesPaused) return redirectWithCode(reply, validated.params, session);
      }
      // Silent renewal runs in a hidden frame, so failures go back to the app as OAuth errors.
      const redirect = new URL(validated.params.redirect_uri);
      redirect.searchParams.set("error", session && config.writesPaused ? "temporarily_unavailable" : "login_required");
      if (validated.params.state) redirect.searchParams.set("state", validated.params.state);
      return reply.redirect(redirect.toString(), 302);
    }
    return reply.type("text/html").send(authorizePage(config, validated.params));
  });

  app.get("/synthetic-oidc/authorize/complete", async (request, reply) => {
    const validated = validateAuthorizeQuery(config, request.query);
    if (!validated.ok) {
      return reject(reply, validated.error);
    }
    const role = textParam((request.query as Record<string, unknown>).role);
    if (!syntheticIdentityRoles.includes(role as (typeof syntheticIdentityRoles)[number])) {
      return reject(reply, "invalid_role");
    }
    cleanExpired(sessions);
    const previous = browserSession(request);
    if (previous) sessions.delete(previous.id);
    const sessionTtl = syntheticOidcTokenTtlSeconds(config);
    const session: SyntheticSession = {
      id: randomUUID(),
      role: role as Role,
      identityRole: (validated.params.identity_role as Role | undefined) ?? (role as Role),
      expiresAt: Date.now() + sessionTtl * 1000,
      logoutNonce: randomUUID()
    };
    sessions.set(session.id, session);
    reply.header("Cache-Control", "no-store").header("Set-Cookie", sessionCookie(config, session.id, sessionTtl));
    return redirectWithCode(reply, validated.params, session);
  });

  app.route({
    method: ["GET", "POST"],
    url: logoutPath,
    exposeHeadRoute: false,
    bodyLimit: 16 * 1024,
    async handler(request, reply) {
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
      if (config.writesPaused) return reject(reply, "writes_paused", 503);
      const params = ((request.method === "GET" ? request.query : request.body) ?? {}) as Record<string, unknown>;
      const { id_token_hint: hint, state, client_id: clientId, logout_confirmation: confirmation } = params;
      const session = browserSession(request);
      const validClient = clientId === undefined || clientId === config.syntheticOidcClientId;
      const validState = state === undefined || (typeof state === "string" &&
        state.length > 0 && state.length <= 1024 && !/[^\x20-\x7e]/u.test(state));
      const hintSessionId = validClient && typeof hint === "string" && hint.length > 0 && hint.length <= 4096
        ? await logoutHintSessionId(config, hint)
        : undefined;
      const redirect = validClient && validState && (hint === undefined || hintSessionId)
        ? logoutRedirect(config, params.post_logout_redirect_uri)
        : undefined;
      const confirmed = request.method === "POST" && session && confirmation === session.logoutNonce;
      if (session && !confirmed && hintSessionId !== session.id) {
        const confirmedRedirect = hint === undefined ? redirect : undefined;
        return reply.type("text/html").send(logoutConfirmation(session, confirmedRedirect,
          confirmedRedirect && typeof state === "string" ? state : undefined));
      }
      // A cross-site form POST may omit the Lax cookie even when its signed hint is valid.
      const sessionIdToEnd = session?.id ?? hintSessionId;
      if (sessionIdToEnd) {
        sessions.delete(sessionIdToEnd);
        for (const [code, item] of syntheticCodes) {
          if (item.sessionId === sessionIdToEnd) syntheticCodes.delete(code);
        }
      }
      if (session) {
        reply.header("Set-Cookie", sessionCookie(config, "", 0));
      }
      if (redirect) {
        if (typeof state === "string") redirect.searchParams.set("state", state);
        return reply.redirect(redirect.toString(), 302);
      }
      return reply.type("text/plain").send("Signed out of Synthetic OIDC.");
    }
  });

  app.post("/synthetic-oidc/token", async (request, reply) => {
    cleanExpired(syntheticCodes);
    const body = request.body as Record<string, unknown>;
    const grantType = textParam(body.grant_type);
    const code = textParam(body.code);
    const clientId = textParam(body.client_id);
    const redirectUri = textParam(body.redirect_uri);
    const codeVerifier = textParam(body.code_verifier);

    if (grantType !== "authorization_code" || !code || !codeVerifier) {
      return reject(reply, "invalid_request");
    }
    const item = syntheticCodes.get(code);
    syntheticCodes.delete(code);
    if (!item || item.clientId !== clientId || item.redirectUri !== redirectUri) {
      return reject(reply, "invalid_grant", 401);
    }
    if (pkceChallenge(codeVerifier) !== item.codeChallenge) {
      return reject(reply, "invalid_grant", 401);
    }

    const tokens = await issueTokens(config, item);
    return reply.send({
      access_token: tokens.accessToken,
      id_token: tokens.idToken,
      token_type: "Bearer",
      expires_in: tokens.expiresIn,
      scope: "openid profile email"
    });
  });
}
