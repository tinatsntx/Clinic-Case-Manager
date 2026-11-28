import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseService } from "../src/services/cdlCaseService";
import type { CDLCaseSyncEnvelope } from "../src/types";
import type { CaseArchiveTransition, SaveCaseOptions } from "../src/db/types";
import { registerArchivedCaseAccessTests } from "./helpers/archivedCaseAccess";

registerArchivedCaseAccessTests(() => new MemoryCaseStore());

it("preserves 4xx bodies while returning a request ID", async () => {
  const origin = "https://clinic-observability.invalid";
  const app = buildApp({ config: testConfig({ corsOrigin: origin }) });
  const headers = { ...viewerHeaders, origin };
  try {
    const notFound = await app.inject({ url: "/missing" });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({ error: "not_found" });
    expect(notFound.headers["x-request-id"]).toEqual(expect.any(String));

    const malformed = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: { "content-type": "application/json", ...operatorHeaders },
      payload: "{"
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toEqual({ error: "request_failed" });
    expect(malformed.headers["x-request-id"]).toEqual(expect.any(String));

    const badUrl = await app.inject({ url: "/v1/cdl-cases/%00%zz", headers });
    expect(badUrl.statusCode).toBe(400);
    expect(badUrl.json()).toMatchObject({ error: "Bad Request", code: "FST_ERR_BAD_URL", statusCode: 400 });
    expect(badUrl.headers["x-request-id"]).toEqual(expect.any(String));

    const longPath = `/v1/cdl-cases/${"x".repeat(101)}`;
    const longParam = await app.inject({ url: longPath, headers });
    expect(longParam.statusCode).toBe(414);
    expect(longParam.json()).toEqual({
      error: "Bad Request",
      code: "FST_ERR_MAX_PARAM_LENGTH",
      message: `'${longPath}' is exceeding the max param length`,
      statusCode: 414
    });
    expect(longParam.headers["x-request-id"]).toEqual(expect.any(String));
    for (const response of [badUrl, longParam]) {
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers["access-control-expose-headers"]).toBe("X-Request-Id");
      expect(response.headers.vary).toBe("Origin");
    }
    const disallowed = await app.inject({ url: longPath, headers: { origin: "https://other.invalid" } });
    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
    expect(disallowed.headers.vary).toBe("Origin");
  } finally {
    await app.close();
  }
});

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin",
  "x-dev-role": "admin"
};

const caseProofTesterHeaders = {
  "x-dev-user": "synthetic-caseproof-tester",
  "x-dev-role": "caseproof_tester"
};

function appWithSeed(overrides = {}) {
  return buildApp({
    config: testConfig(overrides),
    store: new MemoryCaseStore(syntheticSeedCases)
  });
}

function appWithStore(store: MemoryCaseStore, overrides = {}) {
  return buildApp({
    config: testConfig(overrides),
    store
  });
}

function cloneCase(): CDLCaseSyncEnvelope {
  return JSON.parse(JSON.stringify(syntheticSeedCases[0])) as CDLCaseSyncEnvelope;
}

function newSyntheticCase(): CDLCaseSyncEnvelope {
  const item = cloneCase();
  item.record.id = "00000000-0000-0000-0000-000000000201";
  item.sync.stableId = item.record.id;
  item.record.patientIdentifier = "SYNTHETIC, S0201";
  item.record.doctorCaseId = "SYN-CASE-201";
  item.sync.createdAt = "2026-05-26T12:00:00.000Z";
  item.sync.updatedAt = "2026-05-26T12:00:00.000Z";
  item.sync.syncVersion = 1;
  item.sync.baseSyncVersion = 0;
  item.sync.updateSource = "web";
  item.sync.sourceDeviceId = "synthetic-web-test";
  return item;
}

class InterleavedWriteStore extends MemoryCaseStore {
  private hasInterleaved = false;

  override async saveCase(
    envelope: CDLCaseSyncEnvelope,
    options: SaveCaseOptions = {}
  ): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.hasInterleaved && options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      this.hasInterleaved = true;
      const current = await this.getCase(envelope.sync.stableId);
      if (current) {
        const concurrent: CDLCaseSyncEnvelope = {
          ...current,
          record: {
            ...current.record,
            status: "rework"
          },
          sync: {
            ...current.sync,
            syncVersion: current.sync.syncVersion + 1,
            baseSyncVersion: current.sync.syncVersion,
            updatedAt: "2026-05-26T18:00:00.000Z",
            updateSource: "web",
            sourceDeviceId: "synthetic-concurrent-writer",
            updatedByUserId: "synthetic-concurrent-writer"
          }
        };
        await super.saveCase(concurrent, { expectedSyncVersion: current.sync.syncVersion });
      }
    }
    return super.saveCase(envelope, options);
  }
}

class ArchiveBeforeSaveStore extends MemoryCaseStore {
  override async saveCase(envelope: CDLCaseSyncEnvelope, options?: SaveCaseOptions) {
    const service = new CDLCaseService(this);
    await service.softDeleteCase(envelope.sync.stableId, { id: "synthetic-admin", role: "admin", authMode: "dev" });
    return super.saveCase(envelope, options);
  }
}

it.each(["web edit", "iPhone push"] as const)("redacts a %s conflict when an archive wins the write race", async (path) => {
  const original = syntheticSeedCases[0];
  const stableId = original.sync.stableId;
  const store = new ArchiveBeforeSaveStore([original]);
  const app = appWithStore(store, { iphoneBidirectionalSyncEnabled: true });
  try {
    const attempted = {
      ...original,
      record: { ...original.record, status: "rework" },
      sync: { ...original.sync, baseSyncVersion: original.sync.syncVersion }
    };
    const phone = path === "iPhone push";
    const response = phone
      ? await app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
        payload: {
          clientId: "synthetic-phone",
          changes: [{
            stableId, operation: "upsert", baseSyncVersion: original.sync.syncVersion,
            clientUpdatedAt: original.sync.updatedAt, case: attempted
          }]
        }
      })
      : await app.inject({
        method: "PUT", url: `/v1/cdl-cases/${stableId}`, headers: operatorHeaders, payload: attempted
      });
    expect(response.statusCode).toBe(phone ? 200 : 409);
    const conflict = phone ? response.json().conflicts[0] : response.json();
    expect(conflict.conflictingFields).toEqual(["deletedAt"]);
    expect(conflict.serverRecord.record.patientIdentifier).toBe("");
    expect(conflict.serverRecord.sync.deletedAt).toEqual(expect.any(String));
    expect(response.body).not.toContain(original.record.patientIdentifier);
    expect((await store.getCase(stableId))?.record).toEqual(original.record);
  } finally {
    await app.close();
  }
});

describe("sync backend API", () => {
  it("returns health without auth", async () => {
    const app = appWithSeed();
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, service: "clinic-case-manager-sync-backend" });
    expect(response.json().buildCommit).toBe("0".repeat(40));
    expect(response.headers["cache-control"]).toBe("no-store");
    await app.close();
  });

  it("allows browser preflight for authenticated write methods", async () => {
    const origin = "https://clinic-case-manager-web-prod-rehearsal.onrender.com";
    const app = appWithSeed({ corsOrigin: origin });
    const response = await app.inject({
      method: "OPTIONS",
      url: "/v1/cdl-cases/00000000-0000-0000-0000-000000000201",
      headers: {
        origin,
        "access-control-request-method": "PUT",
        "access-control-request-headers": "authorization,content-type"
      }
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(origin);
    expect(response.headers["access-control-allow-methods"]).toContain("PUT");
    expect(response.headers["access-control-allow-methods"]).toContain("DELETE");
    expect(String(response.headers["access-control-allow-headers"]).toLowerCase()).toContain("authorization");
    await app.close();
  });

  it("requires auth when dev auth is disabled", async () => {
    const app = appWithSeed({
      devAuthEnabled: false,
      syncApiToken: "synthetic-token-value-000000"
    });
    const response = await app.inject({ method: "GET", url: "/v1/cdl-cases" });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("ignores client-controlled role headers in production token mode", async () => {
    const app = appWithSeed({
      devAuthEnabled: false,
      syncApiToken: "synthetic-token-value-000000",
      syncApiRole: "viewer",
      syncApiActorId: "configured-viewer"
    });
    const headers = {
      authorization: "Bearer synthetic-token-value-000000",
      "x-user-role": "admin",
      "x-user-id": "client-claimed-admin"
    };

    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers });
    expect(list.statusCode).toBe(200);

    const create = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers,
      payload: newSyntheticCase()
    });
    expect(create.statusCode).toBe(403);
    await app.close();
  });

  it("uses server-configured production actor and role after bearer authentication", async () => {
    const app = appWithSeed({
      devAuthEnabled: false,
      syncApiToken: "synthetic-token-value-000000",
      syncApiRole: "operator",
      syncApiActorId: "configured-operator"
    });
    const headers = {
      authorization: "Bearer synthetic-token-value-000000",
      "x-user-role": "viewer",
      "x-user-id": "client-claimed-viewer"
    };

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
      actorId: "configured-operator",
      role: "operator",
      action: "create"
    });
    await app.close();
  });

  it("returns token-mode identity from /v1/me without client-controlled headers", async () => {
    const app = appWithSeed({
      devAuthEnabled: false,
      syncApiToken: "synthetic-token-value-000000",
      syncApiRole: "operator",
      syncApiActorId: "configured-operator"
    });
    const response = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: {
        authorization: "Bearer synthetic-token-value-000000",
        "x-user-role": "admin",
        "x-user-id": "client-claimed-admin",
        "x-user-name": "Fictional Staff"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: "configured-operator",
      role: "operator",
      authMode: "token"
    });
    await app.close();
  });

  it("structurally registers only the CaseProof tester surface", async () => {
    const app = appWithSeed({
      caseProofSyntheticTesterHostEnabled: true,
      caseProofSyntheticTesterEnabled: true,
      caseProofSyntheticVisionDemoEnabled: true,
      patientSyncEnabled: true,
      taskItemSyncEnabled: true,
      doctorContactSyncEnabled: true,
      iphoneBidirectionalSyncEnabled: true,
      executiveReportApiEnabled: true,
      caseProofAccountsEnabled: true,
      caseProofLabDirectoryEnabled: true
    });
    const identity = await app.inject({ method: "GET", url: "/v1/me", headers: caseProofTesterHeaders });
    expect(identity.statusCode).toBe(200);
    expect(identity.json()).toMatchObject({
      id: "synthetic-caseproof-tester",
      role: "caseproof_tester",
      authMode: "dev"
    });
    expect(app.printRoutes({ commonPrefix: false })).toBe([
      "\u251c\u2500\u2500 /health (GET, HEAD)",
      "\u251c\u2500\u2500 /v1/me (GET, HEAD)",
      "\u251c\u2500\u2500 /v1/internal/caseproof/synthetic-vision/fixtures (GET, HEAD)",
      "\u2502   \u2514\u2500\u2500 /:fixtureId/assets/:assetId (GET, HEAD)",
      "\u251c\u2500\u2500 /v1/internal/caseproof/synthetic-vision/readiness (GET, HEAD)",
      "\u251c\u2500\u2500 /v1/internal/caseproof/synthetic-vision/reviews (POST)",
      "\u2514\u2500\u2500 * (OPTIONS)",
      ""
    ].join("\n"));

    for (const request of [
      { method: "GET", url: "/v1/cdl-cases" },
      { method: "POST", url: "/v1/imports/iphone-backup/sessions" },
      { method: "POST", url: "/v1/imports/iphone-backup/sessions/fake/dry-run-upload" },
      { method: "GET", url: "/synthetic-oidc/.well-known/openid-configuration" },
      { method: "GET", url: "/v1/sync/cdl-cases" },
      { method: "GET", url: "/v1/sync/iphone-dashboard" },
      { method: "GET", url: "/v1/sync/patients" },
      { method: "GET", url: "/v1/sync/task-items" },
      { method: "GET", url: "/v1/sync/doctor-contacts" },
      { method: "GET", url: "/v1/reports/executive" },
      { method: "GET", url: "/v1/caseproof/account-scopes" },
      { method: "GET", url: "/v1/caseproof/lab-directory" },
      { method: "GET", url: "/v1/internal/caseproof/runtime-posture" }
    ] as const) {
      for (const headers of [caseProofTesterHeaders, adminHeaders]) {
        const response = await app.inject({ ...request, headers });
        expect(response.statusCode, `${request.method} ${request.url}`).toBe(404);
      }
    }
    await app.close();
  });

  it("keeps the isolated tester host health-only while activation flags are off", async () => {
    const app = appWithSeed({
      caseProofSyntheticTesterHostEnabled: true,
      caseProofSyntheticTesterEnabled: false,
      caseProofSyntheticVisionDemoEnabled: false,
      patientSyncEnabled: true,
      caseProofAccountsEnabled: true
    });

    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().service).toBe("caseproof-synthetic-tester-backend");
    expect(health.json().buildCommit).toBe("0".repeat(40));
    expect(health.headers["cache-control"]).toBe("no-store");

    for (const url of [
      "/v1/me",
      "/v1/cdl-cases",
      "/v1/caseproof/account-scopes",
      "/v1/internal/caseproof/synthetic-vision/fixtures"
    ]) {
      const response = await app.inject({ method: "GET", url, headers: caseProofTesterHeaders });
      expect(response.statusCode, url).toBe(404);
    }
    await app.close();
  });

  it("keeps the ordinary API surface registered outside tester mode", async () => {
    const app = appWithSeed();
    for (const url of [
      "/v1/cdl-cases",
      "/v1/sync/cdl-cases",
      "/v1/internal/caseproof/runtime-posture"
    ]) {
      const response = await app.inject({ method: "GET", url, headers: viewerHeaders });
      expect(response.statusCode, url).not.toBe(404);
    }
    await app.close();
  });

  it("refuses production config with dev auth enabled", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DEV_AUTH_ENABLED: "true",
        DATABASE_URL: "postgres://example.invalid/synthetic",
        SYNC_API_TOKEN: "long-enough-synthetic-token-value",
        CORS_ORIGIN: "https://example.invalid"
      })
    ).toThrow(/DEV_AUTH_ENABLED/);
  });

  it("rejects invalid production token roles at config load", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DEV_AUTH_ENABLED: "false",
        DATABASE_URL: "postgres://example.invalid/synthetic",
        SYNC_API_TOKEN: "long-enough-synthetic-token-value",
        SYNC_API_ROLE: "admin-from-header",
        CORS_ORIGIN: "https://example.invalid"
      })
    ).toThrow(/SYNC_API_ROLE/);
  });

  it("requires HTTPS OIDC issuer and JWKS URLs in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DEV_AUTH_ENABLED: "false",
        AUTH_MODE: "oidc",
        DATABASE_URL: "postgres://example.invalid/synthetic",
        CORS_ORIGIN: "https://example.invalid",
        OIDC_ISSUER: "http://idp.example.invalid/",
        OIDC_AUDIENCE: "clinic-case-manager-web-sync",
        OIDC_JWKS_URL: "http://idp.example.invalid/.well-known/jwks.json"
      })
    ).toThrow(/OIDC_ISSUER/);
  });


  it("fails startup when OIDC MFA claim is set without required MFA value", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DEV_AUTH_ENABLED: "false",
        AUTH_MODE: "oidc",
        DATABASE_URL: "postgres://example.invalid/synthetic",
        CORS_ORIGIN: "https://example.invalid",
        OIDC_ISSUER: "https://idp.example.invalid/",
        OIDC_AUDIENCE: "clinic-case-manager-web-sync",
        OIDC_JWKS_URL: "https://idp.example.invalid/.well-known/jwks.json",
        OIDC_MFA_CLAIM: "amr"
      })
    ).toThrow(/OIDC_REQUIRED_MFA_VALUE/);
  });

  it("allows explicit dev auth mode", async () => {
    const app = appWithSeed();
    const response = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.length).toBeGreaterThan(0);
    await app.close();
  });

  it("enforces roles on write endpoints", async () => {
    const app = appWithSeed();
    const response = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: viewerHeaders,
      payload: newSyntheticCase()
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("lists and gets CDL cases", async () => {
    const app = appWithSeed();
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    expect(list.statusCode).toBe(200);
    expect(list.json().data[0].record.patientIdentifier).toMatch(/^SYNTHETIC,/);

    const get = await app.inject({
      method: "GET",
      url: `/v1/cdl-cases/${syntheticSeedCases[0].record.id}`,
      headers: viewerHeaders
    });
    expect(get.statusCode).toBe(200);
    expect(get.json().record.doctorCaseId).toBe("SYN-CASE-101");
    await app.close();
  });

  it("creates a CDL case and writes redacted audit metadata", async () => {
    const app = appWithSeed();
    const created = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: operatorHeaders,
      payload: newSyntheticCase()
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().sync.syncVersion).toBe(1);

    const audit = await app.inject({
      method: "GET",
      url: `/v1/audit/cdl-cases/${created.json().record.id}`,
      headers: viewerHeaders
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().data[0]).toMatchObject({
      actorId: "synthetic-operator",
      role: "operator",
      action: "create",
      recordId: created.json().record.id
    });
    expect(JSON.stringify(audit.json().data)).not.toContain("SYNTHETIC, S0201");
    await app.close();
  });

  it("lists created CN doctor case IDs", async () => {
    const app = appWithSeed();
    const cnCase = newSyntheticCase();
    cnCase.record.doctorCaseId = "CN911468-1";

    const created = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: operatorHeaders,
      payload: cnCase
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });

    expect(created.statusCode).toBe(201);
    expect(list.statusCode).toBe(200);
    expect(list.json().data.map((item: CDLCaseSyncEnvelope) => item.record.doctorCaseId)).toContain("CN911468-1");
    await app.close();
  });

  it("updates with baseSyncVersion and rejects stale writes with conflict details", async () => {
    const app = appWithSeed();
    const current = cloneCase();
    current.record.status = "completed";
    current.record.receivedFromCdlAt = "2026-05-26T16:00:00.000Z";
    current.record.completedAt = "2026-05-26T16:30:00.000Z";
    current.sync.baseSyncVersion = 1;
    current.sync.updatedAt = "2026-05-26T16:30:00.000Z";
    current.sync.updateSource = "web";

    const updated = await app.inject({
      method: "PUT",
      url: `/v1/cdl-cases/${current.record.id}`,
      headers: operatorHeaders,
      payload: current
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().sync.syncVersion).toBe(2);

    const stale = cloneCase();
    stale.record.status = "rework";
    stale.sync.baseSyncVersion = 1;
    const conflict = await app.inject({
      method: "PUT",
      url: `/v1/cdl-cases/${stale.record.id}`,
      headers: operatorHeaders,
      payload: stale
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({
      code: "sync_conflict",
      stableId: stale.record.id,
      serverSyncVersion: 2,
      clientBaseSyncVersion: 1,
      resolutionRequired: true
    });
    expect(conflict.json().conflictingFields).toContain("status");
    await app.close();
  });

  it("returns conflict when a concurrent write wins between service check and store save", async () => {
    const app = appWithStore(new InterleavedWriteStore(syntheticSeedCases));
    const attempted = cloneCase();
    attempted.record.status = "completed";
    attempted.record.receivedFromCdlAt = "2026-05-26T16:00:00.000Z";
    attempted.record.completedAt = "2026-05-26T16:30:00.000Z";
    attempted.sync.baseSyncVersion = 1;
    attempted.sync.updatedAt = "2026-05-26T16:30:00.000Z";
    attempted.sync.updateSource = "web";

    const response = await app.inject({
      method: "PUT",
      url: `/v1/cdl-cases/${attempted.record.id}`,
      headers: operatorHeaders,
      payload: attempted
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: "sync_conflict",
      stableId: attempted.record.id,
      serverSyncVersion: 2,
      clientBaseSyncVersion: 1,
      resolutionRequired: true
    });
    expect(response.json().serverRecord.sync.sourceDeviceId).toBe("synthetic-concurrent-writer");
    await app.close();
  });

  it("soft deletes cases for admins only", async () => {
    const app = appWithSeed();
    const forbidden = await app.inject({
      method: "DELETE",
      url: `/v1/cdl-cases/${syntheticSeedCases[1].record.id}`,
      headers: operatorHeaders
    });
    expect(forbidden.statusCode).toBe(403);

    const archived = await app.inject({
      method: "DELETE",
      url: `/v1/cdl-cases/${syntheticSeedCases[1].record.id}`,
      headers: adminHeaders
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().sync.deletedAt).toEqual(expect.any(String));
    await app.close();
  });

  it("returns sync changes since a timestamp including soft deletes", async () => {
    const app = appWithSeed();
    await app.inject({
      method: "DELETE",
      url: `/v1/cdl-cases/${syntheticSeedCases[2].record.id}`,
      headers: adminHeaders
    });
    const response = await app.inject({
      method: "GET",
      url: "/v1/sync/cdl-cases?since=2026-05-24T00:00:00.000Z",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.some((item: CDLCaseSyncEnvelope) => item.sync.deletedAt)).toBe(true);
    await app.close();
  });

  it("batch sync accepts fresh rows and reports conflicts", async () => {
    const app = appWithSeed();
    const fresh = newSyntheticCase();
    const stale = cloneCase();
    stale.sync.baseSyncVersion = 999;
    stale.record.status = "rework";

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/batch",
      headers: operatorHeaders,
      payload: { cases: [fresh, stale] }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(1);
    expect(response.json().conflicts).toHaveLength(1);
    expect(response.json().conflicts[0].code).toBe("sync_conflict");
    await app.close();
  });

  it("rejects attachment, raw OCR, and note payload fields in v1", async () => {
    const app = appWithSeed();
    const payload = newSyntheticCase() as unknown as Record<string, unknown>;
    (payload.record as Record<string, unknown>).attachments = ["not-allowed.jpg"];
    (payload.record as Record<string, unknown>).notes = "Synthetic note should not be accepted in v1.";
    (payload.record as Record<string, unknown>).rxInstructionsRaw = "Synthetic OCR";

    const response = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases",
      headers: operatorHeaders,
      payload
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("keeps seed data synthetic and free of endpoint or credential material", () => {
    const json = JSON.stringify(syntheticSeedCases);
    expect(json).toContain("SYNTHETIC, S0000");
    for (const fragment of ["http://", "https://", "Bearer ", "OPENAI_API_KEY", "DATABASE_URL", "postgres://", "sk-"]) {
      expect(json).not.toContain(fragment);
    }
  });
}
);

/**
 * Mirrors PostgreSQL binding an archive transition's version parameter as integer: a version
 * above 2147483647 fails with 22003 before the version check can miss. Counts transition calls.
 */
class IntegerBoundTransitionStore extends MemoryCaseStore {
  transitionCalls = 0;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    this.transitionCalls += 1;
    if (transition.expectedSyncVersion > 2_147_483_647) {
      throw Object.assign(new Error('value "2147483648" is out of range for type integer'), { code: "22003" });
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

describe("CDL case archive and unarchive API", () => {
  const caseId = syntheticSeedCases[1].record.id;

  async function archiveAsAdmin(app: ReturnType<typeof appWithSeed>): Promise<CDLCaseSyncEnvelope> {
    const archived = await app.inject({ method: "DELETE", url: `/v1/cdl-cases/${caseId}`, headers: adminHeaders });
    expect(archived.statusCode).toBe(200);
    return archived.json() as CDLCaseSyncEnvelope;
  }

  it("records one soft_delete history entry with the admin actor and keeps it readable to admins", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = await archiveAsAdmin(app);

    const retry = await app.inject({ method: "DELETE", url: `/v1/cdl-cases/${caseId}`, headers: adminHeaders });
    expect(retry.statusCode).toBe(404);
    const history = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${caseId}`, headers: adminHeaders });
    expect(history.statusCode).toBe(200);
    expect(history.json().data).toEqual([
      expect.objectContaining({
        action: "soft_delete",
        actorId: "synthetic-admin",
        role: "admin",
        sourceClient: "web",
        timestamp: archived.sync.updatedAt,
        changedFields: ["deletedAt"]
      })
    ]);
    await app.close();
  });

  it("unarchives for admins only with a validated baseSyncVersion", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = await archiveAsAdmin(app);
    const url = `/v1/cdl-cases/${caseId}/unarchive`;

    for (const headers of [viewerHeaders, operatorHeaders, caseProofTesterHeaders]) {
      const forbidden = await app.inject({ method: "POST", url, headers, payload: { baseSyncVersion: archived.sync.syncVersion } });
      expect(forbidden.statusCode).toBe(403);
    }
    for (const payload of [{}, { baseSyncVersion: -1 }, { baseSyncVersion: 1.5 }, { baseSyncVersion: "2" }, { baseSyncVersion: 2, deletedAt: null }]) {
      const invalid = await app.inject({ method: "POST", url, headers: adminHeaders, payload });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error).toBe("validation_failed");
    }
    const badId = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases/not-a-uuid/unarchive",
      headers: adminHeaders,
      payload: { baseSyncVersion: 1 }
    });
    expect(badId.statusCode).toBe(400);
    const missing = await app.inject({
      method: "POST",
      url: "/v1/cdl-cases/00000000-0000-0000-0000-000000000999/unarchive",
      headers: adminHeaders,
      payload: { baseSyncVersion: 1 }
    });
    expect(missing.statusCode).toBe(404);
    expect((await store.getCase(caseId))!.sync).toMatchObject({ syncVersion: archived.sync.syncVersion, deletedAt: archived.sync.deletedAt });
    expect((await store.listAuditEvents(caseId)).map((event) => event.action)).toEqual(["soft_delete"]);

    const restored = await app.inject({
      method: "POST",
      url,
      headers: adminHeaders,
      payload: { baseSyncVersion: archived.sync.syncVersion }
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().sync).toMatchObject({
      deletedAt: null,
      syncVersion: archived.sync.syncVersion + 1,
      baseSyncVersion: archived.sync.syncVersion,
      updatedByUserId: "synthetic-admin"
    });
    const detail = await app.inject({ method: "GET", url: `/v1/cdl-cases/${caseId}`, headers: viewerHeaders });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().sync.syncVersion).toBe(archived.sync.syncVersion + 1);
    await app.close();
  });

  it("returns the existing conflict shape for stale or repeated unarchives and writes one soft_restore", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = await archiveAsAdmin(app);
    const url = `/v1/cdl-cases/${caseId}/unarchive`;

    const stale = await app.inject({
      method: "POST",
      url,
      headers: adminHeaders,
      payload: { baseSyncVersion: archived.sync.syncVersion - 1 }
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: "sync_conflict",
      stableId: caseId,
      serverSyncVersion: archived.sync.syncVersion,
      clientBaseSyncVersion: archived.sync.syncVersion - 1,
      conflictingFields: ["deletedAt"],
      resolutionRequired: true
    });
    expect(stale.json().serverRecord.sync.deletedAt).toBe(archived.sync.deletedAt);
    expect(stale.json().attemptedRecord.sync.deletedAt).toBeNull();

    const restored = await app.inject({ method: "POST", url, headers: adminHeaders, payload: { baseSyncVersion: archived.sync.syncVersion } });
    const retry = await app.inject({ method: "POST", url, headers: adminHeaders, payload: { baseSyncVersion: archived.sync.syncVersion } });
    expect(restored.statusCode).toBe(200);
    expect(retry.statusCode).toBe(409);
    expect(retry.json().serverRecord.sync).toMatchObject({ deletedAt: null, syncVersion: archived.sync.syncVersion + 1 });

    const history = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${caseId}`, headers: viewerHeaders });
    const restores = history.json().data.filter((event: { action: string }) => event.action === "soft_restore");
    expect(restores).toEqual([
      expect.objectContaining({
        actorId: "synthetic-admin",
        role: "admin",
        sourceClient: "web",
        timestamp: restored.json().sync.updatedAt,
        changedFields: ["deletedAt"]
      })
    ]);
    expect(history.json().data).toHaveLength(2);
    await app.close();
  });

  it("answers a stale unarchive version above the integer range with 409, not 500", async () => {
    const store = new IntegerBoundTransitionStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = await archiveAsAdmin(app);
    const callsAfterArchive = store.transitionCalls;

    const stale = await app.inject({
      method: "POST",
      url: `/v1/cdl-cases/${caseId}/unarchive`,
      headers: adminHeaders,
      payload: { baseSyncVersion: 2_147_483_648 }
    });

    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: "sync_conflict",
      stableId: caseId,
      serverSyncVersion: archived.sync.syncVersion,
      clientBaseSyncVersion: 2_147_483_648,
      conflictingFields: ["deletedAt"]
    });
    // Rejected against the loaded case: the transition (database) call is never made.
    expect(store.transitionCalls).toBe(callsAfterArchive);
    expect((await store.getCase(caseId))!.sync).toMatchObject({ syncVersion: archived.sync.syncVersion, deletedAt: archived.sync.deletedAt });
    expect((await store.listAuditEvents(caseId)).map((event) => event.action)).toEqual(["soft_delete"]);
    await app.close();
  });

  it("answers stale unarchive versions up to Number.MAX_SAFE_INTEGER with 409 and rejects larger ones as validation errors", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = await archiveAsAdmin(app);
    const unarchive = (baseSyncVersion: number) =>
      app.inject({ method: "POST", url: `/v1/cdl-cases/${caseId}/unarchive`, headers: adminHeaders, payload: { baseSyncVersion } });

    const largestSafe = await unarchive(9_007_199_254_740_991);
    const aboveSafe = await unarchive(9_007_199_254_740_992);

    expect(largestSafe.statusCode).toBe(409);
    expect(largestSafe.json()).toMatchObject({ code: "sync_conflict", clientBaseSyncVersion: 9_007_199_254_740_991 });
    expect(aboveSafe.statusCode).toBe(400);
    expect(aboveSafe.json().error).toBe("validation_failed");
    expect((await store.getCase(caseId))!.sync).toMatchObject({ syncVersion: archived.sync.syncVersion, deletedAt: archived.sync.deletedAt });
    expect((await store.listAuditEvents(caseId)).map((event) => event.action)).toEqual(["soft_delete"]);
    await app.close();
  });

  it("emits the restored case in the legacy since feed", async () => {
    const app = appWithSeed();
    const archived = await archiveAsAdmin(app);
    await app.inject({
      method: "POST",
      url: `/v1/cdl-cases/${caseId}/unarchive`,
      headers: adminHeaders,
      payload: { baseSyncVersion: archived.sync.syncVersion }
    });

    const response = await app.inject({ method: "GET", url: `/v1/sync/cdl-cases?since=${new Date(Date.parse(archived.sync.updatedAt) - 1).toISOString()}`, headers: viewerHeaders });
    const restored = response.json().data.find((item: CDLCaseSyncEnvelope) => item.sync.stableId === caseId);
    expect(restored.sync).toMatchObject({ deletedAt: null, syncVersion: archived.sync.syncVersion + 1 });
    await app.close();
  });
});

describe("generic CDL case writes cannot change archive state", () => {
  const caseId = syntheticSeedCases[0].record.id;
  const submittedDeletedAt = "2026-05-26T17:00:00.000Z";

  function edited(baseSyncVersion: number, deletedAt: string | null): CDLCaseSyncEnvelope {
    const item = cloneCase();
    item.record.status = "rework";
    item.sync.baseSyncVersion = baseSyncVersion;
    item.sync.deletedAt = deletedAt;
    item.sync.updatedAt = "2026-05-26T17:00:00.000Z";
    item.sync.updateSource = "web";
    return item;
  }

  const writes: [string, (app: ReturnType<typeof appWithStore>, item: CDLCaseSyncEnvelope) => Promise<number>][] = [
    ["PUT /v1/cdl-cases/:id", async (app, item) => (await app.inject({ method: "PUT", url: `/v1/cdl-cases/${caseId}`, headers: operatorHeaders, payload: item })).statusCode],
    ["POST /v1/cdl-cases for an existing ID", async (app, item) => (await app.inject({ method: "POST", url: "/v1/cdl-cases", headers: operatorHeaders, payload: item })).statusCode],
    ["POST /v1/sync/cdl-cases/batch", async (app, item) => (await app.inject({ method: "POST", url: "/v1/sync/cdl-cases/batch", headers: operatorHeaders, payload: { cases: [item] } })).statusCode]
  ];

  for (const [label, write] of writes) {
    it(`${label} ignores a submitted deletedAt from an operator`, async () => {
      const store = new MemoryCaseStore(syntheticSeedCases);
      const app = appWithStore(store);
      const version = (await store.getCase(caseId))!.sync.syncVersion;

      expect([200, 201]).toContain(await write(app, edited(version, submittedDeletedAt)));
      const saved = await store.getCase(caseId);
      expect(saved!.sync).toMatchObject({ syncVersion: version + 1, deletedAt: null });
      expect(saved!.record.status).toBe("rework");

      const history = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${caseId}`, headers: viewerHeaders });
      const events = history.json().data as { action: string; changedFields: string[] }[];
      expect(events.map((event) => event.action)).not.toContain("soft_delete");
      expect(events.flatMap((event) => event.changedFields)).not.toContain("deletedAt");
      const detail = await app.inject({ method: "GET", url: `/v1/cdl-cases/${caseId}`, headers: viewerHeaders });
      expect(detail.statusCode).toBe(200);
      await app.close();
    });
  }

  it("keeps an archived case archived when admin POST or batch submits deletedAt null", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const archived = (await app.inject({ method: "DELETE", url: `/v1/cdl-cases/${caseId}`, headers: adminHeaders })).json() as CDLCaseSyncEnvelope;

    const post = await app.inject({
      method: "POST", url: "/v1/cdl-cases", headers: adminHeaders, payload: edited(archived.sync.syncVersion, null)
    });
    expect(post.statusCode).toBe(201);
    expect(post.json().sync.deletedAt).toBe(archived.sync.deletedAt);
    const batch = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/batch", headers: adminHeaders,
      payload: { cases: [edited(post.json().sync.syncVersion, null)] }
    });
    expect(batch.json().accepted[0].sync.deletedAt).toBe(archived.sync.deletedAt);
    const put = await writes[0][1](app, edited((await store.getCase(caseId))!.sync.syncVersion, null));
    expect(put).toBe(404);
    expect((await store.listAuditEvents(caseId)).filter((event) => event.action === "soft_restore")).toEqual([]);
    await app.close();
  });
});
