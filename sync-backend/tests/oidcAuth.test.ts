import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CDLCaseSyncEnvelope, Role } from "../src/types";

interface OidcHarness {
  issuer: string;
  audience: string;
  jwksUrl: string;
  close(): Promise<void>;
  token(claims?: Record<string, unknown>, options?: { issuer?: string; audience?: string; expiresIn?: string | number }): Promise<string>;
}

let harness: OidcHarness;

function oidcConfig(overrides = {}) {
  return testConfig({
    devAuthEnabled: false,
    authMode: "oidc",
    oidcIssuer: harness.issuer,
    oidcAudience: harness.audience,
    oidcJwksUrl: harness.jwksUrl,
    ...overrides
  });
}

function oidcApp(overrides = {}, store = new MemoryCaseStore(syntheticSeedCases)) {
  return buildApp({
    config: oidcConfig(overrides),
    store
  });
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function cloneCase(): CDLCaseSyncEnvelope {
  return JSON.parse(JSON.stringify(syntheticSeedCases[0])) as CDLCaseSyncEnvelope;
}

function newSyntheticCase(): CDLCaseSyncEnvelope {
  const item = cloneCase();
  item.record.id = "00000000-0000-0000-0000-000000000301";
  item.sync.stableId = item.record.id;
  item.record.patientIdentifier = "SYNTHETIC, S0301";
  item.record.doctorCaseId = "SYN-CASE-301";
  item.sync.createdAt = "2026-05-26T12:00:00.000Z";
  item.sync.updatedAt = "2026-05-26T12:00:00.000Z";
  item.sync.syncVersion = 1;
  item.sync.baseSyncVersion = 0;
  item.sync.updateSource = "web";
  item.sync.sourceDeviceId = "synthetic-oidc-test";
  return item;
}

async function startOidcHarness(): Promise<OidcHarness> {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = (await exportJWK(publicKey)) as JWK & { kid: string; alg: string; use: string };
  jwk.kid = "synthetic-oidc-test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";

  const server: Server = createServer((request, response) => {
    if (request.url === "/.well-known/jwks.json") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const issuer = "https://synthetic-idp.invalid/";
  const audience = "clinic-case-manager-web-sync";

  return {
    issuer,
    audience,
    jwksUrl: `http://127.0.0.1:${port}/.well-known/jwks.json`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
    token: async (
      claims: Record<string, unknown> = {},
      options: { issuer?: string; audience?: string; expiresIn?: string | number } = {}
    ) =>
      new SignJWT({
        sub: "staff-synthetic-001",
        email: "staff.synthetic@example.invalid",
        ccm_role: "viewer",
        ...claims
      })
        .setProtectedHeader({ alg: "RS256", kid: jwk.kid })
        .setIssuer(options.issuer ?? issuer)
        .setAudience(options.audience ?? audience)
        .setIssuedAt()
        .setExpirationTime(options.expiresIn ?? "10m")
        .sign(privateKey)
  };
}

async function authHeaders(roleOrClaims: Role | Record<string, unknown> = "viewer") {
  const claims = typeof roleOrClaims === "string" ? { ccm_role: roleOrClaims } : roleOrClaims;
  const token = await harness.token(claims);
  return {
    authorization: `Bearer ${token}`
  };
}

describe("OIDC auth", () => {
  beforeEach(async () => {
    harness = await startOidcHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  it("accepts a valid signed JWT and returns the verified actor", async () => {
    const app = oidcApp();
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders("operator")
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: "staff-synthetic-001",
      role: "operator",
      email: "staff.synthetic@example.invalid",
      authMode: "oidc"
    });
    await app.close();
  });

  it.each([
    [undefined, { name: "  Fictional Staff  " }, "Fictional Staff"],
    ["staff_name", { name: "Unused Fictional Name", staff_name: "  Fictional Staff  " }, "Fictional Staff"],
    [undefined, { name: "X".repeat(120) }, "X".repeat(120)],
    [undefined, { name: "X".repeat(121) }, undefined],
    [undefined, { name: "Fictional\u0085 Staff" }, undefined],
    [undefined, { name: "\tFictional Staff" }, undefined],
    [undefined, { name: "   " }, undefined],
    [undefined, { name: { fictional: "name" } }, undefined]
  ] as const)("returns only a bounded display name from claim %j with input %j", async (claim, claims, expected) => {
    const app = oidcApp(claim === undefined ? {} : { oidcDisplayNameClaim: claim });
    try {
      const response = await app.inject({ url: "/v1/me", headers: await authHeaders(claims) });
      expect(response.statusCode).toBe(200);
      const identity = response.json();
      if (expected === undefined) {
        expect(identity).not.toHaveProperty("displayName");
      } else {
        expect(identity.displayName).toBe(expected);
      }
    } finally {
      await app.close();
    }
  });

  it.each([
    ["network failure", () => Promise.reject(new TypeError("fictional provider URL and error"))],
    ["timeout", () => Promise.reject(new DOMException("fictional provider URL and error", "TimeoutError"))],
    ["upstream 5xx", () => Promise.resolve(new Response("fictional provider URL and error", { status: 502 }))],
    ["rate limit 429", () => Promise.resolve(new Response("fictional provider URL and error", { status: 429 }))],
    ["upstream 404", () => Promise.resolve(new Response("fictional provider URL and error", { status: 404 }))],
    ["non-JSON 200", () => Promise.resolve(new Response("<html>fictional provider page</html>", { status: 200 }))],
    ["200 without keys", () => Promise.resolve(Response.json({ fictional: true }))]
  ] as const)("returns bounded 503 on JWKS %s and verifies again after recovery", async (_label, unavailableFetch) => {
    const app = oidcApp({ oidcAuthDiagnosticsEnabled: true });
    const request = { method: "GET", url: "/v1/me", headers: await authHeaders() } as const;
    const fetchJwks = vi.spyOn(globalThis, "fetch").mockImplementationOnce(unavailableFetch);
    try {
      const response = await app.inject(request);
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "identity_provider_unavailable" });
      expect(fetchJwks).toHaveBeenCalledExactlyOnceWith(harness.jwksUrl, expect.any(Object));
      expect((await app.inject(request)).statusCode).toBe(200);
    } finally {
      fetchJwks.mockRestore();
      await app.close();
    }
  });

  it("rejects a malformed JWT and a JWT signed with the wrong key", async () => {
    const app = oidcApp();
    const { privateKey } = await generateKeyPair("RS256");
    const wrongSignature = await new SignJWT({ sub: "synthetic-signer", ccm_role: "viewer" })
      .setProtectedHeader({ alg: "RS256", kid: "synthetic-oidc-test-key" })
      .setIssuer(harness.issuer)
      .setAudience(harness.audience)
      .setExpirationTime("10m")
      .sign(privateKey);

    try {
      for (const token of ["malformed", wrongSignature]) {
        const response = await app.inject({ method: "GET", url: "/v1/me", headers: { authorization: `Bearer ${token}` } });
        expect(response.statusCode).toBe(401);
        expect(response.json()).toEqual({ error: "authentication_required" });
      }
    } finally {
      await app.close();
    }
  });

  it("requires an exact configured MFA value when an MFA claim is configured", async () => {
    expect(() =>
      loadConfig({
        AUTH_MODE: "oidc",
        DEV_AUTH_ENABLED: "false",
        OIDC_ISSUER: harness.issuer,
        OIDC_AUDIENCE: harness.audience,
        OIDC_JWKS_URL: harness.jwksUrl,
        OIDC_MFA_CLAIM: "amr"
      })
    ).toThrow(/OIDC_REQUIRED_MFA_VALUE/);
  });

  it("maps viewer, operator, and admin roles from verified claims", async () => {
    const app = oidcApp();

    for (const role of ["viewer", "operator", "admin"] as const) {
      const response = await app.inject({
        method: "GET",
        url: "/v1/me",
        headers: await authHeaders(role)
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().role).toBe(role);
    }

    const arrayRole = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: ["viewer", "admin"] })
    });
    expect(arrayRole.statusCode).toBe(200);
    expect(arrayRole.json().role).toBe("admin");

    await app.close();
  });

  it("preserves an exact 160-character principal and rejects longer prefix-collision subjects", async () => {
    const app = oidcApp({ oidcAuthDiagnosticsEnabled: true });
    const acceptedSubject = `principal-${"a".repeat(150)}`;
    expect(acceptedSubject).toHaveLength(160);
    const accepted = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ sub: acceptedSubject, ccm_role: "viewer" })
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().id).toBe(acceptedSubject);

    const sharedPrefix = "p".repeat(160);
    for (const subject of [`${sharedPrefix}a`, `${sharedPrefix}b`]) {
      const rejected = await app.inject({
        method: "GET",
        url: "/v1/me",
        headers: await authHeaders({ sub: subject, ccm_role: "viewer" })
      });
      expect(rejected.statusCode).toBe(401);
      expect(rejected.json()).toEqual({ error: "authentication_required", reason: "oidc_invalid_subject" });
    }
    await app.close();
  });

  it("admits only an exact scalar tester role on the isolated tester surface", async () => {
    const expectedClientId = "caseproof-synthetic-tester-client";
    const store = new MemoryCaseStore();
    const admin = { id: "fictional-admin", role: "admin", authMode: "oidc" } as const;
    const doctorContactId = "00000000-0000-4000-8000-000000000001";
    await store.mutateDoctorContact(doctorContactId, 0, admin, { name: "Fictional Doctor" });
    await store.mutateStaffLink({ authMode: "oidc", issuer: harness.issuer }, "staff-synthetic-001", 0, admin, {
      doctorContactId, active: true
    });
    const app = oidcApp({
      caseProofSyntheticTesterHostEnabled: true,
      caseProofSyntheticTesterEnabled: true,
      caseProofSyntheticVisionDemoEnabled: true,
      caseProofSyntheticTesterExpectedClientId: expectedClientId,
      caseProofSyntheticTesterExpectedSubjectSha256: sha256("staff-synthetic-001"),
      caseProofSyntheticTesterExpectedEmailSha256: sha256("staff.synthetic@example.invalid")
    }, store);
    const tester = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ azp: expectedClientId, ccm_role: "caseproof_tester", name: "Fictional Tester" })
    });
    expect(tester.statusCode).toBe(200);
    expect(tester.json().role).toBe("caseproof_tester");
    // web/src/api/caseProofTesterClient.ts parseActor requires exactly these keys.
    expect(Object.keys(tester.json()).sort()).toEqual(["authMode", "email", "id", "role"]);

    const missingEmail = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ azp: expectedClientId, ccm_role: "caseproof_tester", email: undefined })
    });
    expect(missingEmail.statusCode).toBe(401);

    const wrongSubject = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({
        sub: "different-tester",
        azp: expectedClientId,
        email: "staff.synthetic@example.invalid",
        ccm_role: "caseproof_tester"
      })
    });
    expect(wrongSubject.statusCode).toBe(401);

    const wrongEmail = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({
        email: "other.tester@example.invalid",
        azp: expectedClientId,
        ccm_role: "caseproof_tester"
      })
    });
    expect(wrongEmail.statusCode).toBe(401);

    const canonicalEmail = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({
        email: "STAFF.SYNTHETIC@EXAMPLE.INVALID",
        azp: expectedClientId,
        ccm_role: "caseproof_tester"
      })
    });
    expect(canonicalEmail.statusCode).toBe(200);
    expect(canonicalEmail.json().email).toBe("staff.synthetic@example.invalid");

    for (const roleClaim of [
      "viewer",
      "operator",
      "admin",
      ["caseproof_tester"],
      ["caseproof_tester", "admin"]
    ]) {
      const response = await app.inject({
        method: "GET",
        url: "/v1/me",
        headers: await authHeaders({ azp: expectedClientId, ccm_role: roleClaim })
      });
      expect(response.statusCode).toBe(401);
    }
    for (const clientClaims of [
      {},
      { azp: "different-client" },
      { azp: [expectedClientId] },
      { azp: expectedClientId, client_id: "different-client" }
    ]) {
      const response = await app.inject({
        method: "GET",
        url: "/v1/me",
        headers: await authHeaders({ ...clientClaims, ccm_role: "caseproof_tester" })
      });
      expect(response.statusCode).toBe(401);
    }
    const providerNeutralClientClaim = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ client_id: expectedClientId, ccm_role: "caseproof_tester" })
    });
    expect(providerNeutralClientClaim.statusCode).toBe(200);
    await app.close();
  });

  it("requires exactly one scalar provider-managed role in hosted synthetic staging", async () => {
    const app = oidcApp({ caseProofSyntheticStagingProfile: "hosted_synthetic" });
    const scalarRole = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders("operator")
    });
    const arrayRole = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: ["viewer", "admin"] })
    });

    expect(scalarRole.statusCode).toBe(200);
    expect(scalarRole.json().role).toBe("operator");
    expect(arrayRole.statusCode).toBe(401);
    await app.close();
  });

  it("rejects forged browser role and user headers", async () => {
    const app = oidcApp();
    const response = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: {
        ...(await authHeaders("viewer")),
        "x-user-role": "admin",
        "x-user-id": "forged-admin"
      },
      payload: newSyntheticCase()
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("rejects wrong issuer, wrong audience, and expired tokens", async () => {
    const app = oidcApp();
    const wrongIssuer = await harness.token({ ccm_role: "viewer" }, { issuer: "https://wrong-issuer.invalid/" });
    const wrongAudience = await harness.token({ ccm_role: "viewer" }, { audience: "wrong-audience" });
    const expired = await harness.token({ ccm_role: "viewer" }, { expiresIn: Math.floor(Date.now() / 1000) - 60 });

    for (const token of [wrongIssuer, wrongAudience, expired]) {
      const response = await app.inject({
        method: "GET",
        url: "/v1/me",
        headers: { authorization: `Bearer ${token}` }
      });
      expect(response.statusCode).toBe(401);
    }
    await app.close();
  });

  it("returns safe OIDC diagnostic reasons only when diagnostics are enabled", async () => {
    const defaultApp = oidcApp();
    const wrongAudience = await harness.token({ ccm_role: "viewer" }, { audience: "wrong-audience" });
    const defaultResponse = await defaultApp.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${wrongAudience}` }
    });
    expect(defaultResponse.statusCode).toBe(401);
    expect(defaultResponse.json()).toEqual({ error: "authentication_required" });
    await defaultApp.close();

    const diagnosticsApp = oidcApp({ oidcAuthDiagnosticsEnabled: true });
    const diagnosticResponse = await diagnosticsApp.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${wrongAudience}` }
    });
    expect(diagnosticResponse.statusCode).toBe(401);
    expect(diagnosticResponse.json()).toEqual({
      error: "authentication_required",
      reason: "oidc_invalid_audience"
    });

    const missingRole = await diagnosticsApp.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: undefined })
    });
    expect(missingRole.statusCode).toBe(401);
    expect(missingRole.json()).toEqual({
      error: "authentication_required",
      reason: "oidc_missing_role"
    });

    const unknownRole = await diagnosticsApp.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "super-admin" })
    });
    expect(unknownRole.statusCode).toBe(401);
    expect(unknownRole.json()).toEqual({
      error: "authentication_required",
      reason: "oidc_unknown_role"
    });
    expect(JSON.stringify(diagnosticResponse.json())).not.toContain(wrongAudience);
    await diagnosticsApp.close();
  });

  it("rejects missing and unknown roles", async () => {
    const app = oidcApp();
    const missingRole = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: undefined })
    });
    const unknownRole = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "super-admin" })
    });

    expect(missingRole.statusCode).toBe(401);
    expect(unknownRole.statusCode).toBe(401);
    await app.close();
  });

  it("rejects OIDC tokens whose MFA array claim does not include the required value", async () => {
    const app = oidcApp({ oidcMfaClaim: "amr", oidcRequiredMfaValue: "mfa" });
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "viewer", amr: ["pwd"] })
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("accepts OIDC tokens whose MFA array claim exactly includes the required value", async () => {
    const app = oidcApp({ oidcMfaClaim: "amr", oidcRequiredMfaValue: "mfa" });
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "viewer", amr: ["pwd", "mfa"] })
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("accepts OIDC tokens whose scalar MFA claim exactly matches the required value", async () => {
    const app = oidcApp({ oidcMfaClaim: "acr", oidcRequiredMfaValue: "urn:clinic:mfa" });
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "viewer", acr: "urn:clinic:mfa" })
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("rejects OIDC tokens whose scalar MFA claim does not exactly match the required value", async () => {
    const app = oidcApp({ oidcMfaClaim: "acr", oidcRequiredMfaValue: "urn:clinic:mfa" });
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ ccm_role: "viewer", acr: "pwd" })
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("uses verified JWT actor and role in audit events", async () => {
    const app = oidcApp();
    const headers = await authHeaders({
      sub: "staff-synthetic-operator",
      email: "operator.synthetic@example.invalid",
      ccm_role: "operator"
    });

    const created = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers,
      payload: newSyntheticCase()
    });
    expect(created.statusCode).toBe(201);

    const audit = await app.inject({
      method: "GET",
      url: `/v1/audit/cdl-cases/${created.json().record.id}`,
      headers
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().data[0]).toMatchObject({
      actorId: "staff-synthetic-operator",
      role: "operator",
      action: "create"
    });
    await app.close();
  });

  it("enforces existing case roles under OIDC", async () => {
    const app = oidcApp();

    const viewerList = await app.inject({
      method: "GET",
      url: "/v1/cdl-cases",
      headers: await authHeaders("viewer")
    });
    expect(viewerList.statusCode).toBe(200);

    const viewerCreate = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: await authHeaders("viewer"),
      payload: newSyntheticCase()
    });
    expect(viewerCreate.statusCode).toBe(403);

    const created = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: await authHeaders("operator"),
      payload: newSyntheticCase()
    });
    expect(created.statusCode).toBe(201);

    const archived = await app.inject({
      method: "DELETE",
      url: `/v1/cdl-cases/${created.json().record.id}`,
      headers: await authHeaders("admin")
    });
    expect(archived.statusCode).toBe(200);
    await app.close();
  });

  it("rejects amr without required MFA value and requires configured value", async () => {
    const app = oidcApp({
      oidcMfaClaim: "amr",
      oidcRequiredMfaValue: "mfa"
    });

    const pwdOnly = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ amr: ["pwd"], ccm_role: "viewer" })
    });
    expect(pwdOnly.statusCode).toBe(401);

    const withMfa = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: await authHeaders({ amr: ["pwd", "mfa"], ccm_role: "viewer" })
    });
    expect(withMfa.statusCode).toBe(200);

    await app.close();
  });

});
