import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

// ─── Synthetic actors ─────────────────────────────────────────────────────────

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer@example.invalid",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator@example.invalid",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin@example.invalid",
  "x-dev-role": "admin"
};

// ─── Synthetic payloads ───────────────────────────────────────────────────────

function syntheticDoctorContactEnvelope(overrides: Record<string, unknown> = {}) {
  const id = "00000000-0000-0000-0001-000000000001";
  return {
    contractVersion: 1 as const,
    recordType: "doctorContact" as const,
    record: {
      id,
      doctorDisplayName: "Dr Synthetic",
      emailTo: "dr.synthetic@example.invalid",
      emailCC: null,
      sendDailyReport: false,
      preferredTimezone: "America/Chicago",
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z"
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone" as const,
      sourceDeviceId: "synthetic-device-001",
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

function syntheticDoctorContactBatch(envelopes: unknown[] = [syntheticDoctorContactEnvelope()]) {
  return { doctorContacts: envelopes };
}

function syntheticPendingReviewBatch(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1 as const,
    recordType: "pendingReviewProjection" as const,
    deviceId: "synthetic-device-001",
    capturedAt: "2026-06-01T10:00:00.000Z",
    items: [
      {
        stableId: "00000000-0000-0000-0002-000000000001",
        conflictingFields: ["status"],
        serverSyncVersion: 2,
        clientBaseSyncVersion: 1,
        reason: "local_changes_pending" as const,
        detectedAt: "2026-06-01T10:00:00.000Z",
        deviceId: "synthetic-device-001"
      }
    ],
    ...overrides
  };
}

// ─── Config flag tests ────────────────────────────────────────────────────────

describe("device record sync config flags", () => {
  it("loads doctorContactSyncEnabled as false by default", () => {
    expect(loadConfig({}).doctorContactSyncEnabled).toBe(false);
    expect(loadConfig({ DOCTOR_CONTACT_SYNC_ENABLED: "true" }).doctorContactSyncEnabled).toBe(true);
    expect(loadConfig({ DOCTOR_CONTACT_SYNC_ENABLED: "false" }).doctorContactSyncEnabled).toBe(false);
  });

  it("loads pendingReviewSyncEnabled as false by default", () => {
    expect(loadConfig({}).pendingReviewSyncEnabled).toBe(false);
    expect(loadConfig({ PENDING_REVIEW_SYNC_ENABLED: "true" }).pendingReviewSyncEnabled).toBe(true);
    expect(loadConfig({ PENDING_REVIEW_SYNC_ENABLED: "false" }).pendingReviewSyncEnabled).toBe(false);
  });
});

// ─── Doctor Contact routes ────────────────────────────────────────────────────

describe("doctor contact sync routes (disabled by default)", () => {
  it("returns 404 for all roles on POST /v1/sync/doctor-contacts/push while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/doctor-contacts/push",
        headers,
        payload: syntheticDoctorContactBatch()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 for all roles on GET /v1/sync/doctor-contacts while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/sync/doctor-contacts", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("doctor contact sync routes (enabled)", () => {
  it("requires operator or higher for POST push (viewer is rejected with 403)", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: viewerHeaders,
      payload: syntheticDoctorContactBatch()
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a valid doctor contact batch as operator", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }), store });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: syntheticDoctorContactBatch()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ upserted: 1 });
  });

  it("idempotent: pushing the same batch twice yields the same state", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }), store });
    const batch = syntheticDoctorContactBatch();

    await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: batch
    });
    await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: batch
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/doctor-contacts",
      headers: viewerHeaders
    });
    expect(listResponse.statusCode).toBe(200);
    const { doctorContacts } = listResponse.json();
    expect(doctorContacts).toHaveLength(1);
    expect(doctorContacts[0].sync.stableId).toBe("00000000-0000-0000-0001-000000000001");
  });

  it("viewer can GET /v1/sync/doctor-contacts when enabled", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: syntheticDoctorContactBatch()
    });

    const response = await app.inject({
      method: "GET",
      url: "/v1/sync/doctor-contacts",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().doctorContacts).toHaveLength(1);
  });

  it("rejects a batch missing doctorContacts field with 400", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: { notDoctorContacts: [] }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects a batch with an excluded field in the record with 400", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const envelope = syntheticDoctorContactEnvelope();
    (envelope.record as Record<string, unknown>)["forbiddenPayloadField"] = "sensitive";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: syntheticDoctorContactBatch([envelope])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects a batch with an excluded field in the sync envelope with 400", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const envelope = syntheticDoctorContactEnvelope();
    (envelope.sync as Record<string, unknown>)["extraSyncField"] = "should-be-rejected";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: syntheticDoctorContactBatch([envelope])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects an empty doctorContacts array with 400 (min 1)", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: syntheticDoctorContactBatch([])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("does not echo back payload content in error responses", async () => {
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/doctor-contacts/push",
      headers: operatorHeaders,
      payload: { notDoctorContacts: ["sensitive-payload-token-do-not-echo"] }
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain("sensitive-payload-token-do-not-echo");
  });
});

// ─── Pending Review routes ────────────────────────────────────────────────────

describe("pending review sync routes (disabled by default)", () => {
  it("returns 404 for all roles on POST /v1/sync/pending-reviews/push while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/pending-reviews/push",
        headers,
        payload: syntheticPendingReviewBatch()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 for all roles on GET /v1/sync/pending-reviews while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/sync/pending-reviews", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("pending review sync routes (enabled)", () => {
  it("requires operator or higher for POST push (viewer is rejected with 403)", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: viewerHeaders,
      payload: syntheticPendingReviewBatch()
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a valid pending review batch as operator", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: syntheticPendingReviewBatch()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ replaced: true });
  });

  it("viewer can GET /v1/sync/pending-reviews when enabled", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: syntheticPendingReviewBatch()
    });

    const response = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
    const { pendingReviews } = response.json();
    expect(pendingReviews).toHaveLength(1);
    expect(pendingReviews[0].deviceId).toBe("synthetic-device-001");
  });

  it("device projection replacement: a second push from the same device replaces the first", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    const firstBatch = syntheticPendingReviewBatch({
      items: [
        {
          stableId: "00000000-0000-0000-0002-000000000001",
          conflictingFields: ["status"],
          serverSyncVersion: 1,
          clientBaseSyncVersion: 0,
          reason: "local_changes_pending",
          detectedAt: "2026-06-01T10:00:00.000Z",
          deviceId: "synthetic-device-001"
        }
      ]
    });
    const secondBatch = syntheticPendingReviewBatch({
      capturedAt: "2026-06-01T11:00:00.000Z",
      items: [
        {
          stableId: "00000000-0000-0000-0002-000000000002",
          conflictingFields: [],
          serverSyncVersion: 3,
          clientBaseSyncVersion: 2,
          reason: "server_change_after_push",
          detectedAt: "2026-06-01T11:00:00.000Z",
          deviceId: "synthetic-device-001"
        }
      ]
    });

    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: firstBatch
    });
    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: secondBatch
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews",
      headers: viewerHeaders
    });
    const { pendingReviews } = listResponse.json();
    // still only one projection for this device
    expect(pendingReviews).toHaveLength(1);
    // projection reflects the second batch
    expect(pendingReviews[0].batch.items[0].stableId).toBe("00000000-0000-0000-0002-000000000002");
  });

  it("empty items array clears the device projection", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: syntheticPendingReviewBatch()
    });

    const clearBatch = syntheticPendingReviewBatch({ items: [] });
    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: clearBatch
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews",
      headers: viewerHeaders
    });
    const { pendingReviews } = listResponse.json();
    expect(pendingReviews).toHaveLength(1);
    expect(pendingReviews[0].batch.items).toHaveLength(0);
  });

  it("two devices produce two separate projections", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: syntheticPendingReviewBatch({ deviceId: "synthetic-device-001" })
    });
    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: syntheticPendingReviewBatch({ deviceId: "synthetic-device-002" })
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews",
      headers: viewerHeaders
    });
    const { pendingReviews } = listResponse.json();
    expect(pendingReviews).toHaveLength(2);
    const deviceIds = pendingReviews.map((p: { deviceId: string }) => p.deviceId).sort();
    expect(deviceIds).toEqual(["synthetic-device-001", "synthetic-device-002"]);
  });

  it("rejects a batch missing required fields with 400", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: { deviceId: "synthetic-device-001" }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects a batch with an excluded field (e.g. recordPayload) in an item with 400", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const batch = syntheticPendingReviewBatch();
    (batch.items[0] as Record<string, unknown>)["recordPayload"] = "should-be-rejected";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: batch
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("does not echo back payload content in error responses", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/push",
      headers: operatorHeaders,
      payload: { recordPayload: "do-not-echo-sensitive-payload" }
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain("do-not-echo-sensitive-payload");
  });
});

// ─── Resolution-request stubs ─────────────────────────────────────────────────

describe("resolution-request stub routes (always 404)", () => {
  for (const url of [
    "/v1/sync/pending-reviews/resolution-requests",
    "/v1/sync/pending-reviews/00000000-0000-0000-0002-000000000001/resolution"
  ]) {
    it(`POST ${url} returns 404 even when pending-review sync is enabled`, async () => {
      const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
      const response = await app.inject({
        method: "POST",
        url,
        headers: operatorHeaders,
        payload: {}
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    });
  }
});
