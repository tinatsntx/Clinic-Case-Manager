import { createHash, randomBytes } from "node:crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig, type AppConfig } from "../src/config";
import {
  LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS,
  SYNTHETIC_OIDC_TOKEN_TTL_SECONDS,
  syntheticOidcTokenTtlSeconds
} from "../src/routes/syntheticOidcIdp";

const issuer = "https://clinic-case-manager-sync-backend.onrender.com/synthetic-oidc";
const audience = "clinic-case-manager-sync-api";
const clientId = "clinic-case-manager-synthetic-web";
const redirectUri = "https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback";

function appConfig(overrides: Partial<AppConfig> = {}) {
  return testConfig({
    devAuthEnabled: false,
    authMode: "oidc",
    oidcIssuer: issuer,
    oidcAudience: audience,
    oidcJwksUrl: `${issuer}/jwks`,
    corsOrigin: "https://clinic-case-manager-web-synthetic-staging.onrender.com",
    syntheticOidcIdpEnabled: true,
    syntheticOidcClientId: clientId,
    syntheticOidcRedirectUri: redirectUri,
    oidcMfaClaim: "amr",
    oidcRequiredMfaValue: "mfa",
    ...overrides
  });
}

function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function authorizeUrl(role?: string, identityRole?: string) {
  const { verifier, challenge } = pkcePair();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "openid profile email",
    state: "synthetic-state",
    nonce: "synthetic-nonce",
    code_challenge: challenge,
    code_challenge_method: "S256"
  });
  if (role) {
    params.set("role", role);
  }
  if (identityRole !== undefined) {
    params.set("identity_role", identityRole);
  }
  return {
    verifier,
    path: `/synthetic-oidc/authorize/complete?${params.toString()}`
  };
}

async function exchangeAuthorizationCode(
  app: ReturnType<typeof buildApp>,
  role: string,
  identityRole?: string
) {
  const { verifier, path } = authorizeUrl(role, identityRole);
  const authorize = await app.inject({ method: "GET", url: path });
  expect(authorize.statusCode).toBe(302);
  const location = new URL(authorize.headers.location as string);
  const code = location.searchParams.get("code");
  expect(code).toBeTruthy();
  expect(location.searchParams.get("state")).toBe("synthetic-state");

  const token = await app.inject({
    method: "POST",
    url: "/synthetic-oidc/token",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code: code!,
      code_verifier: verifier
    }).toString()
  });
  expect(token.statusCode).toBe(200);
  return token.json() as {
    access_token: string;
    expires_in: number;
    id_token: string;
    token_type: string;
  };
}

describe("synthetic OIDC IdP", () => {
  it("is disabled unless explicitly enabled", async () => {
    const app = buildApp({ config: testConfig() });
    const response = await app.inject({
      method: "GET",
      url: "/synthetic-oidc/.well-known/openid-configuration"
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("publishes discovery metadata and JWKS for synthetic staging", async () => {
    const app = buildApp({ config: appConfig() });
    const discovery = await app.inject({
      method: "GET",
      url: "/synthetic-oidc/.well-known/openid-configuration"
    });
    const jwks = await app.inject({
      method: "GET",
      url: "/synthetic-oidc/jwks"
    });

    expect(discovery.statusCode).toBe(200);
    expect(discovery.json()).toMatchObject({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      code_challenge_methods_supported: ["S256"],
      claims_supported: expect.arrayContaining(["sub", "email", "ccm_role", "amr"])
    });
    expect(jwks.statusCode).toBe(200);
    expect(jwks.json().keys[0]).toMatchObject({
      kid: "ccm-synthetic-oidc-staging",
      use: "sig",
      alg: "RS256"
    });
    await app.close();
  });

  it("renders role choices for the authorization request", async () => {
    const app = buildApp({ config: appConfig() });
    const { path } = authorizeUrl();
    const response = await app.inject({
      method: "GET",
      url: path.replace("/authorize/complete", "/authorize")
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Sign in as viewer");
    expect(response.body).toContain("Sign in as operator");
    expect(response.body).toContain("Sign in as admin");
    await app.close();
  });

  it("exchanges a real PKCE code and accepts the MFA-verified access token at /v1/me", async () => {
    const config = appConfig({
      caseProofSyntheticStagingEnabled: true,
      caseProofSyntheticStagingProfile: "exact_local"
    });
    const app = buildApp({ config });
    const origin = (await app.listen({ host: "127.0.0.1", port: 0 })).replace(/\/$/, "");
    const liveIssuer = `${origin}/synthetic-oidc`;
    config.oidcIssuer = liveIssuer;
    config.oidcJwksUrl = `${liveIssuer}/jwks`;

    const body = await exchangeAuthorizationCode(app, "operator");
    expect(body.token_type).toBe("Bearer");
    expect(body.expires_in).toBe(LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS);
    expect(body.expires_in).toBeGreaterThan(45 * 60);
    expect(body.access_token).toBeTruthy();
    expect(body.id_token).toBeTruthy();

    const jwks = await app.inject({
      method: "GET",
      url: "/synthetic-oidc/jwks"
    });
    const localJwks = createLocalJWKSet(jwks.json());
    const [{ payload: accessPayload }, { payload: idPayload }] = await Promise.all([
      jwtVerify(body.access_token, localJwks, { issuer: liveIssuer, audience }),
      jwtVerify(body.id_token, localJwks, { issuer: liveIssuer, audience: clientId })
    ]);
    expect(accessPayload).toMatchObject({
      sub: "synthetic-operator-staff",
      email: "operator.synthetic@example.invalid",
      ccm_role: "operator",
      amr: ["pwd", "mfa"]
    });
    expect(idPayload.amr).toEqual(["pwd", "mfa"]);

    const me = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${body.access_token}` }
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({
      id: "synthetic-operator-staff",
      role: "operator",
      email: "operator.synthetic@example.invalid",
      authMode: "oidc"
    });
    await app.close();
  });

  it("limits the one-hour token to exact local or separately gated hosted human trials", () => {
    const nowMs = Date.parse("2026-07-15T14:00:00.000Z");
    expect(syntheticOidcTokenTtlSeconds(appConfig())).toBe(SYNTHETIC_OIDC_TOKEN_TTL_SECONDS);
    expect(
      syntheticOidcTokenTtlSeconds(
        appConfig({
          caseProofSyntheticStagingEnabled: true,
          caseProofSyntheticStagingProfile: "hosted_synthetic"
        })
      )
    ).toBe(SYNTHETIC_OIDC_TOKEN_TTL_SECONDS);
    expect(
      syntheticOidcTokenTtlSeconds(
        appConfig({
          caseProofSyntheticStagingEnabled: true,
          caseProofSyntheticStagingProfile: "hosted_synthetic",
          caseProofHostedHumanTrialEnabled: true,
          caseProofHostedHumanTrialWindowExpiresAt: nowMs + 60 * 60 * 1000
        }),
        nowMs
      )
    ).toBe(LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS);
    expect(
      syntheticOidcTokenTtlSeconds(
        appConfig({
          caseProofSyntheticStagingEnabled: true,
          caseProofSyntheticStagingProfile: "hosted_synthetic",
          caseProofHostedHumanTrialEnabled: true,
          caseProofHostedHumanTrialWindowExpiresAt: nowMs
        }),
        nowMs
      )
    ).toBe(SYNTHETIC_OIDC_TOKEN_TTL_SECONDS);
    expect(
      syntheticOidcTokenTtlSeconds(
        appConfig({
          caseProofSyntheticStagingEnabled: true,
          caseProofSyntheticStagingProfile: "exact_local"
        })
      )
    ).toBe(LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS);
  });

  it("binds a hosted long-session token to the backend issuance-window expiry", async () => {
    const expiresAt = Date.now() + 60 * 60 * 1000;
    const config = appConfig({
      caseProofSyntheticStagingEnabled: true,
      caseProofSyntheticStagingProfile: "hosted_synthetic",
      caseProofHostedHumanTrialEnabled: true,
      caseProofHostedHumanTrialWindowExpiresAt: expiresAt
    });
    const app = buildApp({ config });
    const body = await exchangeAuthorizationCode(app, "operator");
    const jwks = await app.inject({ method: "GET", url: "/synthetic-oidc/jwks" });
    const localJwks = createLocalJWKSet(jwks.json());
    const [{ payload: accessPayload }, { payload: idPayload }] = await Promise.all([
      jwtVerify(body.access_token, localJwks, { issuer, audience }),
      jwtVerify(body.id_token, localJwks, { issuer, audience: clientId })
    ]);
    const expected = new Date(expiresAt).toISOString();

    expect(body.expires_in).toBe(LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS);
    expect(accessPayload.caseproof_hosted_human_trial_window_expires_at).toBe(expected);
    expect(idPayload.caseproof_hosted_human_trial_window_expires_at).toBe(expected);
    await app.close();
  });

  it("issues a viewer-role token for an allowlisted operator synthetic identity", async () => {
    const app = buildApp({ config: appConfig() });
    const body = await exchangeAuthorizationCode(app, "viewer", "operator");
    const jwks = await app.inject({ method: "GET", url: "/synthetic-oidc/jwks" });
    const localJwks = createLocalJWKSet(jwks.json());
    const [{ payload: accessPayload }, { payload: idPayload }] = await Promise.all([
      jwtVerify(body.access_token, localJwks, { issuer, audience }),
      jwtVerify(body.id_token, localJwks, { issuer, audience: clientId })
    ]);

    expect(accessPayload).toMatchObject({
      sub: "synthetic-operator-staff",
      email: "operator.synthetic@example.invalid",
      ccm_role: "viewer"
    });
    expect(idPayload).toMatchObject({
      sub: "synthetic-operator-staff",
      email: "operator.synthetic@example.invalid",
      ccm_role: "viewer"
    });
    await app.close();
  });

  it("uses the exact scalar MFA value for configured claims other than amr", async () => {
    const mfaClaim = "synthetic_mfa_status";
    const app = buildApp({
      config: appConfig({ oidcMfaClaim: mfaClaim, oidcRequiredMfaValue: "verified-exactly" })
    });
    const body = await exchangeAuthorizationCode(app, "viewer");
    const jwks = await app.inject({ method: "GET", url: "/synthetic-oidc/jwks" });
    const localJwks = createLocalJWKSet(jwks.json());
    const [{ payload: accessPayload }, { payload: idPayload }] = await Promise.all([
      jwtVerify(body.access_token, localJwks, { issuer, audience }),
      jwtVerify(body.id_token, localJwks, { issuer, audience: clientId })
    ]);

    expect(accessPayload[mfaClaim]).toBe("verified-exactly");
    expect(idPayload[mfaClaim]).toBe("verified-exactly");
    await app.close();
  });

  it("rejects invalid roles and PKCE mismatches", async () => {
    const app = buildApp({ config: appConfig() });
    const invalidRole = await app.inject({
      method: "GET",
      url: authorizeUrl("super-admin").path
    });
    expect(invalidRole.statusCode).toBe(400);

    const { path } = authorizeUrl("viewer");
    const authorize = await app.inject({
      method: "GET",
      url: path
    });
    const location = new URL(authorize.headers.location as string);
    const token = await app.inject({
      method: "POST",
      url: "/synthetic-oidc/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: redirectUri,
        code: location.searchParams.get("code")!,
        code_verifier: "wrong-verifier"
      }).toString()
    });
    expect(token.statusCode).toBe(401);
    expect(token.json()).toEqual({ error: "invalid_grant" });
    await app.close();
  });

  it("rejects blank, unknown, and actor-id identity overrides", async () => {
    const app = buildApp({ config: appConfig() });

    for (const identityRole of ["", "super-admin", "synthetic-operator-staff"]) {
      const response = await app.inject({
        method: "GET",
        url: authorizeUrl("viewer", identityRole).path
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_identity_role" });
    }
    await app.close();
  });
});
