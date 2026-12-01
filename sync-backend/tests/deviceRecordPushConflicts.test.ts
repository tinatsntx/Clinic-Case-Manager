import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { DeviceRecordEnvelope } from "../src/db/types";
import { DeviceRecordPushService } from "../src/services/deviceRecordPushService";
import type { PatientEnvelope } from "../src/validation/patient";
import type { TaskItemEnvelope } from "../src/validation/taskItem";
import { deviceRecords, pushActor } from "./fixtures/deviceRecordPush";

const phoneA = { "x-dev-role": "operator", "x-dev-user": "synthetic-phone-a" };
const phoneB = { "x-dev-role": "operator", "x-dev-user": "synthetic-phone-b" };
const web = { "x-dev-role": "admin", "x-dev-user": "synthetic-web-admin" };
const sentinel = "FICTIONAL REDACTION SENTINEL R 1234";
const stableId = deviceRecords.patient.sync.stableId;
const otherId = "00000000-0000-4000-8000-abcdef012346";
const patient: PatientEnvelope = deviceRecords.patient;
const task: TaskItemEnvelope = deviceRecords.taskItem;

function withSync<T extends DeviceRecordEnvelope>(item: T, sync: Partial<T["sync"]>): T {
  return { ...item, sync: { ...item.sync, ...sync } };
}

const cases = [
  {
    path: "patients", key: "patients", prefix: "patient", field: "displayKey",
    original: patient,
    edited: { ...patient, record: { ...patient.record, displayKey: sentinel } },
    editedValue: sentinel,
    read: (store: MemoryCaseStore) => store.getPatient(stableId)
  },
  {
    path: "task-items", key: "taskItems", prefix: "task_item", field: "status",
    original: task,
    edited: { ...task, record: { ...task.record, status: "completed" as const } },
    editedValue: "completed",
    read: (store: MemoryCaseStore) => store.getTaskItem(stableId)
  }
] as const;

describe.each(cases)("version-checked $path pushes", ({ path, key, prefix, field, original, edited, editedValue, read }) => {
  let store: MemoryCaseStore;
  let app: ReturnType<typeof buildApp>;
  let logs: string[];
  const url = `/v1/sync/${path}`;

  beforeEach(() => {
    store = new MemoryCaseStore();
    logs = [];
    app = buildApp({
      config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true, taskItemSyncEnabled: true, logLevel: "info" }),
      store,
      logStream: { write: (chunk) => logs.push(chunk) }
    });
  });
  afterEach(async () => app.close());

  function push(items: readonly unknown[], headers = phoneA) {
    return app.inject({ method: "POST", url: `${url}/push`, headers, payload: { [key]: items } });
  }

  it("accepts one phone's edit, conflicts the second from that base, and accepts a rebased edit", async () => {
    const created = await push([original]);
    expect(created.statusCode).toBe(200);
    expect(created.json()).toEqual({
      upserted: 1, accepted: [{ stableId, syncVersion: 1, status: "upserted" }], conflicts: [], rejected: []
    });
    expect((await read(store))?.sync).toMatchObject({ syncVersion: 1, updatedByUserId: phoneA["x-dev-user"], deletedAt: null });

    const firstEdit = await push([withSync(edited, { baseSyncVersion: 1 })]);
    expect(firstEdit.json().accepted).toEqual([{ stableId, syncVersion: 2, status: "upserted" }]);
    const conflict = {
      code: "sync_conflict", serverSyncVersion: 2, clientBaseSyncVersion: 1, conflictingFields: [field]
    };
    const stale = await push([withSync(original, { baseSyncVersion: 1 })], phoneB);
    expect(stale.statusCode).toBe(200);
    expect(stale.json()).toEqual({ upserted: 0, accepted: [], conflicts: [{ stableId, ...conflict }], rejected: [] });
    expect(await read(store)).toMatchObject({
      record: { [field]: editedValue },
      sync: { syncVersion: 2, updatedByUserId: phoneA["x-dev-user"], conflict: { ...conflict, resolutionRequired: true } }
    });
    expect(await store.listAuditEvents(stableId)).toContainEqual(expect.objectContaining({
      action: `${prefix}_iphone_conflict`, actorId: phoneB["x-dev-user"], changedFields: [field]
    }));

    // Existing phones use base zero even when their projected content matches.
    const legacy = await push([withSync(edited, { baseSyncVersion: 0 })], phoneB);
    expect(legacy.json().conflicts).toEqual([{ stableId, ...conflict, clientBaseSyncVersion: 0, conflictingFields: [] }]);

    const rebased = await push([withSync(original, { baseSyncVersion: 2 })], phoneB);
    expect(rebased.json().accepted).toEqual([{ stableId, syncVersion: 3, status: "upserted" }]);
    expect((await read(store))?.sync).toMatchObject({ syncVersion: 3, updatedByUserId: phoneB["x-dev-user"], conflict: null });
  });

  it("preserves a newer web PUT and reports a web tombstone", async () => {
    await push([original]);
    const update = await app.inject({
      method: "PUT", url: `${url}/${stableId}`, headers: web,
      payload: withSync(edited, { updateSource: "web", deletedAt: null, baseSyncVersion: 1 })
    });
    expect(update.statusCode).toBe(200);
    const stale = await push([withSync(original, { baseSyncVersion: 1 })]);
    expect(stale.json().conflicts).toEqual([{
      stableId, code: "sync_conflict", serverSyncVersion: 2, clientBaseSyncVersion: 1, conflictingFields: [field]
    }]);
    expect((await read(store))?.sync).toMatchObject({ syncVersion: 2, updatedByUserId: web["x-dev-user"] });

    const removed = await app.inject({ method: "DELETE", url: `${url}/${stableId}`, headers: web });
    expect(removed.statusCode).toBe(200);
    const tombstone = await read(store);
    expect(tombstone?.sync.deletedAt).toEqual(expect.any(String));
    const pushToDeleted = await push([withSync(edited, { baseSyncVersion: 3, deletedAt: null })]);
    expect(pushToDeleted.json()).toEqual({ upserted: 0, accepted: [], rejected: [], conflicts: [{
      stableId, code: "backend_deleted", serverSyncVersion: 3, clientBaseSyncVersion: 3, conflictingFields: ["deletedAt"]
    }] });
    expect(await read(store)).toMatchObject({
      record: tombstone?.record,
      sync: { syncVersion: 3, deletedAt: tombstone?.sync.deletedAt, updatedByUserId: web["x-dev-user"] }
    });
    expect(await store.listAuditEvents(stableId)).toContainEqual(expect.objectContaining({
      action: `${prefix}_iphone_conflict`, changedFields: ["deletedAt"]
    }));
  });

  it("rejects unknown bases and subsequent duplicate IDs in request order", async () => {
    const other = { ...original, record: { ...original.record, id: otherId }, sync: { ...original.sync, stableId: otherId } };
    const upper = stableId.toUpperCase();
    const duplicate = { ...edited, record: { ...edited.record, id: upper }, sync: { ...edited.sync, stableId: upper } };
    const result = await push([withSync(original, { baseSyncVersion: 4 }), duplicate, other, other]);
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({
      upserted: 1,
      accepted: [{ stableId: otherId, syncVersion: 1, status: "upserted" }],
      conflicts: [],
      rejected: [
        { stableId, error: "unknown_base_version" },
        { stableId: upper, error: "duplicate_stable_id" },
        { stableId: otherId, error: "duplicate_stable_id" }
      ]
    });
    expect(await read(store)).toBeNull();
    expect(await store.listAuditEvents()).toHaveLength(1);
  });

  it("rejects malformed JSON, invalid sources, unknown fields and ID mismatches before writing", async () => {
    const malformed = await app.inject({
      method: "POST", url: `${url}/push`, headers: { ...phoneA, "content-type": "application/json" },
      payload: `{"bad":"${sentinel}`
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toEqual({ error: "invalid_body" });

    for (const invalid of [
      withSync(original, { updateSource: "web" }),
      { ...original, record: { ...original.record, id: otherId } },
      { ...original, record: { ...original.record, excluded: sentinel } },
      { ...original, sync: { ...original.sync, conflict: {
        code: "sync_conflict", conflictingFields: [], serverSyncVersion: 1, clientBaseSyncVersion: 0,
        resolutionRequired: true, excluded: sentinel
      } } }
    ]) {
      const result = await push([original, invalid]);
      expect(result.statusCode).toBe(400);
      expect(result.json()).toEqual({ error: "invalid_body" });
    }
    expect(await read(store)).toBeNull();
    expect(await store.listAuditEvents()).toEqual([]);
    expect(logs.join("")).not.toContain(sentinel);
  });

  it("returns writes_paused before validating the body", async () => {
    const paused = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true, taskItemSyncEnabled: true, writesPaused: true }), store });
    try {
      const result = await paused.inject({ method: "POST", url: `${url}/push`, headers: phoneA, payload: {} });
      expect(result.statusCode).toBe(503);
      expect(result.json()).toEqual({ error: "writes_paused" });
      expect(await store.listAuditEvents()).toEqual([]);
    } finally {
      await paused.close();
    }
  });
});

it("redacts projected values and raw store errors in push responses, audit and request logs", async () => {
  const store = new MemoryCaseStore();
  const logs: string[] = [];
  const app = buildApp({
    config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true, logLevel: "info" }),
    store,
    logStream: { write: (chunk) => logs.push(chunk) }
  });
  const item = { ...deviceRecords.patient, record: { ...deviceRecords.patient.record, displayKey: sentinel } };
  const push = () => app.inject({
    method: "POST", url: "/v1/sync/patients/push", headers: phoneA, payload: { patients: [item] }
  });
  try {
    const saved = await push();
    const conflict = await push();
    vi.spyOn(store, "applyDeviceRecordPushWrite").mockRejectedValueOnce(new Error(sentinel));
    const failed = await push();
    expect(saved.statusCode).toBe(200);
    expect(conflict.json().conflicts).toHaveLength(1);
    expect(failed.statusCode).toBe(500);
    expect(failed.json()).toMatchObject({ error: "internal_server_error", failureCode: "unexpected_error" });
    expect(logs.join("")).toContain("unexpected_error");
    const audit = await store.listAuditEvents(stableId);
    expect(audit).toHaveLength(2);
    expect([saved.body, conflict.body, failed.body, JSON.stringify(audit), ...logs].join("")).not.toContain(sentinel);
  } finally {
    await app.close();
  }
});

it("reports the version that actually received conflict metadata after a concurrent edit", async () => {
  const store = new MemoryCaseStore();
  await store.applyDeviceRecordPushWrite(patient, pushActor);
  const setConflict = store.setDeviceRecordConflict.bind(store);
  vi.spyOn(store, "setDeviceRecordConflict").mockImplementationOnce(async (...args) => {
    await store.applyDeviceRecordPushWrite(
      { ...withSync(patient, { baseSyncVersion: 1 }), record: { ...patient.record, riskLevel: "high" } },
      pushActor
    );
    return setConflict(...args);
  });
  const app = buildApp({ config: testConfig({ patientSyncEnabled: true, deviceRecordPushAdvertised: true }), store });
  try {
    const result = await app.inject({
      method: "POST", url: "/v1/sync/patients/push", headers: phoneB, payload: { patients: [patient] }
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().conflicts).toEqual([{
      stableId, code: "sync_conflict", serverSyncVersion: 2, clientBaseSyncVersion: 0, conflictingFields: ["riskLevel"]
    }]);
    expect((await store.getPatient(stableId))?.sync.conflict).toMatchObject({ serverSyncVersion: 2 });
  } finally {
    await app.close();
  }
});

it("treats base zero as create-only even for an existing memory-store row at version zero", async () => {
  const store = new MemoryCaseStore();
  await store.upsertPatient(withSync(patient, { syncVersion: 0, deletedAt: null }));
  const service = new DeviceRecordPushService(store);
  const result = await service.push([patient], pushActor, (id) => store.getPatient(id));
  expect(result.conflicts).toEqual([{
    stableId, code: "sync_conflict", serverSyncVersion: 0, clientBaseSyncVersion: 0, conflictingFields: []
  }]);
  expect((await store.getPatient(stableId))?.sync.syncVersion).toBe(0);
});
