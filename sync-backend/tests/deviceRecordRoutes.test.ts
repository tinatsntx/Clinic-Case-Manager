import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import { operationalAssetEnvelopeSchema } from "../src/validation/operationalAsset";
import { patientEnvelopeSchema } from "../src/validation/patient";
import { taskItemEnvelopeSchema } from "../src/validation/taskItem";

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
    expect(response.json()).toMatchObject({ upserted: 1, accepted: [{ status: "upserted", syncVersion: 1 }], conflicts: [], rejected: [] });
  });

  it("a repeated legacy base-zero push leaves the same projection in place", async () => {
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
    const app = buildApp({ config: testConfig({ doctorContactSyncEnabled: true, deviceRecordPushAdvertised: true }), store });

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
    expect(response.json().pushContract).toBe("version-checked-v1");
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

// ─── Patient routes ───────────────────────────────────────────────────────────

function syntheticPatientEnvelope(overrides: Record<string, unknown> = {}) {
  const id = "00000000-0000-0000-0003-000000000001";
  return {
    contractVersion: 1 as const,
    recordType: "patient" as const,
    record: {
      id,
      last4: "S0000",
      riskLevel: "low" as const,
      displayKey: "SYNTHETIC S0000",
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

function syntheticPatientBatch(envelopes: unknown[] = [syntheticPatientEnvelope()]) {
  return { patients: envelopes };
}

describe("patient sync config flags", () => {
  it("loads patientSyncEnabled as false by default", () => {
    expect(loadConfig({}).patientSyncEnabled).toBe(false);
    expect(loadConfig({ PATIENT_SYNC_ENABLED: "true" }).patientSyncEnabled).toBe(true);
    expect(loadConfig({ PATIENT_SYNC_ENABLED: "false" }).patientSyncEnabled).toBe(false);
  });
});

describe("patient sync routes (disabled by default)", () => {
  it("returns 404 for all roles on POST /v1/sync/patients/push while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/patients/push",
        headers,
        payload: syntheticPatientBatch()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 for all roles on GET /v1/sync/patients while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/sync/patients", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("patient sync routes (enabled)", () => {
  it("requires operator or higher for POST push (viewer is rejected with 403)", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/patients/push",
      headers: viewerHeaders,
      payload: syntheticPatientBatch()
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a legacy non-four-digit last4 in a phone patient batch", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/patients/push",
      headers: operatorHeaders,
      payload: syntheticPatientBatch()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      upserted: 1,
      accepted: [{ stableId: syntheticPatientEnvelope().sync.stableId, syncVersion: 1, status: "upserted" }],
      conflicts: [],
      rejected: []
    });
    expect((await store.getPatient(syntheticPatientEnvelope().sync.stableId))?.record.last4).toBe("S0000");
  });

  it("accepts identical patient content at the current base as unchanged", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const batch = syntheticPatientBatch();

    await app.inject({ method: "POST", url: "/v1/sync/patients/push", headers: operatorHeaders, payload: batch });
    const [patient] = batch.patients;
    const repeat = await app.inject({
      method: "POST", url: "/v1/sync/patients/push", headers: operatorHeaders,
      payload: { patients: [{ ...patient, sync: { ...patient.sync, baseSyncVersion: 1 } }] }
    });
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({
      upserted: 0,
      accepted: [{ stableId: patient.sync.stableId, syncVersion: 1, status: "unchanged" }],
      conflicts: [],
      rejected: []
    });

    const listResponse = await app.inject({ method: "GET", url: "/v1/sync/patients", headers: viewerHeaders });
    expect(listResponse.statusCode).toBe(200);
    const { patients } = listResponse.json();
    expect(patients).toHaveLength(1);
    expect(patients[0].sync.stableId).toBe("00000000-0000-0000-0003-000000000001");
  });

  it("viewer can GET /v1/sync/patients when enabled", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/patients/push",
      headers: operatorHeaders,
      payload: syntheticPatientBatch()
    });

    const response = await app.inject({ method: "GET", url: "/v1/sync/patients", headers: viewerHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().patients).toHaveLength(1);
    expect(response.json().pushContract).toBe("version-checked-v1");
  });

  it("derives patient rows from synced CDL cases when the patient table is empty", async () => {
    const app = buildApp({
      config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }),
      store: new MemoryCaseStore(syntheticSeedCases)
    });

    const response = await app.inject({ method: "GET", url: "/v1/sync/patients", headers: viewerHeaders });
    expect(response.statusCode).toBe(200);

    const { patients } = response.json();
    expect(patients.map((item: { record: { displayKey: string } }) => item.record.displayKey)).toEqual(
      expect.arrayContaining(["SYNTHETIC, S0000", "SYNTHETIC, S0001", "SYNTHETIC, S0002"])
    );
    expect(patients[0].record.riskLevel).toBe("low");
    expect(patients[0].sync.syncVersion).toBe(0);
    expect(patients[0].sync.updateSource).toBe("backend-import");
    expect(response.json().pushContract).toBe("version-checked-v1");
    expect(patients[0].sync.lastSyncedAt).toBeNull();
    expect(patients[0].sync.sourceDeviceId).toBeNull();
    expect(patients[0].sync.conflict).toBeNull();
  });

  it("derives patient rows from active legacy CDL cases that omit deletedAt", async () => {
    const legacySeedCases = syntheticSeedCases.map((item) => {
      const copy = { ...item, sync: { ...item.sync } };
      delete (copy.sync as Record<string, unknown>).deletedAt;
      return copy;
    });
    const app = buildApp({
      config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }),
      store: new MemoryCaseStore(legacySeedCases)
    });

    const response = await app.inject({ method: "GET", url: "/v1/sync/patients", headers: viewerHeaders });
    expect(response.statusCode).toBe(200);

    const { patients } = response.json();
    expect(patients.map((item: { record: { displayKey: string } }) => item.record.displayKey)).toEqual(
      expect.arrayContaining(["SYNTHETIC, S0000", "SYNTHETIC, S0001", "SYNTHETIC, S0002"])
    );
    expect(patients.every((item: { sync: { deletedAt: string | null } }) => item.sync.deletedAt === null)).toBe(true);
  });

  it("rejects a patient batch with excluded field fullName with 400", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const envelope = syntheticPatientEnvelope();
    (envelope.record as Record<string, unknown>)["fullName"] = "SYNTHETIC PATIENT NAME";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/patients/push",
      headers: operatorHeaders,
      payload: syntheticPatientBatch([envelope])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects an empty patients array with 400 (min 1)", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/patients/push",
      headers: operatorHeaders,
      payload: syntheticPatientBatch([])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });
});

// ─── TaskItem routes ──────────────────────────────────────────────────────────

function syntheticTaskItemEnvelope(overrides: Record<string, unknown> = {}) {
  const id = "00000000-0000-0000-0004-000000000001";
  return {
    contractVersion: 1 as const,
    recordType: "taskItem" as const,
    record: {
      id,
      patientId: null,
      dueDate: null,
      status: "pending" as const,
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

function syntheticTaskItemBatch(envelopes: unknown[] = [syntheticTaskItemEnvelope()]) {
  return { taskItems: envelopes };
}

describe("task-item sync config flags", () => {
  it("loads taskItemSyncEnabled as false by default", () => {
    expect(loadConfig({}).taskItemSyncEnabled).toBe(false);
    expect(loadConfig({ TASK_ITEM_SYNC_ENABLED: "true" }).taskItemSyncEnabled).toBe(true);
    expect(loadConfig({ TASK_ITEM_SYNC_ENABLED: "false" }).taskItemSyncEnabled).toBe(false);
  });
});

describe("task-item sync routes (disabled by default)", () => {
  it("returns 404 for all roles on POST /v1/sync/task-items/push while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/task-items/push",
        headers,
        payload: syntheticTaskItemBatch()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 for all roles on GET /v1/sync/task-items while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/sync/task-items", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("task-item sync routes (enabled)", () => {
  it("requires operator or higher for POST push (viewer is rejected with 403)", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items/push",
      headers: viewerHeaders,
      payload: syntheticTaskItemBatch()
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a valid task-item batch as operator", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items/push",
      headers: operatorHeaders,
      payload: syntheticTaskItemBatch()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      upserted: 1,
      accepted: [{ stableId: syntheticTaskItemEnvelope().sync.stableId, syncVersion: 1, status: "upserted" }],
      conflicts: [],
      rejected: []
    });
  });

  it("accepts identical task-item content at the current base as unchanged", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const batch = syntheticTaskItemBatch();

    await app.inject({ method: "POST", url: "/v1/sync/task-items/push", headers: operatorHeaders, payload: batch });
    const [taskItem] = batch.taskItems;
    const repeat = await app.inject({
      method: "POST", url: "/v1/sync/task-items/push", headers: operatorHeaders,
      payload: { taskItems: [{ ...taskItem, sync: { ...taskItem.sync, baseSyncVersion: 1 } }] }
    });
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({
      upserted: 0,
      accepted: [{ stableId: taskItem.sync.stableId, syncVersion: 1, status: "unchanged" }],
      conflicts: [],
      rejected: []
    });

    const listResponse = await app.inject({ method: "GET", url: "/v1/sync/task-items", headers: viewerHeaders });
    expect(listResponse.statusCode).toBe(200);
    const { taskItems } = listResponse.json();
    expect(taskItems).toHaveLength(1);
    expect(taskItems[0].sync.stableId).toBe("00000000-0000-0000-0004-000000000001");
  });

  it("viewer can GET /v1/sync/task-items when enabled", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items/push",
      headers: operatorHeaders,
      payload: syntheticTaskItemBatch()
    });

    const response = await app.inject({ method: "GET", url: "/v1/sync/task-items", headers: viewerHeaders });
    expect(response.statusCode).toBe(200);
    expect(response.json().taskItems).toHaveLength(1);
    expect(response.json().pushContract).toBe("version-checked-v1");
  });

  it("rejects a task-item batch with excluded field title with 400", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const envelope = syntheticTaskItemEnvelope();
    (envelope.record as Record<string, unknown>)["title"] = "Sensitive task title";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items/push",
      headers: operatorHeaders,
      payload: syntheticTaskItemBatch([envelope])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects an empty taskItems array with 400 (min 1)", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items/push",
      headers: operatorHeaders,
      payload: syntheticTaskItemBatch([])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });
});

// ─── OperationalAsset routes ──────────────────────────────────────────────────

function syntheticOperationalAssetEnvelope(overrides: Record<string, unknown> = {}) {
  const id = "00000000-0000-0000-0005-000000000001";
  return {
    contractVersion: 1 as const,
    recordType: "operationalAsset" as const,
    record: {
      id,
      templateKey: null,
      name: "Synthetic Scanner",
      categoryKey: "scanner" as const,
      statusKey: "active" as const,
      manufacturer: null,
      modelName: null,
      serialNumber: null,
      assetTag: null,
      location: null,
      systemURL: null,
      vendorName: null,
      installedAt: null,
      calibrationDueAt: null,
      preventiveMaintenanceDueAt: null,
      serviceFollowUpAt: null,
      warrantyExpiresAt: null,
      licenseRenewsAt: null,
      recordReviewDueAt: null,
      serviceTicketReference: null,
      repeatedIssueCount: 0,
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

function syntheticOperationalAssetBatch(envelopes: unknown[] = [syntheticOperationalAssetEnvelope()]) {
  return { operationalAssets: envelopes };
}

describe("operational-asset sync config flags", () => {
  it("loads operationalAssetSyncEnabled as false by default", () => {
    expect(loadConfig({}).operationalAssetSyncEnabled).toBe(false);
    expect(loadConfig({ OPERATIONAL_ASSET_SYNC_ENABLED: "true" }).operationalAssetSyncEnabled).toBe(true);
    expect(loadConfig({ OPERATIONAL_ASSET_SYNC_ENABLED: "false" }).operationalAssetSyncEnabled).toBe(false);
  });
});

describe("operational-asset sync routes (disabled by default)", () => {
  it("returns 404 for all roles on POST /v1/sync/operational-assets/push while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/operational-assets/push",
        headers,
        payload: syntheticOperationalAssetBatch()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("returns 404 for all roles on GET /v1/sync/operational-assets while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/sync/operational-assets", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("operational-asset sync routes (enabled)", () => {
  it("requires operator or higher for POST push (viewer is rejected with 403)", async () => {
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: viewerHeaders,
      payload: syntheticOperationalAssetBatch()
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a valid operational-asset batch as operator", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: syntheticOperationalAssetBatch()
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ upserted: 1, accepted: [{ status: "upserted", syncVersion: 1 }], conflicts: [], rejected: [] });
  });

  it("idempotent: pushing the same operational-asset batch twice yields the same state", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
    const batch = syntheticOperationalAssetBatch();

    await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: batch
    });
    await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: batch
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/operational-assets",
      headers: viewerHeaders
    });
    expect(listResponse.statusCode).toBe(200);
    const { operationalAssets } = listResponse.json();
    expect(operationalAssets).toHaveLength(1);
    expect(operationalAssets[0].sync.stableId).toBe("00000000-0000-0000-0005-000000000001");
  });

  it("viewer can GET /v1/sync/operational-assets when enabled", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }), store });

    await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: syntheticOperationalAssetBatch()
    });

    const response = await app.inject({
      method: "GET",
      url: "/v1/sync/operational-assets",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().operationalAssets).toHaveLength(1);
    expect(response.json().pushContract).toBe("version-checked-v1");
  });

  it("rejects an operational-asset batch with excluded field notes with 400", async () => {
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const envelope = syntheticOperationalAssetEnvelope();
    (envelope.record as Record<string, unknown>)["notes"] = "Sensitive internal note";
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: syntheticOperationalAssetBatch([envelope])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects an empty operationalAssets array with 400 (min 1)", async () => {
    const app = buildApp({ config: testConfig({ operationalAssetSyncEnabled: true, deviceRecordPushAdvertised: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/operational-assets/push",
      headers: operatorHeaders,
      payload: syntheticOperationalAssetBatch([])
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });
});

describe.each([
  {
    resource: "patients", key: "patients", flag: "patientSyncEnabled", list: "listPatients",
    makeBatch: syntheticPatientBatch, envelopeSchema: patientEnvelopeSchema
  },
  {
    resource: "task-items", key: "taskItems", flag: "taskItemSyncEnabled", list: "listTaskItems",
    makeBatch: syntheticTaskItemBatch, envelopeSchema: taskItemEnvelopeSchema
  },
  {
    resource: "operational-assets", key: "operationalAssets", flag: "operationalAssetSyncEnabled", list: "listOperationalAssets",
    makeBatch: syntheticOperationalAssetBatch, envelopeSchema: operationalAssetEnvelopeSchema
  }
] as const)("$resource push contract marker", ({ resource, key, flag, list, makeBatch, envelopeSchema }) => {
  const listUrl = `/v1/sync/${resource}`;
  const pushUrl = `${listUrl}/push`;

  it.each([
    ["marked", { pushContract: "version-checked-v1" }],
    ["unmarked", {}]
  ])("writes a valid %s batch", async (_kind, fields) => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ [flag]: true, deviceRecordPushAdvertised: true }), store });
    try {
      const response = await app.inject({
        method: "POST", url: pushUrl, headers: operatorHeaders, payload: { ...makeBatch(), ...fields }
      });
      expect(response.statusCode).toBe(200);
      const [row] = await store[list](true);
      expect(row.sync.syncVersion).toBe(1);
      expect(response.json()).toEqual({
        upserted: 1,
        accepted: [{ stableId: row.sync.stableId, syncVersion: 1, status: "upserted" }],
        conflicts: [],
        rejected: []
      });
    } finally {
      await app.close();
    }
  });

  it("rejects an unrecognized marker before writing", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ [flag]: true, deviceRecordPushAdvertised: true }), store });
    try {
      const response = await app.inject({
        method: "POST", url: pushUrl, headers: operatorHeaders,
        payload: { ...makeBatch(), pushContract: "version-checked-v2" }
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_body" });
      expect(await store[list](true)).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("rejects a marked batch before writing when the store lacks the version-checked writer", async () => {
    const store = new MemoryCaseStore();
    Object.defineProperty(store, "applyDeviceRecordPushWrite", { value: undefined });
    const app = buildApp({ config: testConfig({ [flag]: true, deviceRecordPushAdvertised: true }), store });
    try {
      const listResponse = await app.inject({ method: "GET", url: listUrl, headers: viewerHeaders });
      expect(listResponse.statusCode).toBe(200);
      expect(listResponse.json()).not.toHaveProperty("pushContract");

      const response = await app.inject({
        method: "POST", url: pushUrl, headers: operatorHeaders,
        payload: { ...makeBatch(), pushContract: "version-checked-v1" }
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_body" });
      expect(await store[list](true)).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("is rejected as an unknown key by the 7ce4d0bd batch schema", () => {
    // The archived schemas used the shared envelopes and only the strict array field.
    const rollbackSchema = z.object({ [key]: z.array(envelopeSchema).min(1).max(50) }).strict();
    const batch = makeBatch();
    expect(rollbackSchema.safeParse(batch).success).toBe(true);
    const result = rollbackSchema.safeParse({ ...batch, pushContract: "version-checked-v1" });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ code: "unrecognized_keys", keys: ["pushContract"], path: [] })
    ]);
  });
});

// ─── Resolution-request routes ───────────────────────────────────────────────

function syntheticResolutionRequest(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1 as const,
    recordType: "pendingReviewResolutionRequest" as const,
    stableId: "00000000-0000-0000-0002-000000000001",
    choice: "use-iphone" as const,
    requestedAt: "2026-06-10T13:05:00.000Z",
    requestedByUserId: "synthetic-operator@example.invalid",
    ...overrides
  };
}

describe("resolution-request routes (flag off → 404 for all)", () => {
  it("POST /v1/sync/pending-reviews/resolution-requests returns 404 while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/pending-reviews/resolution-requests",
        headers,
        payload: syntheticResolutionRequest()
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("GET /v1/sync/pending-reviews/resolution-requests returns 404 while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "GET",
        url: "/v1/sync/pending-reviews/resolution-requests",
        headers
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("POST /v1/sync/pending-reviews/resolution-requests/acknowledge returns 404 while disabled", async () => {
    const app = buildApp({ config: testConfig() });
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
        headers,
        payload: { stableIds: ["00000000-0000-0000-0002-000000000001"] }
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

describe("resolution-request routes (enabled) — role enforcement", () => {
  it("POST /v1/sync/pending-reviews/resolution-requests rejects viewer with 403", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: viewerHeaders,
      payload: syntheticResolutionRequest()
    });
    expect(response.statusCode).toBe(403);
  });

  it("GET /v1/sync/pending-reviews/resolution-requests allows viewer", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });
    const response = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: viewerHeaders
    });
    expect(response.statusCode).toBe(200);
  });

  it("POST /v1/sync/pending-reviews/resolution-requests/acknowledge rejects viewer with 403", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
      headers: viewerHeaders,
      payload: { stableIds: ["00000000-0000-0000-0002-000000000001"] }
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("resolution-request routes (enabled) — round-trip and idempotency", () => {
  it("valid request round-trip: post → appears in GET → acknowledge → absent from GET", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    const stableId = "00000000-0000-0000-0002-000000000001";

    // POST: save resolution request
    const postResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ stableId })
    });
    expect(postResponse.statusCode).toBe(200);
    expect(postResponse.json()).toEqual({ saved: true, stableId });

    // GET: appears in unacknowledged list
    const getResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: viewerHeaders
    });
    expect(getResponse.statusCode).toBe(200);
    expect(Object.keys(getResponse.json())).toEqual(["resolutionRequests"]);
    const { resolutionRequests } = getResponse.json();
    expect(resolutionRequests).toHaveLength(1);
    expect(resolutionRequests[0].stableId).toBe(stableId);
    expect(resolutionRequests[0].choice).toBe("use-iphone");
    expect(resolutionRequests[0].acknowledgedAt).toBeNull();

    // POST acknowledge
    const ackResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
      headers: operatorHeaders,
      payload: { stableIds: [stableId] }
    });
    expect(ackResponse.statusCode).toBe(200);
    expect(ackResponse.json()).toEqual({ acknowledged: 1 });

    // GET: absent from unacknowledged list
    const getAfterAck = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: viewerHeaders
    });
    expect(getAfterAck.statusCode).toBe(200);
    expect(getAfterAck.json().resolutionRequests).toHaveLength(0);
  });

  it("idempotent upsert: posting the same stableId twice keeps one record (last choice wins)", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    const stableId = "00000000-0000-0000-0002-000000000001";

    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ stableId, choice: "use-iphone" })
    });
    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ stableId, choice: "use-web" })
    });

    const getResponse = await app.inject({
      method: "GET",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: viewerHeaders
    });
    const { resolutionRequests } = getResponse.json();
    expect(resolutionRequests).toHaveLength(1);
    expect(resolutionRequests[0].choice).toBe("use-web");
  });

  it("rejects invalid choice with 400", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ choice: "bad-choice" })
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("rejects extra fields on resolution request with 400", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ fieldValues: { status: "completed" } })
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });

  it("acknowledge body must have stableIds array (rejects empty and missing)", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });

    const emptyResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
      headers: operatorHeaders,
      payload: { stableIds: [] }
    });
    expect(emptyResponse.statusCode).toBe(400);
    expect(emptyResponse.json()).toEqual({ error: "invalid_body" });

    const missingResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
      headers: operatorHeaders,
      payload: {}
    });
    expect(missingResponse.statusCode).toBe(400);
    expect(missingResponse.json()).toEqual({ error: "invalid_body" });
  });

  it("acknowledge body rejects more than 50 stableIds", async () => {
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }) });
    const stableIds = Array.from({ length: 51 }, (_, i) =>
      `00000000-0000-0000-0002-${i.toString().padStart(12, "0")}`
    );
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
      headers: operatorHeaders,
      payload: { stableIds }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body" });
  });
});

describe("resolution-request audit events (metadata only)", () => {
  it("audit event for web_resolution_request contains only stableId and choice in changedFields", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ pendingReviewSyncEnabled: true }), store });

    const stableId = "00000000-0000-0000-0002-000000000001";
    await app.inject({
      method: "POST",
      url: "/v1/sync/pending-reviews/resolution-requests",
      headers: operatorHeaders,
      payload: syntheticResolutionRequest({ stableId })
    });

    const auditEvents = await store.listAuditEvents(stableId);
    expect(auditEvents).toHaveLength(1);
    const event = auditEvents[0];
    expect(event.action).toBe("web_resolution_request");
    expect(event.recordId).toBe(stableId);
    // changedFields must be metadata-only: stableId and choice
    expect(event.changedFields).toEqual(["stableId", "choice"]);
    // No PHI-adjacent fields in changedFields
    for (const prohibited of ["patientIdentifier", "providerName", "caseDisplayLabel", "fieldValues"]) {
      expect(event.changedFields).not.toContain(prohibited);
    }
  });
});

describe("migration guard: migration audit constraint still passes", () => {
  it("resolution-request routes do not introduce audit actions absent from migrations 002/003/004", async () => {
    // The migrationAuditActions.test.ts covers this directly; this test confirms
    // the two new audit actions appear in the auditActions constant.
    const { auditActions } = await import("../src/types");
    expect(auditActions).toContain("iphone_pending_review_push");
    expect(auditActions).toContain("web_resolution_request");
  });
});
