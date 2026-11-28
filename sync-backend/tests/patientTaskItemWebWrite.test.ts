/**
 * Web write routes for patients and task-items:
 *   POST   /v1/sync/patients              (operator+; create)
 *   PUT    /v1/sync/patients/:stableId    (operator+; update with baseSyncVersion CAS)
 *   DELETE /v1/sync/patients/:stableId    (admin; soft-delete)
 *   POST   /v1/sync/task-items            (operator+; create)
 *   PUT    /v1/sync/task-items/:stableId  (operator+; update with baseSyncVersion CAS)
 *   DELETE /v1/sync/task-items/:stableId  (admin; soft-delete)
 *
 * All routes are gated by patientSyncEnabled / taskItemSyncEnabled flags.
 */
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

// ─── Actor headers ────────────────────────────────────────────────────────────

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

// ─── Synthetic helpers ────────────────────────────────────────────────────────

function patientId(suffix: string) {
  return `00000000-0000-0000-0003-${suffix.padStart(12, "0")}`;
}

function taskId(suffix: string) {
  return `00000000-0000-0000-0004-${suffix.padStart(12, "0")}`;
}

function syntheticPatientEnvelope(stableId: string, overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1 as const,
    recordType: "patient" as const,
    record: {
      id: stableId,
      last4: "0001",
      riskLevel: "low" as const,
      displayKey: "SYNTHETIC S0001",
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z"
    },
    sync: {
      stableId,
      syncVersion: 1,
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "web" as const,
      sourceDeviceId: null,
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

function syntheticTaskItemEnvelope(stableId: string, overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1 as const,
    recordType: "taskItem" as const,
    record: {
      id: stableId,
      patientId: null,
      dueDate: null,
      status: "pending" as const,
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z"
    },
    sync: {
      stableId,
      syncVersion: 1,
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "web" as const,
      sourceDeviceId: null,
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// PATIENT — flag-off 404 gate
// ─────────────────────────────────────────────────────────────────────────────

describe("patient web write routes — flag-off (404 for all)", () => {
  it("POST /v1/sync/patients returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig() });
    const id = patientId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "POST",
        url: "/v1/sync/patients",
        headers,
        payload: syntheticPatientEnvelope(id)
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });

  it("PUT /v1/sync/patients/:id returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const id = patientId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "PUT",
        url: `/v1/sync/patients/${id}`,
        headers,
        payload: syntheticPatientEnvelope(id)
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });

  it("DELETE /v1/sync/patients/:id returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const id = patientId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "DELETE",
        url: `/v1/sync/patients/${id}`,
        headers
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PATIENT — role enforcement
// ─────────────────────────────────────────────────────────────────────────────

describe("patient web write routes — role enforcement (flag on)", () => {
  it("POST /v1/sync/patients rejects viewer with 403", async () => {
    const id = patientId("1");
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: viewerHeaders,
      payload: syntheticPatientEnvelope(id)
    });
    expect(res.statusCode).toBe(403);
  });

  it("PUT /v1/sync/patients/:id rejects viewer with 403", async () => {
    const id = patientId("1");
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const res = await app.inject({
      method: "PUT",
      url: `/v1/sync/patients/${id}`,
      headers: viewerHeaders,
      payload: syntheticPatientEnvelope(id)
    });
    expect(res.statusCode).toBe(403);
  });

  it("DELETE /v1/sync/patients/:id rejects viewer with 403", async () => {
    const id = patientId("1");
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const res = await app.inject({
      method: "DELETE",
      url: `/v1/sync/patients/${id}`,
      headers: viewerHeaders
    });
    expect(res.statusCode).toBe(403);
  });

  it("DELETE /v1/sync/patients/:id rejects operator with 403 (admin only)", async () => {
    const id = patientId("1");
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const res = await app.inject({
      method: "DELETE",
      url: `/v1/sync/patients/${id}`,
      headers: operatorHeaders
    });
    expect(res.statusCode).toBe(403);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PATIENT — create + read-back + update + stale conflict + soft-delete
// ─────────────────────────────────────────────────────────────────────────────

describe("patient web write routes — create/update/delete round-trip", () => {
  it("POST creates a new patient and GET list shows it", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("10");

    const createRes = await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.sync.stableId).toBe(id);
    expect(created.sync.syncVersion).toBe(1);
    expect(created.sync.updateSource).toBe("web");
    expect(created.sync.deletedAt).toBeNull();

    const listRes = await app.inject({
      method: "GET",
      url: "/v1/sync/patients",
      headers: viewerHeaders
    });
    expect(listRes.statusCode).toBe(200);
    const { patients } = listRes.json();
    expect(patients).toHaveLength(1);
    expect(patients[0].sync.stableId).toBe(id);
    expect(patients[0].record.last4).toBe("0001");
  });

  it("PUT updates patient and bumps syncVersion when baseSyncVersion matches", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("20");

    // Create
    await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });

    // Update with baseSyncVersion = 1 (current syncVersion after create)
    const updatePayload = {
      ...syntheticPatientEnvelope(id),
      record: {
        id,
        last4: "0002",
        riskLevel: "high" as const,
        displayKey: "UPDATED S0002",
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z"
      },
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 1,
        updateSource: "web" as const,
        sourceDeviceId: null,
        updatedByUserId: null,
        conflict: null
      }
    };

    const updateRes = await app.inject({
      method: "PUT",
      url: `/v1/sync/patients/${id}`,
      headers: operatorHeaders,
      payload: updatePayload
    });
    expect(updateRes.statusCode).toBe(200);
    const updated = updateRes.json();
    expect(updated.sync.syncVersion).toBe(2);
    expect(updated.sync.baseSyncVersion).toBe(1);
    expect(updated.record.riskLevel).toBe("high");
    expect(updated.record.last4).toBe("0002");
  });

  it.each(["000", "00000", "TEST", "    ", "00 1", " 0001 ", "0001\n", "\uFF10\uFF10\uFF10\uFF11", "0000000000"])(
    "rejects web patient last4 %j before POST or PUT writes",
    async (last4) => {
      const store = new MemoryCaseStore();
      const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
      const id = patientId("25");
      const valid = syntheticPatientEnvelope(id);
      const invalid = { ...valid, record: { ...valid.record, last4 } };

      const createRejected = await app.inject({
        method: "POST",
        url: "/v1/sync/patients",
        headers: operatorHeaders,
        payload: invalid
      });
      expect(createRejected.statusCode).toBe(400);
      expect(createRejected.json()).toEqual({ error: "invalid_body" });
      expect(await store.getPatient(id)).toBeNull();
      expect(await store.listAuditEvents(id)).toHaveLength(0);

      const created = await app.inject({
        method: "POST",
        url: "/v1/sync/patients",
        headers: operatorHeaders,
        payload: valid
      });
      expect(created.statusCode).toBe(201);
      const saved = await store.getPatient(id);

      const updateRejected = await app.inject({
        method: "PUT",
        url: `/v1/sync/patients/${id}`,
        headers: operatorHeaders,
        payload: { ...invalid, sync: { ...invalid.sync, baseSyncVersion: 1 } }
      });
      expect(updateRejected.statusCode).toBe(400);
      expect(updateRejected.json()).toEqual({ error: "invalid_body" });
      expect(await store.getPatient(id)).toEqual(saved);
      expect(await store.listAuditEvents(id)).toHaveLength(1);
    }
  );

  it("PUT with stale baseSyncVersion returns 409 sync conflict", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("30");

    // Create (syncVersion becomes 1)
    await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });

    // Send update with stale baseSyncVersion = 0 (should be 1)
    const stalePayload = {
      ...syntheticPatientEnvelope(id),
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 0,
        updateSource: "web" as const,
        sourceDeviceId: null,
        updatedByUserId: null,
        conflict: null
      }
    };
    const conflictRes = await app.inject({
      method: "PUT",
      url: `/v1/sync/patients/${id}`,
      headers: operatorHeaders,
      payload: stalePayload
    });
    expect(conflictRes.statusCode).toBe(409);
    const body = conflictRes.json();
    expect(body.code).toBe("sync_conflict");
    expect(body.stableId).toBe(id);
    expect(body.serverSyncVersion).toBe(1);
    expect(body.clientBaseSyncVersion).toBe(0);
    expect(body.resolutionRequired).toBe(true);
    expect(body.serverRecord).toBeDefined();
    expect(body.attemptedRecord).toBeDefined();
  });

  it("DELETE soft-deletes patient and it is hidden from default list", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("40");

    await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });

    const deleteRes = await app.inject({
      method: "DELETE",
      url: `/v1/sync/patients/${id}`,
      headers: adminHeaders
    });
    expect(deleteRes.statusCode).toBe(200);
    const deleted = deleteRes.json();
    expect(deleted.sync.deletedAt).not.toBeNull();
    expect(deleted.sync.syncVersion).toBe(2);

    // Default list should not include deleted records
    const listRes = await app.inject({
      method: "GET",
      url: "/v1/sync/patients",
      headers: viewerHeaders
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().patients).toHaveLength(0);

    const updateDeleted = await app.inject({
      method: "PUT",
      url: `/v1/sync/patients/${id}`,
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });
    const deleteAgain = await app.inject({
      method: "DELETE",
      url: `/v1/sync/patients/${id}`,
      headers: adminHeaders
    });
    for (const res of [updateDeleted, deleteAgain]) {
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "record_deleted" });
    }
  });

  it.each(["PUT", "DELETE"] as const)("%s on an absent patient returns record_deleted", async (method) => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("50");

    const res = await app.inject({
      method,
      url: `/v1/sync/patients/${id}`,
      headers: method === "PUT" ? operatorHeaders : adminHeaders,
      payload: method === "PUT" ? syntheticPatientEnvelope(id) : undefined
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "record_deleted" });
  });

  it("PUT with a mismatched patient ID returns not_found", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const res = await app.inject({
      method: "PUT",
      url: `/v1/sync/patients/${patientId("50")}`,
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(patientId("51"))
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "not_found" });
  });

  it("POST with non-web updateSource returns 400", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("60");
    const payload = syntheticPatientEnvelope(id, {
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T10:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 0,
        updateSource: "iphone",
        sourceDeviceId: "device-001",
        updatedByUserId: null,
        conflict: null
      }
    });
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "invalid_body" });
  });

  it("POST with excluded PHI field fullName returns 400", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("70");
    const payload = {
      ...syntheticPatientEnvelope(id),
      record: {
        id,
        last4: "0001",
        riskLevel: "low" as const,
        displayKey: "SYNTHETIC S0001",
        fullName: "SENSITIVE PHI NAME",
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T10:00:00.000Z"
      }
    };
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "invalid_body" });
    // PHI must not be echoed
    expect(res.body).not.toContain("SENSITIVE PHI NAME");
  });

  it("audit event is written on create with action patient_web_create", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("80");

    await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });

    const events = await store.listAuditEvents(id);
    expect(events).toHaveLength(1);
    expect(events[0].action).toBe("patient_web_create");
    expect(events[0].recordId).toBe(id);
    expect(events[0].sourceClient).toBe("web");
  });

  it("audit event is written on soft-delete with action patient_web_soft_delete", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }), store });
    const id = patientId("90");

    await app.inject({
      method: "POST",
      url: "/v1/sync/patients",
      headers: operatorHeaders,
      payload: syntheticPatientEnvelope(id)
    });

    await app.inject({
      method: "DELETE",
      url: `/v1/sync/patients/${id}`,
      headers: adminHeaders
    });

    const events = await store.listAuditEvents(id);
    const deleteEvent = events.find((e) => e.action === "patient_web_soft_delete");
    expect(deleteEvent).toBeDefined();
    expect(deleteEvent?.changedFields).toContain("deletedAt");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// TASK-ITEM — flag-off 404 gate
// ─────────────────────────────────────────────────────────────────────────────

describe("task-item web write routes — flag-off (404 for all)", () => {
  it("POST /v1/sync/task-items returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig() });
    const id = taskId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "POST",
        url: "/v1/sync/task-items",
        headers,
        payload: syntheticTaskItemEnvelope(id)
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });

  it("PUT /v1/sync/task-items/:id returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const id = taskId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "PUT",
        url: `/v1/sync/task-items/${id}`,
        headers,
        payload: syntheticTaskItemEnvelope(id)
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });

  it("DELETE /v1/sync/task-items/:id returns 404 while flag is off", async () => {
    const app = buildApp({ config: testConfig({ patientSyncEnabled: true }) });
    const id = taskId("1");
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const res = await app.inject({
        method: "DELETE",
        url: `/v1/sync/task-items/${id}`,
        headers
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "not_found" });
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// TASK-ITEM — role enforcement
// ─────────────────────────────────────────────────────────────────────────────

describe("task-item web write routes — role enforcement (flag on)", () => {
  it("POST /v1/sync/task-items rejects viewer with 403", async () => {
    const id = taskId("1");
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: viewerHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });
    expect(res.statusCode).toBe(403);
  });

  it("PUT /v1/sync/task-items/:id rejects viewer with 403", async () => {
    const id = taskId("1");
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const res = await app.inject({
      method: "PUT",
      url: `/v1/sync/task-items/${id}`,
      headers: viewerHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });
    expect(res.statusCode).toBe(403);
  });

  it("DELETE /v1/sync/task-items/:id rejects viewer with 403", async () => {
    const id = taskId("1");
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const res = await app.inject({
      method: "DELETE",
      url: `/v1/sync/task-items/${id}`,
      headers: viewerHeaders
    });
    expect(res.statusCode).toBe(403);
  });

  it("DELETE /v1/sync/task-items/:id rejects operator with 403 (admin only)", async () => {
    const id = taskId("1");
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const res = await app.inject({
      method: "DELETE",
      url: `/v1/sync/task-items/${id}`,
      headers: operatorHeaders
    });
    expect(res.statusCode).toBe(403);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// TASK-ITEM — create + read-back + update + stale conflict + soft-delete
// ─────────────────────────────────────────────────────────────────────────────

describe("task-item web write routes — create/update/delete round-trip", () => {
  it("POST creates a new task-item and GET list shows it", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("10");

    const createRes = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.sync.stableId).toBe(id);
    expect(created.sync.syncVersion).toBe(1);
    expect(created.sync.updateSource).toBe("web");
    expect(created.sync.deletedAt).toBeNull();

    const listRes = await app.inject({
      method: "GET",
      url: "/v1/sync/task-items",
      headers: viewerHeaders
    });
    expect(listRes.statusCode).toBe(200);
    const { taskItems } = listRes.json();
    expect(taskItems).toHaveLength(1);
    expect(taskItems[0].sync.stableId).toBe(id);
  });

  it("PUT updates task-item and bumps syncVersion when baseSyncVersion matches", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("20");

    // Create
    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });

    // Update with baseSyncVersion = 1 (current syncVersion after create)
    const updatePayload = {
      ...syntheticTaskItemEnvelope(id),
      record: {
        id,
        patientId: null,
        dueDate: "2026-06-15T09:00:00.000Z",
        status: "inProgress" as const,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z"
      },
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 1,
        updateSource: "web" as const,
        sourceDeviceId: null,
        updatedByUserId: null,
        conflict: null
      }
    };
    const updateRes = await app.inject({
      method: "PUT",
      url: `/v1/sync/task-items/${id}`,
      headers: operatorHeaders,
      payload: updatePayload
    });
    expect(updateRes.statusCode).toBe(200);
    const updated = updateRes.json();
    expect(updated.sync.syncVersion).toBe(2);
    expect(updated.sync.baseSyncVersion).toBe(1);
    expect(updated.record.status).toBe("inProgress");
  });

  it("PUT with stale baseSyncVersion returns 409 sync conflict", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("30");

    // Create (syncVersion becomes 1)
    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });

    // Stale: baseSyncVersion = 0 but server is at 1
    const stalePayload = {
      ...syntheticTaskItemEnvelope(id),
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T11:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 0,
        updateSource: "web" as const,
        sourceDeviceId: null,
        updatedByUserId: null,
        conflict: null
      }
    };
    const conflictRes = await app.inject({
      method: "PUT",
      url: `/v1/sync/task-items/${id}`,
      headers: operatorHeaders,
      payload: stalePayload
    });
    expect(conflictRes.statusCode).toBe(409);
    const body = conflictRes.json();
    expect(body.code).toBe("sync_conflict");
    expect(body.stableId).toBe(id);
    expect(body.serverSyncVersion).toBe(1);
    expect(body.clientBaseSyncVersion).toBe(0);
    expect(body.resolutionRequired).toBe(true);
    expect(body.serverRecord).toBeDefined();
    expect(body.attemptedRecord).toBeDefined();
  });

  it("DELETE soft-deletes task-item and it is hidden from default list", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("40");

    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });

    const deleteRes = await app.inject({
      method: "DELETE",
      url: `/v1/sync/task-items/${id}`,
      headers: adminHeaders
    });
    expect(deleteRes.statusCode).toBe(200);
    const deleted = deleteRes.json();
    expect(deleted.sync.deletedAt).not.toBeNull();
    expect(deleted.sync.syncVersion).toBe(2);

    const listRes = await app.inject({
      method: "GET",
      url: "/v1/sync/task-items",
      headers: viewerHeaders
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().taskItems).toHaveLength(0);

    const updateDeleted = await app.inject({
      method: "PUT",
      url: `/v1/sync/task-items/${id}`,
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });
    const deleteAgain = await app.inject({
      method: "DELETE",
      url: `/v1/sync/task-items/${id}`,
      headers: adminHeaders
    });
    for (const res of [updateDeleted, deleteAgain]) {
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "record_deleted" });
    }
  });

  it.each(["PUT", "DELETE"] as const)("%s on an absent task-item returns record_deleted", async (method) => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("50");

    const res = await app.inject({
      method,
      url: `/v1/sync/task-items/${id}`,
      headers: method === "PUT" ? operatorHeaders : adminHeaders,
      payload: method === "PUT" ? syntheticTaskItemEnvelope(id) : undefined
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "record_deleted" });
  });

  it("PUT with a mismatched task-item ID returns not_found", async () => {
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }) });
    const res = await app.inject({
      method: "PUT",
      url: `/v1/sync/task-items/${taskId("50")}`,
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(taskId("51"))
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "not_found" });
  });

  it("POST with non-web updateSource returns 400", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("60");
    const payload = syntheticTaskItemEnvelope(id, {
      sync: {
        stableId: id,
        syncVersion: 1,
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T10:00:00.000Z",
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: 0,
        updateSource: "iphone",
        sourceDeviceId: "device-001",
        updatedByUserId: null,
        conflict: null
      }
    });
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "invalid_body" });
  });

  it("POST with excluded PHI field title returns 400", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("70");
    const payload = {
      ...syntheticTaskItemEnvelope(id),
      record: {
        id,
        patientId: null,
        dueDate: null,
        status: "pending" as const,
        title: "SENSITIVE TASK TITLE",
        createdAt: "2026-06-01T10:00:00.000Z",
        updatedAt: "2026-06-01T10:00:00.000Z"
      }
    };
    const res = await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "invalid_body" });
    expect(res.body).not.toContain("SENSITIVE TASK TITLE");
  });

  it("audit event is written on create with action task_item_web_create", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("80");

    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });

    const events = await store.listAuditEvents(id);
    expect(events).toHaveLength(1);
    expect(events[0].action).toBe("task_item_web_create");
    expect(events[0].recordId).toBe(id);
    expect(events[0].sourceClient).toBe("web");
  });

  it("audit event is written on soft-delete with action task_item_web_soft_delete", async () => {
    const store = new MemoryCaseStore();
    const app = buildApp({ config: testConfig({ taskItemSyncEnabled: true }), store });
    const id = taskId("90");

    await app.inject({
      method: "POST",
      url: "/v1/sync/task-items",
      headers: operatorHeaders,
      payload: syntheticTaskItemEnvelope(id)
    });

    await app.inject({
      method: "DELETE",
      url: `/v1/sync/task-items/${id}`,
      headers: adminHeaders
    });

    const events = await store.listAuditEvents(id);
    const deleteEvent = events.find((e) => e.action === "task_item_web_soft_delete");
    expect(deleteEvent).toBeDefined();
    expect(deleteEvent?.changedFields).toContain("deletedAt");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Migration guard
// ─────────────────────────────────────────────────────────────────────────────

describe("migration guard: patient/task-item web write audit actions present in types", () => {
  it("new audit actions appear in the auditActions constant", async () => {
    const { auditActions } = await import("../src/types");
    expect(auditActions).toContain("patient_web_create");
    expect(auditActions).toContain("patient_web_update");
    expect(auditActions).toContain("patient_web_soft_delete");
    expect(auditActions).toContain("task_item_web_create");
    expect(auditActions).toContain("task_item_web_update");
    expect(auditActions).toContain("task_item_web_soft_delete");
  });
});
