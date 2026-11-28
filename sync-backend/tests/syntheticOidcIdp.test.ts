import { createHash, randomBytes } from "node:crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig, type AppConfig } from "../src/config";
import {
  LOCAL_CASEPROOF_TRIAL_OIDC_TOKEN_TTL_SECONDS,
  SYNTHETIC_OIDC_TOKEN_TTL_SECONDS,
  syntheticOidcTokenTtlSeconds
} from "../src/routes/syntheticOidcIdp";

const issuer = "https://clinic-case-manager-sync-backend.onrender.com/synthetic-oidc";
const audience = "clinic-case-manager-sync-api";
const clientId = "clinic-case-manager-synthetic-web";
const redirectUri = "https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback";
const returnTo = new URL("/signed-out?source=staging", redirectUri).toString();
const logoutPath = "/synthetic-oidc/end-session";
const syntheticEnv = {
  NODE_ENV: "test",
  AUTH_MODE: "oidc",
  OIDC_ISSUER: issuer,
  OIDC_AUDIENCE: audience,
  OIDC_JWKS_URL: `${issuer}/jwks`,
  SYNTHETIC_OIDC_IDP_ENABLED: "true",
  SYNTHETIC_OIDC_CLIENT_ID: clientId,
  SYNTHETIC_OIDC_REDIRECT_URI: redirectUri
};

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
    path: `/synthetic-oidc/authorize/complete?${params.toString()}`,
    interactivePath: `/synthetic-oidc/authorize?${params.toString()}`
  };
}

function logoutUrl(params: Record<string, string>): string {
  return `${logoutPath}?${new URLSearchParams(params)}`;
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
  return {
    ...token.json<{ access_token: string; expires_in: number; id_token: string; token_type: string }>(),
    sessionCookie: authorize.cookies[0]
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
    expect((await app.inject(logoutPath)).statusCode).toBe(404);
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
      end_session_endpoint: `${issuer}/end-session`,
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

  it("ends the provider session and round-trips state only to the registered origin", async () => {
    const app = buildApp({ config: appConfig() });
    try {
      const signedIn = await exchangeAuthorizationCode(app, "operator");
      expect(signedIn.sessionCookie).toMatchObject({
        httpOnly: true, secure: true, sameSite: "Lax", path: "/synthetic-oidc"
      });
      const cookie = `${signedIn.sessionCookie.name}=${signedIn.sessionCookie.value}`;
      const { interactivePath, verifier } = authorizeUrl();
      const silent = `${interactivePath}&prompt=none`;
      const resumed = await app.inject({ url: silent, headers: { cookie } });
      expect(resumed.statusCode).toBe(302);
      const pendingCode = new URL(resumed.headers.location!).searchParams.get("code");
      expect(pendingCode).toBeTruthy();

      const state = " staged & + state ";
      const response = await app.inject({
        url: logoutUrl({ id_token_hint: signedIn.id_token, post_logout_redirect_uri: returnTo, state }),
        headers: { cookie }
      });
      expect(response.statusCode).toBe(302);
      expect(response.cookies[0]).toMatchObject({ name: signedIn.sessionCookie.name, maxAge: 0 });
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      const location = new URL(response.headers.location!);
      expect(location.origin).toBe(new URL(redirectUri).origin);
      expect(location.pathname).toBe("/signed-out");
      expect(location.searchParams.get("state")).toBe(state);
      expect(location.searchParams.get("source")).toBe("staging");

      const pendingExchange = await app.inject({
        method: "POST",
        url: "/synthetic-oidc/token",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        payload: new URLSearchParams({
          grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri,
          code: pendingCode!, code_verifier: verifier
        }).toString()
      });
      expect(pendingExchange.json()).toEqual({ error: "invalid_grant" });
      const replayed = await app.inject({ url: silent, headers: { cookie } });
      const denied = new URL(replayed.headers.location!);
      expect(denied.searchParams.get("error")).toBe("login_required");
      expect(denied.searchParams.get("code")).toBeNull();
      expect((await app.inject({ url: interactivePath, headers: { cookie } })).body)
        .toContain("Sign in as operator");
    } finally {
      await app.close();
    }
  });

  it("returns silent renewal to the app as temporarily unavailable while writes are paused", async () => {
    const config = appConfig();
    const app = buildApp({ config });
    try {
      const signedIn = await exchangeAuthorizationCode(app, "operator");
      const cookie = `${signedIn.sessionCookie.name}=${signedIn.sessionCookie.value}`;
      config.writesPaused = true;
      const response = await app.inject({ url: `${authorizeUrl().interactivePath}&prompt=none`, headers: { cookie } });
      expect(response.statusCode).toBe(302);
      const location = new URL(response.headers.location!);
      expect(location.origin + location.pathname).toBe(redirectUri);
      expect(location.searchParams.get("error")).toBe("temporarily_unavailable");
      expect(location.searchParams.get("state")).toBe("synthetic-state");
      expect(location.searchParams.get("code")).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("shows a plain page for invalid redirects, hints and state", async () => {
    const app = buildApp({ config: appConfig() });
    try {
      const { access_token, id_token } = await exchangeAuthorizationCode(app, "viewer");
      for (const params of [
        { post_logout_redirect_uri: "https://elsewhere.invalid/signed-out" },
        { post_logout_redirect_uri: "//elsewhere.invalid/signed-out" },
        { post_logout_redirect_uri: `https://${new URL(redirectUri).host}@elsewhere.invalid` },
        { post_logout_redirect_uri: returnTo, id_token_hint: access_token },
        { post_logout_redirect_uri: returnTo, id_token_hint: "x".repeat(4097) },
        { post_logout_redirect_uri: returnTo, state: "x".repeat(1025) },
        { post_logout_redirect_uri: returnTo, client_id: "foreign-client" }
      ]) {
        const response = await app.inject(logoutUrl({ id_token_hint: id_token, ...params }));
        expect(response.statusCode).toBe(200);
        expect(response.headers.location).toBeUndefined();
        expect(response.body).toBe("Signed out of Synthetic OIDC.");
      }
      const duplicate = await app.inject(`${logoutUrl({ post_logout_redirect_uri: returnTo, state: "first" })}&state=second`);
      expect(duplicate.headers.location).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("ends only the hinted session when a logout form POST omits the cookie", async () => {
    const app = buildApp({ config: appConfig() });
    try {
      const signedIn = await exchangeAuthorizationCode(app, "operator");
      const otherBrowser = await exchangeAuthorizationCode(app, "viewer");
      const response = await app.inject({
        method: "POST",
        url: logoutPath,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        payload: new URLSearchParams({
          id_token_hint: signedIn.id_token, client_id: clientId, post_logout_redirect_uri: returnTo
        }).toString()
      });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(returnTo);
      expect(response.headers["set-cookie"]).toBeUndefined();

      const silent = `${authorizeUrl().interactivePath}&prompt=none`;
      const oldCookie = `${signedIn.sessionCookie.name}=${signedIn.sessionCookie.value}`;
      const oldSession = await app.inject({ url: silent, headers: { cookie: oldCookie } });
      expect(new URL(oldSession.headers.location!).searchParams.get("error")).toBe("login_required");
      const otherCookie = `${otherBrowser.sessionCookie.name}=${otherBrowser.sessionCookie.value}`;
      const otherSession = await app.inject({ url: silent, headers: { cookie: otherCookie } });
      expect(new URL(otherSession.headers.location!).searchParams.get("code")).toBeTruthy();
    } finally {
      await app.close();
    }
  });

  it("asks for confirmation before ending an active session without a matching hint", async () => {
    const app = buildApp({ config: appConfig() });
    try {
      const previous = await exchangeAuthorizationCode(app, "viewer");
      const active = await exchangeAuthorizationCode(app, "operator");
      const cookie = `${active.sessionCookie.name}=${active.sessionCookie.value}`;
      const mismatched = await app.inject({
        url: logoutUrl({ id_token_hint: previous.id_token, post_logout_redirect_uri: returnTo }),
        headers: { cookie }
      });
      expect(mismatched.statusCode).toBe(200);
      expect(mismatched.headers["set-cookie"]).toBeUndefined();
      expect(mismatched.body).toContain("Sign out of Synthetic OIDC?");
      expect(mismatched.body).not.toContain(returnTo);

      const initial = await app.inject({ url: logoutUrl({ post_logout_redirect_uri: returnTo }), headers: { cookie } });
      const confirmation = initial.body.match(/name="logout_confirmation" value="([^"]+)"/u)?.[1];
      expect(confirmation).toBeTruthy();
      const response = await app.inject({
        method: "POST",
        url: logoutPath,
        headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
        payload: new URLSearchParams({
          logout_confirmation: confirmation!, post_logout_redirect_uri: returnTo, state: "confirmed"
        }).toString()
      });
      expect(response.statusCode).toBe(302);
      expect(new URL(response.headers.location!).searchParams.get("state")).toBe("confirmed");
      expect(response.cookies[0].maxAge).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("accepts a recently expired hint from the synthetic issuer", async () => {
    const app = buildApp({ config: loadConfig({ ...syntheticEnv, SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: "30" }) });
    try {
      const tokens = await exchangeAuthorizationCode(app, "viewer");
      vi.setSystemTime(Date.now() + 31_000);
      const response = await app.inject(logoutUrl({ id_token_hint: tokens.id_token, post_logout_redirect_uri: returnTo }));
      expect(response.headers.location).toBe(returnTo);
      vi.setSystemTime(Date.now() + 3600_000);
      const stale = await app.inject(logoutUrl({ id_token_hint: tokens.id_token, post_logout_redirect_uri: returnTo }));
      expect(stale.headers.location).toBeUndefined();
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });

  it("validates the lifetime override inside the synthetic IdP gate", () => {
    for (const value of ["30", "60", "3600"]) {
      const config = loadConfig({ ...syntheticEnv, SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: value });
      expect(syntheticOidcTokenTtlSeconds(config)).toBe(Number(value));
    }
    for (const value of ["", "   "]) {
      const config = loadConfig({ ...syntheticEnv, SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: value });
      expect(syntheticOidcTokenTtlSeconds(config)).toBe(SYNTHETIC_OIDC_TOKEN_TTL_SECONDS);
    }
    expect(() => loadConfig({ SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: "" })).not.toThrow();
    for (const value of ["29", "3601", "60.5", "1e2", "60s"]) {
      expect(() => loadConfig({ ...syntheticEnv, SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: value }))
        .toThrow(/integer between 30 and 3600/u);
    }
    expect(() => loadConfig({ SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: "60" }))
      .toThrow(/requires SYNTHETIC_OIDC_IDP_ENABLED=true/u);
    expect(() => loadConfig({ ...syntheticEnv, NODE_ENV: "production", SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: "60" }))
      .toThrow(/SYNTHETIC_OIDC_IDP_ENABLED must be false in production/u);
  });

  it("sets both JWT expirations and expires_in from the configured lifetime", async () => {
    const app = buildApp({ config: loadConfig({ ...syntheticEnv, SYNTHETIC_OIDC_TOKEN_TTL_SECONDS: "60" }) });
    try {
      const tokens = await exchangeAuthorizationCode(app, "operator");
      expect(tokens.expires_in).toBe(60);
      const keys = createLocalJWKSet((await app.inject("/synthetic-oidc/jwks")).json());
      for (const [token, expectedAudience] of [[tokens.access_token, audience], [tokens.id_token, clientId]]) {
        const { payload } = await jwtVerify(token, keys, { issuer, audience: expectedAudience });
        expect(payload.exp! - payload.iat!).toBe(60);
        await expect(jwtVerify(token, keys, {
          issuer, audience: expectedAudience, currentDate: new Date(payload.exp! * 1000)
        })).rejects.toMatchObject({ code: "ERR_JWT_EXPIRED" });
      }
    } finally {
      await app.close();
    }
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
