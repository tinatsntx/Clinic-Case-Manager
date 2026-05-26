import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CDLCaseSyncEnvelope } from "../src/types";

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

function appWithSeed(overrides = {}) {
  return buildApp({
    config: testConfig(overrides),
    store: new MemoryCaseStore(syntheticSeedCases)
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

describe("sync backend API", () => {
  it("returns health without auth", async () => {
    const app = appWithSeed();
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, service: "clinic-case-manager-sync-backend" });
    await app.close();
  });

  it("requires auth when dev auth is disabled", async () => {
    const app = appWithSeed({
      devAuthEnabled: false,
      syncApiToken: "test-production-token-value"
    });
    const response = await app.inject({ method: "GET", url: "/v1/cdl-cases" });
    expect(response.statusCode).toBe(401);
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
