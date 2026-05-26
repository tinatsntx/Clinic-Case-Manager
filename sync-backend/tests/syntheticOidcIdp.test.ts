import { createHash, randomBytes } from "node:crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";

const issuer = "https://clinic-case-manager-sync-backend.onrender.com/synthetic-oidc";
const audience = "clinic-case-manager-sync-api";
const clientId = "clinic-case-manager-synthetic-web";
const redirectUri = "https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback";

function appConfig() {
  return testConfig({
    devAuthEnabled: false,
    authMode: "oidc",
    oidcIssuer: issuer,
    oidcAudience: audience,
    oidcJwksUrl: `${issuer}/jwks`,
    corsOrigin: "https://clinic-case-manager-web-synthetic-staging.onrender.com",
    syntheticOidcIdpEnabled: true,
    syntheticOidcClientId: clientId,
    syntheticOidcRedirectUri: redirectUri
  });
}

function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function authorizeUrl(role?: string) {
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
  return {
    verifier,
    path: `/synthetic-oidc/authorize/complete?${params.toString()}`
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
      code_challenge_methods_supported: ["S256"]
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

  it("exchanges a PKCE authorization code for a verified access token", async () => {
    const app = buildApp({ config: appConfig() });
    const { verifier, path } = authorizeUrl("operator");
    const authorize = await app.inject({
      method: "GET",
      url: path
    });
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
    const body = token.json();
    expect(token.statusCode).toBe(200);
    expect(body.token_type).toBe("Bearer");
    expect(body.access_token).toBeTruthy();
    expect(body.id_token).toBeTruthy();

    const jwks = await app.inject({
      method: "GET",
      url: "/synthetic-oidc/jwks"
    });
    const { payload } = await jwtVerify(body.access_token, createLocalJWKSet(jwks.json()), {
      issuer,
      audience
    });
    expect(payload.sub).toBe("synthetic-operator-staff");
    expect(payload.email).toBe("operator.synthetic@example.invalid");
    expect(payload.ccm_role).toBe("operator");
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
});
