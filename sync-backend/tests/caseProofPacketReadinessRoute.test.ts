import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { CDLCaseRecord, CDLCaseSyncEnvelope, Role } from "../src/types";

const caseId = "00000000-0000-0000-0000-000000000801";
const missingCaseId = "00000000-0000-0000-0000-000000000899";
const token = "packet-readiness-route-token";

function cdlCase(overrides: Partial<CDLCaseRecord> = {}): CDLCaseRecord {
  return {
    id: caseId,
    caseDate: "2026-07-26T15:00:00.000Z",
    direction: "Outgoing",
    status: "at-CDL",
    providerName: "Provider Raw Sentinel 801",
    patientIdentifier: "PATIENT-RAW-SENTINEL-801",
    caseType: "Single Crown",
    priority: "routine",
    labName: "Lab Raw Sentinel 801",
    doctorCaseId: "Doctor Case Raw Sentinel 801",
    digitalCase: true,
    deliveryMode: "Delivery Raw Sentinel 801",
    product: "Product Raw Sentinel 801",
    tooth: "Tooth Raw Sentinel 801",
    shade: "Shade Raw Sentinel 801",
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: "2026-08-04T15:00:00.000Z",
    nextWalkoverDate: null,
    sentToCdlAt: null,
    receivedFromCdlAt: null,
    completedAt: null,
    cdlLastStatusRequestSentAt: null,
    cdlFollowUpResponseSummary: "Notes Raw Sentinel 801",
    cdlPromisedReturnDate: null,
    cdlFollowUpAfterDate: null,
    cdlFollowUpRecordedAt: null,
    needsReview: false,
    ...overrides
  };
}

function envelope(recordOverrides: Partial<CDLCaseRecord> = {}): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: cdlCase(recordOverrides),
    sync: {
      stableId: caseId,
      syncVersion: 1,
      createdAt: "2026-07-26T15:00:00.000Z",
      updatedAt: "2026-07-26T15:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: null,
      updatedByUserId: "readiness-seed",
      conflict: null
    }
  };
}

function roleHeaders(role: Role) {
  return {
    "x-dev-user": `packet-readiness-${role}`,
    "x-dev-role": role
  };
}

describe("CaseProof packet readiness route", () => {
  it("is absent before authentication when the feature flag is off", async () => {
    const app = buildApp({
      config: testConfig({
        devAuthEnabled: false,
        syncApiToken: token,
        caseProofPacketReadinessEnabled: false
      }),
      store: new MemoryCaseStore([envelope()])
    });
    const url = `/v1/caseproof/cases/${caseId}/readiness`;

    const unauthenticated = await app.inject({ method: "GET", url });
    const authenticated = await app.inject({
      method: "GET",
      url,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(unauthenticated.statusCode).toBe(404);
    expect(unauthenticated.json()).toEqual({ error: "not_found" });
    expect(authenticated.statusCode).toBe(404);
    expect(authenticated.json()).toEqual({ error: "not_found" });
    await app.close();
  });

  it("requires viewer authentication when the feature flag is on", async () => {
    const app = buildApp({
      config: testConfig({
        devAuthEnabled: false,
        syncApiToken: token,
        caseProofPacketReadinessEnabled: true
      }),
      store: new MemoryCaseStore([envelope()])
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/caseproof/cases/${caseId}/readiness`
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "authentication_required" });
    await app.close();
  });

  it.each<Role>(["viewer", "operator", "admin"])("allows %s read access", async (role) => {
    const store = new MemoryCaseStore([envelope()]);
    const app = buildApp({
      config: testConfig({ caseProofPacketReadinessEnabled: true }),
      store
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/caseproof/cases/${caseId}/readiness`,
      headers: roleHeaders(role)
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      contractVersion: 1,
      caseId,
      templateKey: "single_crown",
      templateLabel: "Single Crown",
      status: "needs_confirmation",
      ready: false
    });
    expect(await store.listAuditEvents()).toEqual([]);
    await app.close();
  });

  it("returns 404 for a missing case and 400 for an invalid case ID", async () => {
    const app = buildApp({
      config: testConfig({ caseProofPacketReadinessEnabled: true }),
      store: new MemoryCaseStore()
    });

    const missing = await app.inject({
      method: "GET",
      url: `/v1/caseproof/cases/${missingCaseId}/readiness`,
      headers: roleHeaders("viewer")
    });
    const invalid = await app.inject({
      method: "GET",
      url: "/v1/caseproof/cases/not-a-uuid/readiness",
      headers: roleHeaders("viewer")
    });

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "not_found" });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: "validation_failed" });
    await app.close();
  });

  it("returns checklist metadata only and omits raw case and patient values", async () => {
    const app = buildApp({
      config: testConfig({ caseProofPacketReadinessEnabled: true }),
      store: new MemoryCaseStore([envelope()])
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/caseproof/cases/${caseId}/readiness`,
      headers: roleHeaders("viewer")
    });
    const body = response.json();
    const serialized = JSON.stringify(body);

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(Object.keys(body)).toEqual([
      "contractVersion",
      "caseId",
      "templateKey",
      "templateLabel",
      "status",
      "ready",
      "counts",
      "items"
    ]);
    expect(Object.keys(body.items[0])).toEqual([
      "key",
      "label",
      "importance",
      "evidenceKind",
      "status",
      "blocking"
    ]);
    for (const rawValue of [
      "Provider Raw Sentinel 801",
      "PATIENT-RAW-SENTINEL-801",
      "Lab Raw Sentinel 801",
      "Doctor Case Raw Sentinel 801",
      "Delivery Raw Sentinel 801",
      "Product Raw Sentinel 801",
      "Tooth Raw Sentinel 801",
      "Shade Raw Sentinel 801",
      "Notes Raw Sentinel 801"
    ]) {
      expect(serialized).not.toContain(rawValue);
    }
    for (const forbiddenKey of [
      "record",
      "sync",
      "patientIdentifier",
      "providerName",
      "shade",
      "notes",
      "photos",
      "attachments"
    ]) {
      expect(body).not.toHaveProperty(forbiddenKey);
    }
    await app.close();
  });
});
