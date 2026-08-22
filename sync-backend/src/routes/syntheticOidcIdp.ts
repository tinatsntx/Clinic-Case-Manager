import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from "jose";
import type { AppConfig } from "../config";
import type { Role } from "../types";

const syntheticIdentityRoles = ["viewer", "operator", "admin"] as const satisfies readonly Role[];

interface AuthCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  nonce?: string;
  role: Role;
  subject: string;
  email: string;
  expiresAt: number;
}

interface SyntheticOidcKeys {
  kid: string;
  publicJwk: JWK;
  privateKey: CryptoKey;
}

const codeTtlMs = 2 * 60 * 1000;
export const SYNTHETIC_OIDC_TOKEN_TTL_SECONDS = 15 * 60;
export const LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS = 60 * 60;
const syntheticCodes = new Map<string, AuthCode>();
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

function cleanExpiredCodes(): void {
  const now = Date.now();
  for (const [code, item] of syntheticCodes) {
    if (item.expiresAt < now) {
      syntheticCodes.delete(code);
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
    ...mfaClaims
  })
    .setProtectedHeader({ alg: "RS256", kid: keys.kid })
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

  app.get("/synthetic-oidc/.well-known/openid-configuration", async (_request, reply) =>
    reply.send({
      issuer: issuer(config),
      authorization_endpoint: endpoint(config, "/authorize"),
      token_endpoint: endpoint(config, "/token"),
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
    const identityRole = (validated.params.identity_role as Role | undefined) ?? (role as Role);
    const identity = syntheticIdentity(identityRole);
    const code = randomUUID();
    syntheticCodes.set(code, {
      clientId: validated.params.client_id,
      redirectUri: validated.params.redirect_uri,
      codeChallenge: validated.params.code_challenge,
      nonce: validated.params.nonce,
      role: role as Role,
      subject: identity.subject,
      email: identity.email,
      expiresAt: Date.now() + codeTtlMs
    });

    const redirect = new URL(validated.params.redirect_uri);
    redirect.searchParams.set("code", code);
    if (validated.params.state) {
      redirect.searchParams.set("state", validated.params.state);
    }
    return reply.redirect(redirect.toString(), 302);
  });

  app.post("/synthetic-oidc/token", async (request, reply) => {
    cleanExpiredCodes();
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
