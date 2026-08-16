import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";

const route = "/v1/internal/caseproof/runtime-posture";
const token = "synthetic-runtime-posture-token";

interface OidcHarness {
  issuer: string;
  audience: string;
  jwksUrl: string;
  privateKey: CryptoKey;
  kid: string;
  close(): Promise<void>;
}

async function startOidcHarness(): Promise<OidcHarness> {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = (await exportJWK(publicKey)) as JWK & { kid: string; alg: string; use: string };
  jwk.kid = "runtime-posture-oidc-test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";

  const server: Server = createServer((request, response) => {
    if (request.url === "/jwks") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  return {
    issuer: "https://runtime-posture-idp.example.invalid/",
    audience: "clinic-case-manager-runtime-posture",
    jwksUrl: `http://127.0.0.1:${port}/jwks`,
    privateKey,
    kid: jwk.kid,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  };
}

async function oidcToken(harness: OidcHarness, claims: Record<string, unknown> = {}): Promise<string> {
  return new SignJWT({
    sub: "synthetic-runtime-viewer",
    email: "runtime.viewer@example.invalid",
    ccm_role: "viewer",
    ...claims
  })
    .setProtectedHeader({ alg: "RS256", kid: harness.kid })
    .setIssuer(harness.issuer)
    .setAudience(harness.audience)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(harness.privateKey);
}

describe("CaseProof runtime posture route", () => {
  let oidc: OidcHarness;

  beforeAll(async () => {
    oidc = await startOidcHarness();
  });

  afterAll(async () => {
    await oidc.close();
  });

  it("is always registered and requires viewer authentication", async () => {
    const app = buildApp({
      config: testConfig({ devAuthEnabled: false, syncApiToken: token })
    });
    const response = await app.inject({ method: "GET", url: route });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "authentication_required" });
    await app.close();
  });

  it("returns the exact minimized local-development posture for dev auth", async () => {
    const app = buildApp({
      config: testConfig({
        nodeEnv: "development",
        caseProofAccountsEnabled: true,
        caseProofLabDirectoryEnabled: true,
        caseProofExternalExchangeEnabled: true,
        caseProofPacketReadinessEnabled: true,
        caseProofSyntheticTrialWorkspaceEnabled: true
      })
    });
    const response = await app.inject({
      method: "GET",
      url: route,
      headers: { "x-dev-user": "synthetic-viewer", "x-dev-role": "viewer" }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      contractVersion: 1,
      environment: "local_development",
      dataBoundary: "local_configuration",
      auth: { mode: "dev", mfa: "not_applicable" },
      gates: {
        accountsEnabled: true,
        labDirectoryEnabled: true,
        externalExchangeEnabled: true,
        syntheticTrialWorkspaceEnabled: true,
        syntheticCaseSummariesEnabled: false,
        syntheticTrialReviewProgressEnabled: false,
        syntheticTrialMissingInformationResolutionEnabled: false,
        syntheticTrialProductionHoldChoiceEnabled: false,
        syntheticTrialHandoffRehearsalEnabled: false,
        packetReadinessEnabled: true,
        productionEnabled: false
      },
      actions: {
        workspaceResetAvailable: true,
        sendingAvailable: false,
        uploadsAvailable: false,
        aiAvailable: false
      }
    });
    expect(Object.keys(response.json())).toEqual([
      "contractVersion",
      "environment",
      "dataBoundary",
      "auth",
      "gates",
      "actions"
    ]);
    await app.close();
  });

  it("reports test and token auth without MFA applicability", async () => {
    const app = buildApp({
      config: testConfig({ devAuthEnabled: false, syncApiToken: token })
    });
    const response = await app.inject({
      method: "GET",
      url: route,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      environment: "test",
      dataBoundary: "local_configuration",
      auth: { mode: "token", mfa: "not_applicable" }
    });
    await app.close();
  });

  it("reports OIDC auth with no exact MFA gate as not configured", async () => {
    const accessToken = await oidcToken(oidc);
    const app = buildApp({
      config: testConfig({
        nodeEnv: "development",
        devAuthEnabled: false,
        authMode: "oidc",
        oidcIssuer: oidc.issuer,
        oidcAudience: oidc.audience,
        oidcJwksUrl: oidc.jwksUrl
      })
    });
    const response = await app.inject({
      method: "GET",
      url: route,
      headers: { authorization: `Bearer ${accessToken}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().auth).toEqual({ mode: "oidc", mfa: "not_configured" });
    await app.close();
  });

  it("reports exact-gated OIDC as verified in synthetic staging", async () => {
    const accessToken = await oidcToken(oidc, { amr: ["pwd", "mfa"] });
    const app = buildApp({
      config: testConfig({
        nodeEnv: "staging",
        devAuthEnabled: false,
        authMode: "oidc",
        oidcIssuer: oidc.issuer,
        oidcAudience: oidc.audience,
        oidcJwksUrl: oidc.jwksUrl,
        oidcMfaClaim: "amr",
        oidcRequiredMfaValue: "mfa",
        caseProofSyntheticStagingEnabled: true,
        caseProofAccountsEnabled: true,
        caseProofLabDirectoryEnabled: true,
        caseProofSyntheticTrialWorkspaceEnabled: true,
        seedSyntheticData: true
      })
    });
    const response = await app.inject({
      method: "GET",
      url: route,
      headers: { authorization: `Bearer ${accessToken}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      environment: "synthetic_staging",
      dataBoundary: "synthetic_only",
      auth: { mode: "oidc", mfa: "verified" },
      gates: {
        accountsEnabled: true,
        labDirectoryEnabled: true,
        externalExchangeEnabled: false,
        syntheticTrialWorkspaceEnabled: true,
        syntheticCaseSummariesEnabled: false,
        syntheticTrialReviewProgressEnabled: false,
        syntheticTrialMissingInformationResolutionEnabled: false,
        syntheticTrialProductionHoldChoiceEnabled: false,
        syntheticTrialHandoffRehearsalEnabled: false,
        packetReadinessEnabled: false,
        productionEnabled: false
      },
      actions: {
        workspaceResetAvailable: true,
        sendingAvailable: false,
        uploadsAvailable: false,
        aiAvailable: false
      }
    });
    await app.close();
  });

  it("closes the environment, data boundary, and reset action in production", async () => {
    const app = buildApp({
      config: testConfig({
        nodeEnv: "production",
        devAuthEnabled: false,
        syncApiToken: token,
        caseProofSyntheticTrialWorkspaceEnabled: true
      })
    });
    const response = await app.inject({
      method: "GET",
      url: route,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      environment: "production_closed",
      dataBoundary: "production_closed",
      actions: { workspaceResetAvailable: false }
    });
    await app.close();
  });
});
